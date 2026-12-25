// [COURSE=id] node tools/shot.mjs WxH path out.jpg [path out.jpg ...]   One headless Chrome, several pictures, always closed again. Needs the dev server.
import { chromium } from 'playwright-core';
import { course, turn } from './lock.mjs';
const [size, ...jobs] = process.argv.slice(2), [w, h] = size.split('x').map(Number);
await turn(); const browser = await chromium.launch({ channel: 'chrome', headless: true, args: ['--use-angle=metal', '--ignore-gpu-blocklist', '--enable-gpu', '--mute-audio'] });
const stop = setTimeout(() => { console.log('TIMEOUT'); browser.close().finally(() => process.exit(1)); }, 100000);
try {
  const page = await browser.newPage({ viewport: { width: w, height: h } }); const seen = new Set();
  const say = (t) => { const s = t.slice(0, 1400); if (!seen.has(s)) { seen.add(s); console.log(s); } };
  page.on('console', (m) => { if (['error', 'warning'].includes(m.type()) && !/GPU stall|ReadPixels/.test(m.text())) say(`[${m.type()}] ${m.text()}`); }); page.on('pageerror', (e) => say('[pageerror] ' + (e.stack ?? e.message)));
  for (let i = 0; i < jobs.length; i += 2) { const t = Date.now(); await page.goto('http://localhost:' + (process.env.PORT ?? 5341) + jobs[i] + (jobs[i].includes('debug') ? course : '')); await page.waitForFunction(() => window.__ready === true, null, { timeout: 60000 }).catch(() => console.log('not ready', jobs[i])); await page.screenshot({ path: jobs[i + 1], type: 'jpeg', quality: 90 }); console.log(jobs[i + 1], Date.now() - t, 'ms', JSON.stringify(await page.evaluate(() => window.__stats ?? null))); }
} finally { clearTimeout(stop); await browser.close(); }
