/** The page and widget. All geometry comes from geometry.ts. */
import * as g from './geometry.ts';
import type { Pt } from './geometry.ts';
import { artSize, dimension, drawFrame, FRAME_STYLES, label, outerBox, tracePath, wallGrid, type Art, type Ctx, type FrameStyle, type Taken } from './draw.ts';
import { formatEstimate, formatLength, formatPlusMinus, fromMm, parseSize, sizeLabel, toMm, type Size, type SizeInput, type Unit } from './units.ts';
import { CSS } from './style.ts';
import { History } from './history.ts';

export interface Selection {
  size: Size;
  frameStyle: FrameStyle;
  /** Outside of the frame, in millimetres. */
  outerMm: { width: number; height: number };
  matMm: number;
  /** How far the drawn width could be off, in millimetres. */
  widthPlusMinusMm: number;
}
export interface SampleRoom { url: string; corners: Pt[]; width: number; height: number; unit: Unit }
export interface Options {
  /** Address of the artwork image. Leave out to let the customer add their own. */
  artwork?: string;
  /** Sizes on offer. The first one is shown first. */
  sizes?: SizeInput[];
  /** Units to show first. */
  units?: Unit;
  /** Whether sizes describe the print (default) or the outside of the frame. */
  sizeIs?: 'print' | 'outside';
  frameStyle?: FrameStyle;
  frameStyles?: FrameStyle[];
  /** Width of the visible frame edge, in millimetres. Default 20. */
  frameEdgeMm?: number;
  /** Mat width, in millimetres. Default 0. */
  matMm?: number;
  title?: string;
  chooseLabel?: string;
  sampleRoom?: SampleRoom;
  /** Extra artworks to offer on the full page. */
  artworks?: { url: string; name: string }[];
  onSelect?: (choice: Selection) => void;
  onClose?: () => void;
}
interface Frame { size: Size; cx: number; cy: number; style: FrameStyle; mat: number; edge: number; art: number }
interface ArtItem { name: string; url: string; image: Art | null; blocked: boolean; failed: boolean }
type Step = 'photo' | 'scale' | 'frames' | 'compare';
export type Picture = 'preview' | 'comparison' | 'guide';

const MAX_SIDE = 2000;
const REFERENCES: { id: string; name: string; w: number; h: number; unit: Unit }[] = [
  { id: 'a4', name: 'A4 sheet, upright', w: 21, h: 29.7, unit: 'cm' },
  { id: 'a4l', name: 'A4 sheet, sideways', w: 29.7, h: 21, unit: 'cm' },
  { id: 'letter', name: 'US Letter sheet, upright', w: 8.5, h: 11, unit: 'in' },
  { id: 'letterl', name: 'US Letter sheet, sideways', w: 11, h: 8.5, unit: 'in' },
  { id: 'other', name: 'Something else (type its size)', w: 0, h: 0, unit: 'cm' },
];
const PRESETS: Record<Unit, string[]> = {
  in: ['8x10 in', '12x18 in', '16x20 in', '18x24 in', '24x36 in', '30x40 in'],
  cm: ['A4', 'A3', '30x40 cm', 'A2', '50x70 cm', '70x100 cm'],
};
const CORNERS = ['Top left', 'Top right', 'Bottom right', 'Bottom left'];
const SHORT = ['TL', 'TR', 'BR', 'BL'];

const esc = (s: string) => s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

function loadImage(url: string, cors: boolean): Promise<HTMLImageElement> {
  return new Promise((ok, bad) => {
    const i = new Image();
    if (cors) i.crossOrigin = 'anonymous';
    i.onload = () => ok(i); i.onerror = () => bad(new Error('image')); i.src = url;
  });
}

export class WallFitView {
  private root: ShadowRoot;
  private el!: HTMLElement;
  private canvas!: HTMLCanvasElement;
  private stage!: HTMLElement;
  private view!: HTMLElement;
  private panel!: HTMLElement;
  private svg!: SVGSVGElement;
  private marksEl!: HTMLElement;
  private loupe!: HTMLCanvasElement;
  private say!: HTMLElement;
  private o: Options;
  private shop: boolean;
  private unit: Unit;
  private step: Step = 'photo';
  private photo: HTMLCanvasElement | null = null;
  private marks: Pt[] = [];
  private mode: 4 | 2 = 4;
  /** Marks of the mode that is not in use, so switching back does not lose them. */
  private spare: Pt[] | null = null;
  private ref = { id: 'a4', w: 21, h: 29.7, unit: 'cm' as Unit };
  private length = { v: 100, unit: 'cm' as Unit };
  private line: [Pt, Pt] | null = null;
  private lineKind: 'floor' | 'sofa' = 'floor';
  private level = false;
  private frames: Frame[] = [];
  private sel = 0;
  private arts: ArtItem[] = [];
  private measures = true;
  private compare = new Set<string>();
  private zoom = { z: 1, x: 0, y: 0 };
  private fit = { w: 1, h: 1, sw: 1, sh: 1 };
  private activeMark = 0;
  private queued = false;
  private sizes: Size[];
  private resizer: ResizeObserver;
  private error = '';
  private stageTouched = false;
  private fromSample = false;
  private history = new History();
  /** A second known length, to test the scale away from the reference. */
  private check: { pts: [Pt, Pt]; v: number; unit: Unit } | null = null;
  private checking = false;
  private gapMm: number;
  private snap = true;
  /** How far the hanger sits below the top of the frame. */
  private dropMm = 0;
  private notice = '';

  constructor(host: HTMLElement, options: Options = {}) {
    this.o = options;
    this.unit = options.units ?? 'in';
    this.sizes = (options.sizes ?? []).map((s) => parseSize(s, this.unit));
    this.shop = this.sizes.length > 0;
    if (options.units === undefined && this.shop) this.unit = this.sizes[0].unit;
    this.gapMm = this.unit === 'in' ? 50.8 : 50;
    this.root = host.shadowRoot ?? host.attachShadow({ mode: 'open' });
    this.root.innerHTML = `<style>${CSS}</style><div class="wf">
      <nav class="top" aria-label="Steps"></nav>
      <div class="stage" hidden><div class="view"><canvas class="photo"></canvas><svg></svg></div><div class="marks"></div>
        <canvas class="loupe" width="248" height="248" aria-hidden="true"></canvas>
        <div class="zoom"><button type="button" class="word" data-do="undo" disabled>Undo</button><button type="button" class="word" data-do="redo" disabled>Redo</button><span></span><button type="button" class="word tomarks" data-do="zoom-marks">Zoom to marks</button><button type="button" data-do="zoom-out" aria-label="Zoom out">−</button><button type="button" data-do="zoom-in" aria-label="Zoom in">+</button></div></div>
      <div class="panel"></div><div class="sr" aria-live="polite"></div></div>`;
    const q = <T extends Element>(s: string) => this.root.querySelector(s) as unknown as T;
    this.el = q('.wf'); this.stage = q('.stage'); this.view = q('.view'); this.canvas = q('canvas.photo');
    this.svg = q('svg'); this.marksEl = q('.marks'); this.loupe = q('.loupe'); this.panel = q('.panel'); this.say = q('.sr');
    this.el.addEventListener('click', (e) => this.onClick(e));
    this.el.addEventListener('change', (e) => this.onChange(e));
    this.el.addEventListener('input', (e) => this.onInput(e));
    this.el.addEventListener('keydown', (e) => {
      const key = e.key.toLowerCase(), t = e.composedPath()[0] as HTMLElement;
      if (!(e.ctrlKey || e.metaKey) || (key !== 'z' && key !== 'y') || t.matches?.('input:not([type=checkbox]),textarea')) return;
      e.preventDefault();
      if (key === 'y' || e.shiftKey) this.redo(); else this.undo();
    });
    this.bindStage();
    this.resizer = new ResizeObserver(() => this.layout());
    this.resizer.observe(this.el);
    if (options.artwork) this.addArt('Artwork', options.artwork);
    for (const a of options.artworks ?? []) this.addArt(a.name, a.url);
    this.go('photo');
  }

  destroy() { this.resizer.disconnect(); this.root.innerHTML = ''; }

  /** Current sizes and positions, in millimetres and photo pixels. */
  getState() {
    const c = this.cal();
    return {
      step: this.step,
      photo: this.photo && { width: this.photo.width, height: this.photo.height },
      marks: this.marks.map((p) => ({ ...p })),
      check: this.checkState(),
      canUndo: this.history.canUndo, canRedo: this.history.canRedo,
      frames: this.frames.map((f) => ({
        ...this.selection(f), centreMm: { x: f.cx, y: f.cy },
        corners: c && g.projectAll(c.toImage, g.boxCorners(this.box(f), this.angle())),
      })),
    };
  }

  /** Take back the last change to the marks, sizes, frames or lines. Returns false if there is none. */
  undo(): boolean { return this.travel(this.history.undo(), 'Undone.'); }
  /** Put back the change that was last undone. */
  redo(): boolean { return this.travel(this.history.redo(), 'Done again.'); }

  /**
   * Where each nail goes, in millimetres: from the top left corner of what was
   * marked, from the first nail, and above the floor or sofa line if there is one.
   */
  getGuide() {
    const c = this.cal();
    if (!c || !this.frames.length) return null;
    const angle = this.angle(c), l = this.lineOnWall(c), r1 = (v: number) => +v.toFixed(1);
    const nails = this.frames.map((f) => g.hangPoint(this.outer(f), this.dropMm, angle));
    const photo = nails.map((p) => g.project(c.toImage, p));
    const place = (probes: (Pt | null)[], from: (w: Pt[]) => Pt, to: (w: Pt[]) => Pt) => {
      if (!probes.every(Boolean)) return null;
      const right = this.estimate(probes as Pt[], (w) => g.levelOffset(from(w), to(w), angle).right);
      const down = this.estimate(probes as Pt[], (w) => g.levelOffset(from(w), to(w), angle).down);
      return { rightMm: r1(right.value), downMm: r1(down.value), plusMinusMm: r1(Math.max(right.plusMinus, down.plusMinus)) };
    };
    return {
      dropMm: this.dropMm,
      levelWith: (this.level && l ? 'line' : 'reference') as 'line' | 'reference',
      line: l ? this.lineKind : null,
      frames: this.frames.map((f, i) => {
        const o = this.outer(f);
        const above = l && photo[i] ? this.estimate([photo[i]!], ([w], h) => g.heightAbove(w, h[0], h[1]), this.line!) : null;
        return {
          label: f.size.label, outerMm: { width: r1(o.width), height: r1(o.height) }, nailOnWall: nails[i], nailInPhoto: photo[i],
          fromReference: place([photo[i]], () => ({ x: 0, y: 0 }), ([w]) => w),
          fromFirst: i ? place([photo[0], photo[i]], ([a]) => a, ([, b]) => b) : null,
          aboveLine: above && { mm: r1(above.value), plusMinusMm: r1(above.plusMinus) },
        };
      }),
    };
  }

