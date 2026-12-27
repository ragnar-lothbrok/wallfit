/** Fails when the documentation and the code drift apart. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readdirSync, readFileSync } from 'node:fs';

const read = (f: string) => readFileSync(f, 'utf8');
const pages = readdirSync('docs').filter((f) => f.endsWith('.html'));
const widget = read('docs/widget.html'), geometry = read('docs/geometry.html'), readme = read('README.md');

/** Names declared inside `export interface Name { ... }`. */
function fields(source: string, name: string): string[] {
  const body = new RegExp(`export interface ${name} \\{([\\s\\S]*?)\\n\\}`).exec(source)![1];
  return [...body.matchAll(/^  (\w+)\??:/gm)].map((m) => m[1]);
}
const ids = (page: string, prefix: string) => [...page.matchAll(new RegExp(`id="${prefix}-(\\w+)"`, 'g'))].map((m) => m[1]).sort();

test('every widget option is documented, and nothing else is', () => {
  const options = fields(read('src/widget.ts'), 'Options').sort();
  assert.ok(options.length >= 14);
  assert.deepEqual(ids(widget, 'opt'), options);
  for (const o of options) assert.ok(readme.includes(`| \`${o}`) || readme.includes(`\`${o}\``), `README is missing ${o}`);
});

test('every field passed to onSelect is documented', () => {
  assert.deepEqual(ids(widget, 'choice'), fields(read('src/widget.ts'), 'Selection').sort());
});

test('every public method of the view is documented', () => {
  const source = read('src/widget.ts'), cls = source.slice(source.indexOf('export class WallFitView'));
  const methods = [...cls.matchAll(/^  (?:async )?(\w+)\([^)]*\)(?:: [^{]+)? \{/gm)].map((m) => m[1]).filter((m) => m !== 'constructor').sort();
  assert.deepEqual(ids(widget, 'view'), methods);
});

test('every function of the geometry module is documented, and nothing else is', () => {
  const exported = ['src/geometry.ts', 'src/units.ts'].flatMap((f) => [...read(f).matchAll(/^export (?:function|const) (\w+)/gm)].map((m) => m[1])).sort();
  assert.ok(exported.length >= 25);
  assert.deepEqual(ids(geometry, 'fn'), exported);
});

test('every kind of saved picture and every layout is documented', () => {
  const kinds = [.../export type Picture = ([^;]+);/.exec(read('src/widget.ts'))![1].matchAll(/'(\w+)'/g)].map((m) => m[1]);
  const layouts = [.../export type Layout = ([^;]+);/.exec(read('src/geometry.ts'))![1].matchAll(/'(\w+)'/g)].map((m) => m[1]);
  assert.deepEqual(kinds, ['preview', 'comparison', 'guide']); assert.deepEqual(layouts, ['row', 'grid', 'steps']);
  for (const k of kinds) { assert.ok(widget.includes(`'${k}'`), `widget page is missing '${k}'`); assert.ok(readme.includes(`exportImage('${k}')`), `README is missing '${k}'`); }
  for (const l of layouts) { assert.ok(widget.includes(`<code>${l}</code>`) && geometry.includes(`<code>'${l}'</code>`), `docs are missing the ${l} layout`); assert.ok(new RegExp(l, 'i').test(readme)); }
  assert.ok(readme.includes('## Decisions made for the owner to confirm'));
});

test('documentation pages only link to files that exist and load nothing from outside', () => {
  assert.deepEqual(pages.sort(), ['geometry.html', 'index.html', 'widget.html']);
  for (const f of pages) {
    const page = read(`docs/${f}`);
    assert.ok(!/<script/i.test(page), `${f} has a script`);
    for (const [, url] of page.matchAll(/(?:href|src)="([^"]+)"/g)) {
      if (url.startsWith('https://github.com/ragnar-lothbrok/wallfit')) continue;
      assert.ok(!/^[a-z]+:|^\/\//i.test(url), `${f} points outside: ${url}`);
      const [path, anchor] = url.split('#');
      if (path.startsWith('../')) { // the app, which the build places one level up
        const target = path.slice(3) || 'index.html';
        assert.ok(existsSync(`site/${target}`), `${f}: ${url} not found`);
      } else if (path) assert.ok(existsSync(`docs/${path}`), `${f}: ${url} not found`);
      if (anchor) assert.ok(read(path ? `docs/${path}` : `docs/${f}`).includes(`id="${anchor}"`), `${f}: no #${anchor}`);
    }
  }
});

test('documentation keeps private details out', () => {
  for (const f of [...pages.map((p) => `docs/${p}`), 'README.md', 'CONTRIBUTING.md']) {
    const text = read(f);
    assert.ok(!/\/Users\/|\/home\/\w/.test(text), `${f} has a local path`);
    assert.ok(!/[\w.+-]+@[\w-]+\.[a-z]{2,}/i.test(text), `${f} has an email address`);
  }
});
