/** Second-object check, layouts, snapping, nail points and undo. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { arrange, boxCorners, calibrateQuad, checkLength, gaps, hangPoint, levelOffset, project, rotate, snapToGap, type Box, type Mat3, type Pt, type Quad } from '../src/geometry.ts';
import { History } from '../src/history.ts';

/** A wall seen from one side: a made-up but valid camera. */
const VIEW: Mat3 = [0.31, 0.02, 420, -0.04, 0.33, 260, -0.00009, 0.00002, 1];
const see = (p: Pt) => project(VIEW, p)!;
const door: Quad = [{ x: 0, y: 0 }, { x: 820, y: 0 }, { x: 820, y: 2040 }, { x: 0, y: 2040 }];
const marks = door.map(see);
const near = (a: number, b: number, by = 1e-6) => assert.ok(Math.abs(a - b) <= by, `${a} is not within ${by} of ${b}`);

test('a second known length agrees when the marks are right', () => {
  const ends: [Pt, Pt] = [see({ x: 1500, y: 900 }), see({ x: 2700, y: 900 })];
  const r = checkLength({ marks, widthMm: 820, heightMm: 2040, ends, lengthMm: 1200, slip: 1 })!;
  near(r.measured, 1200, 1e-6); near(r.difference, 0, 1e-6);
  assert.ok(r.within && r.plusMinus > 1 && r.plusMinus < 200);
});

test('a second known length shows up a wrong size or a moved corner', () => {
  const ends: [Pt, Pt] = [see({ x: 1500, y: 900 }), see({ x: 2700, y: 900 })];
  const wrongSize = checkLength({ marks, widthMm: 920, heightMm: 2040, ends, lengthMm: 1200, slip: 1 })!;
  assert.equal(wrongSize.within, false);
  near(wrongSize.measured, 1200 * 920 / 820, 1e-6); near(wrongSize.difference, wrongSize.measured - 1200, 1e-9);
  const moved = marks.map((p, i) => (i === 1 ? { x: p.x + 14, y: p.y - 9 } : p));
  const badCorner = checkLength({ marks: moved, widthMm: 820, heightMm: 2040, ends, lengthMm: 1200, slip: 1 })!;
  assert.equal(badCorner.within, false);
  assert.ok(Math.abs(badCorner.difference) > badCorner.plusMinus);
});

test('the check refuses a missing length and unusable marks', () => {
  const ends: [Pt, Pt] = [{ x: 500, y: 500 }, { x: 800, y: 500 }];
  assert.equal(checkLength({ marks, widthMm: 820, heightMm: 2040, ends, lengthMm: 0, slip: 1 }), null);
  assert.equal(checkLength({ marks, widthMm: 820, heightMm: 2040, ends, lengthMm: NaN, slip: 1 }), null);
  const crossed = [marks[0], marks[2], marks[1], marks[3]];
  assert.equal(checkLength({ marks: crossed, widthMm: 820, heightMm: 2040, ends, lengthMm: 500, slip: 1 }), null);
});

const sizes = [{ width: 400, height: 500 }, { width: 300, height: 300 }, { width: 600, height: 450 }, { width: 200, height: 700 }, { width: 350, height: 350 }];
const boxes = (pts: Pt[], s = sizes): Box[] => pts.map((p, i) => ({ cx: p.x, cy: p.y, ...s[i] }));
const bounds = (b: Box[]) => ({ l: Math.min(...b.map((v) => v.cx - v.width / 2)), r: Math.max(...b.map((v) => v.cx + v.width / 2)), t: Math.min(...b.map((v) => v.cy - v.height / 2)), b: Math.max(...b.map((v) => v.cy + v.height / 2)) });

test('a row has the same gap between neighbours and is centred', () => {
  const b = boxes(arrange(sizes, 'row', 60, { x: 1000, y: -200 }));
  for (let i = 1; i < b.length; i++) near(b[i].cx - b[i].width / 2 - (b[i - 1].cx + b[i - 1].width / 2), 60);
  for (const v of b) near(v.cy, -200);
  const e = bounds(b); near((e.l + e.r) / 2, 1000);
  const found = gaps(b).filter((x) => x.direction === 'across');
  assert.equal(found.length, 4); for (const x of found) near(x.size, 60);
});

test('a grid keeps the gap between columns and rows and centres each frame in its cell', () => {
  const b = boxes(arrange(sizes, 'grid', 40)); // 3 columns, 2 rows
  near(b[0].cx, b[3].cx); near(b[1].cx, b[4].cx); near(b[0].cy, b[1].cy); near(b[1].cy, b[2].cy); near(b[3].cy, b[4].cy);
  const colW = [400, 350, 600], rowH = [500, 700];
  near(b[1].cx - b[0].cx, colW[0] / 2 + 40 + colW[1] / 2); near(b[2].cx - b[1].cx, colW[1] / 2 + 40 + colW[2] / 2);
  near(b[3].cy - b[0].cy, rowH[0] / 2 + 40 + rowH[1] / 2);
  const e = bounds(b); near((e.l + e.r) / 2, 0); near((e.t + e.b) / 2, 0);
  for (let i = 0; i < b.length; i++) for (let j = i + 1; j < b.length; j++) // nothing overlaps
    assert.ok(Math.abs(b[i].cx - b[j].cx) >= (b[i].width + b[j].width) / 2 + 40 - 1e-6 || Math.abs(b[i].cy - b[j].cy) >= (b[i].height + b[j].height) / 2 + 40 - 1e-6);
  const four = boxes(arrange(sizes.slice(0, 4), 'grid', 40), sizes.slice(0, 4));
  near(four[0].cx, four[2].cx); near(four[1].cx, four[3].cx); // two by two
});

