/**
 * A small room drawn in code with a known camera, used for the sample photo
 * and for checking accuracy. Nothing here comes from a real photograph.
 *
 * World axes in millimetres: x right along the wall, y down from the ceiling,
 * z out from the wall towards the camera. The wall is z = 0.
 */
import { deflateSync } from 'node:zlib';
import type { Pt, Quad } from '../src/geometry.ts';

type V = [number, number, number];
export interface Camera { pos: V; yaw: number; pitch: number; roll?: number; focal: number; width: number; height: number }
export interface Rect { x: number; y: number; width: number; height: number }
export interface Room { width: number; height: number; data: Uint8Array }

export const CEILING_TO_FLOOR = 2600;
export const SHEET: Rect = { x: 1500, y: 1000, width: 210, height: 297 };
export const DOOR: Rect = { x: -650, y: 560, width: 820, height: 2040 };

export const rectQuad = (r: Rect): Quad => [
  { x: r.x, y: r.y }, { x: r.x + r.width, y: r.y },
  { x: r.x + r.width, y: r.y + r.height }, { x: r.x, y: r.y + r.height },
];

const rad = (d: number) => (d * Math.PI) / 180;

/** Camera axes in world space: right, down, forward. */
function axes(c: Camera): [V, V, V] {
  const y = rad(c.yaw), p = rad(c.pitch), r = rad(c.roll ?? 0);
  const f: V = [Math.sin(y) * Math.cos(p), Math.sin(p), -Math.cos(y) * Math.cos(p)];
  const r0: V = [Math.cos(y), 0, Math.sin(y)];
  const d0: V = [r0[1] * f[2] - r0[2] * f[1], r0[2] * f[0] - r0[0] * f[2], r0[0] * f[1] - r0[1] * f[0]];
  const right = r0.map((v, i) => v * Math.cos(r) + d0[i] * Math.sin(r)) as V;
  const down = d0.map((v, i) => v * Math.cos(r) - r0[i] * Math.sin(r)) as V;
  return [right, down, f];
}
const dot = (a: V, b: V) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];

/** Where a point on the wall really appears in the photo. */
export function truePosition(c: Camera, p: Pt): Pt {
  const [r, d, f] = axes(c);
  const v: V = [p.x - c.pos[0], p.y - c.pos[1], -c.pos[2]];
  const z = dot(v, f);
  return { x: c.width / 2 + (c.focal * dot(v, r)) / z, y: c.height / 2 + (c.focal * dot(v, d)) / z };
}
export const trueQuad = (c: Camera, r: Rect): Quad => rectQuad(r).map((p) => truePosition(c, p)) as Quad;

/** Where a photo pixel really is on the wall. */
export function trueWall(c: Camera, p: Pt): Pt {
  const [r, d, f] = axes(c);
  const a = (p.x - c.width / 2) / c.focal, b = (p.y - c.height / 2) / c.focal;
  const v = f.map((k, i) => k + a * r[i] + b * d[i]) as V;
  const t = -c.pos[2] / v[2];
  return { x: c.pos[0] + v[0] * t, y: c.pos[1] + v[1] * t };
}

type Box = { min: V; max: V; colour: V };
const FLOOR = CEILING_TO_FLOOR;
const box = (x0: number, x1: number, y0: number, y1: number, z0: number, z1: number, colour: V): Box => ({ min: [x0, y0, z0], max: [x1, y1, z1], colour });
const sofa: V = [74, 103, 112], cushion: V = [92, 123, 131], wood: V = [120, 84, 56];
const FURNITURE: Box[] = [
  box(1000, 3000, FLOOR - 430, FLOOR - 120, 60, 900, sofa),
  box(1000, 3000, FLOOR - 800, FLOOR - 430, 60, 290, sofa),
  box(860, 1030, FLOOR - 610, FLOOR - 120, 60, 900, sofa),
  box(2970, 3140, FLOOR - 610, FLOOR - 120, 60, 900, sofa),
  box(1050, 1980, FLOOR - 520, FLOOR - 430, 290, 880, cushion),
  box(2020, 2950, FLOOR - 520, FLOOR - 430, 290, 880, cushion),
  box(910, 960, FLOOR - 120, FLOOR, 110, 160, wood), box(3040, 3090, FLOOR - 120, FLOOR, 110, 160, wood),
  box(910, 960, FLOOR - 120, FLOOR, 810, 860, wood), box(3040, 3090, FLOOR - 120, FLOOR, 810, 860, wood),
  box(3420, 3860, FLOOR - 540, FLOOR - 505, 80, 520, wood),
  box(3440, 3475, FLOOR - 505, FLOOR, 100, 135, wood), box(3805, 3840, FLOOR - 505, FLOOR, 100, 135, wood),
  box(3440, 3475, FLOOR - 505, FLOOR, 465, 500, wood), box(3805, 3840, FLOOR - 505, FLOOR, 465, 500, wood),
  box(3570, 3710, FLOOR - 760, FLOOR - 540, 230, 370, [196, 120, 82]),
];

