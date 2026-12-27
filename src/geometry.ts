/**
 * Wall geometry. No UI code and no browser APIs in this file.
 *
 * Photo points are in pixels, x right and y down.
 * Wall points are in millimetres, x right and y down, measured from the top
 * left corner of the reference (the sheet, door or frame the customer marks).
 */

export interface Pt { x: number; y: number }
/** Top left, top right, bottom right, bottom left. */
export type Quad = [Pt, Pt, Pt, Pt];
/** 3x3 matrix, row by row. */
export type Mat3 = [number, number, number, number, number, number, number, number, number];

export interface Calibration {
  /** Wall millimetres to photo pixels. */
  toImage: Mat3;
  /** Photo pixels to wall millimetres. */
  toWall: Mat3;
}

export const dist = (a: Pt, b: Pt): number => Math.hypot(a.x - b.x, a.y - b.y);
export const mid = (a: Pt, b: Pt): Pt => ({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 });

export function multiply(a: Mat3, b: Mat3): Mat3 {
  const o = new Array(9).fill(0);
  for (let r = 0; r < 3; r++)
    for (let c = 0; c < 3; c++)
      for (let k = 0; k < 3; k++) o[r * 3 + c] += a[r * 3 + k] * b[k * 3 + c];
  return o as Mat3;
}

export function invert(m: Mat3): Mat3 | null {
  const [a, b, c, d, e, f, g, h, i] = m;
  const A = e * i - f * h, B = f * g - d * i, C = d * h - e * g;
  const det = a * A + b * B + c * C;
  if (!Number.isFinite(det) || det === 0) return null;
  return [
    A / det, (c * h - b * i) / det, (b * f - c * e) / det,
    B / det, (a * i - c * g) / det, (c * d - a * f) / det,
    C / det, (b * g - a * h) / det, (a * e - b * d) / det,
  ];
}

/**
 * Apply a homography. Returns null for a point on or beyond the horizon,
 * which has no position in the photo (or on the wall).
 */
export function project(m: Mat3, p: Pt): Pt | null {
  const w = m[6] * p.x + m[7] * p.y + m[8];
  if (!(w > 1e-9)) return null;
  return {
    x: (m[0] * p.x + m[1] * p.y + m[2]) / w,
    y: (m[3] * p.x + m[4] * p.y + m[5]) / w,
  };
}

/** Exact map from the unit square (0,0 1,0 1,1 0,1) to four points. */
export function unitSquareToQuad(q: Quad): Mat3 | null {
  const [p0, p1, p2, p3] = q;
  const dx1 = p1.x - p2.x, dx2 = p3.x - p2.x, dy1 = p1.y - p2.y, dy2 = p3.y - p2.y;
  const den = dx1 * dy2 - dx2 * dy1;
  if (!Number.isFinite(den) || den === 0) return null;
  const sx = p0.x - p1.x + p2.x - p3.x, sy = p0.y - p1.y + p2.y - p3.y;
  const g = (sx * dy2 - dx2 * sy) / den;
  const h = (dx1 * sy - sx * dy1) / den;
  return [
    p1.x - p0.x + g * p1.x, p3.x - p0.x + h * p3.x, p0.x,
    p1.y - p0.y + g * p1.y, p3.y - p0.y + h * p3.y, p0.y,
    g, h, 1,
  ];
}

/** The homography that takes four points to four other points. */
export function homography(from: Quad, to: Quad): Mat3 | null {
  const a = unitSquareToQuad(from), b = unitSquareToQuad(to);
  const ai = a && invert(a);
  return ai && b ? multiply(b, ai) : null;
}

/** Four marked corners of a rectangle of known size. Corrects the camera angle. */
export function calibrateQuad(corners: Quad, widthMm: number, heightMm: number): Calibration | null {
  if (!(widthMm > 0 && heightMm > 0) || !isConvex(corners)) return null;
  const u = unitSquareToQuad(corners);
  if (!u) return null;
  const toImage: Mat3 = [
    u[0] / widthMm, u[1] / heightMm, u[2],
    u[3] / widthMm, u[4] / heightMm, u[5],
    u[6] / widthMm, u[7] / heightMm, u[8],
  ];
  const toWall = invert(toImage);
  return toWall ? { toImage, toWall } : null;
}

