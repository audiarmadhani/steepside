// [COURSE=id] PORT=... node tools/cam-see.mjs [out-prefix]   Rides a race on every route in the browser and looks whether the rider can really be seen, past all scenery. Prints where they can't and saves those pictures.
import { chromium } from 'playwright-core';
import { course, turn } from './lock.mjs';
const out = process.argv[2]; await turn({ limit: 3e6 }); const browser = await chromium.launch({ channel: 'chrome', headless: true, args: ['--use-angle=metal', '--ignore-gpu-blocklist', '--enable-gpu', '--mute-audio'] }); const stop = setTimeout(() => { console.log('TIMEOUT'); browser.close().finally(() => process.exit(1)); }, +(process.env.LIMIT ?? 170000));
try {
  const page = await browser.newPage({ viewport: { width: 640, height: 360 } }); page.on('pageerror', (e) => console.log(e.message)); await page.goto('http://localhost:' + (process.env.PORT ?? 5341) + '/?debug&still&seed=1' + course); await page.waitForFunction(() => window.__ready === true, null, { timeout: 80000 });
  const n = await page.evaluate(() => window.__g.race.course.routes.length); let shots = 0, all = 0, bad = 0;
  for (const route of process.env.ROUTE ? [+process.env.ROUTE] : Array.from({ length: n }, (_, i) => i)) {
    await page.evaluate(async (route) => { const g = window.__g; await g.go(true); const { Human } = await import('/tools/sim-humans.ts'), { noInput } = await import('/src/sim/skater.ts'), me = g.race.skaters[0], bot = new Human(me, g.race, 'good', 1, route); g.controls.read = (dt) => (g.race.clock > 0 ? bot.think(dt) : noInput()); g.pipe.setSize(innerWidth, innerHeight, 1, 1); window.__box = new Uint16Array(4 * 200 * 200); }, route);
    let row = 0, where = '', seen = 0, hid = 0;
    for (;;) {
      // Looks on until something is wrong, a hundred times at most.
      const r = await page.evaluate(() => { const g = window.__g; let n = 0, last = null; for (; n < 100; n++) { g.skip(0.07); const me = g.race.skaters[0], c = g.camera, t = g.pipe.flow.target, a = g.cast[0].at.clone(); if (me.finished || g.mode !== 'race') return { n, end: true }; a.y += 0.8; const d = a.distanceTo(c.position); a.project(c); const h = Math.min(200, Math.max(4, Math.round((1.7 / (d * Math.tan((c.fov * Math.PI) / 360))) * t.height * 0.5))), x = Math.round((a.x * 0.5 + 0.5) * t.width - h / 2), y = Math.round((a.y * 0.5 + 0.5) * t.height - h / 2); g.stage.renderer.readRenderTargetPixels(t, x, y, h, h, window.__box); let on = 0; for (let k = 0; k < h * h; k++) if (window.__box[k * 4 + 3] > 0x3400) on++; if (g.race.clock > 0.3 && on / (h * h) < 0.03) { last = { hid: true, at: `${Math.round(me.progress)}m r${me.route}:${Math.round(me.spots[me.route].s)}/${me.spots[me.route].lat.toFixed(1)} ${me.mode}`, t: g.race.clock }; n++; break; } } return { n, ...last }; });
      seen += r.n; if (r.end) break; if (!r.hid) continue; hid++; if (!row || r.t - row > 0.2) { where += ` ${r.at};`; if (out && shots < 14) await page.screenshot({ path: `${out}-${shots++}.png` }); } row = r.t;
    } all += seen; bad += hid;
    console.log(`route ${route}: ${seen} looks, hidden in ${hid}, ${where}`);
  }
  console.log(`ALL ${all} looks, hidden in ${bad}`);
} finally { clearTimeout(stop); await browser.close(); }