  /** The hanging guide in words, in the units on screen. */
  private guideLines(): string[] {
    const guide = this.getGuide();
    if (!guide) return [];
    const u = this.unit, zero = (t: string) => parseFloat(t) === 0;
    const place = (p: { rightMm: number; downMm: number; plusMinusMm: number } | null, what: string) => {
      if (!p) return '';
      const R = formatLength(Math.abs(p.rightMm), u), D = formatLength(Math.abs(p.downMm), u);
      const across = zero(R) ? `in line with ${what}` : `${R} to the ${p.rightMm > 0 ? 'right' : 'left'} of ${what}`;
      return `${across}, ${zero(D) ? 'level with it' : `${D} ${p.downMm < 0 ? 'higher' : 'lower'}`} (give or take ${formatPlusMinus(p.plusMinusMm, u)})`;
    };
    const ref = this.mode === 4 ? 'the top left corner of what you marked' : 'the first point you marked';
    const where = guide.line === 'sofa' ? 'sofa line' : 'floor line';
    const out = [guide.dropMm
      ? `Each nail point is in the middle of the frame's width, ${formatLength(guide.dropMm, u)} below its top edge.`
      : 'Each point is the middle of the top edge of the frame. Put the nail lower by the distance from the top of your frame to its hanger.'];
    guide.frames.forEach((f, i) => {
      const name = `Nail ${i + 1}`;
      out.push(`Frame ${i + 1}: ${f.label}, outside ${sizeLabel(+fromMm(f.outerMm.width, u).toFixed(1), +fromMm(f.outerMm.height, u).toFixed(1), u)}`);
      if (f.aboveLine) out.push(`${name}: ${formatLength(Math.abs(f.aboveLine.mm), u)} ${f.aboveLine.mm < 0 ? 'below' : 'above'} the ${where} (give or take ${formatPlusMinus(f.aboveLine.plusMinusMm, u)})`);
      if (f.fromFirst) out.push(`${name}: ${place(f.fromFirst, 'nail 1')}`);
      if (f.fromReference) out.push(`${name}: ${place(f.fromReference, ref)}`);
    });
    out.push(`Left, right and level follow ${guide.levelWith === 'line' ? `the ${where}` : 'the edges of what you marked'}.`);
    return out;
  }

  // ---------- undo ----------

  private snapshot(): string {
    const { marks, mode, spare, ref, length, line, lineKind, level, frames, unit, check, gapMm, dropMm } = this;
    return JSON.stringify({ marks, mode, spare, ref, length, line, lineKind, level, frames, unit, check, gapMm, dropMm });
  }
  /** Record what just changed as one step that can be undone. */
  private commit(tag = '') {
    if (this.photo && this.history.commit(this.snapshot(), tag)) this.syncUndo();
  }
  private syncUndo() {
    const [undo, redo] = ['undo', 'redo'].map((n) => this.root.querySelector<HTMLButtonElement>(`[data-do=${n}]`)!);
    const held = this.root.activeElement;
    undo.disabled = !this.history.canUndo || this.step === 'photo'; redo.disabled = !this.history.canRedo || this.step === 'photo';
    // a button that switches off under the keyboard hands over to the other one
    if (held === undo && undo.disabled) redo.focus(); else if (held === redo && redo.disabled) undo.focus();
  }
  private travel(saved: string | null, said: string): boolean {
    if (saved === null) return false;
    const unit = this.unit;
    Object.assign(this, JSON.parse(saved));
    if (this.unit !== unit) this.compare.clear();
    if (!this.check) this.checking = false;
    this.activeMark = 0; this.notice = '';
    this.sel = Math.min(this.sel, Math.max(0, this.frames.length - 1));
    if (this.step === 'frames' || this.step === 'compare') {
      if (!this.cal()) this.step = 'scale';
      else if (!this.frames.length) { this.addFrame(); this.history.rebase(this.snapshot()); }
    }
    this.render();
    this.say.textContent = said;
    return true;
  }

  // ---------- calculations ----------

  private checkResult() {
    if (!this.check || !this.photo) return null;
    const [widthMm, heightMm] = this.refMm();
    return g.checkLength({ marks: this.marks, widthMm, heightMm, ends: this.check.pts, lengthMm: toMm(this.check.v, this.check.unit), slip: g.typicalSlip(this.photo) });
  }
  private checkState() {
    const r = this.checkResult();
    return r && { measuredMm: +r.measured.toFixed(1), enteredMm: +toMm(this.check!.v, this.check!.unit).toFixed(1), differenceMm: +r.difference.toFixed(1), plusMinusMm: +r.plusMinus.toFixed(1), within: r.within, ends: this.check!.pts.map((p) => ({ ...p })) };
  }
  private checkNote(): string {
    if (!this.check) return '';
    const r = this.checkResult(), u = this.check.unit, fine = (mm: number) => `${+fromMm(mm, u).toFixed(1)} ${u}`;
    if (!this.cal()) return '';
    if (!r) return '<p class="note">Enter the real distance between C1 and C2.</p>';
    const said = `Here the scale gives ${fine(r.measured)}. You entered ${fine(toMm(this.check.v, u))}.`;
    return r.within
      ? `<p class="note">${said} The difference of ${fine(Math.abs(r.difference))} is inside the ${formatPlusMinus(r.plusMinus, u)} that hand placement allows, so the scale holds at this spot.</p>`
      : `<p class="note warn">${said} That is ${fine(Math.abs(r.difference))} too ${r.difference > 0 ? 'long' : 'short'}, more than the ${formatPlusMinus(r.plusMinus, u)} that hand placement allows. Check the corners and both sizes. If they are right, the second object may not be flat on this wall, or the lens bends the picture.</p>`;
  }

  private refMm(): [number, number] {
    return this.mode === 4 ? [toMm(this.ref.w, this.ref.unit), toMm(this.ref.h, this.ref.unit)] : [toMm(this.length.v, this.length.unit), 0];
  }
  private issues() { return this.photo ? g.checkMarks(this.marks, ...this.refMm(), this.photo) : []; }
  private cal() {
    if (!this.photo || this.issues().some((i) => i.level === 'stop')) return null;
    return g.calibrate(this.marks, ...this.refMm());
  }
  private lineOnWall(c = this.cal()): [Pt, Pt] | null {
    if (!c || !this.line) return null;
    return g.projectAll(c.toWall, this.line);
  }
  private angle(c = this.cal()): number {
    const l = this.level ? this.lineOnWall(c) : null;
    if (!l) return 0;
    const [a, b] = l[0].x <= l[1].x ? l : [l[1], l[0]];
    return Math.atan2(b.y - a.y, b.x - a.x);
  }
  private box(f: Frame): g.Box {
    const less = this.o.sizeIs === 'outside' ? 2 * (f.mat + this.edge(f)) : 0;
    return { cx: f.cx, cy: f.cy, width: Math.max(10, toMm(f.size.width, f.size.unit) - less), height: Math.max(10, toMm(f.size.height, f.size.unit) - less) };
  }
  private edge(f: Frame) { return f.style === 'none' ? 0 : f.edge; }
  private outer(f: Frame) { return outerBox({ print: this.box(f), mat: f.mat, edge: this.edge(f) }); }
  private look(f: Frame) { return { print: this.box(f), mat: f.mat, edge: this.edge(f), style: f.style, art: this.arts[f.art]?.image ?? null }; }
  private estimate(probes: Pt[], measure: g.EstimateInput['measure'], handProbes: Pt[] = []) {
    const [widthMm, heightMm] = this.refMm();
    return g.estimate({ marks: this.marks, widthMm, heightMm, probes, handProbes, measure, slip: g.typicalSlip(this.photo!) });
  }
  private frameEstimate(f: Frame) {
    const c = this.cal();
    const q = c && g.projectAll(c.toImage, g.boxCorners(this.box(f), this.angle(c)));
    if (!q) return null;
    return { width: this.estimate(q, g.quadWidth), height: this.estimate(q, g.quadHeight) };
  }
  private selection(f: Frame): Selection {
    const o = this.outer(f);
    return { size: f.size, frameStyle: f.style, outerMm: { width: +o.width.toFixed(2), height: +o.height.toFixed(2) }, matMm: f.mat, widthPlusMinusMm: +(this.frameEstimate(f)?.width.plusMinus ?? Infinity).toFixed(1) };
  }

  /** Every gap and height on show, with its range. */
  private readings() {
    const c = this.cal();
    if (!c) return [];
    const angle = this.angle(c), out: { from: Pt; to: Pt; text: string; long: string }[] = [];
    const across = (from: Pt, to: Pt, name: string) => {
      const p = g.projectAll(c.toImage, [from, to] as [Pt, Pt]);
      if (!p) return;
      const e = this.estimate(p, ([a, b]) => g.dist(a, b));
      out.push({ from: p[0], to: p[1], text: formatLength(e.value, this.unit), long: `${name}: ${formatEstimate(e, this.unit)}` });
    };
    for (const x of g.gaps(this.frames.map((f) => this.outer(f)), angle))
      across(x.from, x.to, `Gap between frame ${x.a + 1} and frame ${x.b + 1}`);
    const l = this.lineOnWall(c);
    if (l) this.frames.forEach((f, i) => {
      const q = g.boxCorners(this.outer(f), angle), bottom = g.mid(q[2], q[3]);
      const above = g.heightAbove(bottom, ...l);
      const [a, b] = l[0].x <= l[1].x ? l : [l[1], l[0]], len = g.dist(a, b);
      const foot = { x: bottom.x - ((b.y - a.y) / len) * above, y: bottom.y + ((b.x - a.x) / len) * above };
      const p = g.projectAll(c.toImage, [bottom, foot] as [Pt, Pt]);
      if (!p) return;
      const e = this.estimate([p[0]], ([w], h) => g.heightAbove(w, h[0], h[1]), this.line!);
      const where = this.lineKind === 'floor' ? 'floor line' : 'sofa line';
      out.push({ from: p[0], to: p[1], text: formatLength(Math.abs(e.value), this.unit), long: `Frame ${i + 1}, bottom edge ${e.value < 0 ? 'below' : 'above'} the ${where}: ${formatEstimate({ ...e, value: Math.abs(e.value) }, this.unit)}` });
    });
    return out;
  }

