/** Builds the page, the widget and the geometry module into dist/. */
import { build } from 'esbuild';
import { cpSync, mkdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { encodePng, DOOR, renderRoom, SAMPLE_CAMERA, trueQuad } from './room.ts';

rmSync('dist', { recursive: true, force: true });
mkdirSync('dist', { recursive: true });
cpSync('site', 'dist', { recursive: true });
cpSync('docs', 'dist/docs', { recursive: true }); // the documentation pages are served under /docs/
await build({ entryPoints: ['src/index.ts'], outfile: 'dist/wallfit.js', bundle: true, minify: true, format: 'iife', globalName: 'WallFit', target: 'es2021', banner: { js: '/* WallFit 0.1.1, MIT licence, https://github.com/ragnar-lothbrok/wallfit */' } });
await build({ stdin: { contents: "export * from './src/geometry.ts'; export * from './src/units.ts';", resolveDir: '.' }, outfile: 'dist/wallfit-geometry.js', bundle: true, format: 'esm', target: 'es2021' });
writeFileSync('dist/sample-room.png', encodePng(renderRoom(SAMPLE_CAMERA)));
// The sample's marks are where a careful person would put them: the nearest whole pixel.
const corners = JSON.stringify(trueQuad(SAMPLE_CAMERA, DOOR).map((p) => ({ x: Math.round(p.x), y: Math.round(p.y) })));
for (const f of ['page.js', 'shop.js']) writeFileSync(`dist/${f}`, readFileSync(`site/${f}`, 'utf8').replace('__SAMPLE_CORNERS__', corners));
console.log(`dist/wallfit.js ${(statSync('dist/wallfit.js').size / 1024).toFixed(1)} KB`);
