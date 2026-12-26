/** Makes docs/preview.jpg from the sample room. Run after a build. */
import { writeFileSync } from 'node:fs';
import { chromium } from 'playwright-core';
import { serve } from './serve.ts';

const site = await serve(4803), browser = await chromium.launch({ channel: 'chrome' });
const page = await browser.newPage({ viewport: { width: 1280, height: 900 } });
await page.goto('http://127.0.0.1:4803/');
await page.locator('[data-do=sample]').click();
await page.locator('.panel [data-go=frames]').click();
await page.locator('[data-do=size][data-v="24x36 in"]').click();
const bytes = await page.evaluate(async () => {
  const w = (window as any).wallfit;
  w.frames[0].cx += 120; w.frames[0].cy -= 60;
  w.line = [{ x: 405, y: 961 }, { x: 1590, y: 762 }];
  w.addFrame(); w.frames[1].art = 1; w.frames[1].style = 'oak';
  return Array.from(new Uint8Array(await (await w.exportImage('preview')).arrayBuffer()));
});
writeFileSync('docs/preview.jpg', Buffer.from(bytes));
await browser.close(); site.close();
