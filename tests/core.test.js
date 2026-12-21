// Тесты ядра: node --test tests/
'use strict';
const test = require('node:test');
const assert = require('node:assert');
const C = require('../web/src/core.js');
const { W, H, HID } = C;

function run(st, ms) { for (let t = 0; t < ms; t += 16) C.update(st, 16); }
function settleAll(st) { let g = 0; while (st.phase !== 'play' && !st.over && g++ < 4000) C.update(st, 16); }
function empty(st) { for (let i = 0; i < W * H; i++) st.grid[i] = null; }
function put(st, x, y, s, c, g) { st.grid[y * W + x] = { s: s, c: c || 0, g: g || 0 }; }
function count(st) { let n = 0; for (let i = 0; i < W * H; i++) if (st.grid[i]) n++; return n; }
function setActive(st, t, x, y, r) { st.act = { t: t, g: -1, r: r || 0, x: x, y: y, c: C.SHAPES[t].c }; st.phase = 'play'; st.gt = 0; st.lt = 0; }

// простой бот: перебирает повороты и столбцы, выбирает укладку с меньшим числом дыр
function botMove(st) {
  const a = st.act; if (!a) return;
  let best = null;
  for (let r = 0; r < 4; r++) for (let x = -3; x < W + 1; x++) {
    if (!C.fits(st, a.t, r, x, a.y)) continue;
    let y = a.y; while (C.fits(st, a.t, r, x, y + 1)) y++;
    const cells = C.cellsOf(a.t, r).map(c => [x + c[0], y + c[1]]);
    const occ = (cx, cy) => cy >= H || cx < 0 || cx >= W || !!st.grid[cy * W + cx] || cells.some(c => c[0] === cx && c[1] === cy);
    let holes = 0, hsum = 0, full = 0;
    for (const c of cells) { if (!occ(c[0], c[1] + 1)) holes++; hsum += (H - c[1]); }
    for (let yy = 0; yy < H; yy++) { let f = true; for (let xx = 0; xx < W; xx++) if (!occ(xx, yy)) { f = false; break; } if (f) full++; }
    const sc = holes * 8 + hsum * 0.6 - full * 12;
    if (!best || sc < best.sc) best = { sc, r, x };
  }
  if (!best) return;
  let guard = 0;
  while (a.r !== best.r && guard++ < 4) if (!C.rotate(st, 1)) break;
  guard = 0;
  while (st.act && st.act.x !== best.x && guard++ < 12) if (!C.move(st, best.x > st.act.x ? 1 : -1)) break;
}

function checkInvariants(st) {
  // после завершения лавины: нет полных рядов и нет висящих осколков
  assert.strictEqual(C.fullRows(st).length, 0, 'полных рядов не осталось');
  const copy = C.deserialize(C.serialize(st));
  assert.strictEqual(C.settle(copy), 0, 'нет висящих осколков');
  for (let i = 0; i < W * H; i++) {
    const g = st.grid[i];
    if (g) { assert.ok(g.s > 0 && g.c >= 0 && g.c <= 10); assert.ok(!g.d, 'смещения анимации сброшены'); }
  }
  if (st.act) assert.ok(C.fits(st, st.act.t, st.act.r, st.act.x, st.act.y), 'активный камень не пересекает поле');
  assert.ok(st.energy >= 0 && st.energy <= C.ENERGY_MAX);
  assert.ok(Number.isFinite(st.score) && st.score >= 0);
}

