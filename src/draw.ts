/** Canvas drawing: frames in perspective, measurement lines and labels. */
import { boxCorners, project, projectAll, type Box, type Mat3, type Pt, type Quad } from './geometry.ts';

export type FrameStyle = 'black' | 'white' | 'oak' | 'walnut' | 'none';
export const FRAME_STYLES: Record<FrameStyle, { name: string; sides: [string, string, string, string] }> = {
  black: { name: 'Black', sides: ['#2b2b2b', '#171717', '#101010', '#222222'] },
  white: { name: 'White', sides: ['#fbfaf6', '#e6e3dc', '#d8d5cd', '#f1efe9'] },
  oak: { name: 'Oak', sides: ['#d3ab78', '#b98f5c', '#a87f4e', '#c69c68'] },
  walnut: { name: 'Walnut', sides: ['#77503a', '#5d3c2a', '#4e3122', '#6a4632'] },
  none: { name: 'No frame', sides: ['', '', '', ''] },
};

export type Ctx = CanvasRenderingContext2D;
export type Art = HTMLImageElement | HTMLCanvasElement;
export const artSize = (a: Art) => a instanceof HTMLImageElement ? { width: a.naturalWidth || a.width, height: a.naturalHeight || a.height } : a;

export interface FrameLook { print: Box; mat: number; edge: number; style: FrameStyle; art: Art | null }

function path(ctx: Ctx, pts: Pt[]) {
  ctx.beginPath();
  pts.forEach((p, i) => (i ? ctx.lineTo(p.x, p.y) : ctx.moveTo(p.x, p.y)));
  ctx.closePath();
}
const grow = (b: Box, by: number): Box => ({ ...b, width: b.width + 2 * by, height: b.height + 2 * by });

export const outerBox = (f: { print: Box; mat: number; edge: number }): Box => grow(f.print, f.mat + f.edge);

/** Crop the artwork to the shape of the print and bring it near its drawn size. */
function fitArt(art: Art, aspect: number, target: number): HTMLCanvasElement {
  const { width: aw, height: ah } = artSize(art);
  const sw = Math.min(aw, ah * aspect), sh = sw / aspect;
  let w = Math.min(sw, 1600), h = w / aspect;
  const goal = Math.max(16, target * 1.4);
  let c = document.createElement('canvas');
  c.width = Math.max(1, Math.round(w)); c.height = Math.max(1, Math.round(h));
  let x = c.getContext('2d')!;
  x.imageSmoothingQuality = 'high';
  x.drawImage(art, (aw - sw) / 2, (ah - sh) / 2, sw, sh, 0, 0, c.width, c.height);
  while (c.width > goal * 2 && c.height > 32) { // halve in steps so fine detail does not sparkle
    const n = document.createElement('canvas');
    n.width = Math.round(c.width / 2); n.height = Math.max(1, Math.round(c.height / 2));
    x = n.getContext('2d')!;
    x.imageSmoothingQuality = 'high';
    x.drawImage(c, 0, 0, n.width, n.height);
    c = n;
  }
  return c;
}
const fitted = new WeakMap<Art, Map<string, HTMLCanvasElement>>();
function cachedArt(art: Art, aspect: number, target: number) {
  const step = 2 ** Math.ceil(Math.log2(Math.max(16, target)));
  const key = `${aspect.toFixed(4)}|${step}`;
  let m = fitted.get(art);
  if (!m) fitted.set(art, (m = new Map()));
  let c = m.get(key);
  if (!c) { if (m.size > 8) m.clear(); m.set(key, (c = fitArt(art, aspect, step))); }
  return c;
}

