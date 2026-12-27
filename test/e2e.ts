/**
 * Runs the built page in Chrome, does what a customer would do, and compares
 * the picture that comes out with the known truth of a synthetic room.
 * Usage: npm run e2e, or node test/e2e.ts with "accuracy" or "page" for one half.
 */
import assert from 'node:assert/strict';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { chromium, type Page } from 'playwright-core';
import { dist, mid, quadHeight, quadWidth, type Pt, type Quad } from '../src/geometry.ts';
import { CEILING_TO_FLOOR, checkCamera, DOOR, encodePng, POSTER, renderRoom, SAMPLE_CAMERA, SHEET, truePosition, trueQuad, trueWall } from '../scripts/room.ts';
import { serve } from '../scripts/serve.ts';

const part = process.argv[2], PORT = part === 'accuracy' ? 4811 : 4801, OTHER = PORT + 1, HOME = `http://127.0.0.1:${PORT}/`;
mkdirSync('test-output', { recursive: true });
const solid = (w: number, h: number, c: number[]) => {
  const data = new Uint8Array(w * h * 4).map((_, i) => c[i % 4]);
  return encodePng({ width: w, height: h, data });
};
const MAGENTA = solid(240, 360, [255, 0, 255, 255]);
const site = await serve(PORT);
const other = createServer((_, res) => { res.writeHead(200, { 'content-type': 'image/png' }).end(MAGENTA); }); // sends no CORS header
await new Promise<void>((ok) => { other.listen(OTHER, '127.0.0.1', () => ok()); });
const browser = await chromium.launch({ channel: 'chrome', headless: true });

const problems: string[] = [], requests = new Set<string>();
function watch(page: Page, allow = /a^/) {
  page.on('console', (m) => { if (m.type() === 'error' && !allow.test(m.text())) problems.push(m.text()); });
  page.on('pageerror', (e) => problems.push(String(e)));
  page.on('request', (r) => { if (/^https?:/.test(r.url())) requests.add(new URL(r.url()).host); });
}
const state = (page: Page) => page.evaluate(() => (window as any).wallfit.getState());

/**
 * Corners of one flat patch in a single colour channel, found from the pixels.
 * Edges are placed to a fraction of a pixel by how much of the pixel is covered,
 * then straight lines are fitted to them and crossed.
 */
function findPatch(v: ArrayLike<number>, w: number, h: number, colour: number, limit: number): Quad {
  const hit = (x: number, y: number) => v[y * w + x] < limit;
  let x0 = w, x1 = 0, y0 = h, y1 = 0;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (hit(x, y)) { x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y); }
  assert.ok(x1 - x0 > 30 && y1 - y0 > 30, 'patch not found');
  const cx = (x0 + x1) >> 1, cy = (y0 + y1) >> 1;
  /** Walk outwards from the middle to the edge; `at` reads the pixel k steps out. */
  const reach = (at: (k: number) => number) => {
    let k = 0; while (at(k) < limit) k++;
    const outside = at(k + 4), part = (n: number) => Math.min(1, Math.max(0, (outside - at(n)) / (outside - colour)));
    return k - 2 + part(k - 2) + part(k - 1) + part(k) + part(k + 1);
  };
  const fit = (pts: Pt[], swap: boolean) => { // v = m u + k by least squares
    const u = pts.map((p) => (swap ? p.y : p.x)), t = pts.map((p) => (swap ? p.x : p.y)), n = u.length;
    const mu = u.reduce((a, b) => a + b) / n, mt = t.reduce((a, b) => a + b) / n;
    const m = u.reduce((s, a, i) => s + (a - mu) * (t[i] - mt), 0) / u.reduce((s, a) => s + (a - mu) ** 2, 0);
    return { m, k: mt - m * mu };
  };
  const L: Pt[] = [], R: Pt[] = [], T: Pt[] = [], B: Pt[] = [];
  for (let y = Math.ceil(y0 + (y1 - y0) * 0.15); y < y0 + (y1 - y0) * 0.85; y++) {
    L.push({ x: cx - reach((k) => v[y * w + cx - 1 - k]), y: y + 0.5 }); R.push({ x: cx + reach((k) => v[y * w + cx + k]), y: y + 0.5 });
  }
  for (let x = Math.ceil(x0 + (x1 - x0) * 0.15); x < x0 + (x1 - x0) * 0.85; x++) {
    T.push({ x: x + 0.5, y: cy - reach((k) => v[(cy - 1 - k) * w + x]) }); B.push({ x: x + 0.5, y: cy + reach((k) => v[(cy + k) * w + x]) });
  }
  const [l, r, t, b] = [fit(L, true), fit(R, true), fit(T, false), fit(B, false)];
  const cross = (s: { m: number; k: number }, f: { m: number; k: number }): Pt => { const y = (f.m * s.k + f.k) / (1 - f.m * s.m); return { x: s.m * y + s.k, y }; };
  return [cross(l, t), cross(r, t), cross(r, b), cross(l, b)];
}

