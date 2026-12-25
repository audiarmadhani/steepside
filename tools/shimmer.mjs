// [COURSE=id] node tools/shimmer.mjs out-prefix "s/lat[/route] ..." [speed] [WxH] [ratio,show]   How much the wet road flickers while riding: rolls along at each place, reads the lower half of 8 pictures in a row and takes what jumps back and forth (the second difference, in 1/255) with reflections of the screen on and off. Saves the middle pictures side by side.
import { execFileSync } from 'node:child_process';
import { chromium } from 'playwright-core';
import { course, turn } from './lock.mjs';
const [out, list, v = '18', size = '1470x830', ratios = '1,2'] = process.argv.slice(2), [w, h] = size.split('x').map(Number), [ratio, show] = ratios.split(',').map(Number);
await turn({ limit: 3e6 }); const browser = await chromium.launch({ channel: 'chrome', headless: true, args: ['--use-angle=metal', '--ignore-gpu-blocklist', '--enable-gpu', '--mute-audio'] }), stop = setTimeout(() => { console.log('TIMEOUT'); browser.close().finally(() => process.exit(1)); }, 110000);
try {
  const page = await browser.newPage({ viewport: { width: w, height: h }, deviceScaleFactor: 2 }), files = []; page.on('pageerror', (e) => console.log(e.message)); page.on('console', (m) => { if (m.type() === 'error') console.log(m.text().slice(0, 900)); });
  await page.goto('http://localhost:' + (process.env.PORT ?? 5341) + '/?debug&still&seed=1' + course); await page.waitForFunction(() => window.__ready === true, null, { timeout: 80000 }); await page.evaluate(([r, s]) => window.__g.pipe.setSize(innerWidth, innerHeight, r, s), [ratio, show]);
  for (const at of list.split(' ')) { const [s, lat, route = 0] = at.split('/').map(Number), line = [];
    for (const on of [true, false]) {
      const r = await page.evaluate(async ([s, lat, route, v, on]) => {
        const g = window.__g; if (g.race?.skaters[0].name !== 'x') await g.go(false); const m = g.race.skaters[0]; g.race.clock = 20; m.frozen = false; m.place(s, lat, v, route); g.cast[0].reset(m); g.chase.cut(); g.controls.read = () => ({ x: 0, y: 0, jump: false, flip: false, grab: false, grind: false, boost: false, shoveL: false, shoveR: false }); g.pipe.steps0 ??= g.pipe.steps; g.pipe.steps = on ? g.pipe.steps0 : 0;
        for (let i = 0; i < 40; i++) g.tickAll(1 / 60); const c = g.pipe.renderer.domElement, W = c.width, H = c.height, y0 = Math.floor(H * 0.55), q = new OffscreenCanvas(W, H - y0), x = q.getContext('2d', { willReadFrequently: true }), F = []; let shot;
        for (let i = 0; i < 8; i++) { g.tickAll(1 / 60); x.drawImage(c, 0, -y0); const d = x.getImageData(0, 0, W, H - y0).data, L = new Uint8Array(W * (H - y0)); for (let k = 0; k < L.length; k++) L[k] = (d[k * 4] * 2 + d[k * 4 + 1] * 5 + d[k * 4 + 2]) >> 3; F.push(L); }
        let sum = 0, far = 0, n = 0; for (let i = 1; i < 7; i++) for (let k = 0; k < F[0].length; k++) { const e = Math.abs(F[i - 1][k] - 2 * F[i][k] + F[i + 1][k]); sum += e; n++; if (e > 40) far++; } return { flick: sum / n, wild: (100 * far) / n, m: `${m.route}:${m.spots[m.route].s.toFixed(0)}` };
      }, [s, lat, route, +v, on]); line.push(`${on ? 'on ' : 'off'} ${r.flick.toFixed(2)}, wild ${r.wild.toFixed(2)}%`); const f = `${out}-${s}-${on ? 'on' : 'off'}.png`; if (on || process.env.OFF) { await page.screenshot({ path: f }); files.push(f); } if (!on) line.push(r.m);
    } console.log(at.padEnd(14), line.join('   ')); }
  execFileSync('node', ['tools/sheet.mjs', out + '.jpg', '900', '2', ...files]);
} finally { clearTimeout(stop); await browser.close(); }