test('steps climb by the same amount and keep the gap across', () => {
  const b = boxes(arrange(sizes, 'steps', 50));
  for (let i = 1; i < b.length; i++) {
    near(b[i - 1].cy - b[i].cy, 0.4 * 300);
    near(b[i].cx - b[i].width / 2 - (b[i - 1].cx + b[i - 1].width / 2), 50);
  }
});

test('layouts handle one frame, none, and a zero gap', () => {
  assert.deepEqual(arrange([], 'row', 50), []);
  for (const kind of ['row', 'grid', 'steps'] as const) assert.deepEqual(arrange([sizes[0]], kind, 50, { x: 7, y: 9 }), [{ x: 7, y: 9 }]);
  const b = boxes(arrange(sizes, 'row', 0));
  near(b[1].cx - b[1].width / 2, b[0].cx + b[0].width / 2);
});

test('dragging snaps to the gap and to a neighbour\'s line, only when close', () => {
  const fixed: Box = { cx: 0, cy: 0, width: 400, height: 500 };
  const moving = (cx: number, cy: number): Box => ({ cx, cy, width: 300, height: 300 });
  assert.deepEqual(snapToGap([fixed, moving(407, 6)], 1, 50, 10), { x: 400, y: 0 }); // 200 + 50 + 150, middles in line
  assert.deepEqual(snapToGap([fixed, moving(-395, 94)], 1, 50, 10), { x: -400, y: 100 }); // left side, bottom edges in line
  assert.deepEqual(snapToGap([fixed, moving(46, -444)], 1, 50, 10), { x: 50, y: -450 }); // above, right edges in line
  assert.deepEqual(snapToGap([fixed, moving(430, 40)], 1, 50, 10), { x: 430, y: 40 }); // too far: left alone
  assert.deepEqual(snapToGap([fixed, moving(404, 700)], 1, 50, 10), { x: 404, y: 700 }); // not beside it, and no line near
  assert.deepEqual(snapToGap([moving(5, 5)], 0, 50, 10), { x: 5, y: 5 });
  assert.deepEqual(snapToGap([fixed, moving(407, 6)], 1, 50, 0), { x: 407, y: 6 }); // no tolerance, no snap
});

test('nail points and level offsets follow the turned frame', () => {
  const b: Box = { cx: 1000, cy: 800, width: 600, height: 900 };
  assert.deepEqual(hangPoint(b), { x: 1000, y: 350 });
  assert.deepEqual(hangPoint(b, 60), { x: 1000, y: 410 });
  const angle = 0.1, top = boxCorners(b, angle), p = hangPoint(b, 0, angle);
  near(p.x, (top[0].x + top[1].x) / 2); near(p.y, (top[0].y + top[1].y) / 2);
  const o = levelOffset({ x: 100, y: 100 }, { x: 400, y: 60 });
  assert.deepEqual(o, { right: 300, down: -40 });
  const step = rotate({ x: 250, y: 0 }, angle), turned = levelOffset(p, { x: p.x + step.x, y: p.y + step.y }, angle);
  near(turned.right, 250); near(turned.down, 0);
});

test('undo and redo walk back and forward through changes', () => {
  const h = new History('a');
  assert.equal(h.undo(), null); assert.equal(h.canUndo, false);
  assert.equal(h.commit('a'), false, 'no change is not a step');
  assert.ok(h.commit('b')); assert.ok(h.commit('c'));
  assert.equal(h.undo(), 'b'); assert.equal(h.undo(), 'a'); assert.equal(h.undo(), null);
  assert.equal(h.redo(), 'b'); assert.ok(h.canRedo);
  assert.ok(h.commit('d')); assert.equal(h.canRedo, false, 'a new change drops what was undone');
  assert.equal(h.redo(), null); assert.equal(h.undo(), 'b');
});

test('quick changes of one kind are one step, and history has a limit', () => {
  const h = new History('0');
  h.commit('1', 'nudge', 1000); h.commit('2', 'nudge', 1400); h.commit('3', 'nudge', 2000);
  assert.equal(h.undo(), '0', 'three arrow presses undo together');
  h.redo();
  h.commit('4', 'nudge', 9000); h.commit('5', 'type', 9100);
  assert.equal(h.undo(), '4'); assert.equal(h.undo(), '3', 'a pause or another kind of change starts a new step');
  const small = new History('0', 3);
  for (const s of ['1', '2', '3', '4', '5']) small.commit(s);
  assert.deepEqual([small.undo(), small.undo(), small.undo(), small.undo()], ['4', '3', '2', null]);
  small.reset('x'); assert.equal(small.canUndo || small.canRedo, false);
  small.rebase('y'); assert.equal(small.commit('y'), false); assert.equal(small.canUndo, false);
});
