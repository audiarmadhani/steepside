// [COURSE=id] node tools/sharp.mjs WxH seconds out-prefix ratio [ratio ...]   The same race frame on a double-pixel screen at several resolutions, with the time one frame takes.
import { chromium } from 'playwright-core';
import { course, turn } from './lock.mjs';
const [size, secs, out, ...ratios] = process.argv.slice(2), [w, h] = size.split('x').map(Number);
await turn({ alone: true }); const browser = await chromium.launch({ channel: 'chrome', headless: true, args: ['--use-angle=metal', '--ignore-gpu-blocklist', '--enable-gpu', '--mute-audio'] }); const stop = setTimeout(() => { console.log('TIMEOUT'); browser.close().finally(() => process.exit(1)); }, 90000);
try {
  const page = await browser.newPage({ viewport: { width: w, height: h }, deviceScaleFactor: 2 }); page.on('pageerror', (e) => console.log(e.message)); page.on('console', (m) => { if (m.type() === 'error') console.log(m.text().slice(0, 900)); }); await page.goto('http://localhost:' + (process.env.PORT ?? 5341) + '/?debug&still&auto&seed=1' + course); await page.waitForFunction(() => window.__ready === true, null, { timeout: 50000 });
  await page.evaluate(async (s) => { await window.__g.go(true); window.__g.skip(+s); }, secs); await page.waitForTimeout(900);
  for (const r of ratios) { const ms = await page.evaluate((r) => { const g = window.__g; g.pipe.setSize(innerWidth, innerHeight, r, globalThis.SHOW ?? 2); const gl = g.stage.renderer.getContext(), px = new Uint8Array(4), once = () => { g.tickAll(0); }; for (let i = 0; i < 40; i++) once(); gl.readPixels(0, 0, 1, 1, 6408, 5121, px); const t = performance.now(); for (let i = 0; i < 20; i++) once(); gl.readPixels(0, 0, 1, 1, 6408, 5121, px); return (performance.now() - t) / 20; }, +r); await page.screenshot({ path: `${out}-${r}.png` }); console.log(r, ms.toFixed(1), 'ms'); }
} finally { clearTimeout(stop); await browser.close(); }