/** Screen position of a photo point, and photo pixels per screen pixel. */
async function toScreen(page: Page, p: Pt) {
  return page.evaluate((q) => {
    const c = document.querySelector('#app')!.shadowRoot!.querySelector<HTMLCanvasElement>('canvas.photo')!, r = c.getBoundingClientRect();
    return { x: r.left + (q.x / c.width) * r.width, y: r.top + (q.y / c.height) * r.height, k: c.width / r.width };
  }, p);
}
async function dragMark(page: Page, i: number, to: Pt) {
  const now = (await state(page)).marks[i], a = await toScreen(page, now), b = await toScreen(page, to);
  const h = (await page.locator(`[data-mark="${i}"]`).boundingBox())!, x = Math.round(h.x + 22), y = Math.round(h.y + 22);
  await page.mouse.move(x, y); await page.mouse.down();
  await page.mouse.move(x + 3, y + 3);
  await page.mouse.move(x + Math.round(b.x - a.x), y + Math.round(b.y - a.y)); // whole screen pixels, like a real mouse
  await page.mouse.up();
}

// ---------- 1. accuracy on known rooms ----------
const rows: string[] = [];
async function accuracy() {
let worstRoom = 0, worstDoor = 0, worstSheet = 0;
await Promise.all([[4, 2], [25, 3], [40, 4]].map(async ([yaw, pitch], n) => {
  const cam = checkCamera(yaw, pitch), truth = trueQuad(cam, POSTER), x0 = Math.min(...truth.map((p) => p.x)) - 12, y0 = Math.min(...truth.map((p) => p.y)) - 12;
  const near = { x: x0, y: y0, width: Math.max(...truth.map((p) => p.x)) + 12 - x0, height: Math.max(...truth.map((p) => p.y)) + 12 - y0 };
  const check = renderRoom(cam, [{ ...POSTER, colour: [0, 60, 255] }], 4, near);
  const png = encodePng(renderRoom(cam));
  if (yaw === 25) writeFileSync('test-output/room.png', png);
  const painted = findPatch(new Uint8Array(check.width * check.height).map((_, i) => check.data[i * 4]), check.width, check.height, 0, 40);
  const drawnTruth = Math.max(...painted.map((p, i) => dist(p, truth[i])));
  worstRoom = Math.max(worstRoom, drawnTruth);
  assert.ok(drawnTruth < 0.2, `room drawing is ${drawnTruth} px from its own camera`);
  await Promise.all(([['door', DOOR], ['A4 sheet', SHEET]] as const).map(async ([name, ref], m) => {
    const page = await browser.newPage({ viewport: { width: 1280, height: 900 } });
    watch(page); await page.goto(HOME);
    await page.locator('[data-set=photo]').setInputFiles({ name: 'room.png', mimeType: 'image/png', buffer: png });
    await page.locator('.panel h2', { hasText: 'Mark something' }).waitFor();
    if (name === 'door') {
      await page.locator('[data-set=ref]').selectOption('other');
      await page.locator('[data-set=refw]').fill(String(ref.width / 10)); await page.locator('[data-set=refh]').fill(String(ref.height / 10));
    }
    const marks = trueQuad(cam, ref);
    for (const i of [0, 1, 2, 3]) await dragMark(page, i, marks[i]);
    await page.locator('[data-do=zoom-marks]').click();
    for (const i of [0, 1, 2, 3]) await dragMark(page, i, marks[i]); // once more, zoomed in
    const placed = (await state(page)).marks as Pt[], slip = Math.max(...placed.map((p, i) => dist(p, marks[i])));
    await page.locator('.panel [data-go=frames]').click();
    await page.locator('[data-set=art]').setInputFiles({ name: 'art.png', mimeType: 'image/png', buffer: MAGENTA });
    await page.waitForTimeout(150);
    await page.locator('[data-set=style]').selectOption('none');
    await page.locator('[data-set=fw]').fill('24'); await page.locator('[data-set=fh]').fill('36');
    await page.locator('[data-set=measures]').uncheck();
    const f = (await state(page)).frames[0].corners as Quad, wallMid = { x: POSTER.x + POSTER.width / 2, y: POSTER.y + POSTER.height / 2 };
    // the frame's middle on the wall is where its diagonals cross in the photo
    const crossing = (q: Quad): Pt => { const [a, b, c, d] = q, den = (a.x - c.x) * (b.y - d.y) - (a.y - c.y) * (b.x - d.x), A = a.x * c.y - a.y * c.x, B = b.x * d.y - b.y * d.x; return { x: (A * (b.x - d.x) - (a.x - c.x) * B) / den, y: (A * (b.y - d.y) - (a.y - c.y) * B) / den }; };
    const from = await toScreen(page, crossing(f)), to = await toScreen(page, truePosition(cam, wallMid));
    await page.mouse.move(from.x, from.y); await page.mouse.down(); await page.mouse.move((from.x + to.x) / 2, (from.y + to.y) / 2); await page.mouse.move(to.x, to.y); await page.mouse.up();
    await page.waitForTimeout(100);
    const shot = await page.evaluate(() => { // the green channel around the magenta frame
      const c = (window as any).wallfit.drawExport('preview') as HTMLCanvasElement, H = 1500, d = c.getContext('2d')!.getImageData(0, 0, c.width, H).data;
      let x0 = 1e9, x1 = 0, y0 = 1e9, y1 = 0;
      for (let y = 0; y < H; y++) for (let x = 0; x < c.width; x++) { const k = (y * c.width + x) * 4; if (d[k] > 240 && d[k + 1] < 10 && d[k + 2] > 240) { x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y); } }
      x0 -= 12; y0 -= 12; const w = x1 - x0 + 12, h = y1 - y0 + 12, v: number[] = [];
      for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) v.push(d[((y + y0) * c.width + x + x0) * 4 + 1]);
      return { x0, y0, w, h, v };
    });
    const got = findPatch(shot.v, shot.w, shot.h, 0, 30).map((p) => ({ x: p.x + shot.x0, y: p.y + shot.y0 }));
    const wall = got.map((p) => trueWall(cam, p)), W = quadWidth(wall), H = quadHeight(wall);
    const px = Math.max(...got.map((p, i) => dist(p, truth[i])));
    const away = Math.max(...wall.map((p, i) => dist(p, [{ x: POSTER.x, y: POSTER.y }, { x: POSTER.x + POSTER.width, y: POSTER.y }, { x: POSTER.x + POSTER.width, y: POSTER.y + POSTER.height }, { x: POSTER.x, y: POSTER.y + POSTER.height }][i])));
    const s = (await state(page)).frames[0], est = s.widthPlusMinusMm;
    const facts = await page.locator('[data-live=facts]').innerText(), high = +/high on this wall, give or take ([\d.]+)/.exec(facts)![1] * 25.4;
    const dW = W - POSTER.width, dH = H - POSTER.height;
    const pc = 100 * Math.max(Math.abs(dW) / POSTER.width, Math.abs(dH) / POSTER.height);
    if (name === 'door') worstDoor = Math.max(worstDoor, pc); else worstSheet = Math.max(worstSheet, pc);
    const row = rows[n + 3 * m] = (`| ${name} | ${yaw}° | ${slip.toFixed(2)} px | ${px.toFixed(1)} px | ${(dW / 25.4).toFixed(2)} in (range shown ${(est / 25.4).toFixed(2)}) | ${(dH / 25.4).toFixed(2)} in (range shown ${(high / 25.4).toFixed(2)}) | ${(away / 25.4).toFixed(2)} in |`);
    assert.ok(Math.abs(dW) <= est + 1 && Math.abs(dH) <= high + 1, `outside the range shown: ${row}`);
    if (yaw === 25) {
      await page.locator('[data-set=style]').selectOption('black');
      writeFileSync(`test-output/${name.replace(' ', '-')}.jpg`, Buffer.from(await page.evaluate(async () => Array.from(new Uint8Array(await (await (window as any).wallfit.exportImage('preview')).arrayBuffer())))));
    }
    await page.close();
  }));
}));
console.log(`Synthetic room agrees with its own camera to ${worstRoom.toFixed(2)} px.`);
console.log('A 24 × 36 in frame, placed by mouse, compared with its true place:\n');
console.log(['| Marked | Camera turned | Worst corner mark | Worst frame corner | Width off by | Height off by | Worst corner on the wall |', '|---|---|---|---|---|---|---|', ...rows].join('\n'), '\n');
assert.ok(worstDoor < 1.5, `door: worst size error ${worstDoor}%`);
assert.ok(worstSheet < 8, `sheet: worst size error ${worstSheet}%`);
}

