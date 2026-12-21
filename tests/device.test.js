// Проверка поведения «как на телефоне» в Chromium: настоящие касания, кнопка «назад»,
// сворачивание, вырез экрана, сохранение и продолжение партии, все три режима.
// Запуск: node tests/device.test.js   (нужен playwright и собранный android/assets/index.html)
'use strict';
const { chromium } = require('playwright');
const path = require('path');
const assert = require('assert');
const BOT = require('./pagebot.js');
const URL = 'file://' + path.resolve(__dirname, '..', 'android', 'assets', 'index.html');

let passed = 0;
const ok = (name) => { passed++; console.log('  ✓ ' + name); };

(async () => {
  const browser = await chromium.launch();
  const ctx = await browser.newContext({ viewport: { width: 412, height: 915 }, deviceScaleFactor: 2, hasTouch: true, isMobile: true });
  const page = await ctx.newPage();
  const errs = [];
  page.on('pageerror', e => errs.push('pageerror: ' + e.message));
  page.on('console', m => { if (m.type() === 'error') errs.push('console: ' + m.text()); });
  // поддельный мост Android: считаем вызовы вибрации
  await page.addInitScript(() => { window.__vib = []; window.KVNative = { vibrate: function (ms) { window.__vib.push(ms); } }; });
  await page.addInitScript(BOT);
  await page.goto(URL);
  await page.waitForTimeout(600);
  const cdp = await ctx.newCDPSession(page);
  let tid = 0, clock = Date.now() / 1000 + 5;
  // касание по точкам [x, y, шаг-мс]; время событий задаём сами, чтобы скорость жеста не зависела от машины
  async function touch(points) {
    const id = ++tid;
    clock += 1;
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', timestamp: clock, touchPoints: [{ x: points[0][0], y: points[0][1], id }] });
    for (let i = 1; i < points.length; i++) {
      clock += (points[i][2] || 0) / 1000;
      await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', timestamp: clock, touchPoints: [{ x: points[i][0], y: points[i][1], id }] });
    }
    clock += 0.008;
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', timestamp: clock, touchPoints: [] });
    await page.waitForTimeout(40);
  }
  // тап по элементу тем же способом (общие часы с жестами)
  async function tapEl(sel) {
    const c = await page.evaluate((q) => { const r = document.querySelector(q).getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2]; }, sel);
    await touch([c]);
  }
  function line(x0, y0, x1, y1, n, ms) { const a = []; for (let i = 0; i <= n; i++) a.push([x0 + (x1 - x0) * i / n, y0 + (y1 - y0) * i / n, i ? ms : 0]); return a; }
  const S = (f, a) => page.evaluate(f, a);
  const act = () => S(() => { const s = KV._dbg.st; return s.act ? { x: s.act.x, y: s.act.y, r: s.act.r, t: s.act.t } : null; });
  // спокойная партия: камень почти не падает сам, очередь предсказуемая
  async function calm(mode) {
    await S((m) => { KV._dbg.start(m, false); KV._dbg.skipCount(); }, mode || 'zen');
    await page.waitForTimeout(80);
  }
  const box = await (async () => { await S(() => { KV._dbg.data.seen = true; }); await calm('zen'); return page.evaluate(() => { const r = document.getElementById('pops').getBoundingClientRect(); return { x: r.left, y: r.top, w: r.width, h: r.height }; }); })();
  const cell = box.w / 9;
  const cx = box.x + box.w / 2, cy = box.y + box.h * 0.6;

  console.log('жесты');
  {
    await calm('zen');
    const a0 = await act();
    await touch(line(cx, cy, cx + cell * 2.6, cy + 4, 8, 12));
    const a1 = await act();
    assert.ok(a1.x - a0.x >= 2 && a1.x - a0.x <= 3, 'ведение вправо: сдвиг ' + (a1.x - a0.x));
    await touch(line(cx, cy, cx - cell * 4.3, cy - 3, 10, 12));
    const a2 = await act();
    assert.ok(a2.x < a1.x - 2, 'ведение влево: ' + a1.x + ' → ' + a2.x);
    ok('ведение пальцем двигает камень по клеткам');
  }
  {
    await calm('zen');
    // берём камень, у которого поворот виден (не квадрат)
    const a0 = await act();
    await touch([[box.x + box.w * 0.8, cy]]);
    const a1 = await act();
    await touch([[box.x + box.w * 0.2, cy]]);
    const a2 = await act();
    assert.strictEqual(a1.r, (a0.r + 1) % 4, 'тап справа — по часовой');
    assert.strictEqual(a2.r, a0.r, 'тап слева — обратно');
    ok('тап поворачивает: справа по часовой, слева против');
  }
  {
    await calm('zen');
    const n0 = await S(() => KV._dbg.st.stones);
    await touch(line(cx, cy - 60, cx + 6, cy + cell * 3.2, 5, 14));     // быстрый рывок вниз
    await page.waitForTimeout(120);
    const n1 = await S(() => KV._dbg.st.stones);
    assert.strictEqual(n1, n0 + 1, 'рывок вниз должен уложить камень');
    ok('рывок вниз — мгновенный сброс');
  }
  {
    await calm('zen');
    const a0 = await act(), n0 = await S(() => KV._dbg.st.stones);
    await touch(line(cx, cy - 80, cx + 3, cy - 80 + cell * 3.1, 14, 45));   // медленно тянем вниз
    const a1 = await act(), n1 = await S(() => KV._dbg.st.stones);
    assert.strictEqual(n1, n0, 'медленное ведение вниз не должно сбрасывать камень');
    assert.ok(a1.y - a0.y >= 2, 'медленное ведение вниз опускает камень: ' + (a1.y - a0.y));
    ok('медленное ведение вниз — плавный спуск без сброса');
  }
  {
    await calm('zen');
    const t0 = (await act()).t;
    assert.strictEqual(await S(() => KV._dbg.st.pocket), null);
    await touch(line(cx, cy, cx + 4, cy - cell * 2.4, 6, 12));
    const pk = await S(() => KV._dbg.st.pocket);
    assert.ok(pk && pk.t === t0, 'свайп вверх кладёт камень в карман');
    await touch(line(cx, cy, cx + 4, cy - cell * 2.4, 6, 12));
    assert.strictEqual((await S(() => KV._dbg.st.pocket)).t, t0, 'второй раз за ход карман не работает');
    ok('свайп вверх — карман, один раз за камень');
  }
  {
    await calm('zen');
    const a0 = await act();
    // касание кнопки паузы не должно вращать/двигать камень
    await tapEl('#pauseBtn');
    await page.waitForTimeout(150);
    assert.strictEqual(await S(() => KV._dbg.paused), true, 'пауза по кнопке');
    const a1 = await act();
    assert.deepStrictEqual({ x: a1.x, r: a1.r }, { x: a0.x, r: a0.r });
    await touch([[cx, box.y + 24]]);                           // тап по полю мимо окна паузы
    assert.deepStrictEqual((await act()).r, a0.r, 'на паузе жесты не действуют');
    await tapEl('#resumeBtn');
    await page.waitForTimeout(100);
    assert.strictEqual(await S(() => KV._dbg.counting), true, 'после паузы идёт отсчёт');
    ok('кнопка паузы и жесты не мешают друг другу');
  }

  console.log('экранные кнопки');
  {
    await S(() => { KV._dbg.data.set.pad = true; });
    await calm('zen');
    await S(() => { document.getElementById('pad').classList.remove('hidden'); window.dispatchEvent(new Event('resize')); });
    await page.waitForTimeout(100);
    const a0 = await act();
    await tapEl('#pad [data-k="right"]');
    await tapEl('#pad [data-k="right"]');
    await tapEl('#pad [data-k="rot"]');
    const a1 = await act();
    assert.strictEqual(a1.x, a0.x + 2); assert.strictEqual(a1.r, (a0.r + 1) % 4);
    const n0 = await S(() => KV._dbg.st.stones);
    await tapEl('#pad [data-k="drop"]');
    await page.waitForTimeout(100);
    assert.strictEqual(await S(() => KV._dbg.st.stones), n0 + 1);
    // удержание «влево» — автоповтор
    const b = await page.evaluate(() => { const r = document.querySelector('#pad [data-k="left"]').getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2]; });
    const x0 = (await act()).x;
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: b[0], y: b[1], id: 99 }] });
    await page.waitForTimeout(420);
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    const x1 = (await act()).x;
    assert.ok(x0 - x1 >= 3, 'удержание кнопки повторяет ход: ' + (x0 - x1));
    await S(() => { KV._dbg.data.set.pad = false; document.getElementById('pad').classList.add('hidden'); window.dispatchEvent(new Event('resize')); });
    ok('кнопки: ход, поворот, сброс, автоповтор при удержании');
  }

  console.log('кнопка «назад», сворачивание, вибрация');
  {
    await calm('marathon');
    assert.strictEqual(await S(() => KV.onBack()), true);
    assert.strictEqual(await S(() => KV._dbg.paused), true, '«назад» в игре ставит паузу');
    assert.strictEqual(await S(() => KV.onBack()), true);
    await page.waitForTimeout(120);
    assert.strictEqual(await S(() => getComputedStyle(document.getElementById('menu')).display !== 'none' && !document.getElementById('menu').classList.contains('hidden')), true, '«назад» на паузе — в меню');
    assert.strictEqual(await S(() => KV.onBack()), false, '«назад» в меню — выход');
    await tapEl('#setBtn'); await page.waitForTimeout(80);
    assert.strictEqual(await S(() => KV.onBack()), true, '«назад» закрывает настройки');
    assert.strictEqual(await S(() => KV.onBack()), false);
    ok('кнопка «назад»: пауза → меню → выход, закрывает окна');
  }
  {
    await calm('marathon');
    await S(() => { fastPlay(6); });
    const before = await S(() => ({ score: KV._dbg.st.score, stones: KV._dbg.st.stones }));
    await S(() => KV.onPause());
    assert.strictEqual(await S(() => KV._dbg.paused), true, 'сворачивание ставит паузу');
    const saved = await S(() => JSON.parse(localStorage.getItem('kvarts.v1')).save);
    assert.ok(saved, 'партия сохранена при сворачивании');
    await S(() => KV.onResume());
    assert.strictEqual(await S(() => KV._dbg.paused), true, 'после возврата игра ждёт игрока');
    // «убили» приложение: перезагрузка страницы и продолжение
    await page.reload(); await page.waitForTimeout(600);
    assert.strictEqual(await S(() => !document.getElementById('contBtn').classList.contains('hidden')), true, 'в меню есть «Продолжить»');
    await tapEl('#contBtn'); await page.waitForTimeout(150);
    const after = await S(() => ({ score: KV._dbg.st.score, stones: KV._dbg.st.stones, mode: KV._dbg.st.mode }));
    assert.deepStrictEqual({ score: after.score, stones: after.stones }, before);
    assert.strictEqual(after.mode, 'marathon');
    ok('сворачивание: пауза, сохранение, продолжение после перезапуска');
  }
  {
    await S(() => { KV._dbg.skipCount(); window.__vib.length = 0; KV._dbg.data.set.vibro = true; });
    await touch(line(cx, cy - 60, cx + 6, cy + cell * 3.2, 5, 14));
    await page.waitForTimeout(150);
    const v1 = await S(() => window.__vib.length);
    assert.ok(v1 > 0, 'сброс камня даёт вибрацию через мост Android');
    await S(() => { window.__vib.length = 0; KV._dbg.data.set.vibro = false; });
    await touch(line(cx, cy - 60, cx + 6, cy + cell * 3.2, 5, 14));
    await page.waitForTimeout(150);
    assert.strictEqual(await S(() => window.__vib.length), 0, 'выключенная вибрация молчит');
    await S(() => { KV._dbg.data.set.vibro = true; });
    ok('вибрация идёт через мост и слушается настройки');
  }

  console.log('вырез экрана и размеры');
  {
    await calm('marathon');
    const r0 = await S(() => document.getElementById('hud').getBoundingClientRect().top);
    await S(() => KV.setInsets(44, 20));
    await page.waitForTimeout(100);
    const m = await S(() => ({ hud: document.getElementById('hud').getBoundingClientRect().top, bar: document.getElementById('bar').getBoundingClientRect().bottom, h: innerHeight,
      }));
    assert.ok(m.hud >= 44, 'верх панели ниже выреза: ' + m.hud);
    assert.ok(m.bar <= m.h - 20 + 0.5, 'низ панели выше нижнего отступа: ' + m.bar);
    assert.ok(m.hud > r0, 'отступ действительно применился');
    await S(() => KV.setInsets(0, 0));
    ok('отступ под вырез камеры сдвигает панели');
  }
  for (const [w, h] of [[320, 568], [360, 640], [360, 800], [393, 873], [412, 915], [480, 1040], [600, 960], [800, 1280]]) {
    await page.setViewportSize({ width: w, height: h });
    await page.waitForTimeout(120);
    await calm('marathon');
    const m = await S(() => {
      const q = (id) => document.getElementById(id).getBoundingClientRect();
      const b = q('pops'), hud = q('hud'), bar = q('bar');
      return { b: [b.left, b.top, b.right, b.bottom], hud: [hud.left, hud.top, hud.right, hud.bottom], bar: [bar.left, bar.top, bar.right, bar.bottom], w: innerWidth, h: innerHeight,
        ratio: b.height / b.width, ov: document.documentElement.scrollHeight > innerHeight + 1 || document.documentElement.scrollWidth > innerWidth + 1 };
    });
    const tag = w + '×' + h;
    assert.ok(m.hud[1] >= 0 && m.bar[3] <= m.h + 0.5, tag + ': панели в пределах экрана');
    assert.ok(m.b[0] >= 0 && m.b[2] <= m.w + 0.5, tag + ': поле по ширине в экране');
    assert.ok(m.hud[3] <= m.b[1] + 1 && m.b[3] <= m.bar[1] + 1, tag + ': панели не наезжают на поле');
    assert.ok(Math.abs(m.ratio - 16 / 9) < 0.06, tag + ': клетки квадратные, ' + m.ratio.toFixed(3));
    assert.ok(m.b[2] - m.b[0] >= m.w * 0.55, tag + ': поле не мелкое, ' + ((m.b[2] - m.b[0]) / m.w).toFixed(2));
    assert.ok(!m.ov, tag + ': нет прокрутки');
    // длинные числа в верхней панели не наезжают на соседей
    for (const big of [[126880, 4, 31], [1234567, 12, 104]]) {
      const o = await S((v) => {
        const st = KV._dbg.st; st.score = v[0]; st.level = v[1]; st.rows = v[2]; KV._dbg.hud(true);
        const q = (sel) => document.querySelector(sel).getBoundingClientRect();
        const box = q('.scorebox'), sc = q('#score'), sub = q('.sub');
        return { l: Math.min(sc.left, sub.left) - box.left, r: box.right - Math.max(sc.right, sub.right) };
      }, big);
      assert.ok(o.l >= -0.5 && o.r >= -0.5, tag + ': счёт ' + big[0] + ' помещается в панели (запас ' + o.l.toFixed(1) + ' / ' + o.r.toFixed(1) + ')');
    }
    // меню помещается
    await S(() => KV._dbg.menu()); await page.waitForTimeout(120);
    const mm = await S(() => { const r = document.querySelector('.menu-in').getBoundingClientRect(); return { t: r.top, b: r.bottom, h: innerHeight }; });
    assert.ok(mm.t >= 0 && mm.b <= mm.h + 0.5, tag + ': меню помещается (' + mm.t.toFixed(0) + '…' + mm.b.toFixed(0) + ' из ' + mm.h + ')');
  }
  ok('раскладка на 8 размерах экрана от 320×568 до планшета 800×1280');
  await page.setViewportSize({ width: 412, height: 915 });

  console.log('режимы');
  {
    await calm('sprint');
    // почти до конца — ускоренно, последние ряды — «вживую», чтобы оболочка сама увидела финал
    await S(() => { var st = KV._dbg.st, g = 0; while (!st.over && st.rows < 24 && g++ < 400) fastPlay(1); });
    await S(() => { window.__live = setInterval(function () { var st = KV._dbg.st; if (!st || st.over) { clearInterval(window.__live); return; } if (st.phase === 'play' && st.act) { botMove(st); KVCore.hardDrop(st); } }, 45); });
    await page.waitForFunction(() => KV._dbg.st.over, null, { timeout: 30000 });
    const s = await S(() => ({ over: KV._dbg.st.over, won: KV._dbg.st.won, rows: KV._dbg.st.rows, time: KV._dbg.st.time }));
    assert.ok(s.over, 'спринт заканчивается');
    assert.ok(s.won && s.rows >= 30, 'бот собирает 30 рядов: ' + s.rows);
    await page.waitForTimeout(1800);
    assert.strictEqual(await S(() => !document.getElementById('over').classList.contains('hidden')), true, 'экран итога показан');
    await tapEl('#overMenuBtn'); await page.waitForTimeout(150);
    assert.strictEqual(await S(() => KV._dbg.data.best.sprint > 0), true, 'время спринта записано в рекорды');
    ok('спринт: 30 рядов собраны, победа, рекорд записан, экран итога открывается');
  }
  {
    await calm('zen');
    await S(() => { var C = KVCore, st = KV._dbg.st; for (var i = 0; i < 60; i++) { C.hardDrop(st); var g = 0; while (st.phase !== 'play' && g++ < 3000) C.update(st, 16); } st.ev.length = 0; KV._dbg.st = st; });
    const z = await S(() => ({ over: KV._dbg.st.over, phase: KV._dbg.st.phase, act: !!KV._dbg.st.act }));
    assert.strictEqual(z.over, false, 'в дзене поле очищается, игра не кончается');
    assert.ok(z.act, 'после очистки поля появляется новый камень');
    ok('дзен: переполненное поле очищается, игра продолжается');
  }

  await page.waitForTimeout(300);
  await browser.close();
  if (errs.length) { console.log('ошибки на странице:\n' + errs.join('\n')); process.exit(1); }
  console.log('\nпройдено проверок: ' + passed + ', ошибок на странице нет');
})().catch(e => { console.error('\n✗ ' + (e && e.message || e)); process.exit(1); });
