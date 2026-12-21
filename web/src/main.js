/* КВАРЦ — сборка всего вместе: экраны, игровой цикл, HUD, сохранение, связь с Android. */
(function (root) {
  'use strict';
  var C = root.KVCore, R = root.KVRender, A = root.KVAudio, I = root.KVInput;
  var VERSION = '/*__VERSION__*/';
  var STORE = 'kvarts.v1';
  var MODE_NAME = { marathon: 'МАРАФОН', sprint: 'СПРИНТ', zen: 'ДЗЕН' };

  function $(id) { return document.getElementById(id); }
  function clamp(v, a, b) { return v < a ? a : v > b ? b : v; }
  function fmt(n) { return String(Math.floor(n)).replace(/\B(?=(\d{3})+(?!\d))/g, '\u202f'); }
  function fmtTime(ms) { var s = Math.floor(ms / 1000), m = Math.floor(s / 60); return m + ':' + ('0' + (s % 60)).slice(-2) + '.' + Math.floor((ms % 1000) / 100); }
  function plural(n, a, b, c) { var m = n % 100, k = n % 10; return (m > 10 && m < 20) ? c : k === 1 ? a : (k >= 2 && k <= 4) ? b : c; }

  // ---------- хранение ----------
  function load() {
    var d = { set: { sfx: true, music: true, vibro: true, ghost: true, pad: false }, best: { marathon: 0, zen: 0, sprint: 0 }, save: null, seen: false };
    try {
      var s = JSON.parse(root.localStorage.getItem(STORE) || 'null');
      if (s) { var k; for (k in d.set) if (typeof s.set === 'object' && typeof s.set[k] === 'boolean') d.set[k] = s.set[k];
        for (k in d.best) if (s.best && typeof s.best[k] === 'number') d.best[k] = s.best[k];
        if (typeof s.save === 'string') d.save = s.save; d.seen = !!s.seen; }
    } catch (e) {}
    return d;
  }
  function persist() { try { root.localStorage.setItem(STORE, JSON.stringify(data)); } catch (e) {} }
  var data = load();

  var st = null, screen = 'menu', paused = false, counting = false, overShown = false, token = 0;
  var dpr = 1, lay = { cell: 40, w: 360, h: 640 }, last = 0, softKey = false, pendingMode = null, setFrom = null;
  var dprCap = 3, perf = { sum: 0, n: 0 };   // потолок чёткости поля: снижается сам, если телефон не успевает
  var hud = { score: -1, a: '', b: '', fill: -1, energy: -1, ready: null, armed: null, used: null };
  var bannerQ = [], bannerBusy = false, softSndT = 0;

  function vib(ms) {
    if (!data.set.vibro) return;
    try { if (root.KVNative && root.KVNative.vibrate) root.KVNative.vibrate(ms); else if (navigator.vibrate) navigator.vibrate(ms); } catch (e) {}
  }
  function show(id) { $(id).classList.remove('hidden'); }
  function hide(id) { $(id).classList.add('hidden'); }
  function visible(id) { return !$(id).classList.contains('hidden'); }
  function playing() { return screen === 'game' && !paused && !counting && st && !st.over; }

  // ---------- размеры ----------
  function fitRoot() {
    var u = Math.min(root.innerWidth, root.innerHeight * 0.56) / 100;
    document.documentElement.style.fontSize = clamp(u * 4, 12.5, 21) + 'px';
  }
  function layout() {
    fitRoot();
    dpr = clamp(root.devicePixelRatio || 1, 1, dprCap);
    if (screen !== 'game') return;
    var wrap = $('boardWrap');
    // сначала прикидываем ширину поля, чтобы HUD встал по ней, затем меряем оставшуюся высоту
    var availW = Math.min(root.innerWidth - 14, 640);
    var cell = Math.floor(Math.min(availW / C.W, wrap.clientHeight / (C.VIS + 0.25)) * dpr) / dpr;
    cell = Math.max(12, cell);
    var info = R.setup($('board'), cell, dpr);
    lay = { cell: info.cell, w: info.w, h: info.h };
    // на невысоких экранах поле узкое — панели над и под ним держим шире, иначе счёт не помещается
    var rem = parseFloat(document.documentElement.style.fontSize) || 16;
    $('game').style.setProperty('--bw', Math.max(info.w, Math.min(root.innerWidth - 14, rem * 23.5)) + 'px');
    var pops = $('pops');
    pops.style.left = ((wrap.clientWidth - info.w) / 2) + 'px'; pops.style.top = ((wrap.clientHeight - info.h) / 2) + 'px';
    pops.style.width = info.w + 'px'; pops.style.height = info.h + 'px';
    I.setCell(info.cell);
    drawMinis();
  }

  // ---------- мини-окна ----------
  function drawMinis() {
    if (!st) return;
    var pc = $('pocketCv'), nc = $('nextCv'), rem = parseFloat(getComputedStyle(document.documentElement).fontSize);
    R.drawMini(pc, st.pocket, rem * 3.6, rem * 2.9, dpr, st.pocketUsed);
    var w = Math.round(rem * 8), h = Math.round(rem * 2.9);
    if (nc.width !== Math.round(w * dpr) || nc.height !== Math.round(h * dpr)) { nc.width = Math.round(w * dpr); nc.height = Math.round(h * dpr); nc.style.width = w + 'px'; nc.style.height = h + 'px'; }
    var x = nc.getContext('2d'); x.clearRect(0, 0, nc.width, nc.height);
    if (!hud.tmp) hud.tmp = document.createElement('canvas');
    var seg = [0.44, 0.3, 0.26], off = 0, i;
    for (i = 0; i < 3; i++) {
      var sw = w * seg[i];
      R.drawMini(hud.tmp, st.queue[i], sw, h, dpr, false);
      x.globalAlpha = i === 0 ? 1 : i === 1 ? 0.8 : 0.55;
      var sc = i === 0 ? 1 : 0.86;
      x.drawImage(hud.tmp, off * dpr + hud.tmp.width * (1 - sc) / 2, hud.tmp.height * (1 - sc) / 2, hud.tmp.width * sc, hud.tmp.height * sc);
      off += sw;
    }
    x.globalAlpha = 1;
  }

  // ---------- HUD ----------
  function updateHud(force) {
    if (!st) return;
    var sc, a, b, fill, e = st.energy, ready, armed;
    if (st.mode === 'sprint') {
      sc = fmtTime(st.time); a = 'РЯДЫ ' + Math.min(st.rows, C.SPRINT_ROWS) + '/' + C.SPRINT_ROWS; b = fmt(st.score) + ' ' + plural(st.score, 'очко', 'очка', 'очков');
      fill = Math.min(1, st.rows / C.SPRINT_ROWS);
    } else if (st.mode === 'zen') {
      sc = fmt(st.score); a = 'БЕЗ СПЕШКИ'; b = st.rows + ' ' + plural(st.rows, 'ряд', 'ряда', 'рядов'); fill = -2;
    } else {
      sc = fmt(st.score); a = 'УРОВЕНЬ ' + st.level; b = st.rows + ' ' + plural(st.rows, 'ряд', 'ряда', 'рядов');
      fill = (st.rows % C.ROWS_PER_LEVEL) / C.ROWS_PER_LEVEL;
    }
    if (force || sc !== hud.score) {
      var el = $('score'); el.textContent = sc; el.classList.toggle('long', sc.length > 7);
      if (!force && st.mode !== 'sprint' && hud.scoreN !== undefined && st.score - hud.scoreN >= 100) { el.classList.remove('bump'); void el.offsetWidth; el.classList.add('bump'); }
      hud.score = sc; hud.scoreN = st.score;
    }
    if (force || a !== hud.a) { $('subA').textContent = a; hud.a = a; }
    if (force || b !== hud.b) { $('subB').textContent = b; hud.b = b; }
    if (force || fill !== hud.fill) { $('lvlBar').style.visibility = fill === -2 ? 'hidden' : 'visible'; $('lvlFill').style.width = (Math.max(0, fill) * 100) + '%'; hud.fill = fill; }
    armed = !!(st.act && st.act.t === 'M');
    ready = e >= C.ENERGY_MAX && !armed;
    if (force || e !== hud.energy || armed !== hud.armed) {
      $('energyFill').style.width = (armed ? 0 : e / C.ENERGY_MAX * 100) + '%';
      $('energyLbl').textContent = armed ? 'МЕТЕОР ЛЕТИТ' : ready ? 'МЕТЕОР ГОТОВ' : 'ЗАРЯД';
      $('energy').classList.toggle('full', ready);
      hud.energy = e;
    }
    if (force || ready !== hud.ready) { $('meteorBtn').classList.toggle('ready', ready); hud.ready = ready; }
    if (force || armed !== hud.armed) { $('meteorBtn').classList.toggle('armed', armed); hud.armed = armed; }
    if (force || st.pocketUsed !== hud.used) { $('pocketBtn').classList.toggle('used', !!st.pocketUsed); hud.used = st.pocketUsed; }
  }

  // ---------- всплывающие надписи ----------
  function pop(text, cx, cy, cls) {
    var d = document.createElement('div');
    d.className = 'pop' + (cls ? ' ' + cls : '');
    d.textContent = text;
    d.style.left = clamp((cx + 0.5) * lay.cell, lay.cell * 1.6, lay.w - lay.cell * 1.6) + 'px';
    d.style.top = clamp((cy + 0.5) * lay.cell, lay.cell, lay.h - lay.cell * 0.5) + 'px';
    $('pops').appendChild(d);
    setTimeout(function () { if (d.parentNode) d.parentNode.removeChild(d); }, 1000);
  }
  function banner(title, sub, cool) {
    bannerQ.push({ t: title, s: sub, c: cool });
    if (bannerQ.length > 3) bannerQ.shift();
    if (!bannerBusy) nextBanner();
  }
  function nextBanner() {
    var b = bannerQ.shift(), el = $('banner');
    if (!b) { bannerBusy = false; return; }
    bannerBusy = true;
    el.className = b.c ? 'cool' : '';
    el.innerHTML = '';
    var sp = document.createElement('span'); sp.textContent = b.t; el.appendChild(sp);
    if (b.s) { var sm = document.createElement('small'); sm.textContent = b.s; el.appendChild(sm); }
    void el.offsetWidth;
    el.classList.add('show');
    setTimeout(nextBanner, bannerQ.length ? 760 : 1250);
  }
  function clearPops() { $('pops').innerHTML = ''; bannerQ.length = 0; $('banner').className = ''; $('banner').innerHTML = ''; }

  // ---------- события ядра ----------
  function handleEvents(now) {
    var ev = st.ev, i, j, e, c, HID = C.HID;
    if (!ev.length) return;
    st.ev = [];
    for (i = 0; i < ev.length; i++) {
      e = ev[i];
      switch (e.t) {
        case 'spawn': R.invalidate(); drawMinis(); break;
        case 'move': A.play('move'); break;
        case 'rotate': A.play('rotate'); break;
        case 'soft': if (now - softSndT > 55) { A.play('soft'); softSndT = now; } break;
        case 'hold': A.play('hold'); vib(10); drawMinis(); break;
        case 'hard':
          if (e.tp !== 'M') { R.trail(e.x, e.y0, e.y1, e.cells, e.c); A.play('hard'); vib(16); R.kick(5 + Math.min(6, (e.y1 - e.y0) * 0.4)); }
          break;
        case 'lock':
          R.invalidate(); R.flash(e.cells);
          if (e.hard) { for (j = 0; j < e.cells.length; j++) R.burst(e.cells[j].x, e.cells[j].y - HID + 0.4, e.cells[j].c, 2, 0.6); }
          else { A.play('lock'); vib(8); R.kick(2); }
          break;
        case 'clear':
          R.invalidate();
          for (j = 0; j < e.rows.length; j++) R.beam(e.rows[j]);
          for (j = 0; j < e.cells.length; j++) { c = e.cells[j]; R.burst(c.x, c.y - HID, c.c, e.n >= 3 ? 7 : 5, 1 + e.chain * 0.15); if (c.g) R.sparkle(c.x, c.y - HID, 14); }
          A.play('clear', e.n, e.chain);
          if (e.crystals) A.play('crystal');
          vib(18 + e.n * 10 + e.chain * 6);
          R.shake(1.5 + e.n * 1.3 + e.chain * 1.2);
          var mid = 0; for (j = 0; j < e.rows.length; j++) mid += e.rows[j]; mid = mid / e.rows.length - HID;
          pop('+' + fmt(e.pts), C.W / 2 - 0.5, mid, e.chain > 1 || e.n >= 3 ? 'gold' : '');
          if (e.chain > 1) banner('ЛАВИНА ×' + e.chain, 'очки умножены');
          else if (e.n >= 3) banner(e.n === 3 ? 'ТРИ РЯДА' : e.n === 4 ? 'ЧЕТЫРЕ РЯДА' : e.n + ' РЯДОВ', 'разом');
          if (e.crystals) pop('кристалл +' + (e.crystals * 25) + ' заряда', C.W / 2 - 0.5, mid - 1.5, 'small');
          break;
        case 'land': R.invalidate(); A.play('land'); R.kick(4); vib(10); break;
        case 'level':
          banner('УРОВЕНЬ ' + e.level, 'камни падают быстрее', true); A.play('level'); A.setLevel(e.level); tintBg(e.level);
          break;
        case 'streak': if (e.n >= 2) { pop('серия ×' + e.n + '  +' + fmt(e.pts), C.W / 2 - 0.5, C.VIS - 2.2, 'small'); A.play('streak', e.n); } break;
        case 'perfect': banner('ЧИСТОЕ ПОЛЕ', '+' + fmt(e.pts)); A.play('perfect'); vib(60); break;
        case 'energyFull': A.play('energy'); vib(30); break;
        case 'meteorOn': A.play('meteorOn'); vib(24); drawMinis(); break;
        case 'blast':
          R.invalidate(); A.play('blast'); vib(110);
          R.ring(e.x, e.y + 1 - HID, '255,176,46', true); R.ring(e.x, e.y + 1 - HID, '255,255,255', false);
          for (j = 0; j < e.cells.length; j++) R.burst(e.cells[j].x, e.cells[j].y - HID, e.cells[j].c, 7, 1.7);
          for (j = 0; j < 4; j++) R.burst(e.x, e.y + 1 - HID, 10, 12, 2.4);
          R.shake(11); R.kick(12);
          if (e.cells.length) pop('+' + fmt(e.cells.length * 10 * st.level), e.x, e.y - HID, 'gold');
          break;
        case 'wipe': A.play('wipe'); banner('ПОЛЕ ОЧИЩЕНО', 'играем дальше', true); R.invalidate(); break;
        case 'over': onOver(e.won); break;
      }
    }
  }

  function tintBg(level) {
    // с уровнем фон медленно меняет оттенок
    var h = ((level - 1) * 26) % 360;
    $('bg').style.filter = h ? 'hue-rotate(' + h + 'deg)' : '';
  }

  // ---------- ход игры ----------
  function startGame(mode, cont) {
    token++;
    A.resume();
    st = null;
    if (cont && data.save) st = C.deserialize(data.save);
    if (!st) st = C.newGame(mode);
    if (typeof st.rec0 !== 'number') st.rec0 = data.best[st.mode] || 0;   // рекорд на момент начала партии
    if (!cont) { data.save = null; }
    if (!data.seen) { data.seen = true; }
    persist();
    screen = 'game'; paused = false; overShown = false; softKey = false;
    hide('menu'); hide('over'); hide('pause'); hide('settings'); hide('help');
    show('game');
    document.body.classList.add('ingame');
    $('pad').classList.toggle('hidden', !data.set.pad);
    $('bgfx').style.display = 'none';
    $('modeLbl').textContent = MODE_NAME[st.mode];
    clearPops(); R.resetFx();
    hud.score = -1; hud.scoreN = undefined;
    layout();
    tintBg(st.level);
    A.setLevel(st.mode === 'marathon' ? st.level : st.mode === 'sprint' ? 5 : 1);
    A.musicRestart();
    updateHud(true);
    countdown();
  }

  function countdown() {
    var my = ++token, n = 3, el = $('count');
    counting = true;
    A.musicStop();
    (function tick() {
      if (my !== token) return;
      if (n === 0) { counting = false; el.className = ''; el.textContent = ''; last = 0; A.musicStart(); return; }
      el.textContent = n; el.className = ''; void el.offsetWidth; el.className = 'tick';
      A.play('count', n === 1);
      n--;
      setTimeout(tick, 520);
    })();
  }

  function saveGame() {
    if (st && !st.over) { data.save = C.serialize(st); bumpBest(); persist(); }
  }
  function bumpBest() {
    if (!st) return false;
    if (st.mode === 'sprint') {
      if (st.won && (!data.best.sprint || st.time < data.best.sprint)) { data.best.sprint = Math.round(st.time); return true; }
      return false;
    }
    if (st.score > data.best[st.mode]) { data.best[st.mode] = st.score; return true; }
    return false;
  }

  function pause() {
    if (screen !== 'game' || !st || st.over) return;
    if (paused && !counting) return;
    token++; counting = false; $('count').className = ''; $('count').textContent = '';
    paused = true; softKey = false; C.setSoft(st, false);
    A.musicStop();
    saveGame();
    hide('settings'); hide('help');
    show('pause');
  }
  function resume() {
    if (!paused) return;
    hide('pause');
    paused = false;
    A.resume();
    countdown();
  }
  function toMenu() {
    token++;
    counting = false; paused = false;
    A.musicStop(true);
    if (st && !st.over) saveGame(); else { data.save = null; persist(); }
    screen = 'menu';
    document.body.classList.remove('ingame');
    hide('game'); hide('pause'); hide('over'); hide('settings'); hide('help');
    $('bg').style.filter = '';
    $('bgfx').style.display = '';
    refreshMenu();
    show('menu');
  }

  function onOver(won) {
    var my = token;
    A.musicStop(true);
    softKey = false;
    if (won) { A.play('win'); vib(60); } else { A.play('over'); vib(160); R.shake(8); }
    var prevBest = st.rec0 || 0, isRec;
    bumpBest();
    isRec = st.mode === 'sprint' ? (won && (!prevBest || st.time < prevBest)) : st.score > prevBest;
    data.save = null; persist();
    // волна частиц по завалу
    if (!won) {
      for (var y = C.HID; y < C.H; y++) (function (yy) {
        setTimeout(function () {
          if (my !== token || !st) return;
          for (var x = 0; x < C.W; x++) { var g = st.grid[yy * C.W + x]; if (g) R.burst(x, yy - C.HID, g.c, 2, 0.8); }
        }, (yy - C.HID) * 34);
      })(y);
    }
    setTimeout(function () { if (my === token) showOver(won, isRec, prevBest); }, won ? 650 : 1050);
  }

  function showOver(won, isRec, prevBest) {
    overShown = true;
    var sub = '', title, big;
    if (st.mode === 'sprint') {
      title = won ? 'Финиш!' : 'Поле переполнено';
      big = won ? fmtTime(st.time) : st.rows + '/' + C.SPRINT_ROWS;
      if (won) sub = isRec ? (prevBest ? 'прошлое лучшее время ' + fmtTime(prevBest) : 'первое время в зачёт') : 'лучшее время ' + fmtTime(data.best.sprint);
      else sub = 'до финиша не хватило ' + (C.SPRINT_ROWS - st.rows) + ' ' + plural(C.SPRINT_ROWS - st.rows, 'ряда', 'рядов', 'рядов');
    } else {
      title = 'Игра окончена'; big = fmt(st.score);
      sub = isRec ? (prevBest ? 'прошлый рекорд ' + fmt(prevBest) : 'первый результат в зачёт') : 'рекорд ' + fmt(data.best[st.mode]);
    }
    $('overTitle').textContent = title;
    $('overScore').textContent = big;
    $('overSub').textContent = sub;
    $('recBadge').classList.toggle('hidden', !isRec);
    var rows = [[st.rows, 'ряды'], [st.mode === 'marathon' ? st.level : fmt(st.score), st.mode === 'marathon' ? 'уровень' : 'очки'], ['×' + Math.max(1, st.maxChain), 'лавина'],
                [st.stones, 'камни'], [st.crystals, 'кристаллы'], [fmtTime(st.time).replace(/\.\d$/, ''), 'время']];
    var h = '';
    for (var i = 0; i < rows.length; i++) h += '<div><b>' + rows[i][0] + '</b><span>' + rows[i][1] + '</span></div>';
    $('overStats').innerHTML = h;
    show('over');
    if (isRec) { A.play('perfect'); }
  }

  // ---------- меню ----------
  function refreshMenu() {
    var b = data.best;
    $('recMarathon').innerHTML = b.marathon ? '<em>РЕКОРД</em>' + fmt(b.marathon) : '';
    $('recSprint').innerHTML = b.sprint ? '<em>ЛУЧШЕЕ</em>' + fmtTime(b.sprint) : '';
    $('recZen').innerHTML = b.zen ? '<em>РЕКОРД</em>' + fmt(b.zen) : '';
    var sv = data.save ? C.deserialize(data.save) : null;
    if (sv && !sv.over) {
      $('contInfo').textContent = MODE_NAME[sv.mode].charAt(0) + MODE_NAME[sv.mode].slice(1).toLowerCase() + ' · ' +
        (sv.mode === 'sprint' ? sv.rows + '/' + C.SPRINT_ROWS + ' рядов' : fmt(sv.score) + ' ' + plural(sv.score, 'очко', 'очка', 'очков'));
      show('contBtn');
    } else { hide('contBtn'); if (data.save) { data.save = null; persist(); } }
  }

  // фон меню: медленно падающие камни
  var bgf = { stones: [], cache: {}, cv: null, x: null, w: 0, h: 0, r: 1 };
  function bgSprite(c, m) { var k = c + '_' + m; if (!bgf.cache[k]) bgf.cache[k] = R.makeCell(c, m, 56); return bgf.cache[k]; }
  function bgInit() {
    bgf.cv = $('bgfx'); bgf.r = Math.min(1.5, root.devicePixelRatio || 1);
    bgf.w = root.innerWidth; bgf.h = root.innerHeight;
    bgf.cv.width = Math.round(bgf.w * bgf.r); bgf.cv.height = Math.round(bgf.h * bgf.r);
    bgf.x = bgf.cv.getContext('2d');
    var types = ['T4', 'L4', 'J4', 'S4', 'Z4', 'I3', 'V3', 'O4', 'P5', 'U5', 'I4', 'D2'], i;
    bgf.stones = [];
    for (i = 0; i < 13; i++) {
      var z = 0.35 + (i / 13) * 0.75;
      bgf.stones.push({ t: types[i % types.length], x: (i * 0.618 % 1) * bgf.w, y: Math.random() * bgf.h, z: z, a: Math.random() * 6.28, va: (Math.random() - 0.5) * 0.0003, vy: 0.012 + z * 0.02 });
    }
  }
  function bgDraw(dt) {
    var x = bgf.x, i, j, s, cells, masks, size, col, n;
    if (!x) return;
    x.setTransform(1, 0, 0, 1, 0, 0); x.clearRect(0, 0, bgf.cv.width, bgf.cv.height);
    for (i = 0; i < bgf.stones.length; i++) {
      s = bgf.stones[i];
      s.y += s.vy * dt; s.a += s.va * dt;
      size = Math.min(bgf.w, bgf.h * 0.6) * 0.075 * s.z;
      if (s.y - size * 3 > bgf.h) { s.y = -size * 3; s.x = Math.random() * bgf.w; }
      cells = C.cellsOf(s.t, 0); masks = R.pieceMasks(cells); col = C.SHAPES[s.t].c; n = C.SHAPES[s.t].n;
      x.setTransform(bgf.r, 0, 0, bgf.r, s.x * bgf.r, s.y * bgf.r);
      x.rotate(s.a);
      x.globalAlpha = 0.1 + s.z * 0.26;
      for (j = 0; j < cells.length; j++) x.drawImage(bgSprite(col, masks[j]), (cells[j][0] - n / 2) * size, (cells[j][1] - n / 2) * size, size + 0.5, size + 0.5);
    }
    x.globalAlpha = 1;
  }

  function drawEmblem() {
    var cv = $('emblem'), rem = parseFloat(getComputedStyle(document.documentElement).fontSize), r = Math.min(3, root.devicePixelRatio || 1);
    var w = Math.round(cv.clientWidth * r) || Math.round(rem * 9.6 * r), h = Math.round(cv.clientHeight * r) || Math.round(rem * 6.4 * r);
    cv.width = w; cv.height = h;
    var x = cv.getContext('2d'), s = Math.floor(Math.min(w / 6.2, h / 4.1));
    var stones = [ // [цвет, клетки]
      [6, [[1, 0], [2, 0], [1, 1], [2, 1]]],
      [4, [[0, 1], [0, 2], [1, 2]]],
      [1, [[3, 0], [3, 1], [4, 1]]],
      [7, [[2, 2], [3, 2], [4, 2]]]
    ];
    var ox = Math.round((w - 5 * s) / 2), oy = Math.round((h - 3 * s) / 2), i, j, c, m;
    x.globalCompositeOperation = 'lighter'; x.globalAlpha = 0.6;
    for (i = 0; i < stones.length; i++) { var gl = R.makeGlow(stones[i][0], s); for (j = 0; j < stones[i][1].length; j++) { c = stones[i][1][j]; x.drawImage(gl, ox + c[0] * s - s / 2, oy + c[1] * s - s / 2); } }
    x.globalCompositeOperation = 'source-over'; x.globalAlpha = 1;
    for (i = 0; i < stones.length; i++) {
      m = R.pieceMasks(stones[i][1]);
      for (j = 0; j < stones[i][1].length; j++) { c = stones[i][1][j]; x.drawImage(R.makeCell(stones[i][0], m[j], s), ox + c[0] * s, oy + c[1] * s); }
    }
    var star = document.createElement('canvas'); star.width = star.height = s;
    x.globalCompositeOperation = 'lighter';
    drawStarOn(x, ox + 3 * s + s / 2, oy + 2 * s + s / 2, s * 1.5);
    drawStarOn(x, ox + 1 * s + s / 2, oy + 0 * s + s / 2, s * 0.9);
    x.globalCompositeOperation = 'source-over';
  }
  function drawStarOn(x, cx, cy, size) {
    var h = size / 2, gr = x.createRadialGradient(cx, cy, 0, cx, cy, h * 0.9);
    gr.addColorStop(0, 'rgba(255,255,255,.95)'); gr.addColorStop(0.25, 'rgba(255,255,255,.3)'); gr.addColorStop(1, 'rgba(255,255,255,0)');
    x.fillStyle = gr; x.fillRect(cx - h, cy - h, size, size);
    x.fillStyle = '#fff'; x.beginPath();
    var a = h * 0.86, k = h * 0.13;
    x.moveTo(cx, cy - a); x.quadraticCurveTo(cx + k, cy - k, cx + a, cy); x.quadraticCurveTo(cx + k, cy + k, cx, cy + a);
    x.quadraticCurveTo(cx - k, cy + k, cx - a, cy); x.quadraticCurveTo(cx - k, cy - k, cx, cy - a); x.fill();
  }
  function drawHelp() {
    var a = $('helpCv1'), b = $('helpCv2'), x, s = 22, i, cols = [5, 5, 3, 1];
    x = a.getContext('2d'); x.clearRect(0, 0, 96, 64);
    for (i = 0; i < 4; i++) x.drawImage(R.makeCell(cols[i], i === 0 ? 2 : i === 1 ? 8 : 0, s), 4 + i * s, 30);
    x.drawImage(R.makeCell(7, 0, s), 4 + s, 6); x.drawImage(R.makeCell(6, 0, s), 4 + 3 * s, 8);
    x.globalCompositeOperation = 'lighter';
    var g = x.createLinearGradient(0, 26, 0, 56); g.addColorStop(0, 'rgba(255,255,255,0)'); g.addColorStop(0.5, 'rgba(255,255,255,.8)'); g.addColorStop(1, 'rgba(255,255,255,0)');
    x.fillStyle = g; x.fillRect(0, 26, 96, 30);
    x = b.getContext('2d'); x.clearRect(0, 0, 96, 64);
    x.drawImage(R.makeCell(4, 2, 26), 6, 20); x.drawImage(R.makeCell(4, 8, 26), 32, 20);
    x.globalCompositeOperation = 'lighter';
    drawStarOn(x, 45, 33, 34);
    var mg = x.createRadialGradient(78, 30, 0, 78, 30, 17);
    mg.addColorStop(0, '#fff'); mg.addColorStop(0.3, 'rgba(255,176,46,.95)'); mg.addColorStop(0.6, 'rgba(255,77,26,.5)'); mg.addColorStop(1, 'rgba(255,40,0,0)');
    x.fillStyle = mg; x.fillRect(58, 10, 40, 40);
  }

  // ---------- настройки ----------
  function bindSettings() {
    var map = { optSfx: 'sfx', optMusic: 'music', optVibro: 'vibro', optGhost: 'ghost', optPad: 'pad' };
    Object.keys(map).forEach(function (id) {
      var el = $(id), key = map[id];
      el.checked = data.set[key];
      el.addEventListener('change', function () {
        data.set[key] = el.checked; persist();
        A.resume();
        if (key === 'sfx') { A.setSfx(el.checked); A.play('ui'); }
        if (key === 'music') A.setMusic(el.checked);
        if (key === 'vibro' && el.checked) vib(20);
        if (key === 'pad' && screen === 'game') { $('pad').classList.toggle('hidden', !el.checked); layout(); }
      });
    });
  }
  function openSettings(from) { setFrom = from; if (from === 'pause') hide('pause'); show('settings'); }
  function closeSettings() { hide('settings'); if (setFrom === 'pause' && paused) show('pause'); setFrom = null; }

  // Нажатие ловим по отпусканию пальца, а не по click: сразу после быстрого свайпа
  // движок может «проглотить» click, и кнопка паузы или метеора не сработала бы.
  var pressAt = 0;
  function press(el, fn) {
    var d = null;
    el.addEventListener('pointerdown', function (e) { d = { id: e.pointerId, x: e.clientX, y: e.clientY }; });
    el.addEventListener('pointercancel', function () { d = null; });
    el.addEventListener('pointerup', function (e) {
      var q = d; d = null;
      if (!q || q.id !== e.pointerId) return;
      if (Math.abs(e.clientX - q.x) > 28 || Math.abs(e.clientY - q.y) > 28) return;
      pressAt = Date.now(); fn(e);
    });
    // click после уже обработанного касания не нужен: иначе он попал бы в то, что появилось под пальцем
    el.addEventListener('touchend', function (e) { if (Date.now() - pressAt < 120 && e.cancelable) e.preventDefault(); }, { passive: false });
    el.addEventListener('click', function (e) { fn(e); });   // клавиатура и случаи, когда касание не распознано
  }
  // запасная страховка: click, пришедший следом за обработанным касанием, никуда не пускаем
  document.addEventListener('click', function (e) {
    if (Date.now() - pressAt < 350) { e.preventDefault(); e.stopPropagation(); }
  }, true);
  function tap(id, fn) {
    press($(id), function (e) { A.resume(); A.play('ui'); fn(e); });
  }

  function chooseMode(mode) {
    if (!data.seen) { pendingMode = mode; show('help'); return; }
    startGame(mode, false);
  }

  // ---------- кнопка «назад» и жизненный цикл ----------
  function onBack() {
    if (visible('help')) { closeHelp(); return true; }
    if (visible('settings')) { closeSettings(); return true; }
    if (screen === 'game') {
      if (overShown) { toMenu(); return true; }
      if (paused && !counting) { toMenu(); return true; }
      pause(); return true;
    }
    return false; // в меню — выход из приложения
  }
  function closeHelp() {
    hide('help');
    if (!data.seen) { data.seen = true; persist(); }
    if (pendingMode) { var m = pendingMode; pendingMode = null; startGame(m, false); }
  }
  function appPause() { if (screen === 'game' && st && !st.over) pause(); A.suspend(); }
  function appResume() { if (screen === 'menu' || !paused) A.resume(); last = 0; }

  // ---------- кадр ----------
  function frame(now) {
    root.requestAnimationFrame(frame);
    var raw = last ? now - last : 16, dt = Math.min(50, raw); last = now;
    if (screen === 'menu') { bgDraw(dt); return; }
    if (!st) return;
    if (playing()) {
      // Медленные кадры (в среднем реже ~37 в секунду за две сотни кадров) — рисуем поле чуть менее чётко, зато плавно.
      if (raw < 250) { perf.sum += raw; perf.n++; }
      if (perf.n >= 150) {
        if (perf.sum / perf.n > 27 && dprCap > 1.5 && dpr > 1.5) { dprCap = Math.max(1.5, dpr - 0.75); layout(); R.invalidate(); frame.clean = false; }
        perf.sum = 0; perf.n = 0;
      }
      C.update(st, dt);
      handleEvents(now);
      updateHud(false);
    } else if (st.ev.length) { handleEvents(now); updateHud(false); }
    if (paused && !counting && !R.busy() && frame.clean) return;
    R.draw(st, dt, { ghost: data.set.ghost, danger: !st.over && C.stackTop(st) >= C.VIS - 2 });
    frame.clean = paused && !counting && !R.busy();
  }

  // ---------- запуск ----------
  // Понимает ли движок gap во флексе (в WebView до версии 84 — нет)
  function flexGapOk() {
    try {
      var f = document.createElement('div'), ok;
      f.style.cssText = 'display:flex;flex-direction:column;row-gap:1px;position:absolute;visibility:hidden';
      f.appendChild(document.createElement('div')); f.appendChild(document.createElement('div'));
      document.body.appendChild(f); ok = f.scrollHeight === 1; document.body.removeChild(f);
      return ok;
    } catch (e) { return true; }
  }

  function boot() {
    if (!flexGapOk()) document.documentElement.classList.add('no-gap');
    fitRoot();
    dpr = clamp(root.devicePixelRatio || 1, 1, dprCap);
    R.setup($('board'), 30, dpr);     // черновая сборка спрайтов для эмблемы и справки
    A.setSfx(data.set.sfx); A.setMusic(data.set.music);
    $('verLbl').textContent = 'Кварц ' + VERSION;
    bindSettings();
    drawEmblem(); drawHelp(); bgInit(); refreshMenu();

    var modes = document.querySelectorAll('.mode[data-mode]'), i;
    for (i = 0; i < modes.length; i++) (function (b) { press(b, function () { A.resume(); A.play('ui'); chooseMode(b.getAttribute('data-mode')); }); })(modes[i]);
    tap('contBtn', function () { startGame(null, true); });
    tap('helpBtn', function () { pendingMode = null; show('help'); });
    tap('helpClose', closeHelp);
    tap('setBtn', function () { openSettings('menu'); });
    tap('setClose', closeSettings);
    tap('pauseBtn', pause);
    tap('resumeBtn', resume);
    tap('restartBtn', function () { var m = st.mode; startGame(m, false); });
    tap('pauseSetBtn', function () { openSettings('pause'); });
    tap('quitBtn', toMenu);
    tap('againBtn', function () { startGame(st.mode, false); });
    tap('overMenuBtn', toMenu);
    press($('pocketBtn'), function () { if (playing()) C.hold(st); });
    press($('meteorBtn'), function () {
      if (!playing()) return;
      if (!C.useMeteor(st)) { var en = $('energy'); en.style.transform = 'translateX(-.25rem)'; setTimeout(function () { en.style.transform = 'translateX(.25rem)'; }, 60); setTimeout(function () { en.style.transform = ''; }, 120); }
    });

    I.attach($('game'), {
      move: function (d) { if (playing()) C.move(st, d); },
      soft: function () { if (playing()) C.stepDown(st, true); },
      hard: function () { if (playing()) C.hardDrop(st); },
      hold: function () { if (playing()) C.hold(st); },
      tap: function (x) { if (playing()) C.rotate(st, x < root.innerWidth / 2 ? -1 : 1); }
    });
    var pad = $('pad').querySelectorAll('button');
    for (i = 0; i < pad.length; i++) (function (b) {
      var k = b.getAttribute('data-k');
      if (k === 'left' || k === 'right') I.repeatButton(b, function () { if (playing()) C.move(st, k === 'left' ? -1 : 1); }, 170, 48);
      else if (k === 'down') I.repeatButton(b, function (first) { if (first && playing()) C.setSoft(st, true); }, 0, 0, function () { if (st) C.setSoft(st, false); });
      else if (k === 'rot') I.repeatButton(b, function (first) { if (first && playing()) C.rotate(st, 1); }, 0, 0);
      else I.repeatButton(b, function (first) { if (first && playing()) C.hardDrop(st); }, 0, 0);
    })(pad[i]);

    root.addEventListener('keydown', function (e) {
      var k = e.key;
      if (k === 'Escape' || k === 'p' || k === 'з') { if (screen === 'game') { if (paused && !counting) resume(); else pause(); } return; }
      if (!playing()) return;
      if (k === 'ArrowLeft') C.move(st, -1); else if (k === 'ArrowRight') C.move(st, 1);
      else if (k === 'ArrowUp' || k === 'x') C.rotate(st, 1); else if (k === 'z') C.rotate(st, -1);
      else if (k === 'ArrowDown') { if (!softKey) { softKey = true; C.setSoft(st, true); } }
      else if (k === ' ') C.hardDrop(st); else if (k === 'c' || k === 'Shift') C.hold(st); else if (k === 'm') C.useMeteor(st);
      else return;
      e.preventDefault();
    });
    root.addEventListener('keyup', function (e) { if (e.key === 'ArrowDown') { softKey = false; if (st) C.setSoft(st, false); } });
    root.addEventListener('resize', function () { layout(); if (screen === 'menu') { drawEmblem(); bgInit(); } else { R.invalidate(); frame.clean = false; } });
    document.addEventListener('visibilitychange', function () { if (document.hidden) appPause(); else appResume(); });
    root.addEventListener('pagehide', function () { if (screen === 'game') saveGame(); });

    root.requestAnimationFrame(frame);
  }

  // мост для Android-оболочки
  root.KV = {
    onBack: onBack, onPause: appPause, onResume: appResume,
    setInsets: function (t, b) {
      document.documentElement.style.setProperty('--safe-t', Math.max(0, t) + 'px');
      document.documentElement.style.setProperty('--safe-b', Math.max(0, b) + 'px');
      layout(); frame.clean = false;
    },
    // для автотестов
    _dbg: { get st() { return st; }, set st(v) { st = v; R.invalidate(); updateHud(true); drawMinis(); }, start: startGame, pause: pause, resume: resume, menu: toMenu, data: data,
            get counting() { return counting; }, get dpr() { return dpr; }, get paused() { return paused; }, skipCount: function () { token++; counting = false; $('count').className = ''; $('count').textContent = ''; last = 0; }, hud: updateHud }
  };

  function ready() {
    var done = false;
    function go() { if (done) return; done = true; boot(); }
    if (document.fonts && document.fonts.ready && document.fonts.load) {
      Promise.all([document.fonts.load('800 20px Unbounded', 'КВАРЦ'), document.fonts.load('600 14px Onest', 'Марафон')]).then(go, go);
      setTimeout(go, 1500);
    } else go();
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', ready); else ready();
})(typeof self !== 'undefined' ? self : this);
