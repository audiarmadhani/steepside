// [COURSE=id] node tools/where.mjs seconds   Switches parts of the picture off one at a time to see what each costs, on a double-pixel screen.
import { chromium } from 'playwright-core';
import { course, turn } from './lock.mjs';
const secs = process.argv[2] ?? '25'; await turn(); const browser = await chromium.launch({ channel: 'chrome', headless: true, args: ['--use-angle=metal', '--ignore-gpu-blocklist', '--enable-gpu', '--mute-audio'] }); const stop = setTimeout(() => { console.log('TIMEOUT'); browser.close().finally(() => process.exit(1)); }, 90000);
try {
  const page = await browser.newPage({ viewport: { width: 1470, height: 830 }, deviceScaleFactor: 2 }); page.on('pageerror', (e) => console.log(e.message)); await page.goto('http://localhost:' + (process.env.PORT ?? 5341) + '/?debug&still&auto&seed=1' + course); await page.waitForFunction(() => window.__ready === true, null, { timeout: 50000 });
  console.log(await page.evaluate(async (s) => {
    const g = window.__g; await g.go(true); g.skip(+s); const gl = g.stage.renderer.getContext(), px = new Uint8Array(4), P = g.pipe, sc = g.stage.scene, out = [];
    const base = () => { const v = P.vis; const t = one(16); return t; }; const one = (n) => { for (let i = 0; i < 3; i++) g.tickAll(0); gl.readPixels(0, 0, 1, 1, 6408, 5121, px); const t = performance.now(); for (let i = 0; i < n; i++) g.tickAll(0); gl.readPixels(0, 0, 1, 1, 6408, 5121, px); return (performance.now() - t) / n; };
    const rows = []; const time2 = (name, on, off) => { let a = 0, b = 0; for (let k = 0; k < 3; k++) { a += one(8); on(); b += one(8); off(); } rows.push(`${name.padEnd(30)} whole ${(a / 3).toFixed(1)}  with this change ${(b / 3).toFixed(1)}  = ${Math.round((b / a) * 100)}%`); };
    const time = (name, n = 24) => { for (let i = 0; i < 4; i++) g.tickAll(0); gl.readPixels(0, 0, 1, 1, 6408, 5121, px); const t = performance.now(); let c = 0; for (let i = 0; i < n; i++) { const a = performance.now(); g.tickAll(0); c += performance.now() - a; } gl.readPixels(0, 0, 1, 1, 6408, 5121, px); out.push(`${name.padEnd(34)} ${((performance.now() - t) / n).toFixed(1)} ms   (script ${(c / n).toFixed(1)})   ${(g.stage.renderer.info.render.triangles / 1e6).toFixed(2)}M ${g.stage.renderer.info.render.calls}`); };
    const size = (r, w) => () => P.setSize(1470, 830, r, w), back = size(1, 1.75); back(); time2('shown at 2', size(1, 2), back); time2('shown at 1.4', size(1, 1.4), back); time2('drawn at 0.8', size(0.8, 1.75), back); time2('drawn at 0.4', size(0.4, 1.75), back);
    time2('no moving shadows', () => { g.stage.renderer.shadowMap.autoUpdate = false; }, () => { g.stage.renderer.shadowMap.autoUpdate = true; }); const st = P.steps; time2('no reflections', () => { P.steps = 0; }, () => { P.steps = st; });
    const hide = (name, f) => { let l = []; time2('without ' + name, () => { l = []; sc.traverse((o) => { if (o.visible && o.isMesh && f(o)) { o.visible = false; l.push(o); } }); }, () => { for (const o of l) o.visible = true; }); };
    hide('riders', (o) => o.isSkinnedMesh); hide('instanced things', (o) => o.isInstancedMesh); hide('sky', (o) => o.userData.sky); hide('all but the street', (o) => o.isInstancedMesh || o.isSkinnedMesh); hide('everything', () => true); out.push(...rows); return out.join('\n');
  }, secs));
} finally { clearTimeout(stop); await browser.close(); }