test('камни: размер, связность, четыре поворота возвращают исходную форму', () => {
  for (const k of Object.keys(C.SHAPES)) {
    const s = C.SHAPES[k], base = C.cellsOf(k, 0);
    assert.strictEqual(base.length, s.size);
    assert.ok(s.size >= 1 && s.size <= 5, k);
    // связность
    const seen = new Set([0]), q = [0];
    while (q.length) { const i = q.pop(); base.forEach((c, j) => { if (!seen.has(j) && Math.abs(c[0] - base[i][0]) + Math.abs(c[1] - base[i][1]) === 1) { seen.add(j); q.push(j); } }); }
    assert.strictEqual(seen.size, base.length, k + ' связный');
    for (let r = 0; r < 4; r++) for (const c of C.cellsOf(k, r)) assert.ok(c[0] >= 0 && c[0] < s.n && c[1] >= 0 && c[1] < s.n);
    assert.deepStrictEqual(C.cellsOf(k, 4), C.cellsOf(k, 0));
  }
});

test('одинаковое зерно — одинаковая последовательность камней', () => {
  const a = C.newGame('marathon', 7), b = C.newGame('marathon', 7);
  for (let i = 0; i < 60; i++) { assert.strictEqual(a.act.t, b.act.t); C.hardDrop(a); C.hardDrop(b); settleAll(a); settleAll(b); if (a.over) break; }
  assert.strictEqual(a.score, b.score);
});

test('собранный ряд исчезает, очки и счётчик рядов растут', () => {
  const st = C.newGame('marathon', 1); empty(st);
  for (let x = 0; x < W - 1; x++) put(st, x, H - 1, 100 + x);
  setActive(st, 'I3', W - 2, 5, 1); // вертикальный: клетки в столбце x+1
  assert.ok(C.hardDrop(st));
  assert.strictEqual(st.phase, 'clear');
  settleAll(st);
  assert.strictEqual(st.rows, 1);
  assert.strictEqual(count(st), 2, 'остались две клетки камня');
  assert.ok(st.grid[(H - 1) * W + (W - 1)] && st.grid[(H - 2) * W + (W - 1)], 'остаток упал на дно');
  assert.ok(st.score >= 100);
  checkInvariants(st);
});

test('лавина: осколок падает в дыру и собирает второй ряд', () => {
  const st = C.newGame('marathon', 1); empty(st);
  // нижний ряд: дыра в столбце 0; ряд над ним: дыра в столбце 8
  for (let x = 1; x < W; x++) put(st, x, H - 1, 200 + x);
  for (let x = 0; x < W - 1; x++) put(st, x, H - 2, 300 + x);
  // над дырой нижнего ряда стоит столбик из отдельных камней: (0,H-2) уже есть, (0,H-3) — ещё один
  put(st, 0, H - 3, 400);
  // камень закрывает дыру во втором ряду: ряд H-2 собран; после него (0,H-3) падает... ряд H-1 всё ещё с дырой
  // поэтому делаем иначе: дыра нижнего ряда закрывается осколком сверху после очистки H-2
  setActive(st, 'I3', W - 2, 5, 1); // столбец 8, займёт H-2, H-3, H-4? нет — H-1 занят, встанет на H-2..H-4
  C.hardDrop(st);
  settleAll(st);
  // ряд H-2 собран (шаг 1); клетка (0,H-3) падает в (0,H-2)->(0,H-1)? (0,H-1) пуст -> падает до дна, собирая ряд H-1 (шаг 2)
  assert.strictEqual(st.rows, 2, 'собрано два ряда');
  assert.strictEqual(st.maxChain, 2, 'лавина из двух шагов');
  checkInvariants(st);
});

test('сцепленные осколки падают вместе', () => {
  const st = C.newGame('marathon', 1); empty(st);
  // два куска держат друг друга «в замок», под ними пусто
  // A: (2,5),(2,6),(3,6)   B: (3,5),(4,5),(4,6) + (3,7)? — B лежит на A в (3,5) над (3,6), A лежит на B? нет.
  // Замок: A = (1,5),(2,5),(2,7),(1,7),(1,6)  — скоба «С»;  B = (2,6),(3,6) — язычок внутри скобы
  [[1, 5], [2, 5], [1, 6], [1, 7], [2, 7]].forEach(c => put(st, c[0], c[1], 1));
  [[2, 6], [3, 6]].forEach(c => put(st, c[0], c[1], 2));
  const md = C.settle(st);
  assert.strictEqual(md, H - 1 - 7, 'упали до дна вместе');
  assert.ok(st.grid[(H - 1) * W + 1] && st.grid[(H - 2) * W + 3]);
});