  // ---------- photo and artwork ----------

  private async addArt(name: string, url: string): Promise<number> {
    const item: ArtItem = { name, url, image: null, blocked: false, failed: false };
    const at = this.arts.push(item) - 1;
    try { item.image = await loadImage(url, true); }
    catch {
      // The other site does not allow its image to be read. It can still be shown.
      try { item.image = await loadImage(url, false); item.blocked = true; } catch { item.failed = true; }
    }
    if (item.image) for (const f of this.frames) if (f.art === at) this.turnToMatch(f);
    // The earlier steps do not show artwork. Redrawing them could replace a file input whose picker is open.
    if (this.step === 'frames' || this.step === 'compare') this.render();
    return at;
  }

  private setPhoto(img: HTMLImageElement) {
    const w = img.naturalWidth, h = img.naturalHeight, k = Math.min(1, MAX_SIDE / Math.max(w, h));
    const c = document.createElement('canvas');
    c.width = Math.round(w * k); c.height = Math.round(h * k);
    const x = c.getContext('2d')!;
    x.imageSmoothingQuality = 'high';
    x.drawImage(img, 0, 0, c.width, c.height); // browsers apply the photo's own rotation here
    this.photo = c; this.frames = []; this.line = null; this.spare = null; this.level = false; this.sel = 0;
    this.check = null; this.checking = false; this.notice = '';
    this.canvas.width = c.width; this.canvas.height = c.height;
    this.svg.setAttribute('viewBox', `0 0 ${c.width} ${c.height}`);
    this.defaultMarks();
    this.history.reset(this.snapshot());
  }

  private defaultMarks() {
    const { width: w, height: h } = this.photo!, r = Math.min(w, h) * 0.12;
    const [cx, cy] = [w / 2, h * 0.42];
    this.marks = this.mode === 4
      ? [{ x: cx - r, y: cy - r * 1.3 }, { x: cx + r, y: cy - r * 1.3 }, { x: cx + r, y: cy + r * 1.3 }, { x: cx - r, y: cy + r * 1.3 }]
      : [{ x: cx - r * 1.6, y: cy }, { x: cx + r * 1.6, y: cy }];
    this.stageTouched = false;
  }

  async openPhoto(file: Blob) {
    const url = URL.createObjectURL(file);
    try { this.setPhoto(await loadImage(url, false)); this.error = '';
      if (this.fromSample) { this.fromSample = false; this.setReference('a4'); } this.go('scale'); }
    catch { this.error = 'This browser cannot open that photo. If it is a HEIC photo from an iPhone, save or share it as a JPEG and try again.'; this.render(); }
    finally { URL.revokeObjectURL(url); }
  }

  private async openSample() {
    const s = this.o.sampleRoom!;
    try {
      this.mode = 4;
      this.setPhoto(await loadImage(s.url, true));
      this.fromSample = true;
      this.ref = { id: 'other', w: s.width, h: s.height, unit: s.unit };
      this.marks = s.corners.map((p) => ({ ...p })); this.stageTouched = true;
      this.error = ''; this.go('scale');
    } catch { this.error = 'The sample room did not load. Check your connection and try again.'; this.render(); }
  }

  private setReference(id: string) {
    const r = REFERENCES.find((x) => x.id === id)!;
    this.ref = r.w ? { id, w: r.w, h: r.h, unit: r.unit } : { ...this.ref, id };
  }

  // ---------- frames ----------

  private turnToMatch(f: Frame) {
    const a = this.arts[f.art]?.image;
    if (!a) return;
    const { width, height } = artSize(a);
    if (Math.abs(width - height) / width < 0.02) return;
    if (width > height !== f.size.width > f.size.height) this.turnSize(f);
  }
  private turnSize(f: Frame) {
    const s = f.size, w = s.height, h = s.width;
    f.size = { ...s, width: w, height: h, label: s.label === sizeLabel(s.width, s.height, s.unit) ? sizeLabel(w, h, s.unit) : s.label };
  }
  private applySize(f: Frame, s: Size) { f.size = { ...s }; if (this.arts[f.art]) this.turnToMatch(f); }

  private addFrame() {
    const last = this.frames.at(-1);
    const f: Frame = last ? { ...last } : {
      size: this.sizes[0] ?? parseSize(this.unit === 'in' ? '18x24 in' : '50x70 cm'), cx: 0, cy: 0,
      style: this.o.frameStyle ?? 'black', mat: this.o.matMm ?? 0, edge: this.o.frameEdgeMm ?? 20, art: 0,
    };
    if (last) {
      const d = g.rotate({ x: this.outer(last).width + this.gapMm, y: 0 }, this.angle());
      f.cx += d.x; f.cy += d.y;
      if (!this.allowed(f)) { f.cx -= 2 * d.x; f.cy -= 2 * d.y; }
      if (!this.allowed(f)) { f.cx += d.x + 60; f.cy += d.y + 60; }
    } else { this.turnToMatch(f); this.centre(f); }
    this.frames.push(f); this.sel = this.frames.length - 1;
  }
  private centre(f: Frame) {
    const c = this.cal();
    if (!c || !this.photo) return;
    for (const [x, y] of [[0.5, 0.38], [0.5, 0.5]]) {
      const p = g.project(c.toWall, { x: this.photo.width * x, y: this.photo.height * y });
      if (p) { f.cx = p.x; f.cy = p.y; if (this.allowed(f)) return; }
    }
    const [w, h] = this.refMm(); f.cx = w / 2; f.cy = h / 2;
  }
  /** Keep the centre inside the photo and the whole frame in front of the camera. */
  private allowed(f: Frame): boolean {
    const c = this.cal();
    if (!c || !this.photo) return false;
    const q = g.projectAll(c.toImage, g.boxCorners(this.outer(f), this.angle(c))), m = g.project(c.toImage, { x: f.cx, y: f.cy });
    return !!q && !!m && m.x >= 0 && m.y >= 0 && m.x <= this.photo.width && m.y <= this.photo.height
      && q.every((p) => Math.abs(p.x) < 20 * this.photo!.width && Math.abs(p.y) < 20 * this.photo!.height);
  }
  private moveFrame(i: number, cx: number, cy: number) {
    const f = this.frames[i], old = { cx: f.cx, cy: f.cy };
    f.cx = cx; f.cy = cy;
    if (!this.allowed(f)) Object.assign(f, old);
    this.paintSoon();
  }
  /** A nearby tidy place for frame `i`: the chosen gap from a neighbour, or in line with one. */
  private snapped(i: number, p: Pt, tolerance: number): Pt {
    if (!this.snap || this.frames.length < 2) return p;
    const angle = this.angle();
    const boxes = this.frames.map((f, j) => { const o = this.outer(f), c = g.rotate(j === i ? p : { x: f.cx, y: f.cy }, -angle); return { ...o, cx: c.x, cy: c.y }; });
    return g.rotate(g.snapToGap(boxes, i, this.gapMm, tolerance), angle);
  }
  /** Set the frames out as a row, a grid or steps, with the chosen gap. */
  private arrangeFrames(kind: g.Layout) {
    const before = this.frames.map((f) => ({ ...f })), sel = this.sel;
    if (before.length === 1) while (this.frames.length < (kind === 'grid' ? 4 : 3)) this.frames.push({ ...before[0] });
    const angle = this.angle(), offsets = g.arrange(this.frames.map((f) => this.outer(f)), kind, this.gapMm);
    const place = (c: Pt) => { this.frames.forEach((f, i) => { const d = g.rotate(offsets[i], angle); f.cx = c.x + d.x; f.cy = c.y + d.y; }); return this.frames.every((f) => this.allowed(f)); };
    const mean = { x: before.reduce((s, f) => s + f.cx, 0) / before.length, y: before.reduce((s, f) => s + f.cy, 0) / before.length };
    const spot = { ...before[0] }; this.centre(spot);
    if (place(mean) || place({ x: spot.cx, y: spot.cy })) { this.notice = ''; return; }
    this.frames = before; this.sel = sel;
    this.notice = 'That arrangement does not fit in this photo. Try a smaller gap, smaller sizes or fewer frames.';
  }

  // ---------- steps and panel ----------

  private go(step: Step) {
    if (step !== 'photo' && !this.photo) return;
    if ((step === 'frames' || step === 'compare') && !this.cal()) return;
    this.step = step; this.checking = false;
    this.zoom = { z: 1, x: 0, y: 0 };
    if (step === 'frames' || step === 'compare') {
      if (!this.frames.length) this.addFrame();
      this.frames.forEach((f) => { if (!this.allowed(f)) this.centre(f); });
    }
    if (step === 'compare' && !this.compare.size) this.choices().slice(0, this.shop ? 4 : 0).forEach((s) => this.compare.add(s.id));
    if (step === 'compare' && !this.compare.size) {
      const all = this.choices(), at = Math.max(0, all.findIndex((s) => s.id === this.frames[this.sel].size.id));
      all.slice(Math.max(0, Math.min(at - 1, all.length - 3))).slice(0, 3).forEach((s) => this.compare.add(s.id));
    }
    this.history.rebase(this.snapshot()); // frames added or moved back into view here are not steps to undo
    this.render();
    if (step === 'scale' && this.stageTouched) this.zoomToMarks();
  }

  private choices(): Size[] {
    const list = this.shop ? this.sizes : PRESETS[this.unit].map((s) => { const p = parseSize(s); return { ...p, label: p.id.startsWith('A') ? p.id : p.label }; });
    const cur = this.frames[this.sel]?.size;
    return cur && !list.some((s) => s.id === cur.id) ? [cur, ...list] : list;
  }