// ---------- 2. phone size, touch ----------
async function touch() {
  const ctx = await browser.newContext({ viewport: { width: 375, height: 812 }, hasTouch: true, isMobile: true, deviceScaleFactor: 2 });
  const page = await ctx.newPage(); watch(page); await page.goto(HOME);
  await page.locator('[data-do=sample]').tap(); await page.locator('[data-mark="0"]').waitFor();
  const cdp = await ctx.newCDPSession(page);
  const swipe = async (a: Pt, b: Pt) => {
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [a] });
    for (let i = 1; i <= 8; i++) await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: a.x + ((b.x - a.x) * i) / 8, y: a.y + ((b.y - a.y) * i) / 8 }] });
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    await page.waitForTimeout(120);
  };
  const scroll = () => page.evaluate(() => scrollY);
  const before = (await state(page)).marks[2], k = (await toScreen(page, before)).k, y0 = await scroll();
  const h = (await page.locator('[data-mark="2"]').boundingBox())!, at = { x: h.x + 22, y: h.y + 22 };
  await swipe(at, { x: at.x + 20, y: at.y - 40 });
  const after = (await state(page)).marks[2];
  assert.ok(Math.abs(after.x - before.x - 20 * k) < 1.5 * k && Math.abs(after.y - before.y + 40 * k) < 1.5 * k, 'touch moves a corner');
  assert.equal(await scroll(), y0, 'the page stays still while a corner is dragged');
  await page.locator('[data-do=undo]').tap(); assert.deepEqual((await state(page)).marks[2], before, 'undo puts the corner back');
  await page.locator('[data-do=redo]').tap(); assert.deepEqual((await state(page)).marks[2], after, 'redo moves it again');
  const bar = await page.evaluate(() => [...document.querySelector('#app')!.shadowRoot!.querySelectorAll('.zoom button')].map((b) => b.getBoundingClientRect()).map((r) => [r.left, r.right]));
  assert.ok(bar.every(([l, r], i) => l >= 0 && r <= 375 && (!i || l >= bar[i - 1][1])), 'undo, redo and zoom buttons fit side by side on a phone');
  await swipe({ x: at.x + 20, y: at.y - 40 }, at);
  await page.locator('.panel [data-go=frames]').tap();
  const f0 = (await state(page)).frames[0], c0 = await toScreen(page, mid(f0.corners[0], f0.corners[2])), y1 = await scroll();
  await swipe(c0, { x: c0.x + 50, y: c0.y + 10 });
  const f1 = (await state(page)).frames[0], c1 = await toScreen(page, mid(f1.corners[0], f1.corners[2]));
  assert.ok(Math.abs(c1.x - c0.x - 50) < 4 && Math.abs(c1.y - c0.y - 10) < 4, 'touch moves a frame');
  assert.ok(f1.centreMm.x - f0.centreMm.x > 100); assert.equal(await scroll(), y1);
  for (const s of ['photo', 'scale', 'frames', 'compare']) {
    await page.locator(`.top [data-go=${s}]`).tap();
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), `no sideways scroll on ${s}`);
  }
  console.log('ok  touch dragging at 375 px, no page scroll while dragging, no sideways scroll');
  await ctx.close();
}

