import test from 'node:test';
import assert from 'node:assert/strict';
import * as g from '../src/geometry.ts';
import type { Pt, Quad } from '../src/geometry.ts';
import { DOOR, SHEET, rectQuad, truePosition, trueQuad, trueWall, type Camera, type Rect } from '../scripts/room.ts';

const near = (a: number, b: number, tol = 1e-6, msg?: string) =>
  assert.ok(Math.abs(a - b) <= tol, `${msg ?? ''} expected ${b}, got ${a}`);
const nearPt = (a: Pt | null, b: Pt, tol = 1e-6) => { assert.ok(a); near(a.x, b.x, tol); near(a.y, b.y, tol); };

const view = (yaw: number, pitch = 4, roll = 0): Camera => {
  // stand so that the middle of the wall stays in view
  const away = 3600, r = (yaw * Math.PI) / 180;
  return { pos: [1700 - away * Math.sin(r), 1300, away * Math.cos(r)], yaw, pitch, roll, focal: 1500, width: 2000, height: 1500 };
};
const POSTER: Rect = { x: 2100, y: 500, width: 609.6, height: 914.4 };

test('homography with a hand-worked answer', () => {
  // x' = (100x + 50) / (x + 1), y' = 100y / (x + 1)
  const q: Quad = [{ x: 50, y: 0 }, { x: 75, y: 0 }, { x: 75, y: 50 }, { x: 50, y: 100 }];
  const m = g.unitSquareToQuad(q)!;
  [100, 0, 50, 0, 100, 0, 1, 0, 1].forEach((v, i) => near(m[i], v, 1e-9, `m[${i}]`));
  nearPt(g.project(m, { x: 0.5, y: 0.5 }), { x: 100 / 1.5, y: 50 / 1.5 });
  nearPt(g.project(m, { x: 3, y: 1 }), { x: 87.5, y: 25 });
  assert.equal(g.project(m, { x: -1, y: 0 }), null, 'on the horizon');
  assert.equal(g.project(m, { x: -2, y: 0 }), null, 'beyond the horizon');
});

test('homography between two general quads hits all four corners', () => {
  const a: Quad = [{ x: 3, y: 4 }, { x: 90, y: 10 }, { x: 80, y: 70 }, { x: 5, y: 60 }];
  const b: Quad = [{ x: 200, y: 100 }, { x: 400, y: 150 }, { x: 380, y: 420 }, { x: 180, y: 380 }];
  const m = g.homography(a, b)!;
  a.forEach((p, i) => nearPt(g.project(m, p), b[i], 1e-8));
});

test('the inverse undoes the homography, and a singular matrix gives null', () => {
  const c = g.calibrateQuad(trueQuad(view(35), SHEET), 210, 297)!;
  const id = g.multiply(c.toImage, c.toWall);
  [1, 0, 0, 0, 1, 0, 0, 0, 1].forEach((v, i) => near(id[i], v, 1e-6));
  assert.equal(g.invert([1, 2, 3, 2, 4, 6, 1, 1, 1]), null);
});

for (const [yaw, pitch, roll] of [[0, 0, 0], [28, 4, 0], [-40, 10, 0], [55, -8, 3], [20, 15, -5]])
  test(`exact marks give exact sizes: camera turned ${yaw}, tilted ${pitch}, rolled ${roll}`, () => {
    const cam = view(yaw, pitch, roll);
    for (const ref of [SHEET, DOOR]) {
      const c = g.calibrateQuad(trueQuad(cam, ref), ref.width, ref.height)!;
      const wall = g.projectAll(c.toWall, trueQuad(cam, POSTER))!;
      near(g.quadWidth(wall), 609.6, 1e-5); near(g.quadHeight(wall), 914.4, 1e-5);
      nearPt(wall[0], { x: POSTER.x - ref.x, y: POSTER.y - ref.y }, 1e-5);
      // and forwards: a frame placed at that spot lands on the true pixels
      const drawn = g.projectAll(c.toImage, rectQuad({ ...POSTER, x: POSTER.x - ref.x, y: POSTER.y - ref.y }))!;
      drawn.forEach((p, i) => nearPt(p, trueQuad(cam, POSTER)[i], 1e-6));
    }
  });

