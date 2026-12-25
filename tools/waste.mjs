// [COURSE=id] node tools/waste.mjs [seconds]   How much memory a race throws away per picture and which code does it: what piles up has to be swept away in the middle of a run.
import { chromium } from 'playwright-core';
import { course, turn } from './lock.mjs';
const seconds = +(process.argv[2] ?? 20); await turn({ limit: 3e6 }); const browser = await chromium.launch({ channel: 'chrome', headless: true, args: ['--use-angle=metal', '--ignore-gpu-blocklist', '--enable-gpu', '--mute-audio'] }), stop = setTimeout(() => { console.log('TIMEOUT'); browser.close().finally(() => process.exit(1)); }, +(process.env.LIMIT ?? 400000));
try {
  const page = await browser.newPage({ viewport: { width: 640, height: 400 } }); page.on('pageerror', (e) => console.log(e.message)); await page.goto('http://localhost:' + (process.env.PORT ?? 5341) + '/?debug&still&auto&seed=1' + course); await page.waitForFunction(() => window.__ready === true, null, { timeout: 180000 });
  await page.evaluate(async () => { const g = window.__g; await g.go(true); g.skip(5); }); const cdp = await page.context().newCDPSession(page); await cdp.send('HeapProfiler.enable'); await cdp.send('HeapProfiler.startSampling', { samplingInterval: 4096, includeObjectsCollectedByMajorGC: true, includeObjectsCollectedByMinorGC: true });
  await page.evaluate((n) => { for (let i = 0; i < n; i++) window.__g.tickAll(1 / 60); }, seconds * 60); const { profile } = await cdp.send('HeapProfiler.stopSampling'); const by = new Map(); let all = 0;
  (function walk(n, up) { const f = n.callFrame, here = f.url ? `${f.functionName || '(inline)'} ${f.url.replace(/.*\/(src|deps)\//, '').replace(/\?.*/, '')}:${f.lineNumber + 1}` : up; all += n.selfSize; by.set(here, (by.get(here) ?? 0) + n.selfSize); for (const c of n.children) walk(c, here); })(profile.head, 'start');
  console.log(`${(all / 1024 / seconds / 60).toFixed(0)} kB thrown away per picture`); for (const [k, v] of [...by].sort((a, b) => b[1] - a[1]).slice(0, 16)) console.log(`${(v / 1024 / seconds / 60).toFixed(1).padStart(7)} kB  ${k}`);
} finally { clearTimeout(stop); await browser.close(); }