/** Draw a flat image in perspective as a mesh of small triangles. */
function drawWarped(ctx: Ctx, img: HTMLCanvasElement, box: Box, angle: number, m: Mat3) {
  const n = 14, w = img.width, h = img.height;
  const grid: (Pt | null)[] = [];
  const [tl, tr, , bl] = boxCorners(box, angle);
  for (let j = 0; j <= n; j++) for (let i = 0; i <= n; i++)
    grid.push(project(m, {
      x: tl.x + ((tr.x - tl.x) * i) / n + ((bl.x - tl.x) * j) / n,
      y: tl.y + ((tr.y - tl.y) * i) / n + ((bl.y - tl.y) * j) / n,
    }));
  const triangle = (s: Pt[], d: Pt[]) => {
    const c = { x: (d[0].x + d[1].x + d[2].x) / 3, y: (d[0].y + d[1].y + d[2].y) / 3 };
    const wide = d.map((p) => { const l = Math.hypot(p.x - c.x, p.y - c.y) || 1; const k = 1 + 1.2 / l; return { x: c.x + (p.x - c.x) * k, y: c.y + (p.y - c.y) * k }; });
    const [a, b, e] = s, den = (b.x - a.x) * (e.y - a.y) - (e.x - a.x) * (b.y - a.y);
    const f = (k: 'x' | 'y') => {
      const p = ((d[1][k] - d[0][k]) * (e.y - a.y) - (d[2][k] - d[0][k]) * (b.y - a.y)) / den;
      const q = ((d[2][k] - d[0][k]) * (b.x - a.x) - (d[1][k] - d[0][k]) * (e.x - a.x)) / den;
      return [p, q, d[0][k] - p * a.x - q * a.y];
    };
    const X = f('x'), Y = f('y');
    ctx.save(); path(ctx, wide); ctx.clip();
    ctx.transform(X[0], Y[0], X[1], Y[1], X[2], Y[2]);
    ctx.drawImage(img, 0, 0); ctx.restore();
  };
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
    const k = j * (n + 1) + i, d = [grid[k], grid[k + 1], grid[k + n + 2], grid[k + n + 1]];
    if (!d.every(Boolean)) continue;
    const s = [[i, j], [i + 1, j], [i + 1, j + 1], [i, j + 1]].map(([x, y]) => ({ x: (x / n) * w, y: (y / n) * h }));
    const q = d as Pt[];
    triangle([s[0], s[1], s[2]], [q[0], q[1], q[2]]);
    triangle([s[0], s[2], s[3]], [q[0], q[2], q[3]]);
  }
}

export function drawFrame(ctx: Ctx, f: FrameLook, angle: number, m: Mat3) {
  const outer = projectAll(m, boxCorners(outerBox(f), angle));
  const matBox = projectAll(m, boxCorners(grow(f.print, f.mat), angle));
  const print = projectAll(m, boxCorners(f.print, angle));
  if (!outer || !matBox || !print) return;
  const px = Math.max(...outer.map((p, i) => Math.hypot(p.x - outer[(i + 1) % 4].x, p.y - outer[(i + 1) % 4].y)));
  ctx.save();
  ctx.shadowColor = 'rgba(25,22,18,.45)'; ctx.shadowBlur = px * 0.05; ctx.shadowOffsetX = px * 0.008; ctx.shadowOffsetY = px * 0.022;
  path(ctx, outer); ctx.fillStyle = f.style === 'none' ? '#fff' : FRAME_STYLES[f.style].sides[1]; ctx.fill();
  ctx.restore();
  if (f.style !== 'none' && f.edge > 0)
    for (let i = 0; i < 4; i++) {
      const j = (i + 1) % 4;
      path(ctx, [outer[i], outer[j], matBox[j], matBox[i]]);
      ctx.fillStyle = ctx.strokeStyle = FRAME_STYLES[f.style].sides[i]; ctx.lineWidth = 0.5; ctx.fill(); ctx.stroke();
    }
  if (f.mat > 0) { path(ctx, matBox); ctx.fillStyle = '#f7f5ef'; ctx.fill(); }
  ctx.save();
  path(ctx, print); ctx.clip();
  if (f.art) {
    const side = Math.max(Math.hypot(print[1].x - print[0].x, print[1].y - print[0].y), Math.hypot(print[2].x - print[3].x, print[2].y - print[3].y));
    drawWarped(ctx, cachedArt(f.art, f.print.width / f.print.height, side), f.print, angle, m);
  } else { ctx.fillStyle = '#cfd6d2'; ctx.fill(); }
  ctx.restore();
  if (f.mat > 0) { path(ctx, print); ctx.strokeStyle = 'rgba(60,50,40,.28)'; ctx.lineWidth = Math.max(0.6, px / 400); ctx.stroke(); }
}