test('расколотый камень получает разные номера кусков', () => {
  const st = C.newGame('marathon', 1); empty(st);
  put(st, 4, H - 1, 5); put(st, 4, H - 3, 5); // один камень, середина вырезана
  C.settle(st);
  const a = st.grid[(H - 1) * W + 4], b = st.grid[(H - 2) * W + 4];
  assert.ok(a && b);
  assert.notStrictEqual(a.s, b.s);
});

test('карман: обмен один раз за камень', () => {
  const st = C.newGame('marathon', 3);
  const t0 = st.act.t, t1 = st.queue[0].t;
  assert.ok(C.hold(st));
  assert.strictEqual(st.pocket.t, t0);
  assert.strictEqual(st.act.t, t1);
  assert.ok(!C.hold(st), 'второй раз нельзя');
  C.hardDrop(st); settleAll(st);
  const t2 = st.act.t;
  assert.ok(C.hold(st));
  assert.strictEqual(st.act.t, t0);
  assert.strictEqual(st.pocket.t, t2);
});

test('метеор: тратит заряд, выбивает воронку, камень возвращается в очередь', () => {
  const st = C.newGame('marathon', 5); empty(st);
  for (let y = H - 5; y < H; y++) for (let x = 0; x < W; x++) if (x !== 0) put(st, x, y, 1000 + y * W + x);
  const before = count(st), cur = st.act.t;
  assert.ok(!C.useMeteor(st), 'без заряда нельзя');
  st.energy = C.ENERGY_MAX;
  assert.ok(C.useMeteor(st));
  assert.strictEqual(st.act.t, 'M');
  assert.strictEqual(st.queue[0].t, cur);
  assert.strictEqual(st.energy, 0);
  assert.ok(!C.hold(st), 'метеор нельзя убрать в карман');
  C.hardDrop(st);
  assert.strictEqual(st.phase, 'blast');
  settleAll(st);
  assert.ok(count(st) < before - 10, 'воронка выбита: ' + (before - count(st)));
  assert.strictEqual(st.act.t, cur, 'после метеора вернулся прежний камень');
  checkInvariants(st);
});

test('фиксация: камень на земле встаёт через полсекунды, подвигать можно ограниченное число раз', () => {
  const st = C.newGame('marathon', 9); empty(st);
  setActive(st, 'O4', 3, H - 2, 0);
  run(st, 300); assert.ok(st.act && st.act.t === 'O4', 'ещё не зафиксирован');
  C.move(st, 1); run(st, 300); assert.ok(count(st) === 0, 'сдвиг продлил время');
  run(st, 320); assert.strictEqual(count(st), 4, 'зафиксирован');
  // бесконечно тянуть нельзя
  empty(st); setActive(st, 'O4', 3, H - 2, 0); st.resets = 0; st.lowY = H - 2;
  let n = 0;
  while (count(st) === 0 && n < 400) { C.move(st, n % 2 ? 1 : -1); run(st, 200); n++; }
  assert.ok(n < 40, 'камень зафиксировался несмотря на постоянные сдвиги: ' + n);
});

test('поворот у стены: камень отталкивается, а не застревает', () => {
  const st = C.newGame('marathon', 2); empty(st);
  setActive(st, 'I4', -2, 8, 1); // вертикальный у левой стены (столбец 0)
  assert.ok(C.fits(st, 'I4', 1, -2, 8));
  assert.ok(C.rotate(st, 1), 'повернулся с отталкиванием');
  for (const c of C.cellsOf(st.act.t, st.act.r)) assert.ok(st.act.x + c[0] >= 0 && st.act.x + c[0] < W);
});