// ---------- 3. keyboard, and move buttons ----------
async function keyboard() {
  const page = await browser.newPage({ viewport: { width: 1280, height: 900 } }); watch(page); await page.goto(HOME);
  await page.locator('[data-do=sample]').click();
  const m = page.locator('[data-mark="1"]'); await m.focus();
  const a = (await state(page)).marks[1];
  await page.keyboard.press('ArrowRight'); await page.keyboard.press('Shift+ArrowDown');
  assert.deepEqual((await state(page)).marks[1], { x: a.x + 1, y: a.y + 10 });
  await page.keyboard.press('ArrowLeft'); await page.keyboard.press('Shift+ArrowUp');
  await page.locator('summary', { hasText: 'Move without dragging' }).click();
  await page.locator('[data-do=mark][data-v="3"]').click(); await page.locator('[aria-label="Move up"]').click();
  await page.waitForTimeout(50);
  await page.locator('[aria-label="Move down"]').click();
  await page.locator('.panel [data-go=frames]').click();
  await page.locator('polygon[data-frame="0"]').focus();
  const c = (await state(page)).frames[0].centreMm; await page.keyboard.press('ArrowRight'); await page.keyboard.press('ArrowUp');
  const d = (await state(page)).frames[0].centreMm;
  assert.ok(Math.abs(d.x - c.x - 12.7) < 1e-6 && Math.abs(d.y - c.y + 12.7) < 1e-6, 'arrow keys move a frame half an inch');
  // floor line on the sample room, compared with the true height
  await page.locator('[data-do=line-on]').click();
  for (const [i, x] of [[0, 400], [1, 3300]]) {
    const now = await page.evaluate((k) => (window as any).wallfit.line[k], i), p = await toScreen(page, now), q = await toScreen(page, truePosition(SAMPLE_CAMERA, { x, y: CEILING_TO_FLOOR }));
    const h = (await page.locator(`[data-mark="${i}"]`).boundingBox())!;
    await page.mouse.move(h.x + 22, h.y + 22); await page.mouse.down(); await page.mouse.move(h.x + 22 + q.x - p.x, h.y + 22 + q.y - p.y, { steps: 3 }); await page.mouse.up();
  }
  await page.locator('[data-set=level]').check();
  await page.waitForTimeout(100);
  const text = await page.locator('[data-live=facts]').innerText(), [, shown, range] = /above the floor line: about ([\d.]+) in, give or take ([\d.]+)/.exec(text)!;
  const q = (await state(page)).frames[0].corners as Quad, truth = (CEILING_TO_FLOOR - trueWall(SAMPLE_CAMERA, mid(q[2], q[3])).y - 20) / 25.4; // 20 mm of frame edge below the print
  assert.ok(Math.abs(+shown - truth) <= +range, `height ${shown} in, true ${truth}`);
  // switching to two points and back keeps the corners
  await page.locator('.top [data-go=scale]').click(); const kept = (await state(page)).marks;
  await page.locator('[data-do=mode][data-v="2"]').click(); assert.equal((await state(page)).marks.length, 2);
  await page.locator('[data-do=mode][data-v="4"]').click(); assert.deepEqual((await state(page)).marks, kept);
  await page.locator('[data-set=refw]').fill('204'); await page.locator('[data-set=refh]').fill('82');
  await page.locator('.note.warn', { hasText: 'not swapped' }).waitFor();
  console.log(`ok  keyboard and move buttons; floor height shown ${shown} in, true ${truth.toFixed(2)} in; swapped sizes noticed`);
  await page.close();
}