  private render() {
    const steps: [Step, string][] = [['photo', '1 Photo'], ['scale', '2 Scale'], ['frames', '3 Frames'], ['compare', '4 Compare']];
    const ready = !!this.cal();
    this.root.querySelector('.top')!.innerHTML = steps.map(([s, n]) =>
      `<button type="button" class="tab" data-go="${s}" ${s === this.step ? 'aria-current="step"' : ''} ${s === 'photo' || (s === 'scale' ? this.photo : ready) ? '' : 'disabled'}>${n}</button>`).join('');
    this.stage.hidden = !this.photo || this.step === 'photo';
    this.stage.classList.toggle('still', this.step === 'compare');
    this.root.querySelector<HTMLElement>('.tomarks')!.hidden = this.step !== 'scale';
    const active = this.root.activeElement as HTMLElement | null, key = active?.dataset.do ?? active?.dataset.set;
    const val = active?.dataset.v;
    this.panel.innerHTML = { photo: () => this.photoPanel(), scale: () => this.scalePanel(), frames: () => this.framesPanel(), compare: () => this.comparePanel() }[this.step]();
    if (key) (this.panel.querySelector(`[data-do="${key}"]${val ? `[data-v="${CSS_escape(val)}"]` : ''},[data-set="${key}"]${val ? `[data-v="${CSS_escape(val)}"]` : ''}`) as HTMLElement | null)?.focus({ preventScroll: true });
    this.buildMarks();
    this.syncUndo();
    this.layout();
    this.live();
    if (this.step === 'compare') this.paintTiles();
  }

  private photoPanel() {
    return `<h2>${this.photo ? 'Change the photo' : 'Start with a photo of your wall'}</h2>
      <p>You need one flat thing on that wall with a known size, in the same photo. A door or a large picture you can measure works best. If there is none, tape up a sheet of A4 or Letter paper and stand close.</p>
      <div class="row"><label class="file go">Add a photo<input type="file" accept="image/*" data-set="photo"></label>
      ${this.o.sampleRoom ? '<button type="button" data-do="sample">Try the sample room</button>' : ''}</div>
      ${this.error ? `<p class="note stop" role="alert">${this.error}</p>` : ''}
      <p class="note">Your photo stays in this browser. It is not uploaded.</p>
      <details><summary>Tips for a good photo</summary>
        <p class="soft">Stand back so the whole wall is in view, and use the normal lens. Wide-angle lenses (often marked 0.5x) bend straight lines, and that is not corrected here. Standing a little to one side is fine. Do not crop the photo.</p></details>`;
  }

  private numbers(set: string, value: number, text: string) {
    return `<label class="field">${text}<input type="number" inputmode="decimal" min="0" step="any" value="${value || ''}" data-set="${set}"></label>`;
  }
  private unitSelect(set: string, unit: Unit) {
    return `<label class="field">Unit<select data-set="${set}"><option value="cm" ${unit === 'cm' ? 'selected' : ''}>cm</option><option value="in" ${unit === 'in' ? 'selected' : ''}>inches</option></select></label>`;
  }
  private pad(names: string[], what: string) {
    return `<div role="group" aria-label="Move with buttons"><p class="soft" data-live="pad">${what}</p>
      ${names.length > 1 ? `<div class="row" style="margin:6px 0">${names.map((n, i) => `<button type="button" data-do="mark" data-v="${i}" aria-pressed="${i === this.activeMark}">${n}</button>`).join('')}</div>` : ''}
      <div class="pad"><button type="button" data-do="nudge" data-v="-1,0" aria-label="Move left">←</button><button type="button" data-do="nudge" data-v="0,-1" aria-label="Move up">↑</button><button type="button" data-do="nudge" data-v="0,1" aria-label="Move down">↓</button><button type="button" data-do="nudge" data-v="1,0" aria-label="Move right">→</button></div></div>`;
  }

  private scalePanel() {
    const four = this.mode === 4;
    return `<h2>${four ? 'Mark something you know the size of' : 'Mark a length you know'}</h2>
      <div class="row" role="group" aria-label="How to set the scale"><button type="button" data-do="mode" data-v="4" aria-pressed="${four}">Four corners</button><button type="button" data-do="mode" data-v="2" aria-pressed="${!four}">Two points</button></div>
      ${four
        ? `<p>Drag each handle so its cross sits on the matching corner. This corrects for the camera angle.</p>
           <label class="field">What are you marking?<select data-set="ref">${REFERENCES.map((r) => `<option value="${r.id}" ${r.id === this.ref.id ? 'selected' : ''}>${r.name}</option>`).join('')}</select></label>
           ${this.ref.id === 'other' ? `<div class="row">${this.numbers('refw', this.ref.w, 'Real width')}${this.numbers('refh', this.ref.h, 'Real height')}${this.unitSelect('refu', this.ref.unit)}</div>` : ''}`
        : `<p>Only use this if you stood square to the wall, with the camera level. Any angle makes the sizes wrong, and the range shown does not include that.</p>
           <div class="row">${this.numbers('len', this.length.v, 'Real distance between the points')}${this.unitSelect('lenu', this.length.unit)}</div>`}
      <div data-live="issues"></div>
      <div class="row"><button type="button" class="go" data-go="frames" data-live="next">Next: place a frame</button></div>
      ${four ? '<p class="soft">The green grid shows half metres on the wall. Zoom out to check it. If it does not run along the floor, ceiling and door edges, adjust the corners.</p>' : ''}
      <details><summary>Move without dragging</summary>${this.pad(this.checking ? ['C1', 'C2'] : four ? CORNERS : ['First point', 'Second point'], 'Pick a point, then move it one photo pixel at a time. With a keyboard, tab to a handle and use the arrow keys. Hold Shift for bigger steps.')}</details>
      <p class="soft">What you mark must be flat on the same wall as the frame. Something in front of the wall, or on another wall, gives the wrong size.</p>
      <h3>Check the scale</h3>
      ${this.check
        ? `<p class="soft">${this.checking ? 'Drag C1 and C2 to the two ends of a length you know, on the same wall. A window, a shelf or a second picture will do.' : 'C1 and C2 mark a second length you know.'}</p>
           <div class="row">${this.numbers('chk', this.check.v, 'Real distance from C1 to C2')}${this.unitSelect('chku', this.check.unit)}</div>
           <div data-live="check"></div>
           <div class="row"><button type="button" data-do="check-move" aria-pressed="${this.checking}">${this.checking ? 'Back to the corners' : 'Move C1 and C2'}</button><button type="button" data-do="check-off">Remove the check</button></div>`
        : `<p class="soft">Optional. If you know the size of something else on this wall, mark it to see how well the scale holds there.</p>
           <div class="row"><button type="button" data-do="check-on">Check with a second object</button></div>`}`;
  }

  private framesPanel() {
    const f = this.frames[this.sel], art = this.arts[f.art], full = !this.shop;
    const styles = (this.o.frameStyles ?? (Object.keys(FRAME_STYLES) as FrameStyle[]));
    const own = this.arts.length ? '' : '<p class="soft">Add your artwork below, or keep the plain panel.</p>';
    return `<h2>Drag the frame along the wall</h2>
      ${this.frames.length > 1 ? `<div class="row" role="group" aria-label="Which frame">${this.frames.map((_, i) => `<button type="button" data-do="pick" data-v="${i}" aria-pressed="${i === this.sel}">Frame ${i + 1}</button>`).join('')}</div>` : ''}
      <h3>Size ${this.o.sizeIs === 'outside' ? 'of the outside of the frame' : 'of the print'}</h3>
      <div class="row" role="group" aria-label="Sizes">${this.choices().map((s) => `<button type="button" data-do="size" data-v="${esc(s.id)}" aria-pressed="${s.id === f.size.id}">${esc(s.label)}</button>`).join('')}</div>
      ${full ? `<div class="row">${this.numbers('fw', f.size.width, 'Width')}${this.numbers('fh', f.size.height, 'Height')}${this.unitSelect('unit', this.unit)}<button type="button" data-do="turn">Turn sideways</button></div>` : ''}
      <ul class="facts" data-live="facts"></ul>
      ${this.shop && this.o.onSelect ? `<div class="row"><button type="button" class="go" data-do="choose">${esc(this.o.chooseLabel ?? 'Choose this size')}</button></div>` : ''}
      <div data-live="issues"></div>
      ${full ? `<h3>Artwork</h3>${own}<div class="arts">${this.arts.map((a, i) => a.failed ? '' : `<button type="button" data-do="art" data-v="${i}" aria-pressed="${i === f.art}" aria-label="${esc(a.name)}"><img src="${esc(a.url)}" alt=""></button>`).join('')}
        <label class="file">Add image<input type="file" accept="image/*" data-set="art"></label></div>` : ''}
      ${art?.failed ? '<p class="note stop">The artwork image did not load, so a plain panel is shown at the right size.</p>' : ''}
      <p class="soft" data-live="crop"></p>
      <div class="row"><label class="field">Frame<select data-set="style">${styles.map((s) => `<option value="${s}" ${s === f.style ? 'selected' : ''}>${FRAME_STYLES[s].name}</option>`).join('')}</select></label>
      ${full ? `<label class="field">Frame edge<select data-set="edge">${[10, 20, 40, 60].map((v) => `<option value="${v}" ${v === f.edge ? 'selected' : ''}>${formatLength(v, this.unit)}</option>`).join('')}</select></label>
      <label class="field">Mat<select data-set="mat">${[0, 25.4, 50.8, 76.2].map((v) => `<option value="${v}" ${Math.abs(v - f.mat) < 1 ? 'selected' : ''}>${v ? formatLength(v, this.unit) : 'None'}</option>`).join('')}</select></label>` : ''}</div>
      <div class="row"><button type="button" data-do="add">Add another frame</button>${this.frames.length > 1 ? '<button type="button" data-do="remove">Remove this frame</button>' : ''}</div>
      <h3>Arrange</h3>
      <div class="row">${this.numbers('gap', +fromMm(this.gapMm, this.unit).toFixed(2), `Gap between frames (${this.unit})`)}
        <div class="row" role="group" aria-label="Set the frames out as">${(['row', 'grid', 'steps'] as const).map((k) => `<button type="button" data-do="arrange" data-v="${k}">${k[0].toUpperCase()}${k.slice(1)}</button>`).join('')}</div></div>
      ${this.notice ? `<p class="note warn" role="status">${this.notice}</p>` : ''}
      <p class="soft">${this.frames.length === 1 ? 'With one frame, Row and Steps make three of it and Grid makes four.' : 'Row, Grid and Steps set out every frame with this gap.'}</p>
      <label class="check"><input type="checkbox" data-set="snap" ${this.snap ? 'checked' : ''}>While dragging, snap to this gap and line up with other frames</label>
      <h3>Measurements</h3>
      <label class="check"><input type="checkbox" data-set="measures" ${this.measures ? 'checked' : ''}>Show them on the photo</label>
      ${this.line
        ? `<div class="row" role="group" aria-label="What the line marks"><button type="button" data-do="kind" data-v="floor" aria-pressed="${this.lineKind === 'floor'}">Floor line</button><button type="button" data-do="kind" data-v="sofa" aria-pressed="${this.lineKind === 'sofa'}">Sofa line</button><button type="button" data-do="line-off">Remove line</button></div>
           <p class="soft">${this.lineKind === 'floor' ? 'Drag A and B to where the wall meets the floor.' : 'Drag A and B to where the top of the sofa touches the wall. A sofa that stands away from the wall makes this height wrong.'}</p>
           <label class="check"><input type="checkbox" data-set="level" ${this.level ? 'checked' : ''}>Level the frames with this line</label>`
        : '<div class="row"><button type="button" data-do="line-on">Measure height from the floor or sofa</button></div>'}
      <details><summary>Move without dragging</summary>${this.pad([], `Moves the chosen frame ${this.unit === 'in' ? 'half an inch' : '1 cm'} at a time. With a keyboard, tab to the frame and use the arrow keys. Hold Shift for bigger steps.`)}</details>
      <div class="row"><button type="button" data-go="compare">Next: compare sizes and save</button></div>`;
  }

