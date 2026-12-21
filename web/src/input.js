/* КВАРЦ — жесты: ведём пальцем — камень идёт следом, тап — поворот, рывок вниз — сброс, вверх — карман. */
(function (root) {
  'use strict';
  var I = {}, el = null, cb = null, cell = 40, p = null, enabled = true;
  var SLOP = 9;

  function onDown(e) {
    if (!enabled || p) return;
    var t = e.target;
    if (t && t.closest && t.closest('button, .nogest')) return;
    p = { id: e.pointerId, x0: e.clientX, y0: e.clientY, ax: e.clientX, ay: e.clientY, t0: e.timeStamp, moved: false, mode: null,
          ly: e.clientY, lt: e.timeStamp, vy: 0, steps: 0 };
    try { el.setPointerCapture(e.pointerId); } catch (err) {}
    e.preventDefault();
  }
  function onMove(e) {
    if (!p || e.pointerId !== p.id) return;
    var x = e.clientX, y = e.clientY, tdx = x - p.x0, tdy = y - p.y0, dx, dy, st;
    var ddt = e.timeStamp - p.lt;
    if (ddt > 0) { p.vy = p.vy * 0.5 + ((y - p.ly) / ddt) * 0.5; p.ly = y; p.lt = e.timeStamp; }
    if (!p.mode) {
      if (Math.abs(tdx) < SLOP && Math.abs(tdy) < SLOP) return;
      p.moved = true;
      if (Math.abs(tdx) >= Math.abs(tdy)) p.mode = 'h'; else p.mode = tdy > 0 ? 'd' : 'u';
      p.ax = p.x0; p.ay = p.y0;
    }
    dx = x - p.ax; dy = y - p.ay;
    if (p.mode === 'h') {
      st = cell * 0.82;
      while (dx >= st) { cb.move(1); p.ax += st; dx -= st; p.steps++; }
      while (dx <= -st) { cb.move(-1); p.ax -= st; dx += st; p.steps++; }
      if (dy > cell * 1.4 && dy > Math.abs(dx) * 1.5) { p.mode = 'd'; p.ay = y; p.ax = x; }
      else if (Math.abs(dy) < cell * 0.5) p.ay = y - dy * 0.5;
    } else if (p.mode === 'd') {
      st = cell * 0.9;
      while (dy >= st) { cb.soft(); p.ay += st; dy -= st; p.steps++; }
      if (dy < 0) p.ay = y;
      if (Math.abs(dx) > cell * 1.1 && Math.abs(dx) > Math.abs(dy) * 1.5) { p.mode = 'h'; p.ax = x; p.ay = y; }
    }
    e.preventDefault();
  }
  function onUp(e) {
    if (!p || e.pointerId !== p.id) return;
    var q = p; p = null;
    try { el.releasePointerCapture(e.pointerId); } catch (err) {}
    if (e.type === 'pointercancel') return;
    var dt = e.timeStamp - q.t0, tdx = e.clientX - q.x0, tdy = e.clientY - q.y0;
    if (!q.moved) { if (dt < 350) cb.tap(e.clientX, e.clientY); return; }
    if (q.mode === 'd') {
      // рывок вниз: короткий быстрый жест или высокая скорость в момент отпускания
      var quick = dt < 240 && tdy > cell * 1.1 && tdy > Math.abs(tdx) * 1.4;
      var fast = q.vy > 1.25 && tdy > cell * 1.4;
      if (quick || fast) cb.hard();
    } else if (q.mode === 'u') {
      if (tdy < -cell * 0.8 && Math.abs(tdy) > Math.abs(tdx) * 1.2) cb.hold();
    }
  }

  I.attach = function (element, callbacks) {
    el = element; cb = callbacks;
    el.addEventListener('pointerdown', onDown, { passive: false });
    el.addEventListener('pointermove', onMove, { passive: false });
    el.addEventListener('pointerup', onUp);
    el.addEventListener('pointercancel', onUp);
    el.addEventListener('contextmenu', function (e) { e.preventDefault(); });
  };
  I.setCell = function (c) { cell = Math.max(18, c); };
  I.enable = function (on) { enabled = !!on; if (!on) p = null; };

  // Удержание кнопки с автоповтором (для экранных кнопок)
  I.repeatButton = function (btn, fn, first, every, onEnd) {
    var tm = null, iv = null, id = null;
    function stop(e) {
      if (id === null || (e && e.pointerId !== id)) return;
      id = null; clearTimeout(tm); clearInterval(iv); tm = iv = null;
      btn.classList.remove('held');
      if (onEnd) onEnd();
    }
    btn.addEventListener('pointerdown', function (e) {
      if (id !== null) return;
      id = e.pointerId; e.preventDefault(); e.stopPropagation();
      try { btn.setPointerCapture(id); } catch (err) {}
      btn.classList.add('held');
      fn(true);
      if (first) tm = setTimeout(function () { iv = setInterval(function () { fn(false); }, every); }, first);
    }, { passive: false });
    btn.addEventListener('pointerup', stop);
    btn.addEventListener('pointercancel', stop);
    btn.addEventListener('lostpointercapture', stop);
  };

  root.KVInput = I;
})(typeof self !== 'undefined' ? self : this);