// ---------- 4. photo rotation and metadata ----------
async function photo() {
  const page = await browser.newPage(); watch(page); await page.goto(HOME);
  const plain = Buffer.from(await page.evaluate(async () => {
    const c = document.createElement('canvas'); c.width = 400; c.height = 200; const x = c.getContext('2d')!;
    x.fillStyle = '#fff'; x.fillRect(0, 0, 400, 200); x.fillStyle = '#f00'; x.fillRect(0, 0, 100, 200); // red at the stored left
    const b = await new Promise<Blob>((ok) => c.toBlob((v) => ok(v!), 'image/jpeg', 0.95)); return Array.from(new Uint8Array(await b.arrayBuffer()));
  }));
  // Orientation 6: turn a quarter clockwise. The camera name stands in for private details.
  const secret = 'SECRETCAMERA\0', tiff = Buffer.alloc(8 + 2 + 24 + 4 + secret.length);
  tiff.write('MM', 0); tiff.writeUInt16BE(42, 2); tiff.writeUInt32BE(8, 4); tiff.writeUInt16BE(2, 8);
  tiff.writeUInt16BE(0x0110, 10); tiff.writeUInt16BE(2, 12); tiff.writeUInt32BE(secret.length, 14); tiff.writeUInt32BE(38, 18);
  tiff.writeUInt16BE(0x0112, 22); tiff.writeUInt16BE(3, 24); tiff.writeUInt32BE(1, 26); tiff.writeUInt16BE(6, 30); tiff.write(secret, 38, 'latin1');
  const body = Buffer.concat([Buffer.from('Exif\0\0', 'latin1'), tiff]), head = Buffer.from([0xff, 0xe1, 0, 0]); head.writeUInt16BE(body.length + 2, 2);
  const photo = Buffer.concat([plain.subarray(0, 2), head, body, plain.subarray(2)]);
  await page.locator('[data-set=photo]').setInputFiles({ name: 'p.jpg', mimeType: 'image/jpeg', buffer: photo });
  await page.locator('[data-mark="0"]').waitFor();
  assert.deepEqual((await state(page)).photo, { width: 200, height: 400 }, 'the photo is turned upright');
  const out = await page.evaluate(async () => {
    const w = (window as any).wallfit, c = w.drawExport('preview') as HTMLCanvasElement, x = c.getContext('2d')!;
    return { top: [...x.getImageData(100, 20, 1, 1).data], low: [...x.getImageData(100, 380, 1, 1).data], file: Array.from(new Uint8Array(await (await w.exportImage('preview')).arrayBuffer())) as number[] };
  });
  assert.ok(out.top[0] > 200 && out.top[1] < 60, 'red is at the top after turning'); assert.ok(out.low[1] > 200);
  const file = Buffer.from(out.file);
  assert.ok(photo.includes('SECRETCAMERA') && !file.includes('SECRETCAMERA') && !file.includes('Exif'), 'metadata is gone from the saved picture');
  await page.locator('[data-go=photo]').click();
  await page.locator('[data-set=photo]').setInputFiles({ name: 'x.heic', mimeType: 'image/heic', buffer: Buffer.from('not a photo') });
  await page.locator('[role=alert]', { hasText: 'cannot open that photo' }).waitFor();
  console.log('ok  photo rotation, metadata removed, unreadable photo explained');
  await page.close();
}

// ---------- 5. widget ----------
async function widget() {
  const page = await browser.newPage({ viewport: { width: 1280, height: 900 } }); watch(page); await page.goto(`${HOME}shop.html`);
  await page.locator('#try').click(); await page.locator('[data-do=sample]').click();
  await page.locator('.panel [data-go=frames]').click();
  await page.locator('[data-do=size][data-v=large]').click(); await page.locator('[data-do=choose]').click();
  assert.equal(await page.locator('#picked').innerText(), 'You picked 24 × 36 in.');
  await page.locator('dialog').waitFor({ state: 'detached' }); assert.ok(await page.locator('input[value=large]').isChecked());
  assert.ok(await page.evaluate(() => document.activeElement?.id === 'try'), 'focus goes back to the button');
  console.log('ok  widget reports the chosen size and closes');
  await page.close();
}
/** The shop example in the README, run exactly as written, and what it says about the result. */
async function readme() {
  const page = await browser.newPage({ viewport: { width: 1280, height: 900 } }); watch(page);
  const example = /```html\n([\s\S]*?)```/.exec(readFileSync('README.md', 'utf8'))![1];
  await page.route('**/try.html', (r) => r.fulfill({ contentType: 'text/html', body: example }));
  await page.goto(`${HOME}try.html`);
  const wall = encodePng({ width: 800, height: 600, data: new Uint8Array(800 * 600 * 4).fill(210) });
  const upload = async () => {
    await page.locator('[data-set=photo]').setInputFiles({ name: 'wall.png', mimeType: 'image/png', buffer: wall });
    await page.locator('.panel [data-go=frames]').click();
  };
  await page.locator('#try').click(); await upload();
  await page.locator('[data-do=size][data-v="sku-2436"]').click();
  const logged = page.waitForEvent('console'); await page.locator('[data-do=choose]').click();
  const choice = await (await logged).args()[0].jsonValue() as any;
  assert.equal(choice.size.id, 'sku-2436'); assert.deepEqual(Object.keys(choice).sort(), ['frameStyle', 'matMm', 'outerMm', 'size', 'widthPlusMinusMm']);
  // landscape artwork turns the size sideways but keeps its id
  await page.evaluate(() => { (window as any).WallFit.open({ artwork: 'art/coast.svg', sizes: ['12x18 in'], onSelect: (c: unknown) => { (window as any).got = c; } }); });
  await page.waitForTimeout(200); await upload(); await page.locator('[data-do=choose]').click();
  const got = await page.evaluate(() => (window as any).got);
  assert.deepEqual(got.size, { id: '12x18 in', label: '18 × 12 in', width: 18, height: 12, unit: 'in' });
  assert.deepEqual(got.outerMm, { width: 497.2, height: 344.8 });
  console.log(`      landscape result: ${JSON.stringify(got)}`);
  // a photo picker opened before a slow artwork arrives must still work afterwards
  await page.route('**/slow.svg', async (r) => { await new Promise((ok) => setTimeout(ok, 300)); await r.fulfill({ contentType: 'image/svg+xml', body: readFileSync('site/art/hills.svg', 'utf8') }); });
  const slow = page.waitForResponse('**/slow.svg');
  await page.evaluate(() => { (window as any).WallFit.open({ artwork: 'slow.svg', sizes: ['12x18 in'] }); });
  const picker = (await page.locator('[data-set=photo]').elementHandle())!;
  await slow; await page.waitForTimeout(150);
  assert.ok(await picker.evaluate((el) => el.isConnected), 'the photo input survives the artwork loading');
  await page.locator('dialog button', { hasText: 'Close' }).click();
  await page.locator('dialog').waitFor({ state: 'detached' });
  // the documentation pages load, and their links to the app work
  for (const f of ['', 'widget.html', 'geometry.html']) {
    const res = await page.goto(`${HOME}docs/${f}`); assert.equal(res!.status(), 200);
    assert.ok((await page.locator('h1').innerText()).length > 5);
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth && getComputedStyle(document.body).fontSize === '17px'), `docs/${f} is styled and fits`);
  }
  await page.locator('nav a', { hasText: 'Open the app' }).click(); await page.locator('#app').waitFor();
  await page.locator('footer a', { hasText: 'Documentation' }).click(); await page.waitForURL('**/docs/'); await page.locator('nav a[aria-current=page]', { hasText: 'Overview' }).waitFor();
  await page.goto(`${HOME}try.html`);
  // without sizes there is nothing to choose, so onSelect is not offered
  await page.evaluate(() => { (window as any).WallFit.open({ onSelect() {} }); }); await upload();
  assert.equal(await page.locator('[data-do=choose]').count(), 0);
  console.log('ok  README example, documentation pages, late artwork keeps the photo picker, sideways sizes keep their id, no choose button without sizes');
  await page.close();
}

