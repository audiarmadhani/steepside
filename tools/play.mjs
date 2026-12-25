// [COURSE=id] node tools/play.mjs WxH 'query' 'js' out.jpg ['js' out.jpg ...]   Runs the game with its clock stopped; js gets `g` and may skip time, then a picture is taken.
import { chromium } from 'playwright-core';
import { course, turn } from './lock.mjs';
const [size, query, ...jobs] = process.argv.slice(2), [w, h] = size.split('x').map(Number);
await turn(); const browser = await chromium.launch({ channel: 'chrome', headless: true, args: ['--use-angle=metal', '--ignore-gpu-blocklist', '--enable-gpu', '--mute-audio', '--autoplay-policy=no-user-gesture-required'] });
const stop = setTimeout(() => { console.log('TIMEOUT'); browser.close().finally(() => process.exit(1)); }, +(process.env.LIMIT ?? 110000));
try {
  const page = await browser.newPage({ viewport: { width: w, height: h } }), seen = new Set(), say = (t) => { const s = t.slice(0, 1500); if (!seen.has(s) && seen.size < 12) { seen.add(s); console.log(s); } };
  page.on('console', (m) => { if (['error', 'warning'].includes(m.type()) && !/GPU stall|ReadPixels|404/.test(m.text())) say(`[${m.type()}] ${m.text()}`); }); let died; const dead = new Promise((_, no) => { died = no; }); dead.catch(() => {}); page.on('pageerror', (e) => { say('[pageerror] ' + (e.stack ?? e.message)); died(new Error('page failed')); }); page.on('response', (r) => { if (r.status() >= 400 && !/favicon/.test(r.url())) say('missing ' + r.url()); });
  const t = Date.now(); await page.goto(`http://localhost:${process.env.PORT ?? 5341}/?debug&${query}${course}`); await Promise.race([page.waitForFunction(() => window.__ready === true, null, { timeout: 80000 }), dead]); console.log('ready', Date.now() - t, 'ms'); await page.waitForTimeout(900);
  for (let i = 0; i < jobs.length; i += 2) { const r = await Promise.race([page.evaluate(async (js) => { const g = window.__g; const f = new Function('g', `return (async () => { ${js} })()`); const v = await f(g); return v === undefined ? '' : JSON.stringify(v); }, jobs[i]), dead]); if (jobs[i + 1] && jobs[i + 1] !== '-') { await page.waitForTimeout(450); await page.screenshot({ path: jobs[i + 1], type: 'jpeg', quality: 90 }); } console.log(jobs[i + 1], r); }
} catch (e) { console.log(String(e).slice(0, 900)); process.exitCode = 1; } finally { clearTimeout(stop); await browser.close(); }
