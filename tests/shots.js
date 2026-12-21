// Снимки всех экранов в Chromium с параметрами телефона (нужен playwright).
// Запуск: node tests/shots.js <папка> [ширина] [высота] [dpr]
'use strict';
const { chromium } = require('playwright');
const path = require('path');
const fs = require('fs');
const out = process.argv[2] || path.join(__dirname, '..', 'shots');
const W = +(process.argv[3] || 412), H = +(process.argv[4] || 915), DPR = +(process.argv[5] || 2);

const BOT = require('./pagebot.js');

(async () => {
  fs.mkdirSync(out, { recursive: true });
  const browser = await chromium.launch();
  const ctx = await browser.newContext({ viewport: { width: W, height: H }, deviceScaleFactor: DPR, hasTouch: true, isMobile: true });
  const page = await ctx.newPage();
  const errs = [];
  page.on('pageerror', e => errs.push('pageerror: ' + e.message));
  page.on('console', m => { if (m.type() === 'error') errs.push('console: ' + m.text()); });
  const shot = async (name) => page.screenshot({ path: path.join(out, name + '.png') });
  await page.goto('file://' + path.resolve(__dirname, '..', 'android', 'assets', 'index.html'));
  await page.waitForTimeout(700);
  await page.addScriptTag({ content: BOT });
  await shot('01-menu');

  await page.click('[data-mode="marathon"]');
  await page.waitForTimeout(350);
  await shot('02-help');
  await page.click('#helpClose');
  await page.waitForTimeout(300);
  await shot('03-countdown');
  await page.evaluate(() => KV._dbg.skipCount());
  await page.waitForTimeout(200);
  await shot('04-start');

  // середина партии
  await page.evaluate(() => { fastPlay(34); var st = KV._dbg.st; st.energy = 64; st.pocket = { t: 'T4', g: 1 }; KV._dbg.st = st; });
  await page.waitForTimeout(250);
  await page.keyboard.press('ArrowLeft'); await page.keyboard.press('ArrowUp');
  await page.waitForTimeout(200);
  await shot('05-midgame');

  // сбор рядов: готовим почти полные ряды и бросаем камень
  await page.evaluate(() => {
    var C = KVCore, st = KV._dbg.st, W = C.W, H = C.H, x, y, id = 5000;
    for (var i = 0; i < W * H; i++) st.grid[i] = null;
    var cols = [0, 1, 2, 3, 4, 5, 6, 7, 8];
    for (y = H - 4; y < H; y++) for (x = 0; x < W; x++) { if (x === 4) continue; st.grid[y * W + x] = { s: id + Math.floor(x / 2) + y * 10, c: (x + y * 3) % 10, g: (x === 6 && y === H - 2) ? 1 : 0 }; }
    for (x = 0; x < 3; x++) st.grid[(H - 5) * W + x] = { s: 9000, c: 3, g: 0 };
    st.grid[(H - 6) * W + 1] = { s: 9000, c: 3, g: 0 };
    st.grid[(H - 5) * W + 7] = { s: 9001, c: 0, g: 0 }; st.grid[(H - 5) * W + 8] = { s: 9001, c: 0, g: 0 };
    st.act = { t: 'I4', g: -1, r: 1, x: 2, y: 5, c: C.SHAPES.I4.c };
    st.phase = 'play'; st.level = 3; st.rows = 20; st.score = 12480;
    KV._dbg.st = st;
  });
  await page.waitForTimeout(120);
  await shot('06-before-clear');
  await page.keyboard.press('Space');
  await page.waitForTimeout(90);
  await shot('07-clear-a');
  await page.waitForTimeout(150);
  await shot('08-clear-b');
  await page.waitForTimeout(260);
  await shot('09-clear-c');
  await page.waitForTimeout(900);
  await shot('10-after-clear');

  // метеор
  await page.evaluate(() => { fastPlay(26); var st = KV._dbg.st; st.energy = 100; KV._dbg.st = st; });
  await page.waitForTimeout(400);
  await shot('11-meteor-ready');
  await page.click('#meteorBtn', { force: true });
  await page.waitForTimeout(350);
  await shot('12-meteor-armed');
  await page.keyboard.press('Space');
  await page.waitForTimeout(130);
  await shot('13-blast-a');
  await page.waitForTimeout(260);
  await shot('14-blast-b');
  await page.waitForTimeout(900);

  // пауза и настройки
  await page.click('#pauseBtn');
  await page.waitForTimeout(350);
  await shot('15-pause');
  await page.click('#pauseSetBtn');
  await page.waitForTimeout(350);
  await shot('16-settings');
  await page.click('#optPad + i');
  await page.click('#setClose');
  await page.click('#resumeBtn');
  await page.evaluate(() => KV._dbg.skipCount());
  await page.waitForTimeout(300);
  await shot('17-with-pad');

  // тревога и конец игры: высокая стопка без полных рядов (правый столбец пуст)
  await page.evaluate(() => {
    var C = KVCore, st = KV._dbg.st, W = C.W, H = C.H, x, y, id = 20000;
    for (var i = 0; i < W * H; i++) st.grid[i] = null;
    for (y = C.HID + 2; y < H; y++) for (x = 0; x < W - 1; x++) {
      var sid = id + Math.floor(x / 2) + Math.floor((y + (x >> 1)) / 2) * 10;
      st.grid[y * W + x] = { s: sid, c: (Math.floor(x / 2) * 3 + Math.floor((y + (x >> 1)) / 2)) % 10, g: (x * 7 + y * 3) % 23 === 0 ? 1 : 0 };
    }
    KV._dbg.st = st;
  });
  await page.waitForTimeout(300);
  await shot('18-danger');
  for (let i = 0; i < 4; i++) { await page.keyboard.press('Space'); await page.waitForTimeout(140); }
  await page.waitForTimeout(350);
  await shot('19-over-wave');
  await page.waitForTimeout(1300);
  await shot('20-gameover');
  await page.click('#overMenuBtn');
  await page.waitForTimeout(400);
  await shot('21-menu-with-record');

  console.log(errs.length ? 'ОШИБКИ:\n' + errs.join('\n') : 'ошибок на странице нет');
  await browser.close();
  if (errs.length) process.exit(1);
})().catch(e => { console.error(e); process.exit(1); });