// ---------- 6. undo, second-object check, layouts, hanging guide ----------
async function features() {
  const page = await browser.newPage({ viewport: { width: 1280, height: 900 } }); watch(page); await page.goto(HOME);
  await page.locator('[data-do=sample]').click(); await page.locator('[data-mark="0"]').waitFor();
  const undo = page.locator('[data-do=undo]'), redo = page.locator('[data-do=redo]'), near = (a: number, b: number, by: number, what: string) => assert.ok(Math.abs(a - b) <= by, `${what}: ${a} against ${b}`);
  const drag = async (handle: number, now: Pt, to: Pt) => {
    const a = await toScreen(page, now), b = await toScreen(page, to), h = (await page.locator(`[data-mark="${handle}"]`).boundingBox())!;
    await page.mouse.move(h.x + 22, h.y + 22); await page.mouse.down(); await page.mouse.move(h.x + 22 + b.x - a.x, h.y + 22 + b.y - a.y, { steps: 3 }); await page.mouse.up();
  };
  // undo and redo
  assert.ok(await undo.isDisabled() && await redo.isDisabled(), 'nothing to undo at the start');
  const start = (await state(page)).marks as Pt[];
  await page.locator('[data-mark="1"]').focus();
  for (let i = 0; i < 3; i++) await page.keyboard.press('ArrowRight');
  assert.equal((await state(page)).marks[1].x, start[1].x + 3);
  await undo.click(); assert.deepEqual((await state(page)).marks, start, 'three quick arrow presses undo as one step');
  assert.ok(await undo.isDisabled() && await redo.isEnabled());
  assert.ok(await page.evaluate(() => (document.querySelector('#app')!.shadowRoot!.activeElement as HTMLElement).dataset.do === 'redo'), 'focus moves on when Undo switches off');
  await page.keyboard.press('Control+Shift+Z'); assert.equal((await state(page)).marks[1].x, start[1].x + 3, 'redo from the keyboard');
  await page.keyboard.press('Control+Z'); assert.deepEqual((await state(page)).marks, start, 'undo from the keyboard');
  await drag(2, start[2], { x: start[2].x + 40, y: start[2].y - 25 });
  assert.notDeepEqual((await state(page)).marks[2], start[2]); assert.ok(await redo.isDisabled(), 'a new change clears redo');
  await undo.click(); assert.deepEqual((await state(page)).marks, start, 'a drag is one step');
  // a second known length: one metre of wall to the right of the door
  await page.locator('[data-do=check-on]').click(); await page.locator('[data-mark="1"]', { hasText: 'C2' }).waitFor();
  assert.equal((await state(page)).check, null, 'no result before a length is entered');
  await page.locator('[data-live=check]', { hasText: 'Enter the real distance' }).waitFor();
  const ends = [{ x: 1300, y: 1100 }, { x: 2300, y: 1100 }].map((p) => truePosition(SAMPLE_CAMERA, p));
  for (const i of [0, 1]) await drag(i, await page.evaluate((k) => (window as any).wallfit.check.pts[k], i), ends[i]);
  await page.locator('[data-set=chk]').fill('100');
  const good = (await state(page)).check;
  assert.ok(good.within && Math.abs(good.differenceMm) <= good.plusMinusMm && good.enteredMm === 1000, `second length: ${JSON.stringify(good)}`);
  near(good.measuredMm, 1000, 25, 'one metre measured through the page');
  await page.locator('[data-live=check] .note:not(.warn)', { hasText: 'the scale holds at this spot' }).waitFor();
  await page.locator('[data-set=chk]').fill('120');
  assert.equal((await state(page)).check.within, false);
  await page.locator('[data-live=check] .note.warn', { hasText: 'too short' }).waitFor();
  await page.locator('[data-do=check-move]').click(); assert.equal(await page.locator('[data-mark]').count(), 4, 'back to the four corners');
  assert.deepEqual((await state(page)).marks, start, 'the check does not move the corners');
  await page.locator('[data-do=check-off]').click(); assert.equal((await state(page)).check, null);
  await undo.click(); assert.equal((await state(page)).check.enteredMm, 1200, 'removing the check can be undone');
  await page.locator('[data-set=chk]').fill('100');
  const checked = (await state(page)).check;
  // layouts
  await page.locator('.panel [data-go=frames]').click();
  type F = { centreMm: Pt; outerMm: { width: number; height: number } };
  const frames = async () => (await state(page)).frames as F[];
  const gapAcross = (a: F, b: F) => b.centreMm.x - b.outerMm.width / 2 - (a.centreMm.x + a.outerMm.width / 2);
  const one = await frames(); assert.equal(one.length, 1);
  assert.equal(await page.locator('[data-set=gap]').inputValue(), '2');
  await page.locator('[data-do=arrange][data-v=row]').click();
  const row = await frames(); assert.equal(row.length, 3, 'a row from one frame makes three');
  near(gapAcross(row[0], row[1]), 50.8, 0.02, 'row gap'); near(gapAcross(row[1], row[2]), 50.8, 0.02, 'row gap'); near(row[0].centreMm.y, row[2].centreMm.y, 1e-6, 'row is level');
  const facts = await page.locator('[data-live=facts]').innerText();
  assert.equal(facts.match(/Gap between frame \d and frame \d: about 2 in/g)?.length, 2, `gaps as shown: ${facts}`);
  await undo.click(); assert.deepEqual(await frames(), one, 'a layout is one step to undo'); await redo.click(); assert.deepEqual(await frames(), row);
  await page.locator('[data-do=arrange][data-v=grid]').click();
  const grid = await frames(); assert.equal(grid.length, 3, 'a layout keeps the frames you have');
  near(grid[0].centreMm.x, grid[2].centreMm.x, 1e-6, 'grid column'); near(grid[0].centreMm.y, grid[1].centreMm.y, 1e-6, 'grid row');
  near(grid[2].centreMm.y - grid[0].centreMm.y, grid[0].outerMm.height + 50.8, 0.02, 'grid gap down');
  await page.locator('[data-set=gap]').fill('3'); await page.locator('[data-do=arrange][data-v=steps]').click();
  const steps = await frames();
  near(gapAcross(steps[0], steps[1]), 76.2, 0.02, 'steps gap'); near(steps[0].centreMm.y - steps[1].centreMm.y, 0.4 * steps[0].outerMm.height, 0.02, 'steps rise');
  await page.locator('[data-set=gap]').fill('900'); await page.locator('[data-do=arrange][data-v=row]').click();
  await page.locator('.note.warn[role=status]', { hasText: 'does not fit in this photo' }).waitFor();
  assert.deepEqual(await frames(), steps, 'a layout that does not fit changes nothing');
  await page.locator('[data-set=gap]').fill('2'); await page.locator('[data-do=arrange][data-v=row]').click();
  assert.equal(await page.locator('.note.warn[role=status]').count(), 0);
  // snapping while dragging
  const pull = async (i: number, dx: number, dy: number) => {
    const f = (await state(page)).frames[i], c = await toScreen(page, mid(f.corners[0], f.corners[2]));
    await page.mouse.move(c.x, c.y); await page.mouse.down(); await page.mouse.move(c.x + dx / 2, c.y + dy / 2); await page.mouse.move(c.x + dx, c.y + dy); await page.mouse.up();
    return frames();
  };
  const tidy = await frames();
  const nudged = await pull(2, 5, 3);
  near(gapAcross(nudged[1], nudged[2]), 50.8, 0.02, 'a small drag snaps back to the gap'); near(nudged[2].centreMm.y, tidy[2].centreMm.y, 1e-6, 'and back in line');
  const far = await pull(2, 60, 45);
  assert.ok(gapAcross(far[1], far[2]) > 80 && Math.abs(far[2].centreMm.y - tidy[2].centreMm.y) > 30, 'a long drag is free');
  await undo.click(); near(gapAcross((await frames())[1], (await frames())[2]), 50.8, 0.02, 'undo after a drag');
  await page.locator('[data-set=snap]').uncheck();
  const loose = await pull(2, 5, 3);
  assert.ok(Math.abs(gapAcross(loose[1], loose[2]) - 50.8) > 1, 'with snapping off a small drag moves the frame');
  await page.locator('[data-set=snap]').check(); await undo.click();
  // hanging guide, against the true wall
  await page.locator('[data-do=line-on]').click();
  for (const [i, x] of [[0, 400], [1, 3300]]) await drag(i, await page.evaluate((k) => (window as any).wallfit.line[k], i), truePosition(SAMPLE_CAMERA, { x, y: CEILING_TO_FLOOR }));
  await page.locator('[data-set=level]').check();
  await page.locator('.panel [data-go=compare]').click();
  const guide = () => page.evaluate(() => (window as any).wallfit.getGuide());
  const g0 = await guide(), truth = g0.frames.map((f: any) => trueWall(SAMPLE_CAMERA, f.nailInPhoto)) as Pt[];
  assert.equal(g0.frames.length, 3); assert.equal(g0.levelWith, 'line'); assert.equal(g0.dropMm, 0);
  g0.frames.forEach((f: any, i: number) => {
    near(f.aboveLine.mm, CEILING_TO_FLOOR - truth[i].y, f.aboveLine.plusMinusMm, `nail ${i + 1} above the floor`);
    near(f.fromReference.rightMm, truth[i].x - DOOR.x, f.fromReference.plusMinusMm, `nail ${i + 1} right of the door corner`);
    near(f.fromReference.downMm, truth[i].y - DOOR.y, f.fromReference.plusMinusMm, `nail ${i + 1} below the door corner`);
    if (i) { near(f.fromFirst.rightMm, truth[i].x - truth[0].x, f.fromFirst.plusMinusMm, `nail ${i + 1} right of nail 1`); near(f.fromFirst.downMm, truth[i].y - truth[0].y, f.fromFirst.plusMinusMm, `nail ${i + 1} level with nail 1`); }
    else assert.equal(f.fromFirst, null);
  });
  const words = await page.locator('[data-live=guide]').innerText();
  assert.match(words, /Nail 2: [\d.]+ in to the right of nail 1, level with it \(give or take [\d.]+ in\)/);
  assert.match(words, /Nail 1: [\d.]+ in above the floor line/); assert.match(words, /Put the nail lower by the distance/);
  await page.locator('[data-set=drop]').fill('2');
  const g1 = await guide(); assert.equal(g1.dropMm, 50.8);
  near(g0.frames[0].aboveLine.mm - g1.frames[0].aboveLine.mm, 50.8, 0.3, 'the hanger drop lowers the nail');
  await page.locator('[data-live=guide]', { hasText: '2 in below its top edge' }).waitFor();
  const sheet = await page.evaluate(async () => {
    const w = (window as any).wallfit, c = w.drawExport('guide') as HTMLCanvasElement, d = c.getContext('2d')!.getImageData(0, 0, c.width, c.height).data;
    let red = 0, dark = 0; for (let i = 0; i < d.length; i += 4) { if (d[i] > 170 && d[i + 1] < 90 && d[i + 2] < 80) red++; if (d[i] < 60 && d[i + 1] < 70 && d[i + 2] < 70) dark++; }
    return { width: c.width, height: c.height, red, dark, file: Array.from(new Uint8Array(await (await w.exportImage('guide')).arrayBuffer())) as number[] };
  });
  assert.ok(sheet.width === 1240 && sheet.height > 900 && sheet.red > 300 && sheet.dark > 5000, `guide sheet: ${JSON.stringify({ ...sheet, file: 0 })}`);
  const file = Buffer.from(sheet.file); assert.ok(file[0] === 0xff && file[1] === 0xd8 && !file.includes('Exif'));
  writeFileSync('test-output/guide.jpg', file);
  const saved = page.waitForEvent('download'); await page.locator('[data-do=save-guide]').click();
  assert.equal((await saved).suggestedFilename(), 'wallfit-guide.jpg');
  // without a floor line the guide still places every nail from the marked object
  await page.locator('.top [data-go=frames]').click(); await page.locator('[data-do=line-off]').click();
  const bare = await guide(); assert.equal(bare.line, null); assert.equal(bare.levelWith, 'reference'); assert.equal(bare.frames[1].aboveLine, null); assert.ok(bare.frames[1].fromReference && bare.frames[1].fromFirst);
  assert.deepEqual((await state(page)).check, checked, 'the second-object check is kept through all of this');
  console.log(`ok  undo and redo, second-object check (${good.measuredMm} mm for a true 1000), layouts and snapping, hanging guide within its range`);
  await page.close();
}
async function otherSite() {
  // artwork on another site that does not allow copies
  const page = await browser.newPage({ viewport: { width: 1280, height: 900 } }); watch(page, /CORS|ERR_FAILED/); await page.goto(`${HOME}shop.html`);
  await page.evaluate((url) => { (window as any).wallfit = (window as any).WallFit.open({ artwork: url, sizes: ['12x18 in', '24x36 in'], sampleRoom: { url: 'sample-room.png', width: 82, height: 204, unit: 'cm', corners: [{ x: 43, y: 303 }, { x: 365, y: 327 }, { x: 383, y: 979 }, { x: 77, y: 1035 }] }, onSelect() {} }).view; }, `http://127.0.0.1:${OTHER}/art.png`);
  await page.locator('[data-do=sample]').click(); await page.locator('.panel [data-go=frames]').click();
  await page.waitForTimeout(300);
  await page.locator('.top [data-go=compare]').click(); await page.locator('[data-do=save]').click();
  await page.locator('[data-live=saved]', { hasText: 'does not allow copies' }).waitFor();
  // the hanging guide has no artwork in it, so it still saves
  const sheet = page.waitForEvent('download'); await page.locator('[data-do=save-guide]').click();
  assert.equal((await sheet).suggestedFilename(), 'wallfit-guide.jpg');
  await page.locator('[data-live=saved]', { hasText: 'Saved' }).waitFor();
  const shot = await page.locator('.stage').screenshot(); writeFileSync('test-output/other-site.png', shot);
  console.log('ok  artwork from another site is shown, and the blocked save is explained');
  await page.close();
}

// Each check has its own page, so they can all run at the same time.
await Promise.all([...(part === 'page' ? [] : [accuracy()]), ...(part === 'accuracy' ? [] : [touch(), keyboard(), photo(), widget(), features(), otherSite(), readme()])]);

await browser.close(); site.close(); other.close();
assert.deepEqual(problems, [], 'console errors');
assert.deepEqual([...requests].filter((h) => h !== `127.0.0.1:${PORT}` && h !== `127.0.0.1:${OTHER}`), [], 'no other hosts are contacted');
console.log('ok  no console errors, no other hosts contacted');
