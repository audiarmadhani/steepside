// [COURSE=id] node tools/look.mjs WxH '{"s":100}' out.jpg [view out.jpg ...]   Loads the world once and takes many pictures.
import { chromium } from 'playwright-core';
import { turn } from './lock.mjs';
const [size, ...jobs] = process.argv.slice(2), [w, h] = size.split('x').map(Number);
await turn(); const browser = await chromium.launch({ channel: 'chrome', headless: true, args: ['--use-angle=metal', '--ignore-gpu-blocklist', '--enable-gpu', '--mute-audio'] });
const stop = setTimeout(() => { console.log('TIMEOUT'); browser.close().finally(() => process.exit(1)); }, 100000);
try {
  const page = await browser.newPage({ viewport: { width: w, height: h } }); const seen = new Set(); const say = (t) => { const s = t.slice(0, 1800); if (!seen.has(s) && seen.size < 12) { seen.add(s); console.log(s); } };
  page.on('console', (m) => { if (['error', 'warning'].includes(m.type()) && !/GPU stall|ReadPixels|404/.test(m.text())) say(`[${m.type()}] ${m.text()}`); }); let died; const dead = new Promise((_, no) => { died = no; }); dead.catch(() => {}); page.on('pageerror', (e) => { say('[pageerror] ' + (e.stack ?? e.message)); died(new Error('page failed')); }); page.on('response', (r) => { if (r.status() >= 400 && !/favicon/.test(r.url())) say('missing ' + r.url()); });
  const t = Date.now(); await page.goto('http://localhost:' + (process.env.PORT ?? 5341) + '/look.html' + (process.env.COURSE ? '?course=' + process.env.COURSE : '')); await Promise.race([page.waitForFunction(() => window.__ready === true, null, { timeout: 70000 }), dead]); console.log('ready', Date.now() - t, 'ms', JSON.stringify(await page.evaluate(() => window.__stats)));
  for (let i = 0; i < jobs.length; i += 2) { const r = await page.evaluate((v) => window.__view(v), JSON.parse(jobs[i])); await page.screenshot({ path: jobs[i + 1], type: 'jpeg', quality: 90 }); console.log(jobs[i + 1], JSON.stringify(r)); }
} catch (e) { console.log(String(e).slice(0, 600)); process.exitCode = 1; } finally { clearTimeout(stop); await browser.close(); }
