// node tools/covers.mjs id ['{view}' [exposure]]   Takes the picture of a course for the menu: public/courses/<id>.webp. Without a view it takes the one kept below; see tools/look.mjs for views.
import { mkdirSync } from 'node:fs';
import { chromium } from 'playwright-core';
import sharp from 'sharp';
import { turn } from './lock.mjs';
const KEPT = { harbour: { r: 2, s: 100, up: 2.4, fov: 60 }, alps: { s: 2740, up: 2.4, fov: 60 }, isle: { r: 2, s: 21, lat: 0.8, up: 3.2, turn: -3, pitch: -4, fov: 60 }, neon: { s: 1001.6, lat: -1, up: 2, fov: 50 } };
const [id, given] = process.argv.slice(2), view = given ? JSON.parse(given) : KEPT[id]; if (!view) throw new Error('give a view, or add one to KEPT in tools/covers.mjs');
await turn(); const browser = await chromium.launch({ channel: 'chrome', headless: true, args: ['--use-angle=metal', '--ignore-gpu-blocklist', '--enable-gpu', '--mute-audio'] }); const stop = setTimeout(() => { console.log('TIMEOUT'); browser.close().finally(() => process.exit(1)); }, 100000);
try {
  const page = await browser.newPage({ viewport: { width: 1920, height: 1200 }, deviceScaleFactor: 1 }); page.on('pageerror', (e) => console.log(e.message)); await page.goto(`http://localhost:${process.env.PORT ?? 5341}/look.html?course=${id}`); await page.waitForFunction(() => window.__ready === true, null, { timeout: 80000 });
  await page.evaluate((v) => window.__view({ ...v, frames: 8 }), view); mkdirSync('public/courses', { recursive: true }); const r = await sharp(await page.screenshot({ type: 'png' })).webp({ quality: 80, effort: 6 }).toFile(`public/courses/${id}.webp`); console.log(id, Math.round(r.size / 1024), 'KB');
} finally { clearTimeout(stop); await browser.close(); }