const inside = (x: number, y: number, r: Rect, pad = 0) =>
  x >= r.x - pad && x <= r.x + r.width + pad && y >= r.y - pad && y <= r.y + r.height + pad;

export interface Painted extends Rect { colour: V }

function wallColour(x: number, y: number, painted: Painted[]): V {
  for (const p of painted) if (inside(x, y, p)) return p.colour;
  if (inside(x, y, SHEET)) return [250, 250, 247];
  if (inside(x, y, DOOR)) {
    const px = x - DOOR.x, py = y - DOOR.y;
    if (Math.hypot(px - 750, py - 1040) < 28) return [150, 130, 90];
    for (const [t, b] of [[130, 900], [1090, 1900]])
      if (px > 120 && px < 700 && py > t && py < b) return px < 132 || py < t + 12 ? [176, 170, 158] : [214, 208, 196];
    return [226, 221, 210];
  }
  if (inside(x, y, DOOR, 70)) return [240, 237, 229];
  if (inside(x, y, { x: 340, y: 1450, width: 86, height: 86 })) return inside(x, y, { x: 366, y: 1470, width: 34, height: 46 }) ? [225, 224, 220] : [246, 246, 243];
  if (y > FLOOR - 110) return y < FLOOR - 104 ? [205, 200, 190] : [238, 235, 227];
  // soft light from the upper right, and a shadow behind the sofa
  const light = 1.06 - 0.16 * Math.min(1, Math.hypot((x - 2700) / 4200, (y - 700) / 2600));
  const dx = Math.max(860 - x, 0, x - 3140), dy = Math.max(FLOOR - 800 - y, 0);
  const shade = 1 - 0.16 * Math.exp(-Math.hypot(dx, dy) / 70);
  return [203 * light * shade, 205 * light * shade, 190 * light * shade];
}

function floorColour(x: number, z: number): V {
  const row = Math.floor(z / 160), seam = z - row * 160 < 5 || (((x + row * 730) % 1700) + 1700) % 1700 < 6;
  const tone = 1 + 0.05 * Math.sin(row * 12.9 + Math.floor((x + row * 730) / 1700) * 7.7);
  const under = x > 860 && x < 3140 && z < 900 ? 0.6 : 1 - 0.3 * Math.exp(-Math.hypot(Math.max(860 - x, 0, x - 3140), Math.max(z - 900, 0)) / 90);
  if (x > 700 && x < 3300 && z > 1050 && z < 2500) {
    const edge = Math.min(x - 700, 3300 - x, z - 1050, 2500 - z);
    return edge > 60 && edge < 90 ? [176, 96, 70] : [219, 208, 188];
  }
  const k = tone * under * (seam ? 0.75 : 1);
  return [186 * k, 148 * k, 108 * k];
}

/**
 * Draw the photo. `samples` squared rays per pixel give smooth edges.
 * With `only`, the rest of the picture is left white to save time.
 */