  private comparePanel() {
    return `<h2>Compare sizes</h2><p>Every picture is the same part of your wall. Tick up to four sizes, then tap a picture to use that size.</p>
      <div class="row" style="gap:4px 16px">${this.choices().map((s) => `<label class="check"><input type="checkbox" data-set="cmp" data-v="${esc(s.id)}" ${this.compare.has(s.id) ? 'checked' : ''}>${esc(s.label)}</label>`).join('')}</div>
      <div class="tiles"></div>
      <h3>Save</h3>
      <div class="row"><button type="button" class="go" data-do="save">Save the preview</button><button type="button" data-do="save-compare">Save the comparison</button></div>
      <p class="soft">Saved pictures have the sizes written on them. They carry no location or camera details from your photo.</p>
      <h3>Hanging guide</h3>
      <p class="soft">Where the nails go, to print or keep on your phone. These are estimates from the photo. Check with a tape measure and a level before you drill.</p>
      <div class="row">${this.numbers('drop', +fromMm(this.dropMm, this.unit).toFixed(2), `Hanger below the top of the frame (${this.unit})`)}</div>
      <ul class="facts" data-live="guide"></ul>
      <div class="row"><button type="button" data-do="save-guide">Save the hanging guide</button></div>
      <div data-live="saved" role="status"></div>
      ${this.shop && this.o.onSelect ? `<div class="row"><button type="button" class="go" data-do="choose">${esc(this.o.chooseLabel ?? 'Choose this size')}: ${esc(this.frames[this.sel].size.label)}</button></div>` : ''}`;
  }

  /** Update the parts of the panel that change while dragging. */
  private live() {
    const at = (n: string) => this.panel.querySelector<HTMLElement>(`[data-live=${n}]`);
    const issues = this.issues(), box = at('issues');
    if (box) box.innerHTML = issues.filter((i) => this.step === 'scale' || i.level === 'warn').map((i) => `<p class="note ${i.level}">${i.message}</p>`).join('');
    const next = at('next') as HTMLButtonElement | null;
    if (next) next.disabled = !this.cal();
    this.root.querySelectorAll<HTMLButtonElement>('.tab').forEach((b, i) => { if (i > 1) b.disabled = !this.cal(); });
    const chk = at('check');
    if (chk) chk.innerHTML = this.checkNote();
    const guide = at('guide');
    if (guide) guide.innerHTML = this.guideLines().map((t) => `<li>${esc(t)}</li>`).join('');
    const facts = at('facts');
    if (facts) facts.innerHTML = this.facts().map((t) => `<li>${t}</li>`).join('');
    const crop = at('crop'), f = this.frames[this.sel];
    if (crop && f) {
      const a = this.arts[f.art]?.image, b = this.box(f);
      const r = a ? artSize(a).width / artSize(a).height / (b.width / b.height) : 1;
      const cut = Math.round((1 - Math.min(r, 1 / r)) * 100);
      crop.textContent = cut >= 2 ? `The artwork is a different shape from this size, so about ${cut}% of it is cropped off.` : '';
    }
  }
  private facts(): string[] {
    const f = this.frames[this.sel], e = f && this.frameEstimate(f);
    if (!e) return [];
    const u = this.unit, b = this.box(f), o = this.outer(f), out: string[] = [];
    out.push(`<b>${formatLength(b.width, u)} wide</b> on this wall, give or take ${formatPlusMinus(e.width.plusMinus, u)}`);
    out.push(`<b>${formatLength(b.height, u)} high</b> on this wall, give or take ${formatPlusMinus(e.height.plusMinus, u)}`);
    if (o.width > b.width) out.push(`Outside of the frame: ${sizeLabel(+fromMm(o.width, u).toFixed(1), +fromMm(o.height, u).toFixed(1), u)}`);
    this.readings().forEach((r) => out.push(esc(r.long)));
    if (e.width.plusMinus / b.width > 0.1)
      out.push('That is a wide range. The frame is far from what you marked, or what you marked is small in the photo.');
    return out;
  }

  // ---------- painting ----------

  private paintSoon() {
    if (this.queued) return;
    this.queued = true;
    requestAnimationFrame(() => { this.queued = false; this.paint(); this.live(); });
  }

  /** Text height in photo pixels for about `css` pixels on screen. */
  private textSize(css = 13) { return (css * this.canvas.width) / (this.fit.w * this.zoom.z); }

  private scene(x: Ctx, frames: Frame[], u: number, measures: boolean) {
    x.drawImage(this.photo!, 0, 0);
    const c = this.cal();
    if (!c) return;
    const angle = this.angle(c);
    frames.forEach((f) => drawFrame(x, this.look(f), angle, c.toImage));
    if (!measures) return;
    if (this.line) {
      x.save(); x.strokeStyle = '#b85a1a'; x.lineWidth = u * 0.16; x.setLineDash([u * 0.7, u * 0.4]);
      x.beginPath(); x.moveTo(this.line[0].x, this.line[0].y); x.lineTo(this.line[1].x, this.line[1].y); x.stroke(); x.restore();
    }
    const taken: Taken[] = [];
    frames.forEach((f, i) => {
      const q = g.projectAll(c.toImage, g.boxCorners(this.outer(f), angle));
      if (!q) return;
      const m = g.mid(q[0], q[1]), at = { x: m.x, y: m.y - u * 1.1 }, room = g.dist(q[0], q[1]);
      // several small frames side by side only have room for their number
      const text = frames.length === 1 ? f.size.label : room > u * 7 ? `${i + 1}: ${f.size.label}` : String(i + 1);
      taken.push(label(x, text, at, u, '#0f6b5b'));
    });
    this.readings().forEach((r) => dimension(x, r.from, r.to, r.text, u, taken));
  }

  private paint() {
    if (!this.photo || this.stage.hidden) return;
    const x = this.canvas.getContext('2d')!, u = this.textSize();
    if (this.step === 'scale') {
      x.drawImage(this.photo, 0, 0);
      const c = this.cal();
      if (c && this.mode === 4) wallGrid(x, c.toImage, 0, u);
      x.save();
      for (const [col, w] of [['rgba(255,255,255,.9)', 0.26], [c ? '#0f6b5b' : '#c0342a', 0.13]] as const) {
        x.strokeStyle = col; x.lineWidth = u * w; tracePath(x, this.marks); x.stroke();
      }
      x.restore();
      if (this.check) {
        const r = this.checkResult(), [a, b] = this.check.pts, un = this.check.unit;
        dimension(x, a, b, r ? `${+fromMm(r.measured, un).toFixed(1)} ${un}` : 'C1 to C2', u);
      }
    } else this.scene(x, this.frames, u, this.measures);
    this.paintOverlay();
  }

  private toStage(p: Pt): Pt {
    const k = (this.fit.w * this.zoom.z) / this.canvas.width;
    return { x: p.x * k - this.zoom.x, y: p.y * k - this.zoom.y };
  }

  private points(): Pt[] { return this.step === 'scale' ? (this.checking && this.check ? this.check.pts : this.marks) : this.step === 'frames' && this.line ? this.line : []; }

  private buildMarks() {
    const scale = this.step === 'scale', chk = scale && this.checking;
    const names = chk ? ['Check, first end', 'Check, second end'] : scale ? (this.mode === 4 ? CORNERS.map((c) => `${c} corner`) : ['First point', 'Second point']) : ['Line, left end', 'Line, right end'];
    const short = chk ? ['C1', 'C2'] : scale ? (this.mode === 4 ? SHORT : ['1', '2']) : ['A', 'B'];
    const focus = (this.root.activeElement as HTMLElement | null)?.dataset.mark;
    this.marksEl.innerHTML = this.points().map((_, i) =>
      `<button type="button" class="mark ${this.step === 'frames' ? 'line' : ''}" data-mark="${i}" aria-label="${names[i]}. Use the arrow keys to move it.">${short[i]}</button>`).join('');
    if (focus) this.marksEl.querySelector<HTMLElement>(`[data-mark="${focus}"]`)?.focus({ preventScroll: true });
  }