/** Two marked points a known distance apart. Only right for a straight-on photo. */
export function calibrateTwoPoint(a: Pt, b: Pt, lengthMm: number): Calibration | null {
  const px = dist(a, b);
  if (!(lengthMm > 0) || !(px > 0)) return null;
  const s = px / lengthMm;
  return { toImage: [s, 0, a.x, 0, s, a.y, 0, 0, 1], toWall: [1 / s, 0, -a.x / s, 0, 1 / s, -a.y / s, 0, 0, 1] };
}

/** Calibrate from either four marks (width and height) or two marks (length). */
export function calibrate(marks: Pt[], widthMm: number, heightMm: number): Calibration | null {
  return marks.length === 4
    ? calibrateQuad(marks as Quad, widthMm, heightMm)
    : calibrateTwoPoint(marks[0], marks[1], widthMm);
}

const turn = (a: Pt, b: Pt, c: Pt) => (b.x - a.x) * (c.y - b.y) - (b.y - a.y) * (c.x - b.x);
const turns = (q: Quad) => q.map((p, i) => turn(q[(i + 3) % 4], p, q[(i + 1) % 4]));

/** True when the corners go clockwise and none of them is pushed inwards. */
export const isConvex = (q: Quad): boolean => turns(q).every((t) => t > 0);

export interface Issue {
  code: 'invalid-size' | 'mirrored' | 'crossed' | 'in-line' | 'nearly-in-line' | 'too-small' | 'small' | 'shape';
  /** "stop" means there is no usable answer. "warn" means the answer may be poor. */
  level: 'stop' | 'warn';
  message: string;
}

/** Look for problems with the marks before trusting the result. */
export function checkMarks(marks: Pt[], widthMm: number, heightMm: number, photo: { width: number; height: number }): Issue[] {
  const four = marks.length === 4;
  if (!(widthMm > 0) || (four && !(heightMm > 0)))
    return [{ code: 'invalid-size', level: 'stop', message: 'Enter the real measurements of what you marked.' }];
  const sides = marks.map((p, i) => dist(p, marks[(i + 1) % marks.length]));
  const shortest = Math.min(...sides);
  const issues: Issue[] = [];
  if (shortest < 8)
    return [{ code: 'too-small', level: 'stop', message: 'The marks are almost on top of each other. Move them apart, or use something larger on the wall.' }];
  if (four) {
    const q = marks as Quad;
    // sine of the angle at each corner: 0 means three corners in one line
    const sines = turns(q).map((t, i) => t / (sides[i] * sides[(i + 3) % 4]));
    if (sines.every((s) => s < 0))
      return [{ code: 'mirrored', level: 'stop', message: 'Left and right are swapped. Put each corner on the matching corner of the object.' }];
    if (Math.min(...sines.map(Math.abs)) < 0.03)
      return [{ code: 'in-line', level: 'stop', message: 'Three of the corners are in a line, so the angle of the wall cannot be worked out.' }];
    if (sines.some((s) => s < 0))
      return [{ code: 'crossed', level: 'stop', message: 'The corners cross over or fold inwards. Go round the object in order: top left, top right, bottom right, bottom left.' }];
    if (Math.min(...sines) < 0.25)
      issues.push({ code: 'nearly-in-line', level: 'warn', message: 'The corners are nearly in a line. The photo may be too side-on for a good result. Try one taken more from the front.' });
    const ratio = shapeRatio(q, widthMm, heightMm, photo);
    if (ratio && (ratio.max < 0.75 || ratio.min > 1.33))
      issues.push({ code: 'shape', level: 'warn', message: 'What you marked does not look like the shape you entered. Check that width and height are not swapped.' });
  }
  if (shortest < Math.max(40, 0.02 * Math.max(photo.width, photo.height)))
    issues.push({ code: 'small', level: 'warn', message: 'The object is small in this photo, so sizes further away from it will be less certain. A larger object, such as a door, gives a better result.' });
  return issues;
}

