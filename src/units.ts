/** Units and sizes. No UI code in this file. */

export type Unit = 'in' | 'cm';
export interface Size { id: string; label: string; width: number; height: number; unit: Unit }
/** A size as a shop may write it: "24x36 in", "50x70 cm", "A3", or an object. */
export type SizeInput = string | { id?: string; label?: string; width: number; height: number; unit?: Unit };

const MM: Record<Unit, number> = { in: 25.4, cm: 10 };
export const toMm = (value: number, unit: Unit): number => value * MM[unit];
export const fromMm = (mm: number, unit: Unit): number => mm / MM[unit];

const PAPER: Record<string, [number, number]> = {
  A0: [84.1, 118.9], A1: [59.4, 84.1], A2: [42, 59.4], A3: [29.7, 42], A4: [21, 29.7], A5: [14.8, 21],
};

const trim = (n: number, digits = 2) => String(+n.toFixed(digits));
export const sizeLabel = (width: number, height: number, unit: Unit): string => `${trim(width)} × ${trim(height)} ${unit}`;

/** Read a size. Throws with a plain message if it cannot be understood. */
export function parseSize(input: SizeInput, fallback: Unit = 'in'): Size {
  let width: number, height: number, unit: Unit, label: string | undefined, id: string | undefined;
  if (typeof input === 'string') {
    const paper = PAPER[input.trim().toUpperCase()];
    if (paper) {
      const name = input.trim().toUpperCase();
      return { id: name, label: name, width: paper[0], height: paper[1], unit: 'cm' };
    }
    const m = /^\s*(\d+(?:\.\d+)?)\s*(?:in|cm|")?\s*[x×*]\s*(\d+(?:\.\d+)?)\s*(in|inch|inches|cm|")?\s*$/i.exec(input);
    if (!m) throw new Error(`WallFit: cannot read the size "${input}". Write it like "24x36 in" or "50x70 cm".`);
    width = +m[1]; height = +m[2];
    unit = m[3] ? (m[3].toLowerCase() === 'cm' ? 'cm' : 'in') : fallback;
    id = input;
  } else {
    ({ width, height, label, id } = input);
    unit = input.unit ?? fallback;
  }
  if (!(width > 0 && height > 0 && Number.isFinite(width * height)) || !(unit in MM))
    throw new Error('WallFit: a size needs a width and height above zero, in "in" or "cm".');
  label ??= sizeLabel(width, height, unit);
  return { id: id ?? label, label, width, height, unit };
}

/** "24 in" or "61 cm", to the nearest quarter inch or half centimetre. */
export function formatLength(mm: number, unit: Unit): string {
  const step = unit === 'in' ? 0.25 : 0.5;
  return `${trim(Math.round(fromMm(mm, unit) / step) * step)} ${unit}`;
}

/** The give or take part, always rounded up and never shown as zero. */
export function formatPlusMinus(mm: number, unit: Unit): string {
  const v = fromMm(mm, unit), step = unit === 'in' ? 0.25 : 0.5;
  if (!Number.isFinite(v)) return 'an unknown amount';
  return `${trim(Math.max(step, Math.ceil(v / step - 1e-9) * step))} ${unit}`;
}

export const formatEstimate = (e: { value: number; plusMinus: number }, unit: Unit): string =>
  `about ${formatLength(e.value, unit)}, give or take ${formatPlusMinus(e.plusMinus, unit)}`;