  private paintOverlay() {
    const pts = this.points(), c = this.cal(), k = this.canvas.width / (this.fit.w * this.zoom.z);
    // Handles sit beside the point they move, so a finger does not cover it.
    const mid = pts.length ? { x: pts.reduce((s, p) => s + p.x, 0) / pts.length, y: pts.reduce((s, p) => s + p.y, 0) / pts.length } : null;
    let marks = '';
    this.marksEl.querySelectorAll<HTMLElement>('.mark').forEach((el, i) => {
      const s = this.toStage(pts[i]), four = pts.length === 4;
      let dx = (pts[i].x < mid!.x ? -1 : 1) * 27, dy = four ? (pts[i].y < mid!.y ? -1 : 1) * 27 : 34;
      if (!four) dx = 0;
      if (s.x + dx < 20 || s.x + dx > this.fit.sw - 20) dx = -dx;
      if (s.y + dy < 20 || s.y + dy > this.fit.sh - 20) dy = -dy;
      el.style.left = `${s.x + dx}px`; el.style.top = `${s.y + dy}px`;
      el.hidden = s.x < -4 || s.y < -4 || s.x > this.fit.sw + 4 || s.y > this.fit.sh + 4;
      const p = pts[i], r = 9 * k;
      const cross = `M${p.x - r} ${p.y}H${p.x + r}M${p.x} ${p.y - r}V${p.y + r}M${p.x} ${p.y}L${p.x + dx * 0.4 * k} ${p.y + dy * 0.4 * k}`;
      marks += `<path d="${cross}" fill="none" stroke="#fff" stroke-width="${4 * k}"/><path d="${cross}" fill="none" stroke="#111" stroke-width="${1.6 * k}"/>`;
    });
    if (this.step === 'frames' && c) {
      const angle = this.angle(c);
      const old = [...this.svg.querySelectorAll('polygon')];
      if (old.length !== this.frames.length) {
        this.svg.innerHTML = this.frames.map((_, i) => `<polygon class="hit" tabindex="0" role="button" data-frame="${i}"/>`).join('') + '<g></g>';
      }
      this.svg.querySelectorAll('polygon').forEach((el, i) => {
        const q = g.projectAll(c.toImage, g.boxCorners(this.outer(this.frames[i]), angle));
        el.setAttribute('points', q ? q.map((p) => `${p.x},${p.y}`).join(' ') : '');
        el.setAttribute('aria-label', `Frame ${i + 1}, ${this.frames[i].size.label}. Use the arrow keys to move it.`);
        el.classList.toggle('sel', i === this.sel && this.frames.length > 1);
      });
      this.svg.querySelector('g')!.innerHTML = marks;
    } else this.svg.innerHTML = `<g>${marks}</g>`;
  }

  private paintLoupe(i: number | null) {
    const p = i === null ? null : this.points()[i];
    this.loupe.style.display = p ? 'block' : 'none';
    if (!p || !this.photo) return;
    const s = this.toStage(p), x = this.loupe.getContext('2d')!, d = 248;
    if (s.x < this.fit.sw / 2) { this.loupe.style.right = '8px'; this.loupe.style.left = 'auto'; } else { this.loupe.style.left = '8px'; this.loupe.style.right = 'auto'; }
    const span = Math.min(d / 4, (d / 6) * (this.canvas.width / (this.fit.w * this.zoom.z)));
    x.fillStyle = '#26302d'; x.fillRect(0, 0, d, d);
    x.imageSmoothingEnabled = false;
    const k = d / span;
    x.drawImage(this.photo, -(p.x - span / 2) * k, -(p.y - span / 2) * k, this.photo.width * k, this.photo.height * k);
    for (const [col, w] of [['#fff', 5], ['#d3221b', 2]] as const) {
      x.strokeStyle = col; x.lineWidth = w; x.beginPath();
      x.moveTo(d / 2, 30); x.lineTo(d / 2, d / 2 - 8); x.moveTo(d / 2, d / 2 + 8); x.lineTo(d / 2, d - 30);
      x.moveTo(30, d / 2); x.lineTo(d / 2 - 8, d / 2); x.moveTo(d / 2 + 8, d / 2); x.lineTo(d - 30, d / 2); x.stroke();
    }
  }

  private layout() {
    const wide = this.el.clientWidth >= 860;
    this.el.classList.toggle('wide', wide && !this.stage.hidden);
    if (this.stage.hidden || !this.photo) return;
    const sw = wide ? this.el.clientWidth - 380 : this.el.clientWidth;
    const maxH = wide ? Math.max(360, window.innerHeight * 0.72) : Math.max(220, window.innerHeight * 0.46);
    const ratio = this.photo.height / this.photo.width;
    const w = Math.min(sw, maxH / ratio);
    this.fit = { w, h: w * ratio, sw: Math.max(1, sw), sh: w * ratio };
    this.stage.style.height = `${this.fit.sh + 52}px`; // 52 for the zoom bar
    this.applyZoom();
  }

  private applyZoom() {
    const { w, h, sw, sh } = this.fit, zm = this.zoom;
    const vw = w * zm.z, vh = h * zm.z;
    zm.x = vw <= sw ? -(sw - vw) / 2 : Math.min(vw - sw, Math.max(0, zm.x));
    zm.y = vh <= sh ? -(sh - vh) / 2 : Math.min(vh - sh, Math.max(0, zm.y));
    this.view.style.width = `${vw}px`; this.view.style.height = `${vh}px`;
    this.view.style.transform = `translate(${-zm.x}px,${-zm.y}px)`;
    this.stage.classList.toggle('zoomed', zm.z > 1);
    this.paint();
  }
  private zoomAt(z: number, sx = this.fit.sw / 2, sy = this.fit.sh / 2) {
    z = Math.min(12, Math.max(1, z));
    const k = z / this.zoom.z;
    this.zoom = { z, x: (this.zoom.x + sx) * k - sx, y: (this.zoom.y + sy) * k - sy };
    this.applyZoom();
  }
  private zoomToMarks() {
    const xs = this.marks.map((p) => p.x), ys = this.marks.map((p) => p.y), k = this.fit.w / this.canvas.width;
    const w = (Math.max(...xs) - Math.min(...xs)) * k, h = (Math.max(...ys) - Math.min(...ys)) * k;
    const z = Math.min(8, (this.fit.sw * 0.45) / w, (this.fit.sh * 0.45) / h);
    if (z <= 1.3) return;
    const cx = ((Math.max(...xs) + Math.min(...xs)) / 2) * k * z, cy = ((Math.max(...ys) + Math.min(...ys)) / 2) * k * z;
    this.zoom = { z, x: cx - this.fit.sw / 2, y: cy - this.fit.sh / 2 };
    this.applyZoom();
  }

  // ---------- pointer and keyboard ----------

  private bindStage() {
    const pointers = new Map<number, Pt>();
    let drag: { kind: 'mark' | 'frame' | 'pan'; i: number; id: number; start: Pt; origin: Pt; zoom?: { x: number; y: number } } | null = null;
    let pinch: { d: number; z: number } | null = null;
    const inPhoto = (e: { clientX: number; clientY: number }): Pt => {
      const r = this.view.getBoundingClientRect();
      return { x: ((e.clientX - r.left) / r.width) * this.canvas.width, y: ((e.clientY - r.top) / r.height) * this.canvas.height };
    };
    const inStage = (p: Pt) => { const r = this.stage.getBoundingClientRect(); return { x: p.x - r.left, y: p.y - r.top }; };

    this.stage.addEventListener('pointerdown', (e) => {
      if (e.button) return;
      const t = e.target as HTMLElement;
      if (t.closest('.zoom')) return;
      pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (pointers.size === 2 && drag?.kind !== 'mark') {
        const [a, b] = [...pointers.values()];
        pinch = { d: g.dist(a, b), z: this.zoom.z }; drag = null; return;
      }
      if (drag) return;
      const p = inPhoto(e);
      if (t.dataset.mark) {
        const i = +t.dataset.mark; this.setActive(i); this.stageTouched = true;
        drag = { kind: 'mark', i, id: e.pointerId, start: p, origin: { ...this.points()[i] } };
        this.paintLoupe(i);
      } else if (t.dataset.frame) {
        const i = +t.dataset.frame, w = this.cal() && g.project(this.cal()!.toWall, p);
        if (i !== this.sel) { this.sel = i; this.render(); }
        if (w) drag = { kind: 'frame', i, id: e.pointerId, start: w, origin: { x: this.frames[i].cx, y: this.frames[i].cy } };
      } else if (this.zoom.z > 1) drag = { kind: 'pan', i: 0, id: e.pointerId, start: { x: e.clientX, y: e.clientY }, origin: { x: this.zoom.x, y: this.zoom.y } };
      if (drag) this.stage.setPointerCapture(e.pointerId);
    });
    this.stage.addEventListener('pointermove', (e) => {
      if (!pointers.has(e.pointerId)) return;
      pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (pinch && pointers.size === 2) {
        const [a, b] = [...pointers.values()], m = inStage(g.mid(a, b));
        this.zoomAt((pinch.z * g.dist(a, b)) / Math.max(1, pinch.d), m.x, m.y); return;
      }
      if (!drag || drag.id !== e.pointerId) return;
      const p = inPhoto(e);
      if (drag.kind === 'mark') this.moveMark(drag.i, drag.origin.x + p.x - drag.start.x, drag.origin.y + p.y - drag.start.y);
      else if (drag.kind === 'frame') {
        const c = this.cal(), w = c && g.project(c.toWall, p);
        if (w) {
          // snap within about eight screen pixels, measured on the wall where the pointer is
          const k = (8 * this.canvas.width) / (this.fit.w * this.zoom.z), beside = g.project(c!.toWall, { x: p.x + k, y: p.y });
          const to = this.snapped(drag.i, { x: drag.origin.x + w.x - drag.start.x, y: drag.origin.y + w.y - drag.start.y }, Math.min(80, beside ? g.dist(w, beside) : 12));
          this.moveFrame(drag.i, to.x, to.y);
        }
      } else { this.zoom.x = drag.origin.x - (e.clientX - drag.start.x); this.zoom.y = drag.origin.y - (e.clientY - drag.start.y); this.applyZoom(); }
    });
    const end = (e: PointerEvent) => {
      pointers.delete(e.pointerId);
      if (pointers.size < 2) pinch = null;
      if (drag?.id === e.pointerId) { if (drag.kind !== 'pan') { this.announce(); this.commit(); } drag = null; this.paintLoupe(null); }
    };
    this.stage.addEventListener('pointerup', end);
    this.stage.addEventListener('pointercancel', end);
    this.stage.addEventListener('touchmove', (e) => { if (drag || pinch) e.preventDefault(); }, { passive: false });
    this.stage.addEventListener('wheel', (e) => {
      if (!e.ctrlKey && !e.metaKey) return;
      e.preventDefault(); const p = inStage({ x: e.clientX, y: e.clientY });
      this.zoomAt(this.zoom.z * Math.exp(-e.deltaY / 200), p.x, p.y);
    }, { passive: false });
    this.stage.addEventListener('keydown', (e) => {
      const d = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[e.key];
      const t = e.target as HTMLElement;
      if (!d || !(t.dataset.mark || t.dataset.frame)) return;
      e.preventDefault();
      if (t.dataset.mark) this.setActive(+t.dataset.mark); else if (this.sel !== +t.dataset.frame!) { this.sel = +t.dataset.frame!; this.render(); }
      this.nudge(d[0], d[1], e.shiftKey ? 10 : 1, !!t.dataset.mark);
    });
    this.stage.addEventListener('focusin', (e) => {
      const t = e.target as HTMLElement;
      if (t.dataset.mark && t.matches(':focus-visible')) { this.setActive(+t.dataset.mark); this.paintLoupe(+t.dataset.mark); }
    });
    this.stage.addEventListener('focusout', () => { if (!drag) this.paintLoupe(null); });
  }

