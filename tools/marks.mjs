// [COURSE=id] node tools/marks.mjs   How many sounds, banners and shakes one thing sets off, over a whole race of a bot. Prints what is heard within a third of a second of each clean landing, bank, side way and the finish.
import { chromium } from 'playwright-core';
import { course, turn } from './lock.mjs';
await turn(); const browser = await chromium.launch({ channel: 'chrome', headless: true, args: ['--use-angle=metal', '--ignore-gpu-blocklist', '--enable-gpu', '--mute-audio'] }), stop = setTimeout(() => { console.log('TIMEOUT'); browser.close().finally(() => process.exit(1)); }, 170000);
try {
  const page = await browser.newPage({ viewport: { width: 900, height: 560 } }); page.on('pageerror', (e) => console.log('ERROR', e.message)); await page.goto(`http://localhost:${process.env.PORT ?? 5341}/?debug&still&auto&seed=1${course}`); await page.waitForFunction(() => window.__ready === true, null, { timeout: 80000 });
  const r = await page.evaluate(async () => {
    const g = window.__g, log = []; let t = 0; const put = (k) => log.push([+t.toFixed(3), k]), ev = g.sound.event, cue = g.sound.cue, say = g.hud.say, he = g.hud.event;
    g.sound.event = function (e, n, p, mine) { if (mine) put('sound ' + e.kind + (e.kind === 'trick' ? ' ' + e.name : '')); return ev.apply(this, arguments); }; g.sound.cue = function (c) { put('cue ' + c); return cue.apply(this, arguments); }; g.hud.say = function (s) { put('words ' + s); return say.apply(this, arguments); }; g.hud.event = function (e) { put('EVENT ' + e.kind); return he.apply(this, arguments); };
    await g.go(true); const land = g.chase.land, burst = g.fx.burst; g.chase.land = function () { put('camera dip'); return land.apply(this, arguments); }; g.fx.burst = function () { put('burst'); return burst.apply(this, arguments); };
    g.until(() => { t = g.race.clock; return g.mode !== 'race' || g.race.skaters[0].finished && t > g.race.skaters[0].time + 0.4; }, 260); return { log, end: g.race.skaters[0].time };
  });
  const near = (at) => r.log.filter(([t, k]) => t >= at - 0.02 && t < at + 0.33 && !k.startsWith('EVENT')).map(([t, k]) => `${k}@${(t - at).toFixed(2)}`), n = {}; for (const [t, k] of r.log) { if (k.startsWith('EVENT')) n[k] = (n[k] ?? 0) + 1; }
  console.log(JSON.stringify(n)); for (const k of ['EVENT clean', 'EVENT banked', 'EVENT fork', 'EVENT near']) for (const [t] of r.log.filter((q) => q[1] === k).slice(0, 3)) console.log(k.slice(6).padEnd(7), t, near(t).join(', ')); console.log('finish ', r.end, r.log.filter(([t, k]) => t >= r.end - 0.05 && !k.startsWith('EVENT')).map(([t, k]) => `${k}@${(t - r.end).toFixed(2)}`).join(', '));
} finally { clearTimeout(stop); await browser.close(); }
