import test from 'node:test';
import assert from 'node:assert/strict';
import { formatEstimate, formatLength, formatPlusMinus, fromMm, parseSize, toMm } from '../src/units.ts';

test('inches and centimetres', () => {
  assert.equal(toMm(1, 'in'), 25.4);
  assert.equal(toMm(24, 'in'), 24 * 25.4);
  assert.equal(toMm(50, 'cm'), 500);
  for (const v of [0.1, 7, 36, 59.4]) for (const u of ['in', 'cm'] as const) assert.ok(Math.abs(fromMm(toMm(v, u), u) - v) < 1e-12);
});

test('sizes as shops write them', () => {
  const pick = (s: string, u?: 'in' | 'cm') => { const { width, height, unit } = parseSize(s, u); return [width, height, unit]; };
  assert.deepEqual(pick('24x36 in'), [24, 36, 'in']);
  assert.deepEqual(pick('24" x 36"'), [24, 36, 'in']);
  assert.deepEqual(pick('50 × 70cm'), [50, 70, 'cm']);
  assert.deepEqual(pick('29.7X42', 'cm'), [29.7, 42, 'cm']);
  assert.deepEqual(pick('a3'), [29.7, 42, 'cm']);
  assert.deepEqual(parseSize({ id: 'sku-1', label: 'Large', width: 24, height: 36, unit: 'in' }), { id: 'sku-1', label: 'Large', width: 24, height: 36, unit: 'in' });
  assert.equal(parseSize({ width: 24, height: 36 }).label, '24 × 36 in');
});

test('sizes that cannot be read are refused', () => {
  for (const s of ['', 'large', '24', '0x10 in', '-5x10 in']) assert.throws(() => parseSize(s), /WallFit/);
  assert.throws(() => parseSize({ width: NaN, height: 3 }), /WallFit/);
  assert.throws(() => parseSize({ width: 1, height: 3, unit: 'ft' as 'in' }), /WallFit/);
});

test('plain ranges', () => {
  assert.equal(formatLength(609.6, 'in'), '24 in');
  assert.equal(formatLength(609.6, 'cm'), '61 cm');
  assert.equal(formatPlusMinus(0.01, 'in'), '0.25 in');
  assert.equal(formatPlusMinus(25.5, 'in'), '1.25 in');
  assert.equal(formatPlusMinus(Infinity, 'in'), 'an unknown amount');
  assert.equal(formatEstimate({ value: 609.6, plusMinus: 24 }, 'in'), 'about 24 in, give or take 1 in');
});