  private setActive(i: number) {
    this.activeMark = i;
    this.panel.querySelectorAll<HTMLElement>('[data-do=mark]').forEach((b, j) => b.setAttribute('aria-pressed', String(i === j)));
  }
  private moveMark(i: number, x: number, y: number) {
    const p = this.points()[i];
    if (!p || !this.photo) return;
    p.x = Math.min(this.photo.width, Math.max(0, x)); p.y = Math.min(this.photo.height, Math.max(0, y));
    this.paintLoupe(i); this.paintSoon();
  }
  private nudge(dx: number, dy: number, k: number, mark: boolean) {
    if (mark) { const i = this.activeMark, p = this.points()[i]; if (p) { this.stageTouched = true; this.moveMark(i, p.x + dx * k, p.y + dy * k); } }
    else {
      const f = this.frames[this.sel], s = (this.unit === 'in' ? 12.7 : 10) * k, d = g.rotate({ x: dx * s, y: dy * s }, this.angle());
      this.moveFrame(this.sel, f.cx + d.x, f.cy + d.y);
    }
    this.commit(`nudge ${mark} ${mark ? this.activeMark : this.sel} ${this.checking}`);
    this.announce();
  }
  private timer = 0;
  private announce() {
    clearTimeout(this.timer);
    this.timer = window.setTimeout(() => {
      const issue = this.issues()[0];
      this.say.textContent = this.step === 'scale' ? (this.checking ? this.checkNote().replace(/<[^>]+>/g, '') : issue ? issue.message : 'Corner moved. The marks look usable.') : this.facts().join('. ').replace(/<[^>]+>/g, '');
    }, 500);
  }

  // ---------- controls ----------

  private onClick(e: Event) { this.click(e); this.commit(); }
  private click(e: Event) {
    const b = (e.target as Element).closest<HTMLButtonElement>('button');
    if (!b) return;
    this.notice = '';
    if (b.dataset.go) { this.go(b.dataset.go as Step); return; }
    const v = b.dataset.v ?? '', f = this.frames[this.sel];
    switch (b.dataset.do) {
      case 'sample': void this.openSample(); return;
      case 'zoom-marks': this.zoomToMarks(); return;
      case 'undo': this.undo(); return;
      case 'redo': this.redo(); return;
      case 'check-on': { const { width: w, height: h } = this.photo!; this.check = { pts: [{ x: w * 0.3, y: h * 0.62 }, { x: w * 0.7, y: h * 0.62 }], v: 0, unit: this.mode === 4 ? this.ref.unit : this.length.unit }; this.checking = true; this.activeMark = 0; this.stageTouched = true; this.zoom = { z: 1, x: 0, y: 0 }; break; }
      case 'check-move': this.checking = !this.checking; this.activeMark = 0; this.zoom = { z: 1, x: 0, y: 0 }; break;
      case 'check-off': this.check = null; this.checking = false; this.activeMark = 0; break;
      case 'arrange': this.arrangeFrames(v as g.Layout); break;
      case 'save-guide': void this.save('guide'); return;
      case 'zoom-in': this.zoomAt(this.zoom.z * 1.6); return;
      case 'zoom-out': this.zoomAt(this.zoom.z / 1.6); return;
      case 'mode': if (+v !== this.mode) { this.checking = false; const back = this.spare; this.spare = this.marks; this.mode = +v as 4 | 2; this.activeMark = 0; if (back) this.marks = back; else this.defaultMarks(); this.zoom = { z: 1, x: 0, y: 0 }; } break;
      case 'mark': this.setActive(+v); return;
      case 'nudge': { const [x, y] = v.split(',').map(Number); this.nudge(x, y, 1, this.step === 'scale'); return; }
      case 'pick': this.sel = +v; break;
      case 'size': { const s = this.choices().find((c) => c.id === v); if (s) this.applySize(f, s); break; }
      case 'turn': this.turnSize(f); break;
      case 'art': f.art = +v; this.turnToMatch(f); break;
      case 'add': if (this.frames.length < 12) this.addFrame(); break;
      case 'remove': this.frames.splice(this.sel, 1); this.sel = Math.max(0, this.sel - 1); break;
      case 'line-on': { const { width: w, height: h } = this.photo!; this.line = [{ x: w * 0.25, y: h * 0.82 }, { x: w * 0.75, y: h * 0.82 }]; break; }
      case 'line-off': this.line = null; this.level = false; break;
      case 'kind': this.lineKind = v as 'floor' | 'sofa'; break;
      case 'use': { const s = this.choices().find((c) => c.id === v); if (s) this.applySize(f, s); break; }
      case 'choose': this.o.onSelect?.(this.selection(f)); return;
      case 'save': void this.save('preview'); return;
      case 'save-compare': void this.save('comparison'); return;
      default: return;
    }
    this.render();
  }

  private onInput(e: Event) {
    const t = e.target as HTMLInputElement, v = parseFloat(t.value), f = this.frames[this.sel];
    switch (t.dataset.set) {
      case 'refw': this.ref.w = v; break;
      case 'refh': this.ref.h = v; break;
      case 'len': this.length.v = v; break;
      case 'chk': if (this.check) this.check.v = v > 0 ? v : 0; break;
      case 'gap': if (v >= 0 && v <= 1000) this.gapMm = toMm(v, this.unit); break;
      case 'drop': this.dropMm = v > 0 && v <= 1000 ? toMm(v, this.unit) : 0; break;
      case 'fw': case 'fh': {
        if (!(v > 0) || v > 1000) return;
        const w = t.dataset.set === 'fw' ? v : f.size.width, h = t.dataset.set === 'fh' ? v : f.size.height;
        f.size = parseSize({ id: 'custom', width: w, height: h, unit: f.size.unit });
        this.panel.querySelectorAll('[data-do=size]').forEach((b) => b.setAttribute('aria-pressed', 'false'));
        break;
      }
      default: return;
    }
    this.commit(`type ${t.dataset.set}`);
    this.paintSoon();
  }

  private onChange(e: Event) { this.change(e); this.commit(); }
  private change(e: Event) {
    const t = e.target as HTMLInputElement, f = this.frames[this.sel];
    switch (t.dataset.set) {
      case 'photo': if (t.files?.[0]) void this.openPhoto(t.files[0]); return;
      case 'art': if (t.files?.[0]) { const file = t.files[0]; void this.addArt(file.name, URL.createObjectURL(file)).then((i) => {
        if (this.arts[i].failed) this.say.textContent = 'That image did not open.'; else { f.art = i; this.turnToMatch(f); }
        this.commit(); this.render(); }); } return;
      case 'ref': this.setReference(t.value); break;
      case 'refu': this.ref.unit = t.value as Unit; break;
      case 'lenu': this.length.unit = t.value as Unit; break;
      case 'chku': if (this.check) this.check.unit = t.value as Unit; break;
      case 'snap': this.snap = t.checked; return;
      case 'unit': {
        const u = t.value as Unit;
        for (const x of this.frames) if (x.size.unit !== u)
          x.size = parseSize({ id: 'custom', width: +fromMm(toMm(x.size.width, x.size.unit), u).toFixed(1), height: +fromMm(toMm(x.size.height, x.size.unit), u).toFixed(1), unit: u });
        this.unit = u; this.compare.clear(); break;
      }
      case 'style': f.style = t.value as FrameStyle; break;
      case 'edge': f.edge = +t.value; break;
      case 'mat': f.mat = +t.value; break;
      case 'measures': this.measures = t.checked; break;
      case 'level': this.level = t.checked; break;
      case 'cmp': if (t.checked && this.compare.size >= 4) { t.checked = false; return; }
        if (t.checked) this.compare.add(t.dataset.v!); else this.compare.delete(t.dataset.v!); break;
      default: return;
    }
    this.render();
  }

  // ---------- comparing and saving ----------

  private variants() {
    return this.choices().filter((s) => this.compare.has(s.id)).map((size) => {
      const frames = this.frames.map((f) => ({ ...f }));
      this.applySize(frames[this.sel], size);
      return { size, frames };
    });
  }

  /** The part of the photo that holds every size being compared, with some wall around it. */
  private cropFor(list: { frames: Frame[] }[]) {
    const { width: W, height: H } = this.photo!, c = this.cal()!;
    const pts = list.flatMap((v) => g.projectAll(c.toImage, g.boxCorners(this.outer(v.frames[this.sel]), this.angle(c))) ?? []);
    if (!pts.length) return { x: 0, y: 0, w: W, h: H };
    const xs = pts.map((p) => p.x), ys = pts.map((p) => p.y);
    const l = Math.min(...xs), r = Math.max(...xs), t = Math.min(...ys), b = Math.max(...ys);
    const w = Math.min(W, Math.max((r - l) * 2.2, (b - t) * 1.6 * (4 / 3), W * 0.4)), h = Math.min(H, (w * 3) / 4);
    return { x: Math.min(W - w, Math.max(0, (l + r - w) / 2)), y: Math.min(H - h, Math.max(0, (t + b - h) / 2)), w, h };
  }