export function renderRoom(c: Camera, painted: Painted[] = [], samples = 2, only?: Rect): Room {
  const [r, d, f] = axes(c), o = c.pos;
  const data = new Uint8Array(c.width * c.height * 4).fill(255);
  for (let py = 0; py < c.height; py++) for (let px = 0; px < c.width; px++) {
    if (only && !inside(px, py, only)) continue;
    let R = 0, G = 0, B = 0;
    for (let s = 0; s < samples * samples; s++) {
      const a = (px + ((s % samples) + 0.5) / samples - c.width / 2) / c.focal;
      const b = (py + (Math.floor(s / samples) + 0.5) / samples - c.height / 2) / c.focal;
      const v: V = [f[0] + a * r[0] + b * d[0], f[1] + a * r[1] + b * d[1], f[2] + a * r[2] + b * d[2]];
      let best = Infinity, col: V = [230, 228, 222];
      if (v[2] < 0) { best = -o[2] / v[2]; col = wallColour(o[0] + v[0] * best, o[1] + v[1] * best, painted); }
      const tf = (FLOOR - o[1]) / v[1];
      if (v[1] > 0 && tf < best) { best = tf; col = floorColour(o[0] + v[0] * tf, o[2] + v[2] * tf); }
      const tc = -o[1] / v[1];
      if (v[1] < 0 && tc < best) { best = tc; col = [240, 239, 234]; }
      for (const bx of FURNITURE) {
        let lo = 0, hi = best, axis = -1;
        for (let k = 0; k < 3 && lo < hi; k++) {
          const t1 = (bx.min[k] - o[k]) / v[k], t2 = (bx.max[k] - o[k]) / v[k];
          const near = Math.min(t1, t2);
          if (near > lo) { lo = near; axis = k; }
          hi = Math.min(hi, Math.max(t1, t2));
        }
        if (lo < hi && axis >= 0) {
          best = lo;
          const k = axis === 1 ? 1.14 : axis === 2 ? 0.98 : 0.8;
          col = [bx.colour[0] * k, bx.colour[1] * k, bx.colour[2] * k];
        }
      }
      R += col[0]; G += col[1]; B += col[2];
    }
    const n = samples * samples, i = (py * c.width + px) * 4;
    data[i] = Math.min(255, R / n); data[i + 1] = Math.min(255, G / n); data[i + 2] = Math.min(255, B / n); data[i + 3] = 255;
  }
  return { width: c.width, height: c.height, data };
}

function crc(buf: Uint8Array): number {
  let c = ~0;
  for (const b of buf) { c ^= b; for (let k = 0; k < 8; k++) c = c & 1 ? (c >>> 1) ^ 0xedb88320 : c >>> 1; }
  return ~c >>> 0;
}

export function encodePng({ width, height, data }: Room): Buffer {
  const raw = Buffer.alloc(height * (width * 3 + 1));
  for (let y = 0, o = 0; y < height; y++) {
    raw[o++] = 1;
    for (let x = 0; x < width; x++) for (let k = 0; k < 3; k++) {
      const i = (y * width + x) * 4 + k;
      raw[o++] = data[i] - (x ? data[i - 4] : 0);
    }
  }
  const chunk = (type: string, body: Buffer) => {
    const out = Buffer.alloc(body.length + 12);
    out.writeUInt32BE(body.length, 0); out.write(type, 4, 'latin1'); body.copy(out, 8);
    out.writeUInt32BE(crc(out.subarray(4, body.length + 8)), body.length + 8);
    return out;
  };
  const head = Buffer.alloc(13);
  head.writeUInt32BE(width, 0); head.writeUInt32BE(height, 4); head.set([8, 2, 0, 0, 0], 8);
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', head), chunk('IDAT', deflateSync(raw, { level: 9 })), chunk('IEND', Buffer.alloc(0))]);
}

/** The camera behind the sample photo on the page: about 28 degrees to one side. */
export const SAMPLE_CAMERA: Camera = { pos: [-300, 1150, 3700], yaw: 28, pitch: 4, focal: 1130, width: 1600, height: 1200 };

/** The frame and cameras used by the accuracy checks: a 24 × 36 in frame, about 3.7 m away. */
export const POSTER: Rect = { x: 2050, y: 480, width: 24 * 25.4, height: 36 * 25.4 };
export const checkCamera = (yaw: number, pitch: number): Camera => {
  const r = rad(yaw), away = 3700;
  return { pos: [1250 - away * Math.sin(r), 1250, away * Math.cos(r)], yaw, pitch, focal: 1420, width: 2000, height: 1500 };
};