test('the test camera agrees with itself', () => {
  const cam = view(33, 6, 2);
  nearPt(trueWall(cam, truePosition(cam, { x: 1234, y: 567 })), { x: 1234, y: 567 }, 1e-8);
});

test('two-point mode is right straight on and wrong at an angle', () => {
  const measure = (cam: Camera) => {
    const q = trueQuad(cam, SHEET);
    const c = g.calibrateTwoPoint(q[0], q[1], 210)!;
    return g.quadWidth(g.projectAll(c.toWall, trueQuad(cam, POSTER))!);
  };
  near(measure(view(0, 0)), 609.6, 1e-6);
  assert.ok(Math.abs(measure(view(30, 0)) - 609.6) > 30);
});

const photo = { width: 2000, height: 1500 };
const codes = (q: Pt[], w = 210, h = 297) => g.checkMarks(q, w, h, photo).map((i) => `${i.level}:${i.code}`);

test('bad marks are stopped', () => {
  const p = (x: number, y: number): Pt => ({ x, y });
  assert.deepEqual(codes([p(0, 0), p(100, 0), p(200, 0), p(100, 200)]), ['stop:in-line']);
  assert.deepEqual(codes([p(0, 0), p(100, 0.5), p(200, 0), p(100, 200)]), ['stop:in-line']);
  assert.deepEqual(codes([p(100, 0), p(0, 0), p(0, 150), p(100, 150)]), ['stop:mirrored']);
  assert.deepEqual(codes([p(0, 0), p(100, 150), p(100, 0), p(0, 150)]), ['stop:crossed']);
  assert.deepEqual(codes([p(0, 0), p(100, 0), p(30, 30), p(0, 100)]), ['stop:crossed']);
  assert.deepEqual(codes([p(5, 5), p(5, 5), p(5, 5), p(5, 5)]), ['stop:too-small']);
  assert.deepEqual(codes(trueQuad(view(20), SHEET), 0, 297), ['stop:invalid-size']);
  assert.deepEqual(codes(trueQuad(view(20), SHEET), NaN, 297), ['stop:invalid-size']);
  assert.equal(g.calibrateQuad([p(0, 0), p(100, 0), p(200, 0), p(100, 200)], 210, 297), null);
  assert.equal(g.calibrateTwoPoint(p(1, 1), p(1, 1), 100), null);
});

test('poor marks get a warning', () => {
  const p = (x: number, y: number): Pt => ({ x, y });
  assert.deepEqual(codes([p(0, 0), p(300, 0), p(305, 40), p(200, 30)], 600, 80).includes('warn:nearly-in-line'), true);
  const far: Camera = { ...view(10), focal: 500 };
  assert.deepEqual(codes(trueQuad(far, SHEET)), ['warn:small']);
});

test('swapped width and height are noticed, and good marks are left alone', () => {
  for (const yaw of [0, 20, -45, 60]) {
    const q = trueQuad(view(yaw), DOOR);
    assert.deepEqual(codes(q, DOOR.width, DOOR.height), [], `yaw ${yaw}`);
    assert.deepEqual(codes(q, DOOR.height, DOOR.width), ['warn:shape'], `yaw ${yaw}`);
  }
});

const sizeEstimate = (cam: Camera, ref: Rect, target: Rect, slip: number, marks = trueQuad(cam, ref) as Pt[]) =>
  g.estimate({ marks, widthMm: ref.width, heightMm: ref.height, probes: trueQuad(cam, target), measure: g.quadWidth, slip });

test('the error estimate matches a case that can be worked by hand', () => {
  // Two marks 100 px apart, length 1000 mm, measuring 300 px. A slip of 1 px
  // along the line changes the length by 1%, and there are two marks.
  const e = g.estimate({
    marks: [{ x: 0, y: 0 }, { x: 100, y: 0 }], widthMm: 1000, heightMm: 0,
    probes: [{ x: 0, y: 50 }, { x: 300, y: 50 }], measure: ([a, b]) => g.dist(a, b), slip: 1,
  });
  near(e.value, 3000, 1e-9);
  near(e.plusMinus, 2 * Math.SQRT2 * 30, 0.02);
});

