// [COURSE=id] node tools/moving.mjs WxH ratio show out-prefix second [second ...]   Pictures taken in the middle of real motion on a double-pixel screen.
import { chromium } from 'playwright-core';
import { course, turn } from './lock.mjs';
const [size, ratio, show, out, ...secs] = process.argv.slice(2), [w, h] = size.split('x').map(Number);
await turn(); const browser = await chromium.launch({ channel: 'chrome', headless: true, args: ['--use-angle=metal', '--ignore-gpu-blocklist', '--enable-gpu', '--mute-audio'] }); const stop = setTimeout(() => { console.log('TIMEOUT'); browser.close().finally(() => process.exit(1)); }, 90000);
try {
  const page = await browser.newPage({ viewport: { width: w, height: h }, deviceScaleFactor: 2 }); page.on('pageerror', (e) => console.log(e.message)); page.on('console', (m) => { if (m.type() === 'error') console.log(m.text().slice(0, 900)); }); await page.goto('http://localhost:' + (process.env.PORT ?? 5341) + '/?debug&still&auto&seed=1' + course); await page.waitForFunction(() => window.__ready === true, null, { timeout: 50000 });
  await page.evaluate(async ([r, s]) => { await window.__g.go(true); window.__g.pipe.setSize(innerWidth, innerHeight, +r, +s); }, [ratio, show]); await page.waitForTimeout(900); let at = 0;
  for (const s of secs) { await page.evaluate((d) => { const g = window.__g; if (d > 0.7) g.skip(d - 0.6); for (let i = 0; i < 36; i++) g.tickAll(1 / 60); }, +s - at); at = +s; await page.screenshot({ path: `${out}-${s}.png` }); }
} finally { clearTimeout(stop); await browser.close(); }
