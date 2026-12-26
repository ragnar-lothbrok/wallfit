/**
 * How far off is the frame if every corner mark slips by about a pixel?
 * Prints the second accuracy table in the README. Usage: npm run slips
 */
import { calibrateQuad, projectAll, quadHeight, quadWidth, type Quad } from '../src/geometry.ts';
import { checkCamera, DOOR, POSTER, SHEET, trueQuad } from './room.ts';

const TRIES = 20000, cam = checkCamera(25, 3), frame = trueQuad(cam, POSTER);
let seed = 1; // fixed, so the table comes out the same every time
const random = () => ((seed = (seed * 1103515245 + 12345) & 0x7fffffff) + 1) / 0x80000001;
/** Normal distribution with a standard deviation of one pixel. */
const slip = () => Math.sqrt(-2 * Math.log(random())) * Math.cos(2 * Math.PI * random());

console.log(`${TRIES} tries each, 24 × 36 in frame, camera turned 25°, slips of 1 px standard deviation in x and y\n`);
console.log('| Marked | Size in the photo | Width: half within | Width: 95 in 100 within |\n|---|---|---|---|');
for (const [name, ref] of [['Door', DOOR], ['A4 sheet', SHEET]] as const) {
  const marks = trueQuad(cam, ref), off: number[] = [];
  for (let i = 0; i < TRIES; i++) {
    const c = calibrateQuad(marks.map((p) => ({ x: p.x + slip(), y: p.y + slip() })) as Quad, ref.width, ref.height);
    const wall = c && projectAll(c.toWall, frame);
    off.push(wall ? Math.abs(quadWidth(wall) - POSTER.width) / 25.4 : Infinity);
  }
  off.sort((a, b) => a - b);
  console.log(`| ${name} | ${Math.round(quadWidth(marks))} × ${Math.round(quadHeight(marks))} px | ${off[TRIES * 0.5].toFixed(1)} in | ${off[TRIES * 0.95].toFixed(1)} in |`);
}
