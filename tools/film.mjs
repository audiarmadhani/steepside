// PORT=... node tools/film.mjs folder cell cols act:rider:camera[:gap[:frames[:warm]]] ...   One move per picture, frame after frame, on a bare street. Moves and cameras are listed in src/viewer.ts.
import { mkdirSync, writeFileSync } from 'node:fs';
import { chromium } from 'playwright-core';
import { turn } from './lock.mjs';
const [out, cell, cols, ...jobs] = process.argv.slice(2); mkdirSync(out, { recursive: true });
await turn(); const browser = await chromium.launch({ channel: 'chrome', headless: true, args: ['--use-angle=metal', '--ignore-gpu-blocklist', '--enable-gpu', '--mute-audio'] }), stop = setTimeout(() => { console.log('TIMEOUT'); browser.close().finally(() => process.exit(1)); }, 100000), t0 = Date.now();
try {
  const page = await browser.newPage({ viewport: { width: +cell, height: +cell } }); page.on('pageerror', (e) => console.log('[pageerror]', e.stack ?? e.message)); page.on('console', (m) => { if (m.type() === 'error' && !/404/.test(m.text())) console.log(m.text().slice(0, 900)); });
  await page.goto(`http://localhost:${process.env.PORT ?? 5341}/viewer.html?film${process.env.D ? '&d=' + process.env.D : ''}`); await page.waitForFunction(() => window.__ready === true, null, { timeout: 50000 });
  for (const j of jobs) { const [act, who, cam, gap, n, warm] = j.split(':'), more = {}; if (gap) more.gap = +gap; if (n) more.n = +n; if (warm) more.warm = +warm; const u = await page.evaluate(([a, w, c, s, k, m]) => window.__film(a, w, c, s, k, m), [act, who, cam, +cell, +cols, more]); writeFileSync(`${out}/${act}-${who}-${cam}.jpg`, Buffer.from(u.split(',')[1], 'base64')); console.log(`${out}/${act}-${who}-${cam}.jpg`, ((Date.now() - t0) / 1000).toFixed(0) + 's'); }
} catch (e) { console.log(String(e).slice(0, 900)); process.exitCode = 1; } finally { clearTimeout(stop); await browser.close(); }
