// COURSE PORT  node go.mjs out-prefix only seed job...   job: s:NNN | t:SEC | b:NNN:count:gap (burst) | j:js  ; only = route to take, 0 none, or list 1,3 ; BACK=1 look back ; RIVALS=0
import { chromium } from 'playwright-core';
import { course, turn } from './lock.mjs';
const [out, only, seed, ...jobs] = process.argv.slice(2), W = +(process.env.W ?? 1280), H = +(process.env.H ?? 800);
await turn(); const browser = await chromium.launch({ channel: 'chrome', headless: true, args: ['--use-angle=metal', '--ignore-gpu-blocklist', '--enable-gpu', '--mute-audio'] }); const stop = setTimeout(() => { console.log('TIMEOUT'); browser.close().finally(() => process.exit(1)); }, +(process.env.LIMIT ?? 150000));
try {
  const page = await browser.newPage({ viewport: { width: W, height: H }, deviceScaleFactor: 2 }); page.on('pageerror', (e) => console.log(e.message)); page.on('console', (m) => { if (m.type() === 'error' && !/404/.test(m.text())) console.log(m.text().slice(0, 600)); }); const t0 = Date.now(); await page.goto(`http://localhost:${process.env.PORT ?? 5341}/?debug&still${process.env.NOAUTO ? '' : '&auto'}&seed=${seed}${course}`); await page.waitForFunction(() => window.__ready === true, null, { timeout: 100000 }); console.log('ready', Date.now() - t0);
  await page.evaluate(async ([only, riv, ratio]) => { const g = window.__g; await g.go(riv); g.pipe.setSize(innerWidth, innerHeight, ratio, 1); const ways = String(only).split(',').map(Number), F = g.race.terrain.course.forks;
    window.__me = () => g.race.skaters[0]; window.__steer = () => { const v = g.race.rivals[0], me = g.race.skaters[0]; if (!v || me.route) return; for (const f of F) { v.decided.add(f.route); const s = me.spots[0].s; if (ways.includes(f.route) && s > f.from - 60 && s < f.from + 30) v.wantFork = f.route; else if (v.wantFork === f.route) v.wantFork = -1; } };
    window.__to = (cond, max = 200) => { let n = 0; while (!cond() && n++ < max * 60) { window.__steer(); g.skip(1 / 60 - 1e-6 > 0 ? 1 / 60 : 0); } return n; };
    // skip() draws 3 extra frames each time; go by race steps instead
    window.__to = (cond, max = 200) => g.until(() => { window.__steer(); return cond(); }, max);
    window.__draw = (n) => { for (let i = 0; i < n; i++) { window.__steer(); g.tickAll(1 / 60); } }; }, [only, process.env.RIVALS !== '0', +(process.env.RATIO ?? 1.5)]); await page.waitForTimeout(400);
  const info = () => page.evaluate(() => { const g = window.__g, m = window.__me(), r = m.route; return `t${g.race.clock.toFixed(1)} p${m.progress.toFixed(0)} r${r}:${m.spots[r].s.toFixed(0)}/${m.spots[r].lat.toFixed(1)} v${(m.speed * 3.6).toFixed(0)} ${m.mode} pts${m.score}`; });
  const shot = async (n) => { await page.screenshot({ path: `${out}${n}.jpg`, type: 'jpeg', quality: 88 }); console.log(n, await info()); };
  for (const j of jobs) { const [k, a, b = '6', c = '3'] = j.split(':');
    if (k === 'j') { console.log('js', JSON.stringify(await page.evaluate((x) => new Function('g', 'return (async()=>{' + x + '})()')(window.__g), j.slice(2)))); continue; }
    if (k === 'p') { await page.waitForTimeout(100); await shot(a); continue; }
    await page.evaluate(([k, a, back]) => { const g = window.__g, m = () => window.__me(); if (back) { } window.__to(k === 't' ? () => g.race.clock >= +a : () => m().progress >= +a - 6 || m().finished); g.pipe.cut(); window.__draw(14); }, [k, a, process.env.BACK]);
    if (k === 'b') for (let i = 0; i < +b; i++) { if (i) await page.evaluate((c) => window.__draw(c), +c); await shot(`${a}-${String(i).padStart(2, '0')}`); } else await shot(String(a).padStart(4, '0')); }
} catch (e) { console.log(String(e).slice(0, 800)); process.exitCode = 1; } finally { clearTimeout(stop); await browser.close(); }