  private paintTiles() {
    const box = this.panel.querySelector('.tiles')!, list = this.variants();
    box.innerHTML = list.map((v) => `<button type="button" data-do="use" data-v="${esc(v.size.id)}" aria-pressed="${v.size.id === this.frames[this.sel].size.id}"><canvas></canvas><span>${esc(v.size.label)}</span></button>`).join('')
      || '<p class="soft">Tick at least one size.</p>';
    if (list.length) box.querySelectorAll('canvas').forEach((c, i) => this.paintTile(c, list[i].frames, this.cropFor(list), 520));
  }
  private paintTile(c: HTMLCanvasElement, frames: Frame[], crop: { x: number; y: number; w: number; h: number }, width: number) {
    const full = document.createElement('canvas');
    full.width = this.photo!.width; full.height = this.photo!.height;
    this.scene(full.getContext('2d')!, frames, 1, false);
    c.width = width; c.height = Math.round((width * crop.h) / crop.w);
    const x = c.getContext('2d')!; x.imageSmoothingQuality = 'high';
    x.drawImage(full, crop.x, crop.y, crop.w, crop.h, 0, 0, c.width, c.height);
  }

  /** Draw the picture that would be saved. */
  drawExport(kind: Picture): HTMLCanvasElement {
    if (kind === 'guide') return this.drawGuide();
    const out = document.createElement('canvas'), x = out.getContext('2d')!;
    const write = (lines: string[], y: number, u: number) => {
      x.fillStyle = '#fff'; x.fillRect(0, y, out.width, out.height - y);
      x.fillStyle = '#1d2b28'; x.textBaseline = 'middle';
      lines.forEach((t, i) => { x.font = `${i ? 400 : 600} ${u}px system-ui, sans-serif`; x.fillText(t, u, y + u * (1.3 + i * 1.5), out.width - 2 * u); });
    };
    const range = (f: Frame) => { const e = this.frameEstimate(f); return e ? `. As drawn, the width could be off by ${formatPlusMinus(e.width.plusMinus, this.unit)} and the height by ${formatPlusMinus(e.height.plusMinus, this.unit)}.` : ''; };
    const foot = 'Approximate preview. Sizes depend on the marks placed on the photo.';
    if (kind === 'preview') {
      const W = this.photo!.width, H = this.photo!.height, u = Math.max(12, W / 62);
      const lines = this.frames.map((f, i) => `${this.frames.length > 1 ? `Frame ${i + 1}: ` : ''}${f.size.label}${f.size.label.includes(f.size.unit) ? '' : ` (${sizeLabel(f.size.width, f.size.height, f.size.unit)})`}${range(f)}`);
      lines.push(...this.readings().map((r) => r.long), foot);
      out.width = W; out.height = Math.round(H + u * (1.5 * lines.length + 1));
      this.scene(x, this.frames, u, this.measures);
      write(lines, H, u);
    } else {
      const list = this.variants(), crop = this.cropFor(list), tw = 800, cols = Math.min(2, Math.max(1, list.length)), u = 36;
      const th = Math.round((tw * crop.h) / crop.w), row = th + u * 2.2;
      out.width = cols * tw + (cols - 1) * 12;
      const H = Math.ceil(list.length / cols) * row;
      out.height = Math.round(H + u * 2.6);
      x.fillStyle = '#fff'; x.fillRect(0, 0, out.width, out.height);
      list.forEach((v, i) => {
        const c = document.createElement('canvas'), X = (i % cols) * (tw + 12), Y = Math.floor(i / cols) * row;
        this.paintTile(c, v.frames, crop, tw);
        x.drawImage(c, X, Y);
        x.fillStyle = '#1d2b28'; x.font = `600 ${u}px system-ui, sans-serif`; x.textBaseline = 'middle';
        x.fillText(v.size.label, X + 12, Y + th + u * 1.1);
      });
      write([foot], H, u * 0.75);
    }
    return out;
  }

  /** The hanging guide as a sheet: the wall seen from the front, then the measurements. */
  private drawGuide(): HTMLCanvasElement {
    const out = document.createElement('canvas'), x = out.getContext('2d')!, guide = this.getGuide(), c = this.cal();
    const W = 1240, pad = 60, u = 26, font = (bold: boolean, size = u) => `${bold ? 600 : 400} ${size}px system-ui, sans-serif`;
    const lines: { text: string; bold: boolean }[] = [];
    for (const text of [...this.guideLines(), 'Estimates from a photo. Check with a tape measure and a level before you drill.']) {
      const bold = text.startsWith('Frame ');
      x.font = font(bold);
      let row = '';
      for (const word of text.split(' ')) {
        if (row && x.measureText(`${row} ${word}`).width > W - 2 * pad) { lines.push({ text: row, bold }); row = word; } else row = row ? `${row} ${word}` : word;
      }
      lines.push({ text: row, bold });
    }
    const top = 110, drawing = 640;
    out.width = W; out.height = Math.round(top + drawing + 50 + lines.length * u * 1.5 + pad);
    x.fillStyle = '#fff'; x.fillRect(0, 0, W, out.height);
    x.fillStyle = '#1d2b28'; x.textBaseline = 'middle'; x.font = font(true, 40); x.fillText('Hanging guide', pad, 62);
    if (guide && c) {
      const angle = this.angle(c), l = this.lineOnWall(c), [rw, rh] = this.refMm();
      const flat = (p: Pt) => g.rotate(p, -angle); // the wall with the level direction across the sheet
      const ref = (this.mode === 4 ? [{ x: 0, y: 0 }, { x: rw, y: 0 }, { x: rw, y: rh }, { x: 0, y: rh }] : [{ x: 0, y: 0 }, { x: rw, y: 0 }]).map(flat);
      const boxes = this.frames.map((f) => g.boxCorners(this.outer(f), angle).map(flat)), nails = guide.frames.map((f) => flat(f.nailOnWall));
      const foot = (p: Pt, [a, b]: [Pt, Pt]) => { const t = ((p.x - a.x) * (b.x - a.x) + (p.y - a.y) * (b.y - a.y)) / g.dist(a, b) ** 2; return { x: a.x + t * (b.x - a.x), y: a.y + t * (b.y - a.y) }; };
      const floors = l ? guide.frames.map((f) => flat(foot(f.nailOnWall, l))) : [];
      const all = [...ref, ...boxes.flat(), ...floors], xs = all.map((p) => p.x), ys = all.map((p) => p.y);
      const x0 = Math.min(...xs), y0 = Math.min(...ys), k = Math.min((W - 2 * pad) / Math.max(1, Math.max(...xs) - x0), drawing / Math.max(1, Math.max(...ys) - y0));
      const at = (p: Pt): Pt => ({ x: pad + (p.x - x0) * k, y: top + (p.y - y0) * k });
      x.lineWidth = 2; x.strokeStyle = '#8a9692'; x.setLineDash([10, 8]); tracePath(x, ref.map(at)); x.stroke(); x.setLineDash([]);
      x.font = font(false, 20); x.fillStyle = '#5b6864'; x.fillText('What you marked', at(ref[0]).x + 8, at(ref[0]).y + 18);
      if (floors.length) {
        const [a, b] = l!.map(flat), slope = (b.y - a.y) / (b.x - a.x || 1e-9), on = (X: number) => at({ x: X, y: a.y + (X - a.x) * slope });
        const from = on(x0), to = on(Math.max(...xs));
        x.strokeStyle = '#b85a1a'; x.lineWidth = 4; x.beginPath(); x.moveTo(from.x, from.y); x.lineTo(to.x, to.y); x.stroke();
        x.fillStyle = '#964814'; x.fillText(guide.line === 'sofa' ? 'Sofa line' : 'Floor line', from.x, from.y - 16);
      }
      boxes.forEach((b, i) => {
        const q = b.map(at), n = at(nails[i]);
        tracePath(x, q); x.fillStyle = '#eef2ef'; x.fill(); x.strokeStyle = '#1d2b28'; x.lineWidth = 3; x.stroke();
        x.fillStyle = '#1d2b28'; x.font = font(true, 30); x.textAlign = 'center'; x.fillText(String(i + 1), (q[0].x + q[2].x) / 2, (q[0].y + q[2].y) / 2); x.textAlign = 'left';
        x.strokeStyle = '#c0342a'; x.lineWidth = 4; x.beginPath(); x.moveTo(n.x - 12, n.y - 12); x.lineTo(n.x + 12, n.y + 12); x.moveTo(n.x + 12, n.y - 12); x.lineTo(n.x - 12, n.y + 12); x.stroke();
      });
    }
    x.fillStyle = '#1d2b28';
    lines.forEach((line, i) => { x.font = font(line.bold); x.fillText(line.text, pad, top + drawing + 50 + (i + 0.5) * u * 1.5); });
    return out;
  }

  /** The saved picture as a JPEG. Rejects if an artwork may not be copied. */
  async exportImage(kind: Picture = 'preview'): Promise<Blob> {
    const c = this.drawExport(kind);
    return new Promise((ok, bad) => { try { c.toBlob((b) => (b ? ok(b) : bad(new Error('WallFit: the picture could not be made.'))), 'image/jpeg', 0.92); } catch (e) { bad(e); } });
  }

  private async save(kind: Picture) {
    const at = this.panel.querySelector<HTMLElement>('[data-live=saved]')!;
    try {
      const url = URL.createObjectURL(await this.exportImage(kind)), a = document.createElement('a');
      a.href = url; a.download = `wallfit-${kind}.jpg`; a.click();
      setTimeout(() => URL.revokeObjectURL(url), 30000);
      at.innerHTML = '<p class="note">Saved. Look in your downloads.</p>';
    } catch (e) {
      const blocked = e instanceof DOMException && e.name === 'SecurityError';
      at.innerHTML = `<p class="note stop">${blocked
        ? 'This picture cannot be saved. The artwork comes from another website that does not allow copies. The preview still works, so you can take a screenshot instead.'
        : 'The picture could not be made. The photo may be too large for this device.'}</p>`;
    }
  }
}

const CSS_escape = (s: string) => s.replace(/["\\]/g, '\\$&');
