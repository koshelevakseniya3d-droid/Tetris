// Бот для быстрой укладки камней — выполняется на странице игры (общий для снимков и проверок).
'use strict';
module.exports = `
window.botMove = function (st) {
  var C = KVCore, a = st.act; if (!a) return;
  var best = null;
  for (var r = 0; r < 4; r++) for (var x = -3; x < C.W + 1; x++) {
    if (!C.fits(st, a.t, r, x, a.y)) continue;
    var y = a.y; while (C.fits(st, a.t, r, x, y + 1)) y++;
    var cells = C.cellsOf(a.t, r).map(function (c) { return [x + c[0], y + c[1]]; });
    var occ = function (cx, cy) { return cy >= C.H || cx < 0 || cx >= C.W || !!st.grid[cy * C.W + cx] || cells.some(function (c) { return c[0] === cx && c[1] === cy; }); };
    var holes = 0, hs = 0;
    cells.forEach(function (c) { if (!occ(c[0], c[1] + 1)) holes++; hs += (C.H - c[1]); });
    var sc = holes * 8 + hs * 0.6;
    if (!best || sc < best.sc) best = { sc: sc, r: r, x: x };
  }
  if (!best) return;
  var g = 0; while (a.r !== best.r && g++ < 4) if (!C.rotate(st, 1)) break;
  g = 0; while (st.act && st.act.x !== best.x && g++ < 12) if (!C.move(st, best.x > st.act.x ? 1 : -1)) break;
};
window.fastPlay = function (n, noClear) {
  var C = KVCore, st = KV._dbg.st;
  for (var i = 0; i < n && !st.over; i++) {
    botMove(st); C.hardDrop(st);
    var g = 0; while (st.phase !== 'play' && !st.over && g++ < 2000) C.update(st, 16);
    st.ev.length = 0;
  }
  KV._dbg.st = st;
};
`;