/**
 * How the marked shape compares with the entered width to height ratio.
 * 1 means a match. The lens is unknown, so this returns the range over
 * ordinary focal lengths, assuming the photo has not been heavily cropped.
 */
export function shapeRatio(q: Quad, widthMm: number, heightMm: number, photo: { width: number; height: number }) {
  const c = calibrateQuad(q, widthMm, heightMm);
  if (!c) return null;
  const [a, b, , d, e, , g, h] = c.toImage;
  const cx = photo.width / 2, cy = photo.height / 2, long = Math.max(photo.width, photo.height);
  let min = Infinity, max = 0;
  for (let k = 0.4; k <= 4; k *= 1.15) {
    const f = k * long;
    const r = Math.hypot((a - cx * g) / f, (d - cy * g) / f, g) / Math.hypot((b - cx * h) / f, (e - cy * h) / f, h);
    min = Math.min(min, r); max = Math.max(max, r);
  }
  return { min, max };
}

/** A typical slip when placing a mark by hand, in photo pixels. */
export const typicalSlip = (photo: { width: number; height: number }): number =>
  Math.max(0.75, Math.max(photo.width, photo.height) / 2000);

export interface Estimate { value: number; plusMinus: number }

export interface EstimateInput {
  marks: Pt[];
  widthMm: number;
  heightMm: number;
  /** Points fixed in the photo, such as the corners of a drawn frame. */
  probes: Pt[];
  /** Points in the photo that were also placed by hand, such as a floor line. */
  handProbes?: Pt[];
  /** The measurement to take from those points once they are on the wall. */
  measure: (wall: Pt[], handWall: Pt[]) => number;
  /** Typical slip of one mark in pixels (one standard deviation, x and y separately). */
  slip: number;
}

/**
 * How far a measurement could be off because the marks were placed by hand.
 *
 * Each mark is nudged by `slip` pixels left, right, up and down, and the
 * measurement is taken again each time. The changes are combined as
 * independent errors and doubled, which should cover about 19 cases in 20.
 */
export function estimate(input: EstimateInput): Estimate {
  const { marks, probes, handProbes = [], widthMm, heightMm, measure, slip } = input;
  const run = (m: Pt[], hand: Pt[]): number => {
    const c = calibrate(m, widthMm, heightMm);
    if (!c) return NaN;
    const onWall = (p: Pt) => project(c.toWall, p) ?? { x: NaN, y: NaN };
    return measure(probes.map(onWall), hand.map(onWall));
  };
  let sum = 0;
  const nudge = (list: Pt[], i: number, dx: number, dy: number) =>
    list.map((p, j) => (j === i ? { x: p.x + dx, y: p.y + dy } : p));
  for (const [dx, dy] of [[slip, 0], [0, slip]]) {
    marks.forEach((_, i) => {
      sum += ((run(nudge(marks, i, dx, dy), handProbes) - run(nudge(marks, i, -dx, -dy), handProbes)) / 2) ** 2;
    });
    handProbes.forEach((_, i) => {
      sum += ((run(marks, nudge(handProbes, i, dx, dy)) - run(marks, nudge(handProbes, i, -dx, -dy))) / 2) ** 2;
    });
  }
  const value = run(marks, handProbes);
  const plusMinus = 2 * Math.sqrt(sum);
  return { value, plusMinus: Number.isFinite(plusMinus) ? plusMinus : Infinity };
}

export interface Box { cx: number; cy: number; width: number; height: number }

/** Rotate a point about the wall origin. Used to level frames with a floor line. */
export function rotate(p: Pt, angle: number): Pt {
  const c = Math.cos(angle), s = Math.sin(angle);
  return { x: p.x * c - p.y * s, y: p.x * s + p.y * c };
}

/** Corners on the wall of a box whose sides are turned by `angle`. */
export function boxCorners(b: Box, angle = 0): Quad {
  return ([[-1, -1], [1, -1], [1, 1], [-1, 1]] as const).map(([sx, sy]) => {
    const r = rotate({ x: (sx * b.width) / 2, y: (sy * b.height) / 2 }, angle);
    return { x: b.cx + r.x, y: b.cy + r.y };
  }) as Quad;
}

