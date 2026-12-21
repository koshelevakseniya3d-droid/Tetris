/* КВАРЦ — отрисовка поля на canvas: камни-самоцветы, свечение, частицы, эффекты. */
(function (root) {
  'use strict';
  var C = root.KVCore;

  // Палитра самоцветов: светлый / основной / тёмный тон + цвет свечения
  var PAL = [
    { n: 'рубин',     l: '#ff9db0', b: '#ff3d67', d: '#a80f3a', g: '255,61,103' },
    { n: 'янтарь',    l: '#ffd699', b: '#ff9a2e', d: '#b85600', g: '255,154,46' },
    { n: 'цитрин',    l: '#fff6b0', b: '#ffd43b', d: '#bd8f00', g: '255,212,59' },
    { n: 'изумруд',   l: '#9dffd6', b: '#1fdc8f', d: '#078453', g: '31,220,143' },
    { n: 'бирюза',    l: '#a8f4ff', b: '#22cfee', d: '#087c9b', g: '34,207,238' },
    { n: 'сапфир',    l: '#a9c1ff', b: '#4a78ff', d: '#1a37b5', g: '74,120,255' },
    { n: 'аметист',   l: '#dcc2ff', b: '#9c63ff', d: '#5223b8', g: '156,99,255' },
    { n: 'родонит',   l: '#ffbdee', b: '#ff6fd0', d: '#ad2385', g: '255,111,208' },
    { n: 'хризолит',  l: '#e8ffa6', b: '#a8ec2f', d: '#568f00', g: '168,236,47' },
    { n: 'лунный',    l: '#ffffff', b: '#cfdcff', d: '#7385c2', g: '190,210,255' },
    { n: 'метеор',    l: '#fff7d6', b: '#ffb02e', d: '#ff4d1a', g: '255,150,40' }
  ];

  var cv, ctx, dpr = 1, S = 0, pad = 0, bw = 0, bh = 0;
  var sprites = [], glows = [], ghosts = [], starSpr = null, meteorSpr = null, whiteSpr = [];
  var bgCache = null, stackCache = null, stackValid = false;
  var fx = { parts: [], rings: [], beams: [], trails: [], flashes: [], shake: 0, shx: 0, shy: 0, kick: 0, kv: 0 };
  var vis = { x: 0, y: 0, key: '', has: false };
  var clock = 0;
  var MAXP = 520;

  function mk(w, h) { var c = document.createElement('canvas'); c.width = Math.max(1, Math.ceil(w)); c.height = Math.max(1, Math.ceil(h)); return c; }

  function rr(c, x0, y0, x1, y1, a, b, d, e) {
    c.beginPath();
    c.moveTo(x0 + a, y0);
    c.lineTo(x1 - b, y0); if (b) c.arcTo(x1, y0, x1, y0 + b, b);
    c.lineTo(x1, y1 - d); if (d) c.arcTo(x1, y1, x1 - d, y1, d);
    c.lineTo(x0 + e, y1); if (e) c.arcTo(x0, y1, x0, y1 - e, e);
    c.lineTo(x0, y0 + a); if (a) c.arcTo(x0, y0, x0 + a, y0, a);
    c.closePath();
  }

  // Маска соседей того же камня: 1 — сверху, 2 — справа, 4 — снизу, 8 — слева
  function shapePath(c, s, m) {
    var g = Math.max(1, Math.round(s * 0.045)), R = s * 0.27;
    var x0 = (m & 8) ? 0 : g, y0 = (m & 1) ? 0 : g, x1 = s - ((m & 2) ? 0 : g), y1 = s - ((m & 4) ? 0 : g);
    rr(c, x0, y0, x1, y1,
      (!(m & 1) && !(m & 8)) ? R : 0, (!(m & 1) && !(m & 2)) ? R : 0,
      (!(m & 4) && !(m & 2)) ? R : 0, (!(m & 4) && !(m & 8)) ? R : 0);
    return [x0, y0, x1, y1];
  }

  function cellSprite(p, m, s) {
    var c = mk(s, s), x = c.getContext('2d'), gr, b = shapePath(x, s, m);
    x.save(); x.clip();
    gr = x.createLinearGradient(0, 0, s, s);
    gr.addColorStop(0, p.l); gr.addColorStop(0.46, p.b); gr.addColorStop(1, p.d);
    x.fillStyle = gr; x.fillRect(0, 0, s, s);
    // грани по открытым сторонам
    if (!(m & 1)) { gr = x.createLinearGradient(0, b[1], 0, b[1] + s * 0.22); gr.addColorStop(0, 'rgba(255,255,255,.62)'); gr.addColorStop(1, 'rgba(255,255,255,0)'); x.fillStyle = gr; x.fillRect(0, b[1], s, s * 0.22); }
    if (!(m & 8)) { gr = x.createLinearGradient(b[0], 0, b[0] + s * 0.16, 0); gr.addColorStop(0, 'rgba(255,255,255,.34)'); gr.addColorStop(1, 'rgba(255,255,255,0)'); x.fillStyle = gr; x.fillRect(b[0], 0, s * 0.16, s); }
    if (!(m & 4)) { gr = x.createLinearGradient(0, b[3] - s * 0.22, 0, b[3]); gr.addColorStop(0, 'rgba(8,0,40,0)'); gr.addColorStop(1, 'rgba(8,0,40,.42)'); x.fillStyle = gr; x.fillRect(0, b[3] - s * 0.22, s, s * 0.22); }
    if (!(m & 2)) { gr = x.createLinearGradient(b[2] - s * 0.16, 0, b[2], 0); gr.addColorStop(0, 'rgba(8,0,40,0)'); gr.addColorStop(1, 'rgba(8,0,40,.26)'); x.fillStyle = gr; x.fillRect(b[2] - s * 0.16, 0, s * 0.16, s); }
    // швы между клетками одного камня
    x.fillStyle = 'rgba(10,0,50,.16)';
    var lw = Math.max(1, Math.round(s * 0.02));
    if (m & 2) x.fillRect(s - lw, 0, lw, s);
    if (m & 4) x.fillRect(0, s - lw, s, lw);
    x.fillStyle = 'rgba(255,255,255,.10)';
    if (m & 8) x.fillRect(0, 0, lw, s);
    if (m & 1) x.fillRect(0, 0, s, lw);
    x.restore();
    // площадка огранки в центре клетки
    var i = s * 0.27, r = s * 0.11;
    rr(x, i, i, s - i, s - i, r, r, r, r);
    gr = x.createLinearGradient(i, i, s - i, s - i);
    gr.addColorStop(0, 'rgba(255,255,255,.46)'); gr.addColorStop(0.55, 'rgba(255,255,255,.10)'); gr.addColorStop(1, 'rgba(255,255,255,.02)');
    x.fillStyle = gr; x.fill();
    x.lineWidth = Math.max(1, s * 0.022); x.strokeStyle = 'rgba(255,255,255,.26)'; x.stroke();
    // блик
    x.fillStyle = 'rgba(255,255,255,.85)';
    x.beginPath(); x.ellipse(s * 0.36, s * 0.355, s * 0.05, s * 0.032, -0.7, 0, 6.2832); x.fill();
    return c;
  }

  function whiteSprite(m, s) {
    var c = mk(s, s), x = c.getContext('2d');
    shapePath(x, s, m); x.fillStyle = '#fff'; x.fill();
    return c;
  }
  function ghostSprite(p, m, s) {
    // контур идёт только по открытым сторонам: соединённые края пути уведены за пределы спрайта
    var c = mk(s, s), x = c.getContext('2d'), lw = Math.max(2, s * 0.075), e = lw * 3;
    var g = Math.max(1, Math.round(s * 0.045)), R = s * 0.27;
    var x0 = (m & 8) ? -e : g, y0 = (m & 1) ? -e : g, x1 = (m & 2) ? s + e : s - g, y1 = (m & 4) ? s + e : s - g;
    rr(x, x0, y0, x1, y1,
      (!(m & 1) && !(m & 8)) ? R : 0, (!(m & 1) && !(m & 2)) ? R : 0,
      (!(m & 4) && !(m & 2)) ? R : 0, (!(m & 4) && !(m & 8)) ? R : 0);
    x.fillStyle = 'rgba(' + p.g + ',.17)'; x.fill();
    x.save(); x.clip();
    x.lineWidth = lw * 2; x.strokeStyle = 'rgba(' + p.g + ',.95)'; x.stroke();
    x.lineWidth = lw * 0.7; x.strokeStyle = 'rgba(255,255,255,.55)'; x.stroke();
    x.restore();
    return c;
  }
  function glowSprite(p, s) {
    var c = mk(s * 2, s * 2), x = c.getContext('2d'), gr = x.createRadialGradient(s, s, s * 0.2, s, s, s);
    gr.addColorStop(0, 'rgba(' + p.g + ',.55)'); gr.addColorStop(0.5, 'rgba(' + p.g + ',.16)'); gr.addColorStop(1, 'rgba(' + p.g + ',0)');
    x.fillStyle = gr; x.fillRect(0, 0, s * 2, s * 2);
    return c;
  }
  function starSprite(s) {
    var c = mk(s, s), x = c.getContext('2d'), h = s / 2, gr = x.createRadialGradient(h, h, 0, h, h, h * 0.9);
    gr.addColorStop(0, 'rgba(255,255,255,.95)'); gr.addColorStop(0.25, 'rgba(255,255,255,.35)'); gr.addColorStop(1, 'rgba(255,255,255,0)');
    x.fillStyle = gr; x.fillRect(0, 0, s, s);
    x.fillStyle = '#fff';
    x.beginPath();
    var a = h * 0.86, k = h * 0.13;
    x.moveTo(h, h - a); x.quadraticCurveTo(h + k, h - k, h + a, h); x.quadraticCurveTo(h + k, h + k, h, h + a);
    x.quadraticCurveTo(h - k, h + k, h - a, h); x.quadraticCurveTo(h - k, h - k, h, h - a);
    x.fill();
    return c;
  }
  function meteorSprite(s) {
    var c = mk(s * 2, s * 2), x = c.getContext('2d'), gr = x.createRadialGradient(s, s, 0, s, s, s);
    gr.addColorStop(0, 'rgba(255,255,255,1)'); gr.addColorStop(0.16, 'rgba(255,244,200,1)'); gr.addColorStop(0.3, 'rgba(255,176,46,.95)');
    gr.addColorStop(0.5, 'rgba(255,77,26,.5)'); gr.addColorStop(1, 'rgba(255,40,0,0)');
    x.fillStyle = gr; x.fillRect(0, 0, s * 2, s * 2);
    return c;
  }

  function buildBg() {
    var w = bw + pad * 2, h = bh + pad * 2;
    bgCache = mk(w, h);
    var x = bgCache.getContext('2d'), r = S * 0.34, gr, i;
    // мягкое внешнее свечение панели
    x.save();
    x.shadowColor = 'rgba(124,92,255,.30)'; x.shadowBlur = pad * 0.42;
    rr(x, pad, pad, pad + bw, pad + bh, r, r, r, r);
    x.fillStyle = 'rgba(10,12,30,.9)'; x.fill();
    x.restore();
    rr(x, pad, pad, pad + bw, pad + bh, r, r, r, r);
    gr = x.createLinearGradient(0, pad, 0, pad + bh);
    gr.addColorStop(0, 'rgba(24,27,62,.94)'); gr.addColorStop(1, 'rgba(9,10,26,.96)');
    x.fillStyle = gr; x.fill();
    x.save(); x.clip();
    // сетка
    x.fillStyle = 'rgba(255,255,255,.045)';
    var lw = Math.max(1, Math.round(dpr * 0.5));
    for (i = 1; i < C.W; i++) x.fillRect(pad + i * S - lw / 2, pad, lw, bh);
    for (i = 1; i < C.VIS; i++) x.fillRect(pad, pad + i * S - lw / 2, bw, lw);
    // затемнение к краям
    gr = x.createLinearGradient(pad, 0, pad + bw, 0);
    gr.addColorStop(0, 'rgba(0,0,10,.22)'); gr.addColorStop(0.12, 'rgba(0,0,10,0)'); gr.addColorStop(0.88, 'rgba(0,0,10,0)'); gr.addColorStop(1, 'rgba(0,0,10,.22)');
    x.fillStyle = gr; x.fillRect(pad, pad, bw, bh);
    x.restore();
    rr(x, pad, pad, pad + bw, pad + bh, r, r, r, r);
    gr = x.createLinearGradient(0, pad, 0, pad + bh);
    gr.addColorStop(0, 'rgba(190,180,255,.42)'); gr.addColorStop(0.5, 'rgba(255,255,255,.10)'); gr.addColorStop(1, 'rgba(60,200,255,.30)');
    x.strokeStyle = gr; x.lineWidth = Math.max(1, dpr * 1.2); x.stroke();
  }

  var R = {};
  R.PAL = PAL;

  R.setup = function (canvas, cellCss, ratio) {
    cv = canvas; dpr = ratio;
    S = Math.max(8, Math.round(cellCss * dpr));
    pad = Math.round(S * 0.62);
    bw = S * C.W; bh = S * C.VIS;
    cv.width = bw + pad * 2; cv.height = bh + pad * 2;
    cv.style.width = (cv.width / dpr) + 'px'; cv.style.height = (cv.height / dpr) + 'px';
    ctx = cv.getContext('2d');
    sprites = []; glows = []; ghosts = []; whiteSpr = [];
    var p, m;
    for (p = 0; p < PAL.length; p++) {
      sprites[p] = [];
      for (m = 0; m < 16; m++) sprites[p][m] = cellSprite(PAL[p], m, S);
      glows[p] = glowSprite(PAL[p], S);
    }
    for (p = 0; p < PAL.length - 1; p++) { ghosts[p] = []; for (m = 0; m < 16; m++) ghosts[p][m] = ghostSprite(PAL[p], m, S); }
    for (m = 0; m < 16; m++) whiteSpr[m] = whiteSprite(m, S);
    starSpr = starSprite(S);
    meteorSpr = meteorSprite(S);
    buildBg();
    stackCache = mk(cv.width, cv.height);
    stackValid = false;
    return { cell: S / dpr, pad: pad / dpr, w: bw / dpr, h: bh / dpr };
  };
  R.cellPx = function () { return S; };
  R.sprite = function (p, m) { return sprites[p][m || 0]; };
  R.star = function () { return starSpr; };
  R.meteor = function () { return meteorSpr; };
  R.invalidate = function () { stackValid = false; };
  R.resetFx = function () {
    fx.parts.length = 0; fx.rings.length = 0; fx.beams.length = 0; fx.trails.length = 0; fx.flashes.length = 0;
    fx.shake = 0; fx.kick = 0; fx.kv = 0; vis.has = false; stackValid = false;
  };

  // ---- маска соединений ----
  function maskAt(st, x, y, skip) {
    var W = C.W, g = st.grid, me = g[y * W + x], m = 0, o;
    if (!me) return 0;
    if (skip && skip[y]) return 0;
    if (y > 0 && !(skip && skip[y - 1])) { o = g[(y - 1) * W + x]; if (o && o.s === me.s) m |= 1; }
    if (x < W - 1) { o = g[y * W + x + 1]; if (o && o.s === me.s) m |= 2; }
    if (y < C.H - 1 && !(skip && skip[y + 1])) { o = g[(y + 1) * W + x]; if (o && o.s === me.s) m |= 4; }
    if (x > 0) { o = g[y * W + x - 1]; if (o && o.s === me.s) m |= 8; }
    return m;
  }
  function pieceMasks(cells) {
    var out = [], i, j, m, dx, dy;
    for (i = 0; i < cells.length; i++) {
      m = 0;
      for (j = 0; j < cells.length; j++) {
        dx = cells[j][0] - cells[i][0]; dy = cells[j][1] - cells[i][1];
        if (dx === 0 && dy === -1) m |= 1; else if (dx === 1 && dy === 0) m |= 2;
        else if (dx === 0 && dy === 1) m |= 4; else if (dx === -1 && dy === 0) m |= 8;
      }
      out.push(m);
    }
    return out;
  }
  R.pieceMasks = pieceMasks;

  function drawStackInto(c, st) {
    var W = C.W, x, y, g, px, py;
    c.save();
    c.beginPath(); c.rect(pad, pad, bw, bh); c.clip();
    c.globalCompositeOperation = 'lighter'; c.globalAlpha = 0.42;
    for (y = C.HID; y < C.H; y++) for (x = 0; x < W; x++) {
      g = st.grid[y * W + x]; if (!g) continue;
      c.drawImage(glows[g.c], pad + x * S - S / 2, pad + (y - C.HID) * S - S / 2);
    }
    c.globalCompositeOperation = 'source-over'; c.globalAlpha = 1;
    for (y = C.HID; y < C.H; y++) for (x = 0; x < W; x++) {
      g = st.grid[y * W + x]; if (!g) continue;
      px = pad + x * S; py = pad + (y - C.HID) * S;
      c.drawImage(sprites[g.c][maskAt(st, x, y, null)], px, py);
    }
    c.restore();
  }

  function buildStack(st) {
    var c = stackCache.getContext('2d');
    c.clearRect(0, 0, stackCache.width, stackCache.height);
    c.drawImage(bgCache, 0, 0);
    drawStackInto(c, st);
    stackValid = true;
  }

  // ---- эффекты ----
  function part(x, y, vx, vy, life, size, col, grav) {
    if (fx.parts.length >= MAXP) fx.parts.shift();
    fx.parts.push({ x: x, y: y, vx: vx, vy: vy, t: 0, life: life, s: size, c: col, g: grav === undefined ? 1 : grav });
  }
  R.burst = function (cx, cy, colIdx, n, power) {
    // cx, cy — в клетках поля (видимых), центр клетки
    var p = PAL[colIdx], i, a, v;
    for (i = 0; i < n; i++) {
      a = Math.random() * 6.2832; v = (0.25 + Math.random() * 0.9) * S * 0.011 * (power || 1);
      part((cx + 0.5) * S + (Math.random() - 0.5) * S * 0.6, (cy + 0.5) * S + (Math.random() - 0.5) * S * 0.6,
        Math.cos(a) * v, Math.sin(a) * v - S * 0.004, 380 + Math.random() * 420, S * (0.07 + Math.random() * 0.12),
        Math.random() < 0.3 ? '255,255,255' : p.g);
    }
  };
  R.sparkle = function (cx, cy, n) {
    for (var i = 0; i < n; i++) {
      var a = Math.random() * 6.2832, v = (0.4 + Math.random()) * S * 0.008;
      part((cx + 0.5) * S, (cy + 0.5) * S, Math.cos(a) * v, Math.sin(a) * v, 500 + Math.random() * 500, S * (0.05 + Math.random() * 0.08), '255,255,255', 0.15);
    }
  };
  R.beam = function (row) { fx.beams.push({ y: row, t: 0, life: 460 }); };
  R.ring = function (cx, cy, col, big) { fx.rings.push({ x: (cx + 0.5) * S, y: (cy + 0.5) * S, t: 0, life: big ? 620 : 380, c: col || '255,255,255', r: big ? S * 5.2 : S * 2.2 }); };
  R.trail = function (x, y0, y1, cells, colIdx) {
    // по одной полосе на каждый занятый столбец
    var cols = {}, i, cx, cy;
    for (i = 0; i < cells.length; i++) { cx = x + cells[i][0]; cy = cells[i][1]; if (cols[cx] === undefined || cy < cols[cx]) cols[cx] = cy; }
    for (cx in cols) fx.trails.push({ x: +cx, y0: y0 + cols[cx], y1: y1 + cols[cx], t: 0, life: 320, c: PAL[colIdx].g });
  };
  R.flash = function (cells) { fx.flashes.push({ cells: cells, t: 0, life: 170 }); };
  R.shake = function (n) { if (n > fx.shake) fx.shake = n; };
  R.kick = function (n) { fx.kv += n; };

  function stepFx(dt) {
    var i, p, k;
    for (i = fx.parts.length - 1; i >= 0; i--) {
      p = fx.parts[i]; p.t += dt;
      if (p.t >= p.life) { fx.parts.splice(i, 1); continue; }
      p.vy += S * 0.000028 * dt * p.g;
      p.x += p.vx * dt; p.y += p.vy * dt;
      p.vx *= 0.992; p.vy *= 0.996;
    }
    for (i = fx.rings.length - 1; i >= 0; i--) { fx.rings[i].t += dt; if (fx.rings[i].t >= fx.rings[i].life) fx.rings.splice(i, 1); }
    for (i = fx.beams.length - 1; i >= 0; i--) { fx.beams[i].t += dt; if (fx.beams[i].t >= fx.beams[i].life) fx.beams.splice(i, 1); }
    for (i = fx.trails.length - 1; i >= 0; i--) { fx.trails[i].t += dt; if (fx.trails[i].t >= fx.trails[i].life) fx.trails.splice(i, 1); }
    for (i = fx.flashes.length - 1; i >= 0; i--) { fx.flashes[i].t += dt; if (fx.flashes[i].t >= fx.flashes[i].life) fx.flashes.splice(i, 1); }
    if (fx.shake > 0.05) {
      fx.shx = (Math.random() * 2 - 1) * fx.shake * dpr; fx.shy = (Math.random() * 2 - 1) * fx.shake * dpr;
      fx.shake *= Math.pow(0.86, dt / 16);
    } else { fx.shake = 0; fx.shx = 0; fx.shy = 0; }
    // пружина «удара» поля вниз
    k = dt / 16;
    fx.kv += -fx.kick * 0.22 * k; fx.kv *= Math.pow(0.72, k); fx.kick += fx.kv * k;
    if (Math.abs(fx.kick) < 0.02 && Math.abs(fx.kv) < 0.02) { fx.kick = 0; fx.kv = 0; }
  }
  R.busy = function () {
    return fx.parts.length || fx.rings.length || fx.beams.length || fx.trails.length || fx.flashes.length || fx.shake || fx.kick;
  };

  function drawCells(st, skip, tAnim) {
    var W = C.W, x, y, g, px, py, off, md = 0, i, acc, fallen;
    if (st.phase === 'fall') {
      for (i = 0; i < st.grid.length; i++) if (st.grid[i] && st.grid[i].d > md) md = st.grid[i].d;
      acc = md > 0 ? 2 * md / (st.pdur * st.pdur) : 0;
      fallen = 0.5 * acc * st.pt * st.pt;
    }
    ctx.save();
    ctx.beginPath(); ctx.rect(0, 0, bw, bh); ctx.clip();
    for (var pass = 0; pass < 2; pass++) {
      if (pass === 0) { ctx.globalCompositeOperation = 'lighter'; ctx.globalAlpha = 0.42; }
      else { ctx.globalCompositeOperation = 'source-over'; ctx.globalAlpha = 1; }
      for (y = 0; y < C.H; y++) for (x = 0; x < W; x++) {
        g = st.grid[y * W + x]; if (!g) continue;
        if (skip && skip[y]) continue;
        off = 0;
        if (g.d && st.phase === 'fall') { off = g.d - fallen; if (off < 0) off = 0; }
        px = x * S; py = (y - C.HID - off) * S;
        if (py < -S) continue;
        if (pass === 0) ctx.drawImage(glows[g.c], px - S / 2, py - S / 2);
        else ctx.drawImage(sprites[g.c][maskAt(st, x, y, skip)], px, py);
      }
    }
    ctx.restore();
  }

  function ease(t) { return t < 0 ? 0 : t > 1 ? 1 : t; }

  R.draw = function (st, dt, opt) {
    if (!ctx || !st) return;
    opt = opt || {};
    clock += dt;
    stepFx(dt);
    var W = C.W, HID = C.HID, i, j, x, y, t, a, c, m, g, px, py, sc;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.globalAlpha = 1; ctx.globalCompositeOperation = 'source-over';
    ctx.clearRect(0, 0, cv.width, cv.height);
    var ox = Math.round(fx.shx), oy = Math.round(fx.shy + fx.kick * dpr);
    ctx.translate(ox, oy);

    var ph = st.phase, skip = null;
    var stat = (ph === 'play' || ph === 'over');
    if (stat) {
      if (!stackValid) buildStack(st);
      ctx.drawImage(stackCache, 0, 0);
      ctx.translate(pad, pad);
    } else {
      ctx.drawImage(bgCache, 0, 0);
      ctx.translate(pad, pad);
      if (ph === 'clear') {
        skip = {}; for (i = 0; i < st.clearRows.length; i++) skip[st.clearRows[i]] = 1;
      }
      if (ph === 'wipe') { ctx.globalAlpha = 1 - ease(st.pt / st.pdur); }
      drawCells(st, skip, 0);
      ctx.globalAlpha = 1;
      if (ph === 'clear') {
        // исчезающие клетки: вспышка и сжатие
        t = ease(st.pt / st.pdur);
        for (i = 0; i < st.clearRows.length; i++) {
          y = st.clearRows[i]; if (y < HID) continue;
          for (x = 0; x < W; x++) {
            g = st.grid[y * W + x]; if (!g) continue;
            var dl = Math.abs(x - (W - 1) / 2) / W * 0.35;       // волна от центра
            var tt = ease((t - dl) / (1 - dl * 0.99));
            sc = 1 - tt * tt * 0.92;
            px = x * S + S / 2; py = (y - HID) * S + S / 2;
            ctx.globalAlpha = 1 - tt * tt;
            ctx.drawImage(sprites[g.c][0], px - S * sc / 2, py - S * sc / 2, S * sc, S * sc);
            ctx.globalAlpha = Math.min(1, tt * 3) * (1 - tt);
            ctx.drawImage(whiteSpr[0], px - S * sc / 2, py - S * sc / 2, S * sc, S * sc);
          }
        }
        ctx.globalAlpha = 1;
      }
      if (ph === 'blast' && st.blast) {
        t = ease(st.pt / st.pdur);
        for (i = 0; i < st.blast.cells.length; i++) {
          c = st.blast.cells[i]; if (c.y < HID) continue;
          ctx.globalAlpha = Math.min(1, t * 2.4);
          ctx.drawImage(whiteSpr[0], c.x * S, (c.y - HID) * S);
        }
        ctx.globalAlpha = 1;
      }
    }

    // тревога: стопка у самого верха
    if (opt.danger) {
      a = 0.16 + 0.12 * Math.sin(clock / 160);
      g = ctx.createLinearGradient(0, 0, 0, S * 4);
      g.addColorStop(0, 'rgba(255,40,80,' + a + ')'); g.addColorStop(1, 'rgba(255,40,80,0)');
      ctx.fillStyle = g; ctx.fillRect(0, 0, bw, S * 4);
    }

    // след броска
    ctx.globalCompositeOperation = 'lighter';
    for (i = 0; i < fx.trails.length; i++) {
      t = fx.trails[i]; a = 1 - t.t / t.life;
      var ty0 = (t.y0 - HID) * S, ty1 = (t.y1 - HID) * S;
      if (ty1 <= ty0) continue;
      g = ctx.createLinearGradient(0, ty0, 0, ty1);
      g.addColorStop(0, 'rgba(' + t.c + ',0)'); g.addColorStop(0.55, 'rgba(' + t.c + ',' + (0.22 * a) + ')'); g.addColorStop(1, 'rgba(' + t.c + ',' + (0.95 * a) + ')');
      ctx.fillStyle = g; ctx.fillRect(t.x * S + S * 0.07, ty0, S * 0.86, ty1 - ty0);
      g = ctx.createLinearGradient(0, ty0, 0, ty1);
      g.addColorStop(0, 'rgba(255,255,255,0)'); g.addColorStop(0.7, 'rgba(255,255,255,0)'); g.addColorStop(1, 'rgba(255,255,255,' + (0.55 * a) + ')');
      ctx.fillStyle = g; ctx.fillRect(t.x * S + S * 0.3, ty0, S * 0.4, ty1 - ty0);
    }
    ctx.globalCompositeOperation = 'source-over';

    // активный камень и его тень
    var act = st.act;
    if (act && ph === 'play') {
      var cells = C.cellsOf(act.t, act.r), masks = pieceMasks(cells);
      var key = st.stones + ':' + act.t + ':' + st.meteors + ':' + (st.pocket ? st.pocket.t : '');
      if (!vis.has || vis.key !== key) { vis.x = act.x; vis.y = act.y; vis.key = key; vis.has = true; }
      var k = 1 - Math.exp(-dt / 28);
      vis.x += (act.x - vis.x) * k; vis.y += (act.y - vis.y) * k;
      if (Math.abs(act.x - vis.x) < 0.01) vis.x = act.x;
      if (Math.abs(act.y - vis.y) < 0.01) vis.y = act.y;
      ctx.save();
      ctx.beginPath(); ctx.rect(-pad, 0, bw + pad * 2, bh); ctx.clip();
      if (act.t === 'M') {
        var gy0 = C.ghostY(st);
        // прицел воронки
        ctx.globalAlpha = 0.5 + 0.2 * Math.sin(clock / 90);
        ctx.strokeStyle = 'rgba(255,176,46,.9)'; ctx.lineWidth = Math.max(2, S * 0.05);
        ctx.setLineDash([S * 0.22, S * 0.16]); ctx.lineDashOffset = -clock / 30;
        ctx.beginPath(); ctx.arc((act.x + 0.5) * S, (gy0 + 1 - HID + 0.5) * S, S * 2.35, 0, 6.2832); ctx.stroke();
        ctx.setLineDash([]);
        ctx.globalAlpha = 1;
        sc = 1 + 0.08 * Math.sin(clock / 50);
        px = (vis.x + 0.5) * S; py = (vis.y - HID + 0.5) * S;
        ctx.globalCompositeOperation = 'lighter';
        ctx.drawImage(meteorSpr, px - S * sc * 1.25, py - S * sc * 1.25, S * 2.5 * sc, S * 2.5 * sc);
        ctx.globalCompositeOperation = 'source-over';
        if (Math.random() < 0.9) part(px + (Math.random() - 0.5) * S * 0.5, py - S * 0.2, (Math.random() - 0.5) * S * 0.003, -S * 0.004 - Math.random() * S * 0.004, 260 + Math.random() * 260, S * (0.08 + Math.random() * 0.12), Math.random() < 0.5 ? '255,176,46' : '255,90,30', -0.2);
      } else {
        if (opt.ghost !== false) {
          var gy = C.ghostY(st);
          if (gy > act.y) {
            ctx.globalAlpha = 0.62 + 0.14 * Math.sin(clock / 260);
            for (i = 0; i < cells.length; i++) {
              px = (act.x + cells[i][0]) * S; py = (gy + cells[i][1] - HID) * S;
              ctx.drawImage(ghosts[act.c][masks[i]], px, py);
            }
            ctx.globalAlpha = 1;
          }
        }
        ctx.globalCompositeOperation = 'lighter'; ctx.globalAlpha = 0.6;
        for (i = 0; i < cells.length; i++) ctx.drawImage(glows[act.c], (vis.x + cells[i][0]) * S - S / 2, (vis.y + cells[i][1] - HID) * S - S / 2);
        ctx.globalCompositeOperation = 'source-over'; ctx.globalAlpha = 1;
        for (i = 0; i < cells.length; i++) {
          px = (vis.x + cells[i][0]) * S; py = (vis.y + cells[i][1] - HID) * S;
          ctx.drawImage(sprites[act.c][masks[i]], px, py);
          if (i === act.g) drawStar(px, py, 1);
        }
        // камень вот-вот зафиксируется — лёгкое мерцание
        if (st.lt > 0) {
          ctx.globalAlpha = Math.min(0.35, st.lt / C.LOCK_MS * 0.35);
          for (i = 0; i < cells.length; i++) ctx.drawImage(whiteSpr[masks[i]], (vis.x + cells[i][0]) * S, (vis.y + cells[i][1] - HID) * S);
          ctx.globalAlpha = 1;
        }
      }
      ctx.restore();
    } else if (!act) { vis.has = false; }

    // кристаллы в стопке
    if (ph !== 'wipe') {
      ctx.save(); ctx.beginPath(); ctx.rect(0, 0, bw, bh); ctx.clip();
      var md = 0, fallen = 0;
      if (ph === 'fall') { for (i = 0; i < st.grid.length; i++) if (st.grid[i] && st.grid[i].d > md) md = st.grid[i].d; fallen = 0.5 * (md > 0 ? 2 * md / (st.pdur * st.pdur) : 0) * st.pt * st.pt; }
      for (y = HID; y < C.H; y++) for (x = 0; x < W; x++) {
        g = st.grid[y * W + x]; if (!g || !g.g) continue;
        if (skip && skip[y]) continue;
        var off = (g.d && ph === 'fall') ? Math.max(0, g.d - fallen) : 0;
        drawStar(x * S, (y - HID - off) * S, x * 7 + y * 13);
      }
      ctx.restore();
    }

    // вспышка зафиксированного камня
    for (i = 0; i < fx.flashes.length; i++) {
      t = fx.flashes[i]; ctx.globalAlpha = 0.62 * (1 - t.t / t.life);
      for (j = 0; j < t.cells.length; j++) { c = t.cells[j]; if (c.y >= HID) ctx.drawImage(whiteSpr[0], c.x * S, (c.y - HID) * S); }
    }
    ctx.globalAlpha = 1;

    // лучи по собранным рядам, кольца, частицы — аддитивно
    ctx.globalCompositeOperation = 'lighter';
    for (i = 0; i < fx.beams.length; i++) {
      t = fx.beams[i]; a = t.t / t.life;
      var hh = S * (1.5 - a * 1.3), cy = (t.y - HID + 0.5) * S;
      g = ctx.createLinearGradient(0, cy - hh / 2, 0, cy + hh / 2);
      g.addColorStop(0, 'rgba(255,255,255,0)'); g.addColorStop(0.5, 'rgba(255,255,255,' + (0.9 * (1 - a)) + ')'); g.addColorStop(1, 'rgba(255,255,255,0)');
      ctx.fillStyle = g; ctx.fillRect(-pad, cy - hh / 2, bw + pad * 2, hh);
    }
    for (i = 0; i < fx.rings.length; i++) {
      t = fx.rings[i]; a = t.t / t.life;
      ctx.strokeStyle = 'rgba(' + t.c + ',' + (0.85 * (1 - a) * (1 - a)) + ')';
      ctx.lineWidth = S * 0.42 * (1 - a) + 1;
      ctx.beginPath(); ctx.arc(t.x, t.y, S * 0.3 + (t.r - S * 0.3) * (1 - (1 - a) * (1 - a)), 0, 6.2832); ctx.stroke();
    }
    var ps = fx.parts, p, sz;
    for (i = 0; i < ps.length; i++) {
      p = ps[i]; a = 1 - p.t / p.life; sz = p.s * (0.4 + 0.6 * a);
      ctx.fillStyle = 'rgba(' + p.c + ',' + (a * 0.95) + ')';
      ctx.fillRect(p.x - sz / 2, p.y - sz / 2, sz, sz);
    }
    ctx.globalCompositeOperation = 'source-over';
  };

  function drawStar(px, py, seed) {
    var tw = 0.72 + 0.28 * Math.sin(clock / 230 + seed), sz = S * 0.92 * tw;
    ctx.globalCompositeOperation = 'lighter';
    ctx.globalAlpha = 0.55 + 0.45 * tw;
    ctx.drawImage(starSpr, px + S / 2 - sz / 2, py + S / 2 - sz / 2, sz, sz);
    ctx.globalAlpha = 1; ctx.globalCompositeOperation = 'source-over';
  }

  // Миниатюра камня (карман, очередь, справка)
  R.drawMini = function (canvas, desc, cssW, cssH, ratio, dim) {
    var w = Math.round(cssW * ratio), h = Math.round(cssH * ratio);
    if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h; canvas.style.width = cssW + 'px'; canvas.style.height = cssH + 'px'; }
    var x = canvas.getContext('2d');
    x.clearRect(0, 0, w, h);
    if (!desc || !sprites.length) return;
    var cells = C.cellsOf(desc.t, 0), masks = pieceMasks(cells), i, minX = 9, maxX = -9, minY = 9, maxY = -9;
    for (i = 0; i < cells.length; i++) { minX = Math.min(minX, cells[i][0]); maxX = Math.max(maxX, cells[i][0]); minY = Math.min(minY, cells[i][1]); maxY = Math.max(maxY, cells[i][1]); }
    var cw = maxX - minX + 1, ch = maxY - minY + 1;
    var m = Math.floor(Math.min(w * 0.9 / Math.max(cw, 3), h * 0.84 / Math.max(ch, 2)));
    var ox = Math.round((w - cw * m) / 2), oy = Math.round((h - ch * m) / 2), col = C.SHAPES[desc.t].c;
    x.globalAlpha = dim ? 0.38 : 1;
    if (desc.t === 'M') { x.drawImage(meteorSpr, w / 2 - m, h / 2 - m, m * 2, m * 2); return; }
    for (i = 0; i < cells.length; i++) {
      x.drawImage(sprites[col][masks[i]], ox + (cells[i][0] - minX) * m, oy + (cells[i][1] - minY) * m, m, m);
      if (i === desc.g) { x.globalCompositeOperation = 'lighter'; x.drawImage(starSpr, ox + (cells[i][0] - minX) * m, oy + (cells[i][1] - minY) * m, m, m); x.globalCompositeOperation = 'source-over'; }
    }
    x.globalAlpha = 1;
  };

  // Отдельный спрайт клетки произвольного размера — для фона меню и значка
  R.makeCell = function (colIdx, mask, size) { return cellSprite(PAL[colIdx], mask, size); };
  R.makeGlow = function (colIdx, size) { return glowSprite(PAL[colIdx], size); };

  root.KVRender = R;
})(typeof self !== 'undefined' ? self : this);