const FONT = 'system-ui, -apple-system, "Segoe UI", Roboto, sans-serif';

/** Space already used by a label. */
export interface Taken { x: number; y: number; w: number; h: number }

/** Small label with a solid background. `u` is the text height in canvas pixels. */
export function label(ctx: Ctx, text: string, at: Pt, u: number, bg = '#1d2b28', fg = '#fff'): Taken {
  ctx.save();
  ctx.font = `600 ${u}px ${FONT}`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  const w = ctx.measureText(text).width + u * 0.9, h = u * 1.6;
  const x = Math.min(ctx.canvas.width - w / 2 - 2, Math.max(w / 2 + 2, at.x));
  const y = Math.min(ctx.canvas.height - h / 2 - 2, Math.max(h / 2 + 2, at.y));
  ctx.beginPath(); ctx.roundRect(x - w / 2, y - h / 2, w, h, u * 0.35); ctx.fillStyle = bg; ctx.fill();
  ctx.fillStyle = fg; ctx.fillText(text, x, y + u * 0.05);
  ctx.restore();
  return { x, y, w, h };
}

/** Measurement line between two photo points, with end ticks and a label. */
export function dimension(ctx: Ctx, a: Pt, b: Pt, text: string, u: number, taken: Taken[] = []) {
  const l = Math.hypot(b.x - a.x, b.y - a.y) || 1, nx = (-(b.y - a.y) / l) * u * 0.45, ny = ((b.x - a.x) / l) * u * 0.45;
  const line = () => {
    ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y);
    for (const p of [a, b]) { ctx.moveTo(p.x - nx, p.y - ny); ctx.lineTo(p.x + nx, p.y + ny); }
    ctx.stroke();
  };
  ctx.save();
  ctx.strokeStyle = 'rgba(255,255,255,.85)'; ctx.lineWidth = u * 0.32; line();
  ctx.strokeStyle = '#1d2b28'; ctx.lineWidth = u * 0.14; line();
  ctx.restore();
  // Slide along the line to a free spot, or sit beside a line too short for its label.
  const short = l < u * 5, w = u * (text.length * 0.6 + 1), h = u * 1.7;
  const spots = short ? [2, -2, 3.8, -3.8].map((k) => ({ x: (a.x + b.x) / 2 + (nx / u / 0.45) * u * k, y: (a.y + b.y) / 2 + (ny / u / 0.45) * u * k }))
    : [0.5, 0.32, 0.68, 0.18, 0.82].map((t) => ({ x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t }));
  const free = spots.find((p) => taken.every((t) => Math.abs(t.x - p.x) > (t.w + w) / 2 || Math.abs(t.y - p.y) > (t.h + h) / 2));
  taken.push(label(ctx, text, free ?? spots[0], u));
}

/** Faint half-metre grid on the wall, so the customer can see whether the marks fit the room. */
export function wallGrid(ctx: Ctx, m: Mat3, angle: number, u: number) {
  ctx.save();
  ctx.strokeStyle = 'rgba(15,107,91,.5)'; ctx.lineWidth = u * 0.09;
  const c = Math.cos(angle), s = Math.sin(angle);
  for (let k = -8; k <= 8; k++) for (const flip of [false, true]) {
    ctx.beginPath();
    let pen = false;
    for (let t = -4000; t <= 4000; t += 250) {
      const [x, y] = flip ? [t, k * 500] : [k * 500, t];
      const p = project(m, { x: x * c - y * s, y: x * s + y * c });
      if (!p || Math.abs(p.x) > 1e5 || Math.abs(p.y) > 1e5) { pen = false; continue; }
      if (pen) ctx.lineTo(p.x, p.y); else ctx.moveTo(p.x, p.y);
      pen = true;
    }
    ctx.stroke();
  }
  ctx.restore();
}

export const tracePath = path;
export type { Quad };