test('спринт заканчивается победой на 30 рядах', () => {
  const st = C.newGame('sprint', 11);
  let guard = 0;
  while (!st.over && guard++ < 3000) { botMove(st); C.hardDrop(st); settleAll(st); }
  assert.ok(st.over);
  if (st.won) assert.ok(st.rows >= C.SPRINT_ROWS);
  // проверяем сам механизм победы напрямую
  const s2 = C.newGame('sprint', 1); empty(s2); s2.rows = C.SPRINT_ROWS - 1;
  for (let x = 0; x < W - 1; x++) put(s2, x, H - 1, 100 + x);
  setActive(s2, 'I3', W - 2, 5, 1); C.hardDrop(s2); settleAll(s2);
  assert.ok(s2.over && s2.won);
});

test('дзен: поле переполнено — очищается, игра продолжается', () => {
  const st = C.newGame('zen', 4);
  let wiped = false, guard = 0;
  while (guard++ < 400) {
    C.hardDrop(st);
    if (st.ev.some(e => e.t === 'wipe')) wiped = true;
    st.ev.length = 0;
    settleAll(st);
    assert.ok(!st.over);
  }
  assert.ok(wiped, 'очистка поля случилась');
  assert.ok(st.act, 'игра идёт');
});

test('марафон без поворотов заканчивается (переполнение поля)', () => {
  const st = C.newGame('marathon', 4);
  let guard = 0;
  while (!st.over && guard++ < 400) { C.hardDrop(st); settleAll(st); }
  assert.ok(st.over && !st.won);
});

test('бот играет тысячи камней: инварианты держатся, уровень растёт', () => {
  let maxChain = 0, totalRows = 0, games = 0, stones = 0;
  for (let seed = 1; seed <= 12; seed++) {
    const st = C.newGame('marathon', seed * 7919);
    let guard = 0;
    while (!st.over && guard++ < 1500) {
      botMove(st);
      if (st.energy >= C.ENERGY_MAX && C.stackTop(st) > 10) { C.useMeteor(st); }
      if (guard % 7 === 0) { C.hold(st); botMove(st); }
      C.hardDrop(st);
      st.ev.length = 0;
      settleAll(st);
      if (!st.over) checkInvariants(st);
    }
    maxChain = Math.max(maxChain, st.maxChain); totalRows += st.rows; games++; stones += st.stones;
    assert.strictEqual(st.level, 1 + Math.floor(st.rows / C.ROWS_PER_LEVEL));
  }
  assert.ok(stones > 800, 'сыграно камней: ' + stones);
  assert.ok(totalRows > 150, 'собрано рядов: ' + totalRows);
  assert.ok(maxChain >= 2, 'лавины случаются: ' + maxChain);
  console.log('    бот: игр ' + games + ', камней ' + stones + ', рядов ' + totalRows + ', макс. лавина ×' + maxChain);
});

test('сохранение: после загрузки игра идёт так же, как без неё', () => {
  const a = C.newGame('marathon', 2024);
  for (let i = 0; i < 25; i++) { botMove(a); C.hardDrop(a); run(a, 100); }
  const b = C.deserialize(C.serialize(a));
  assert.ok(b);
  a.ev.length = 0;
  for (let i = 0; i < 40 && !a.over; i++) {
    botMove(a); botMove(b); C.hardDrop(a); C.hardDrop(b); settleAll(a); settleAll(b);
  }
  a.ev = []; b.ev = [];
  assert.deepStrictEqual(JSON.parse(C.serialize(b)), JSON.parse(C.serialize(a)));
  assert.strictEqual(C.deserialize('{"v":99}'), null, 'чужой формат отвергается');
});

test('скорость падения растёт с уровнем и не опускается ниже предела', () => {
  const st = C.newGame('marathon', 1);
  let prev = Infinity;
  for (let l = 1; l <= 30; l++) { st.level = l; const g = C.gravMs(st); assert.ok(g <= prev && g >= 45); prev = g; }
});
