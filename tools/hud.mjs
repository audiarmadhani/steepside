// [COURSE=id] node tools/hud.mjs [WxH=1470x830] [runs=1]   Whole races of a new player (no hint learnt yet, a bot rides) and what is written over them: words on screen, hints, messages, and texts that lie on each other.
import { chromium } from 'playwright-core';
import { course, turn } from './lock.mjs';
const [size = '1470x830', runs = '1'] = process.argv.slice(2), [w, h] = size.split('x').map(Number);
await turn(); const browser = await chromium.launch({ channel: 'chrome', headless: true, args: ['--use-angle=metal', '--ignore-gpu-blocklist', '--enable-gpu', '--mute-audio'] }), stop = setTimeout(() => { console.log('TIMEOUT'); browser.close().finally(() => process.exit(1)); }, +(process.env.LIMIT ?? 200000));
try {
  const page = await browser.newPage({ viewport: { width: w, height: h } }); page.on('pageerror', (e) => console.log('ERROR', e.message));
  for (let seed = 1; seed <= +runs; seed++) {
    await page.goto(`http://localhost:${process.env.PORT ?? 5341}/?debug&still&auto&seed=${seed}${course}`); await page.waitForFunction(() => window.__ready === true, null, { timeout: 80000 });
    console.log(JSON.stringify(await page.evaluate(async () => {
      const g = window.__g, $ = (q) => document.querySelector(q); document.head.append(Object.assign(document.createElement('style'), { textContent: '*{transition:none!important;animation:none!important}' }));
      g.save.data.seen = []; await g.go(true); const ids = ['place', 'clock', 'points', 'near', 'call', 'say', 'way', 'side', 'trick', 'hint', 'drive', 'balance'], always = ['place', 'clock', 'points', 'near', 'drive'], got = { hints: [], says: [], over: {} }; let t = 0, flight = null, n = 0, sum = 0, most = 0, mostAt = 0, hint = 0, was = '', said = '', k = 0;
      const up = (e) => always.includes(e.id) || /\bon\b/.test(e.className), words = (e) => (e.innerText || '').trim().split(/\s+/).filter((x) => /[\w\d]/.test(x)).length + (e.id === 'drive' ? 1 : 0);
      /* The flying points take their time by the ride's clock here. */ $('#trick').animate = () => (flight = { at: t + 0.9, cancel() { this.at = 1e9; } }); g.until(() => { t += 1 / 60; if (flight && t > flight.at) { const f = flight; flight = null; f.onfinish?.(); } if (k++ % 6) return g.race.skaters[0].finished; const on = ids.map((i) => $('#' + i)).filter(up), c = on.reduce((a, e) => a + words(e), 0), at = +g.race.clock.toFixed(1); n++; sum += c; if (c > most) { most = c; mostAt = at; }
        const H = $('#hint'), h = /\bon\b/.test(H.className) ? H.textContent : ''; if (h) hint++; if (h && h !== was) got.hints.push([at, h]); was = h; const S = [$('#say'), $('#call')].filter(up).map((e) => e.textContent).join('|'); if (S && S !== said) got.says.push([at, S]); said = S;
        if (k % 30 === 1) { const b = on.map((e) => [e.id, (e.id === 'balance' ? e.firstElementChild : e.id === 'side' ? e.firstElementChild ?? e : e).getBoundingClientRect()]).filter(([, r]) => r.width && r.height); for (let i = 0; i < b.length; i++) for (let j = i + 1; j < b.length; j++) { const [p, x] = b[i], [q, y] = b[j]; if (Math.min(x.right, y.right) - Math.max(x.left, y.left) > 2 && Math.min(x.bottom, y.bottom) - Math.max(x.top, y.top) > 2) (got.over[p + '+' + q] ??= []).push(at); } }
        return g.race.skaters[0].finished; }, 260);
      return { seed: +new URLSearchParams(location.search).get('seed'), seconds: +g.race.skaters[0].time.toFixed(1), words: +(sum / n).toFixed(1), most: [most, mostAt], hintShare: +(hint / n).toFixed(3), hintCount: got.hints.length, sayCount: got.says.length, ...got, over: Object.fromEntries(Object.entries(got.over).map(([a, l]) => [a, l.slice(0, 5)])) }; }), null, 0).replace(/("hints"|"says"|"over")/g, '\n $1'));
  }
} finally { clearTimeout(stop); await browser.close(); }