test('the error estimate grows with slip and distance and shrinks with a larger reference', () => {
  const cam = view(28);
  const at = (x: number) => sizeEstimate(cam, SHEET, { ...POSTER, x }, 1).plusMinus;
  assert.ok(at(2100) > at(1500) * 1.2 && at(2800) > at(2100) * 1.2);
  near(sizeEstimate(cam, SHEET, POSTER, 2).plusMinus / sizeEstimate(cam, SHEET, POSTER, 1).plusMinus, 2, 0.1);
  assert.ok(sizeEstimate(cam, DOOR, POSTER, 1).plusMinus < sizeEstimate(cam, SHEET, POSTER, 1).plusMinus / 2);
});

test('about 19 in 20 random slips fall inside the give or take', () => {
  let seed = 12345;
  const random = () => ((seed = (seed * 1103515245 + 12345) & 0x7fffffff) + 1) / 0x80000001;
  const normal = () => Math.sqrt(-2 * Math.log(random())) * Math.cos(2 * Math.PI * random());
  const slip = g.typicalSlip(photo);
  const seen: string[] = [];
  for (const [name, yaw, ref] of [['sheet', 0, SHEET], ['sheet', 28, SHEET], ['sheet', 45, SHEET], ['door', 28, DOOR]] as const) {
    const cam = view(yaw), n = 4000;
    let inside = 0;
    for (let i = 0; i < n; i++) {
      const marks = trueQuad(cam, ref).map((p) => ({ x: p.x + normal() * slip, y: p.y + normal() * slip }));
      const e = sizeEstimate(cam, ref, POSTER, slip, marks);
      if (Math.abs(e.value - POSTER.width) <= e.plusMinus) inside++;
    }
    seen.push(`${name} at ${yaw} degrees: ${((100 * inside) / n).toFixed(1)}%`);
    assert.ok(inside / n > 0.92 && inside / n < 0.985, seen.join(', '));
  }
  console.log('Share of random slips inside the range:', seen.join('; '));
});

test('an estimate that cannot be made is infinite, not zero', () => {
  const e = g.estimate({ marks: [{ x: 0, y: 0 }, { x: 0.5, y: 0 }, { x: 0.5, y: 0.5 }, { x: 0, y: 0.5 }], widthMm: 10, heightMm: 10, probes: [{ x: 0, y: 0 }, { x: 9, y: 0 }], measure: ([a, b]) => g.dist(a, b), slip: 2 });
  assert.equal(e.plusMinus, Infinity);
});

test('gaps between frames, level and turned', () => {
  const boxes = [{ cx: 0, cy: 0, width: 300, height: 400 }, { cx: 380, cy: 20, width: 300, height: 400 }, { cx: 0, cy: 450, width: 300, height: 400 }, { cx: 800, cy: 0, width: 300, height: 400 }];
  const list = g.gaps(boxes);
  assert.deepEqual(list.map((x) => [x.a, x.b, x.direction, x.size]), [[0, 1, 'across', 80], [0, 2, 'down', 50], [1, 3, 'across', 120]]);
  const angle = 0.1;
  const turned = boxes.map((b) => { const c = g.rotate({ x: b.cx, y: b.cy }, angle); return { ...b, cx: c.x, cy: c.y }; });
  g.gaps(turned, angle).forEach((x, i) => { near(x.size, list[i].size, 1e-9); near(g.dist(x.from, x.to), x.size, 1e-9); });
  assert.deepEqual(g.gaps([boxes[0], { ...boxes[0], cx: 100 }]), [], 'overlapping frames have no gap');
});

test('height above a line does not depend on the order of its ends', () => {
  const a = { x: 0, y: 1000 }, b = { x: 2000, y: 1000 };
  near(g.heightAbove({ x: 500, y: 400 }, a, b), 600); near(g.heightAbove({ x: 500, y: 400 }, b, a), 600);
  near(g.heightAbove({ x: 500, y: 1100 }, a, b), -100);
});
