// [COURSE=id SEED=1] node tools/caught.mjs folder name::'js condition'::gap::count ...   Rides on until the condition holds (r race, s the player's skater, a its actor), then takes `count` double-pixel pictures of the rider every `gap` frames of real motion, side by side in one file.
import { chromium } from 'playwright-core';
import { mkdirSync, writeFileSync } from 'node:fs';
import { course, turn } from './lock.mjs';
const [dir, ...jobs] = process.argv.slice(2); mkdirSync(dir, { recursive: true });
await turn(); const browser = await chromium.launch({ channel: 'chrome', headless: true, args: ['--use-angle=metal', '--ignore-gpu-blocklist', '--enable-gpu', '--mute-audio'] }); const stop = setTimeout(() => { console.log('TIMEOUT'); browser.close().finally(() => process.exit(1)); }, +(process.env.LIMIT ?? 100000));
try {
  const page = await browser.newPage({ viewport: { width: 1280, height: 800 }, deviceScaleFactor: 2 }); page.on('pageerror', (e) => console.log(e.message)); page.on('console', (m) => { if (m.type() === 'error' && !/404/.test(m.text())) console.log(m.text().slice(0, 900)); }); await page.goto(`http://localhost:${process.env.PORT ?? 5341}/?debug&still&auto&seed=${process.env.SEED ?? 1}${course}`); await page.waitForFunction(() => window.__ready === true, null, { timeout: 80000 });
  await page.evaluate(async () => { await window.__g.go(true); window.__g.pipe.setSize(innerWidth, innerHeight, 2, 1); }); await page.waitForTimeout(500);
  for (const j of jobs) { const [name, when, gap = '3', count = '10'] = j.split('::'); const t = Date.now(), r = await page.evaluate(([when, gap, count]) => {
    const g = window.__g, f = new Function('r', 's', 'a', 'g', 'return ' + when), hit = () => f(g.race, g.race.skaters[0], g.cast[0], g), W = 640, H = 640, cols = Math.min(5, count), c = document.createElement('canvas'); c.width = W * cols; c.height = H * Math.ceil(count / cols); const pen = c.getContext('2d'); g.pipe.cut();
    // Looking ahead costs little without a picture; the last frames before the moment are drawn so that everything that adds up over time is there.
    g.until(hit, 160); if (!hit()) return null; const at = g.race.clock; const src = document.querySelector('canvas');
    for (let i = 0; i < count; i++) { for (let k = 0; k < (i ? gap : 4); k++) g.tickAll(1 / 60); const v = g.cast[0].at.clone(); v.y += 0.8; v.project(g.camera); const x = (v.x * 0.5 + 0.5) * src.width, y = (0.5 - v.y * 0.5) * src.height, w = 900; pen.drawImage(src, Math.max(0, Math.min(src.width - w, x - w / 2)), Math.max(0, Math.min(src.height - w, y - w / 2)), w, w, (i % cols) * W, Math.floor(i / cols) * H, W, H); pen.fillStyle = '#fff'; pen.font = '26px sans-serif'; pen.fillText((g.race.clock - at).toFixed(2) + ' ' + g.race.skaters[0].mode, (i % cols) * W + 12, Math.floor(i / cols) * H + 32); }
    return [at, c.toDataURL('image/jpeg', 0.88)]; }, [when, +gap, +count]); if (r) writeFileSync(`${dir}/${name}.jpg`, Buffer.from(r[1].split(',')[1], 'base64')); console.log(name, r ? r[0].toFixed(1) + ' s' : 'never', Date.now() - t, 'ms'); }
} finally { clearTimeout(stop); await browser.close(); }
