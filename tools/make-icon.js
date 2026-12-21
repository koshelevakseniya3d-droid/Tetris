// Рисует значок приложения теми же спрайтами, что и игра (нужен playwright и собранный index.html).
// Запуск: node tools/make-icon.js  →  android/res/mipmap-xxxhdpi/ic_fg.png
'use strict';
const { chromium } = require('playwright');
const path = require('path');
const fs = require('fs');
const root = path.join(__dirname, '..');
(async () => {
  const browser = await chromium.launch();
  const page = await browser.newPage({ viewport: { width: 500, height: 500 } });
  await page.goto('file://' + path.join(root, 'android', 'assets', 'index.html'));
  await page.waitForTimeout(500);
  const res = await page.evaluate(() => {
    function draw(N, withBg) {
      var R = KVRender, cv = document.createElement('canvas'); cv.width = cv.height = N;
      var x = cv.getContext('2d'), s = Math.round(N * 0.153), ox = Math.round((N - 3 * s) / 2), oy = Math.round((N - 3 * s) / 2), i, j, c, m;
      if (withBg) {
        var g = x.createLinearGradient(0, 0, 0, N); g.addColorStop(0, '#352b8a'); g.addColorStop(0.5, '#1b1a4d'); g.addColorStop(1, '#0a0b20');
        x.fillStyle = g; x.fillRect(0, 0, N, N);
      }
      var stones = [
        [6, [[1, 0], [2, 0], [1, 1]]],
        [4, [[0, 1], [0, 2], [1, 2]]],
        [1, [[2, 1], [2, 2]]]
      ];
      x.globalCompositeOperation = 'lighter'; x.globalAlpha = 0.75;
      for (i = 0; i < stones.length; i++) { var gl = R.makeGlow(stones[i][0], s); for (j = 0; j < stones[i][1].length; j++) { c = stones[i][1][j]; x.drawImage(gl, ox + c[0] * s - s / 2, oy + c[1] * s - s / 2); } }
      x.globalCompositeOperation = 'source-over'; x.globalAlpha = 1;
      for (i = 0; i < stones.length; i++) {
        m = R.pieceMasks(stones[i][1]);
        for (j = 0; j < stones[i][1].length; j++) { c = stones[i][1][j]; x.drawImage(R.makeCell(stones[i][0], m[j], s), ox + c[0] * s, oy + c[1] * s); }
      }
      // кристалл-звезда в свободном углу
      function star(cx, cy, size) {
        var h = size / 2, gr = x.createRadialGradient(cx, cy, 0, cx, cy, h * 0.95);
        gr.addColorStop(0, 'rgba(255,255,255,.95)'); gr.addColorStop(0.3, 'rgba(255,255,255,.28)'); gr.addColorStop(1, 'rgba(255,255,255,0)');
        x.fillStyle = gr; x.fillRect(cx - h, cy - h, size, size);
        x.fillStyle = '#fff'; x.beginPath();
        var a = h * 0.9, k = h * 0.14;
        x.moveTo(cx, cy - a); x.quadraticCurveTo(cx + k, cy - k, cx + a, cy); x.quadraticCurveTo(cx + k, cy + k, cx, cy + a);
        x.quadraticCurveTo(cx - k, cy + k, cx - a, cy); x.quadraticCurveTo(cx - k, cy - k, cx, cy - a); x.fill();
      }
      x.globalCompositeOperation = 'lighter';
      star(ox + s * 0.5, oy + s * 0.5, s * 1.25);
      x.globalCompositeOperation = 'source-over';
      return cv;
    }
    var fg = draw(432, false).toDataURL('image/png');
    // предпросмотр: как значок выглядит в круглой и «скруглённой» маске лаунчера
    var pv = document.createElement('canvas'); pv.width = 620; pv.height = 320;
    var p = pv.getContext('2d'); p.fillStyle = '#30343c'; p.fillRect(0, 0, 620, 320);
    var full = draw(432, true);
    // лаунчер показывает центральные 72 из 108 dp
    function masked(dx, round) {
      p.save(); p.beginPath();
      if (round) p.arc(dx + 130, 160, 130, 0, 6.2832); else { var r = 60, X = dx, Y = 30, S = 260; p.moveTo(X + r, Y); p.arcTo(X + S, Y, X + S, Y + S, r); p.arcTo(X + S, Y + S, X, Y + S, r); p.arcTo(X, Y + S, X, Y, r); p.arcTo(X, Y, X + S, Y, r); }
      p.closePath(); p.clip();
      p.drawImage(full, 72, 72, 288, 288, dx, 30, 260, 260);
      p.restore();
    }
    masked(30, true); masked(330, false);
    return { fg: fg, pv: pv.toDataURL('image/png') };
  });
  const out = path.join(root, 'android', 'res', 'mipmap-xxxhdpi');
  fs.mkdirSync(out, { recursive: true });
  fs.writeFileSync(path.join(out, 'ic_fg.png'), Buffer.from(res.fg.split(',')[1], 'base64'));
  if (process.argv[2]) fs.writeFileSync(process.argv[2], Buffer.from(res.pv.split(',')[1], 'base64'));
  console.log('значок готов');
  await browser.close();
})().catch(e => { console.error(e); process.exit(1); });
