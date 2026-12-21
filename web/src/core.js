/*
 * КВАРЦ — ядро игры. Чистая логика без DOM: работает и в браузере, и в Node (тесты).
 * Поле 9×16, камни из 2–5 клеток. Собранный ряд раскалывается, осколки камней
 * падают по отдельности и могут собрать новые ряды — это «лавина».
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.KVCore = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  var W = 9;            // ширина поля
  var VIS = 16;         // видимых рядов
  var HID = 4;          // скрытые ряды сверху
  var H = VIS + HID;

  var LOCK_MS = 500;
  var MAX_RESETS = 14;
  var SOFT_MS = 38;
  var CLEAR_MS = 300;
  var BLAST_MS = 340;
  var WIPE_MS = 620;
  var ROWS_PER_LEVEL = 8;
  var SPRINT_ROWS = 30;
  var ENERGY_MAX = 100;

  // c — индекс цвета в палитре (сама палитра в render.js):
  // 0 рубин, 1 янтарь, 2 цитрин, 3 изумруд, 4 бирюза, 5 сапфир, 6 аметист, 7 родонит, 8 хризолит, 9 лунный камень, 10 метеор
  var SHAPES = {
    D2: { n: 2, m: ['XX', '..'], c: 0 },
    I3: { n: 3, m: ['...', 'XXX', '...'], c: 8 },
    V3: { n: 2, m: ['X.', 'XX'], c: 9 },
    I4: { n: 4, m: ['....', 'XXXX', '....', '....'], c: 1 },
    O4: { n: 2, m: ['XX', 'XX'], c: 6 },
    T4: { n: 3, m: ['.X.', 'XXX', '...'], c: 4 },
    L4: { n: 3, m: ['..X', 'XXX', '...'], c: 7 },
    J4: { n: 3, m: ['X..', 'XXX', '...'], c: 3 },
    S4: { n: 3, m: ['.XX', 'XX.', '...'], c: 5 },
    Z4: { n: 3, m: ['XX.', '.XX', '...'], c: 2 },
    P5: { n: 3, m: ['XX.', 'XXX', '...'], c: 0 },
    Q5: { n: 3, m: ['.XX', 'XXX', '...'], c: 9 },
    U5: { n: 3, m: ['X.X', 'XXX', '...'], c: 1 },
    V5: { n: 3, m: ['X..', 'X..', 'XXX'], c: 5 },
    T5: { n: 3, m: ['XXX', '.X.', '.X.'], c: 2 },
    W5: { n: 3, m: ['X..', 'XX.', '.XX'], c: 6 },
    X5: { n: 3, m: ['.X.', 'XXX', '.X.'], c: 7 },
    M: { n: 1, m: ['X'], c: 10 }   // метеор
  };

  var BASE_BAG = ['I4', 'O4', 'T4', 'L4', 'J4', 'S4', 'Z4', 'I3', 'V3'];

  // ---- предрасчёт клеток для всех поворотов ----
  var CELLS = {};
  (function () {
    Object.keys(SHAPES).forEach(function (k) {
      var s = SHAPES[k], n = s.n, base = [], x, y;
      for (y = 0; y < n; y++) for (x = 0; x < n; x++) if (s.m[y].charAt(x) === 'X') base.push([x, y]);
      var rots = [base], cur = base, r, i;
      for (r = 1; r < 4; r++) {
        var nx = [];
        for (i = 0; i < cur.length; i++) nx.push([n - 1 - cur[i][1], cur[i][0]]);
        rots.push(nx); cur = nx;
      }
      CELLS[k] = rots;
      s.size = base.length;
    });
  })();

  function cellsOf(t, r) { return CELLS[t][r & 3]; }

  // ---- ГСЧ (mulberry32), состояние хранится в st.rng ----
  function rnd(st) {
    st.rng = (st.rng + 0x6D2B79F5) | 0;
    var t = st.rng;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  }
  function rndInt(st, n) { return Math.floor(rnd(st) * n); }
  function pick(st, arr) { return arr[rndInt(st, arr.length)]; }

  function gravMs(st) {
    if (st.mode === 'zen') return 900;
    if (st.mode === 'sprint') return 520;
    return Math.max(45, Math.round(1000 * Math.pow(0.855, st.level - 1)));
  }

  // ---- мешок камней ----
  function fillBag(st) {
    var bag = BASE_BAG.slice();
    var lvl = st.level;
    if (st.mode === 'zen') {
      bag.push('D2');
      bag.push(pick(st, ['P5', 'Q5', 'U5']));
    } else if (st.mode === 'sprint') {
      if (rnd(st) < 0.35) bag.push('D2');
    } else {
      if (rnd(st) < 0.35) bag.push('D2');
      if (lvl >= 3) bag.push(pick(st, ['P5', 'Q5', 'U5']));
      if (lvl >= 6) bag.push(pick(st, lvl >= 10 ? ['P5', 'Q5', 'U5', 'V5', 'T5', 'W5', 'X5'] : ['P5', 'Q5', 'U5', 'V5', 'T5']));
    }
    // перемешивание Фишера–Йетса
    for (var i = bag.length - 1; i > 0; i--) {
      var j = rndInt(st, i + 1), tmp = bag[i]; bag[i] = bag[j]; bag[j] = tmp;
    }
    for (i = 0; i < bag.length; i++) {
      var t = bag[i];
      var g = rnd(st) < 0.22 ? rndInt(st, SHAPES[t].size) : -1;
      st.queue.push({ t: t, g: g });
    }
  }
  function ensureQueue(st) { while (st.queue.length < 5) fillBag(st); }

  // ---- поле ----
  function at(st, x, y) { return st.grid[y * W + x]; }
  function blocked(st, x, y) {
    if (x < 0 || x >= W || y >= H) return true;
    if (y < 0) return false;
    return !!st.grid[y * W + x];
  }
  function fits(st, t, r, px, py) {
    var c = cellsOf(t, r);
    for (var i = 0; i < c.length; i++) if (blocked(st, px + c[i][0], py + c[i][1])) return false;
    return true;
  }
  function emit(st, e) { st.ev.push(e); }

  function newGame(mode, seed) {
    var st = {
      v: 1,
      mode: mode || 'marathon',
      w: W, h: H, vis: VIS, hid: HID,
      grid: new Array(W * H),
      rng: (seed === undefined ? (Date.now() ^ (Math.random() * 0x7fffffff)) : seed) | 0,
      queue: [],
      pocket: null, pocketUsed: false,
      act: null,
      score: 0, level: 1, rows: 0,
      streak: 0, chain: 0, maxChain: 0,
      energy: 0, meteors: 0, crystals: 0, stones: 0,
      time: 0,
      phase: 'play', pt: 0, pdur: 0,
      clearRows: null, blast: null,
      gt: 0, lt: 0, resets: 0, lowY: -99, soft: false,
      nextId: 1,
      resolveRows: 0,
      over: false, won: false,
      ev: []
    };
    for (var i = 0; i < W * H; i++) st.grid[i] = null;
    ensureQueue(st);
    spawn(st);
    return st;
  }

  function makeActive(st, d) {
    var s = SHAPES[d.t], c = cellsOf(d.t, 0), maxY = 0, i;
    for (i = 0; i < c.length; i++) if (c[i][1] > maxY) maxY = c[i][1];
    return { t: d.t, g: d.g, r: 0, x: Math.floor((W - s.n) / 2), y: HID - maxY, c: s.c };
  }

  // Появление камня: нижний ряд камня встаёт в первый видимый ряд, при нехватке места — выше.
  function place(st, a) {
    for (var up = 0; up <= 2; up++) {
      if (fits(st, a.t, a.r, a.x, a.y - up)) { a.y -= up; return true; }
    }
    return false;
  }

  function spawn(st, desc) {
    ensureQueue(st);
    var d = desc || st.queue.shift();
    ensureQueue(st);
    var a = makeActive(st, d);
    st.gt = 0; st.lt = 0; st.resets = 0; st.lowY = -99;
    if (!place(st, a)) {
      st.act = null;
      if (!desc) st.queue.unshift(d);
      topOut(st);
      return false;
    }
    st.act = a;
    st.phase = 'play';
    emit(st, { t: 'spawn' });
    return true;
  }

  function topOut(st) {
    if (st.mode === 'zen') {
      st.phase = 'wipe'; st.pt = 0; st.pdur = WIPE_MS;
      emit(st, { t: 'wipe' });
      return;
    }
    st.phase = 'over'; st.over = true; st.won = false;
    emit(st, { t: 'over', won: false });
  }

  function grounded(st) {
    var a = st.act;
    return !fits(st, a.t, a.r, a.x, a.y + 1);
  }

  function touch(st) {
    // движение/поворот у земли продлевает время до фиксации, но не бесконечно
    if (grounded(st)) {
      if (st.resets < MAX_RESETS) { st.lt = 0; st.resets++; }
    } else {
      st.lt = 0;
    }
  }

  function move(st, dx) {
    var a = st.act;
    if (st.phase !== 'play' || !a) return false;
    if (!fits(st, a.t, a.r, a.x + dx, a.y)) return false;
    a.x += dx;
    touch(st);
    emit(st, { t: 'move' });
    return true;
  }

  var KICKS = [[0, 0], [-1, 0], [1, 0], [0, -1], [-1, -1], [1, -1], [-2, 0], [2, 0], [0, -2]];
  function rotate(st, dir) {
    var a = st.act;
    if (st.phase !== 'play' || !a || a.t === 'M' || a.t === 'O4') return false;
    var nr = (a.r + (dir < 0 ? 3 : 1)) & 3;
    for (var i = 0; i < KICKS.length; i++) {
      // сначала пробуем сдвиг «от стены» в сторону поворота
      var kx = KICKS[i][0] * (dir < 0 ? -1 : 1), ky = KICKS[i][1];
      if (fits(st, a.t, nr, a.x + kx, a.y + ky)) {
        a.r = nr; a.x += kx; a.y += ky;
        touch(st);
        emit(st, { t: 'rotate' });
        return true;
      }
    }
    return false;
  }

  function stepDown(st, scored) {
    var a = st.act;
    if (st.phase !== 'play' || !a) return false;
    if (!fits(st, a.t, a.r, a.x, a.y + 1)) return false;
    a.y++;
    st.gt = 0;
    if (a.y > st.lowY) { st.lowY = a.y; st.resets = 0; }
    st.lt = 0;
    if (scored) { st.score += 1; emit(st, { t: 'soft' }); }
    return true;
  }

  function ghostY(st) {
    var a = st.act;
    if (!a) return 0;
    var y = a.y;
    while (fits(st, a.t, a.r, a.x, y + 1)) y++;
    return y;
  }

  function hardDrop(st) {
    var a = st.act;
    if (st.phase !== 'play' || !a) return false;
    var y0 = a.y, y1 = ghostY(st);
    st.score += (y1 - y0) * 2;
    a.y = y1;
    emit(st, { t: 'hard', x: a.x, y0: y0, y1: y1, cells: cellsOf(a.t, a.r), c: a.c, tp: a.t });
    lock(st, true);
    return true;
  }

  function hold(st) {
    var a = st.act;
    if (st.phase !== 'play' || !a || st.pocketUsed || a.t === 'M') return false;
    var cur = { t: a.t, g: a.g };
    var nxt = st.pocket;
    st.pocket = cur;
    st.pocketUsed = true;
    emit(st, { t: 'hold' });
    spawn(st, nxt || undefined);
    return true;
  }

  function useMeteor(st) {
    var a = st.act;
    if (st.phase !== 'play' || !a || a.t === 'M' || st.energy < ENERGY_MAX) return false;
    st.queue.unshift({ t: a.t, g: a.g });
    st.energy = 0;
    st.meteors++;
    var cx = a.x + Math.floor(SHAPES[a.t].n / 2);
    if (cx < 0) cx = 0; if (cx > W - 1) cx = W - 1;
    var m = { t: 'M', g: -1, r: 0, x: cx, y: HID, c: SHAPES.M.c };
    if (!place(st, m)) {
      for (var tx = 0; tx < W; tx++) { m.x = tx; m.y = HID; if (place(st, m)) break; }
    }
    st.act = m;
    st.gt = 0; st.lt = 0; st.resets = 0; st.lowY = -99;
    emit(st, { t: 'meteorOn' });
    return true;
  }

  function addEnergy(st, n) {
    if (st.energy >= ENERGY_MAX) return;
    st.energy = Math.min(ENERGY_MAX, st.energy + n);
    if (st.energy >= ENERGY_MAX) emit(st, { t: 'energyFull' });
  }

  // ---- фиксация камня ----
  function lock(st, hard) {
    var a = st.act, c = cellsOf(a.t, a.r), i, x, y;
    st.act = null;
    st.pocketUsed = false;
    st.soft = false;
    st.chain = 0;
    st.resolveRows = 0;
    st.viaMeteor = a.t === 'M';

    if (a.t === 'M') {
      // метеор: воронка радиусом ~2.3 клетки с центром под точкой падения
      var cx = a.x, cy = a.y + 1, cells = [];
      for (y = cy - 2; y <= cy + 2; y++) for (x = cx - 2; x <= cx + 2; x++) {
        if (x < 0 || x >= W || y < 0 || y >= H) continue;
        var dx = x - cx, dy = y - cy;
        if (dx * dx + dy * dy > 5.3) continue;
        var g = st.grid[y * W + x];
        if (g) cells.push({ x: x, y: y, c: g.c, g: g.g });
      }
      st.blast = { x: a.x, y: a.y, cells: cells };
      st.phase = 'blast'; st.pt = 0; st.pdur = BLAST_MS;
      emit(st, { t: 'blast', x: a.x, y: a.y, cells: cells });
      return;
    }

    var id = st.nextId++, locked = [], allHidden = true;
    for (i = 0; i < c.length; i++) {
      x = a.x + c[i][0]; y = a.y + c[i][1];
      if (y < 0) continue;
      st.grid[y * W + x] = { s: id, c: a.c, g: (i === a.g) ? 1 : 0 };
      locked.push({ x: x, y: y, c: a.c });
      if (y >= HID) allHidden = false;
    }
    st.stones++;
    emit(st, { t: 'lock', cells: locked, hard: !!hard });

    if (allHidden) { topOut(st); return; }
    if (!startClear(st)) {
      st.streak = 0;
      finishResolve(st);
    }
  }

  function fullRows(st) {
    var rows = [], x, y, full;
    for (y = 0; y < H; y++) {
      full = true;
      for (x = 0; x < W; x++) if (!st.grid[y * W + x]) { full = false; break; }
      if (full) rows.push(y);
    }
    return rows;
  }

  function rowPoints(n) {
    var T = [0, 100, 300, 500, 800, 1200];
    return n < T.length ? T[n] : 1200 + 400 * (n - 5);
  }

  function startClear(st) {
    var rows = fullRows(st);
    if (!rows.length) return false;
    st.chain++;
    if (st.chain > st.maxChain) st.maxChain = st.chain;
    var n = rows.length, cells = [], crystals = 0, i, x;
    for (i = 0; i < n; i++) for (x = 0; x < W; x++) {
      var g = st.grid[rows[i] * W + x];
      cells.push({ x: x, y: rows[i], c: g.c, g: g.g });
      if (g.g) crystals++;
    }
    var pts = rowPoints(n) * st.level * st.chain + crystals * 150 * st.level;
    st.score += pts;
    st.crystals += crystals;
    st.resolveRows += n;
    addEnergy(st, n * 6 + (st.chain > 1 ? 12 : 0) + crystals * 25);
    st.clearRows = rows;
    st.phase = 'clear'; st.pt = 0; st.pdur = CLEAR_MS;
    emit(st, { t: 'clear', rows: rows, n: n, chain: st.chain, pts: pts, cells: cells, crystals: crystals });

    st.rows += n;
    if (st.mode === 'marathon') {
      var nl = 1 + Math.floor(st.rows / ROWS_PER_LEVEL);
      if (nl > st.level) { st.level = nl; emit(st, { t: 'level', level: nl }); }
    }
    return true;
  }

  // Осколки: связные куски одного камня. Всё, что не опирается на дно, падает.
  function settle(st) {
    var g = st.grid, comp = new Int32Array(W * H), comps = [], i, j, idx, q, cur, x, y, nb;
    for (i = 0; i < W * H; i++) comp[i] = -1;
    var seen = {};
    for (i = 0; i < W * H; i++) {
      if (!g[i] || comp[i] >= 0) continue;
      var ci = comps.length, sid = g[i].s, list = [];
      q = [i]; comp[i] = ci;
      while (q.length) {
        cur = q.pop(); list.push(cur);
        x = cur % W; y = (cur - x) / W;
        nb = [];
        if (x > 0) nb.push(cur - 1);
        if (x < W - 1) nb.push(cur + 1);
        if (y > 0) nb.push(cur - W);
        if (y < H - 1) nb.push(cur + W);
        for (j = 0; j < nb.length; j++) {
          idx = nb[j];
          if (g[idx] && comp[idx] < 0 && g[idx].s === sid) { comp[idx] = ci; q.push(idx); }
        }
      }
      // расколотый камень: второй и следующие куски получают новый номер
      if (seen[sid]) {
        var nid = st.nextId++;
        for (j = 0; j < list.length; j++) g[list[j]].s = nid;
      } else seen[sid] = 1;
      comps.push({ cells: list, drop: 0 });
    }

    var maxDrop = 0, n = comps.length, sup = new Uint8Array(n), guard = 0, changed, k;
    while (guard++ < H + 2) {
      for (i = 0; i < n; i++) sup[i] = 0;
      do {
        changed = false;
        for (i = 0; i < n; i++) {
          if (sup[i]) continue;
          var cl = comps[i].cells;
          for (j = 0; j < cl.length; j++) {
            idx = cl[j];
            if (idx + W >= W * H) { sup[i] = 1; changed = true; break; }
            k = comp[idx + W];
            if (k >= 0 && k !== i && sup[k]) { sup[i] = 1; changed = true; break; }
          }
        }
      } while (changed);
      var any = false;
      for (i = 0; i < n; i++) if (!sup[i]) { any = true; break; }
      if (!any) break;
      // все неопёртые куски одновременно опускаются на ряд
      var moved = [];
      for (i = 0; i < n; i++) {
        if (sup[i]) continue;
        cl = comps[i].cells;
        for (j = 0; j < cl.length; j++) { moved.push([cl[j], g[cl[j]], i]); g[cl[j]] = null; comp[cl[j]] = -1; }
        comps[i].drop++;
        if (comps[i].drop > maxDrop) maxDrop = comps[i].drop;
        for (j = 0; j < cl.length; j++) cl[j] += W;
      }
      for (j = 0; j < moved.length; j++) { g[moved[j][0] + W] = moved[j][1]; comp[moved[j][0] + W] = moved[j][2]; }
    }
    for (i = 0; i < n; i++) {
      var d = comps[i].drop;
      cl = comps[i].cells;
      for (j = 0; j < cl.length; j++) { if (d) g[cl[j]].d = d; else if (g[cl[j]].d) delete g[cl[j]].d; }
    }
    return maxDrop;
  }

  function clearDrops(st) {
    for (var i = 0; i < W * H; i++) if (st.grid[i] && st.grid[i].d) delete st.grid[i].d;
  }

  function afterRemoval(st) {
    var md = settle(st);
    if (md > 0) {
      st.phase = 'fall'; st.pt = 0; st.pdur = Math.min(520, 110 + 62 * md);
      emit(st, { t: 'fall', maxDrop: md });
    } else {
      afterFall(st);
    }
  }

  function afterFall(st) {
    clearDrops(st);
    if (startClear(st)) return;
    // лавина закончилась
    if (st.resolveRows > 0) {
      st.streak++;
      if (st.streak > 1) {
        var sp = 50 * st.streak * st.level;
        st.score += sp;
        emit(st, { t: 'streak', n: st.streak, pts: sp });
      }
      var empty = true;
      for (var i = 0; i < W * H; i++) if (st.grid[i]) { empty = false; break; }
      if (empty) {
        var pp = 2000 * st.level;
        st.score += pp;
        addEnergy(st, 30);
        emit(st, { t: 'perfect', pts: pp });
      }
    } else if (!st.viaMeteor) {
      st.streak = 0;
    }
    finishResolve(st);
  }

  function finishResolve(st) {
    if (st.mode === 'sprint' && st.rows >= SPRINT_ROWS) {
      st.phase = 'over'; st.over = true; st.won = true;
      emit(st, { t: 'over', won: true });
      return;
    }
    spawn(st);
  }

  function update(st, dt) {
    if (st.over) return;
    st.time += dt;
    var ph = st.phase;
    if (ph === 'play') {
      var a = st.act;
      if (!a) return;
      var iv = gravMs(st);
      if (st.soft && iv > SOFT_MS) iv = SOFT_MS;
      st.gt += dt;
      var guard = 0;
      while (st.gt >= iv && guard++ < H && st.phase === 'play' && st.act) {
        st.gt -= iv;
        if (fits(st, a.t, a.r, a.x, a.y + 1)) {
          a.y++;
          if (a.y > st.lowY) { st.lowY = a.y; st.resets = 0; }
          st.lt = 0;
          if (st.soft) { st.score += 1; emit(st, { t: 'soft' }); }
        } else { st.gt = 0; break; }
      }
      if (st.phase === 'play' && st.act && grounded(st)) {
        st.lt += dt;
        if (st.lt >= LOCK_MS) lock(st, false);
      }
      return;
    }
    st.pt += dt;
    if (st.pt < st.pdur) return;
    if (ph === 'clear') {
      var rows = st.clearRows, i, x;
      for (i = 0; i < rows.length; i++) for (x = 0; x < W; x++) st.grid[rows[i] * W + x] = null;
      st.clearRows = null;
      afterRemoval(st);
    } else if (ph === 'blast') {
      var b = st.blast.cells, pts = 0;
      for (i = 0; i < b.length; i++) { st.grid[b[i].y * W + b[i].x] = null; pts += 10 * st.level; }
      st.score += pts;
      st.blast = null;
      afterRemoval(st);
    } else if (ph === 'fall') {
      emit(st, { t: 'land' });
      afterFall(st);
    } else if (ph === 'wipe') {
      for (i = 0; i < W * H; i++) st.grid[i] = null;
      st.streak = 0;
      spawn(st);
    }
  }

  function setSoft(st, on) { st.soft = !!on && st.phase === 'play'; }

  function stackTop(st) {
    // высота самой высокой занятой клетки в видимых рядах (0..VIS)
    for (var y = 0; y < H; y++) for (var x = 0; x < W; x++) if (st.grid[y * W + x]) return H - y;
    return 0;
  }

  function serialize(st) {
    var ev = st.ev; st.ev = [];
    var s = JSON.stringify(st);
    st.ev = ev;
    return s;
  }
  function deserialize(s) {
    var st = JSON.parse(s);
    if (!st || st.v !== 1 || !st.grid || st.grid.length !== W * H) return null;
    st.ev = [];
    st.soft = false;
    return st;
  }

  return {
    W: W, H: H, VIS: VIS, HID: HID,
    SHAPES: SHAPES, ENERGY_MAX: ENERGY_MAX, SPRINT_ROWS: SPRINT_ROWS, ROWS_PER_LEVEL: ROWS_PER_LEVEL,
    LOCK_MS: LOCK_MS, CLEAR_MS: CLEAR_MS,
    cellsOf: cellsOf, newGame: newGame, update: update,
    move: move, rotate: rotate, stepDown: stepDown, hardDrop: hardDrop, hold: hold,
    useMeteor: useMeteor, setSoft: setSoft, ghostY: ghostY, gravMs: gravMs,
    fits: fits, stackTop: stackTop, settle: settle, fullRows: fullRows,
    serialize: serialize, deserialize: deserialize
  };
});