/** Project all points, or null if any of them is beyond the horizon. */
export function projectAll<T extends Pt[]>(m: Mat3, pts: T): T | null {
  const out = pts.map((p) => project(m, p));
  return out.every(Boolean) ? (out as T) : null;
}

/** Average width and height of four wall points in corner order. */
export const quadWidth = (q: Pt[]): number => (dist(q[0], q[1]) + dist(q[3], q[2])) / 2;
export const quadHeight = (q: Pt[]): number => (dist(q[0], q[3]) + dist(q[1], q[2])) / 2;

/** Distance from a point to the endless line through a and b. Positive is above the line. */
export function heightAbove(p: Pt, a: Pt, b: Pt): number {
  const [l, r] = a.x <= b.x ? [a, b] : [b, a];
  return -((r.x - l.x) * (p.y - l.y) - (r.y - l.y) * (p.x - l.x)) / dist(l, r);
}

export interface Gap { a: number; b: number; direction: 'across' | 'down'; size: number; from: Pt; to: Pt }

/** Gaps between each box and its nearest neighbour to the right and below. */
export function gaps(boxes: Box[], angle = 0): Gap[] {
  const flat = boxes.map((b) => {
    const c = rotate({ x: b.cx, y: b.cy }, -angle);
    return { l: c.x - b.width / 2, r: c.x + b.width / 2, t: c.y - b.height / 2, b: c.y + b.height / 2 };
  });
  const out: Gap[] = [];
  flat.forEach((p, i) => {
    let right: Gap | null = null, below: Gap | null = null;
    flat.forEach((q, j) => {
      if (i === j) return;
      const top = Math.max(p.t, q.t), bottom = Math.min(p.b, q.b);
      const left = Math.max(p.l, q.l), rightEdge = Math.min(p.r, q.r);
      if (bottom > top && q.l >= p.r && (!right || q.l - p.r < right.size)) {
        const y = (top + bottom) / 2;
        right = { a: i, b: j, direction: 'across', size: q.l - p.r, from: rotate({ x: p.r, y }, angle), to: rotate({ x: q.l, y }, angle) };
      }
      if (rightEdge > left && q.t >= p.b && (!below || q.t - p.b < below.size)) {
        const x = (left + rightEdge) / 2;
        below = { a: i, b: j, direction: 'down', size: q.t - p.b, from: rotate({ x, y: p.b }, angle), to: rotate({ x, y: q.t }, angle) };
      }
    });
    if (right) out.push(right);
    if (below) out.push(below);
  });
  return out;
}

export interface LengthCheck {
  /** What the marks say the length is, in millimetres. */
  measured: number;
  /** Measured minus entered. Positive means the scale reads long here. */
  difference: number;
  /** How far apart the two could be from hand placement alone. */
  plusMinus: number;
  within: boolean;
}

/**
 * Compare a second known length on the wall with what the marks say it is.
 * `ends` are its two ends in the photo. A difference beyond `plusMinus` points
 * to wrong corners, a wrong size, something not flat on the wall, or lens bend.
 */
export function checkLength(input: { marks: Pt[]; widthMm: number; heightMm: number; ends: [Pt, Pt]; lengthMm: number; slip: number }): LengthCheck | null {
  const { marks, widthMm, heightMm, ends, lengthMm, slip } = input;
  if (!(lengthMm > 0) || !calibrate(marks, widthMm, heightMm)) return null;
  const e = estimate({ marks, widthMm, heightMm, probes: [], handProbes: ends, measure: (_, h) => dist(h[0], h[1]), slip });
  if (!Number.isFinite(e.value)) return null;
  const difference = e.value - lengthMm;
  return { measured: e.value, difference, plusMinus: e.plusMinus, within: Math.abs(difference) <= e.plusMinus };
}

export type Layout = 'row' | 'grid' | 'steps';

/**
 * Centres for boxes of the given sizes, set out with the same gap between
 * neighbours. The whole group is centred on `centre`.
 * - row: side by side, middles in one line
 * - grid: as square as possible, filled row by row, each box centred in its cell
 * - steps: side by side, each one higher than the last by 0.4 of the lowest box
 */
export function arrange(sizes: { width: number; height: number }[], layout: Layout, gapMm: number, centre: Pt = { x: 0, y: 0 }): Pt[] {
  const n = sizes.length, out: Pt[] = [];
  if (!n) return out;
  if (layout === 'grid') {
    const cols = Math.ceil(Math.sqrt(n)), rows = Math.ceil(n / cols);
    const w = Array.from({ length: cols }, (_, c) => Math.max(...sizes.filter((_, i) => i % cols === c).map((s) => s.width)));
    const h = Array.from({ length: rows }, (_, r) => Math.max(...sizes.slice(r * cols, (r + 1) * cols).map((s) => s.height)));
    const start = (list: number[], k: number) => list.slice(0, k).reduce((a, b) => a + b + gapMm, 0) + list[k] / 2;
    sizes.forEach((_, i) => out.push({ x: start(w, i % cols), y: start(h, Math.floor(i / cols)) }));
  } else {
    const rise = layout === 'steps' ? 0.4 * Math.min(...sizes.map((s) => s.height)) : 0;
    let x = 0;
    sizes.forEach((s, i) => { out.push({ x: x + s.width / 2, y: -i * rise }); x += s.width + gapMm; });
  }
  const edge = (f: (p: Pt, s: { width: number; height: number }) => number, pick: (...v: number[]) => number) => pick(...out.map((p, i) => f(p, sizes[i])));
  const mx = (edge((p, s) => p.x - s.width / 2, Math.min) + edge((p, s) => p.x + s.width / 2, Math.max)) / 2;
  const my = (edge((p, s) => p.y - s.height / 2, Math.min) + edge((p, s) => p.y + s.height / 2, Math.max)) / 2;
  return out.map((p) => ({ x: p.x - mx + centre.x, y: p.y - my + centre.y }));
}

/**
 * Where box `i` should sit if it is close to a tidy place: the given gap from
 * a neighbour, or lined up with another box's middle or edge. Each direction
 * snaps on its own, and only within `tolerance`. Boxes are not turned.
 */
export function snapToGap(boxes: Box[], i: number, gapMm: number, tolerance: number): Pt {
  const b = boxes[i], xs: number[] = [], ys: number[] = [];
  boxes.forEach((o, j) => {
    if (j === i) return;
    const dx = (o.width - b.width) / 2, dy = (o.height - b.height) / 2;
    xs.push(o.cx, o.cx - dx, o.cx + dx);
    ys.push(o.cy, o.cy - dy, o.cy + dy);
    const reachX = (o.width + b.width) / 2, reachY = (o.height + b.height) / 2;
    if (Math.abs(o.cy - b.cy) < reachY) xs.push(o.cx + reachX + gapMm, o.cx - reachX - gapMm);
    if (Math.abs(o.cx - b.cx) < reachX) ys.push(o.cy + reachY + gapMm, o.cy - reachY - gapMm);
  });
  const near = (v: number, list: number[]) => list.reduce((best, c) => (Math.abs(c - v) <= tolerance && Math.abs(c - v) < Math.abs(best - v) ? c : best), Infinity);
  const x = near(b.cx, xs), y = near(b.cy, ys);
  return { x: Number.isFinite(x) ? x : b.cx, y: Number.isFinite(y) ? y : b.cy };
}

/** The middle of a box's top edge, lowered by `dropMm`: where its nail or hook goes. */
export function hangPoint(b: Box, dropMm = 0, angle = 0): Pt {
  const r = rotate({ x: 0, y: dropMm - b.height / 2 }, angle);
  return { x: b.cx + r.x, y: b.cy + r.y };
}

/** How far `to` is to the right of and below `from`, along axes turned by `angle`. */
export function levelOffset(from: Pt, to: Pt, angle = 0): { right: number; down: number } {
  const d = rotate({ x: to.x - from.x, y: to.y - from.y }, -angle);
  return { right: d.x, down: d.y };
}
