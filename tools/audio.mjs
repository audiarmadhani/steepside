// node tools/audio.mjs outDir [srcDir=src] [only,these]   Renders every sound, loop, mood and a race to raw samples, faster than real time.
// Then: node tools/audio-read.mjs outDir   to measure them. Each file holds 4 channels of 32 bit floats: heard left, right, then left, right before the limiter.
import { chromium } from 'playwright-core';
import { rolldown } from 'rolldown';
import { mkdirSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { turn } from './lock.mjs';
const [out, src = 'src', only = ''] = process.argv.slice(2), HERE = 'http://audio.test/'; mkdirSync(out, { recursive: true });
const built = await rolldown({ input: resolve(src, 'game/sound.ts'), logLevel: 'silent' }), code = (await built.generate({ format: 'esm' })).output[0].code;

/** Runs in the page. */
const bench = async ({ HERE, only }) => {
  const { Sound } = await import(HERE + 'sound.js'), RATE = 48000, log = {}, say = {};
  const Compressor = DynamicsCompressorNode, connect = AudioNode.prototype.connect, end = AudioScheduledSourceNode.prototype.stop; let made = 0, voices = [], timers = [], tap = null;
  for (const n of ['GainNode', 'BiquadFilterNode', 'OscillatorNode', 'AudioBufferSourceNode', 'StereoPannerNode', 'DelayNode', 'ConvolverNode', 'WaveShaperNode']) window[n] = new Proxy(window[n], { construct(t, a, nt) { made++; return Reflect.construct(t, a, nt); } });
  AudioNode.prototype.connect = function (to, ...r) { if (tap && to instanceof Compressor && this.context === tap.c) connect.call(this, tap.before); if (tap && to === tap.c.destination) { connect.call(this, tap.after); return to; } return connect.call(this, to, ...r); };
  for (const c of [AudioScheduledSourceNode, AudioBufferSourceNode]) { const s = c.prototype.start; c.prototype.start = function (t = 0, ...r) { voices.push(this.v = { from: Math.max(t, this.context.currentTime), to: 1e9 }); return s.call(this, t, ...r); }; } AudioScheduledSourceNode.prototype.stop = function (t = 0) { if (this.v) this.v.to = Math.max(t, this.context.currentTime); return end.call(this, t); };
  window.setInterval = (f, ms) => { timers.push({ f, ms: ms / 1000, at: 0 }); return timers.length; }; window.clearInterval = (i) => { if (timers[i - 1]) timers[i - 1].f = () => {}; };
  const real = Math.random;
  /** frame(sound, t, dt) runs 60 times a second, like the game. */
  async function render(name, seconds, frame, { music = null, first = null, stall = null, place = 'harbour', own = 0.8 } = {}) {
    if (only.length && !only.some((o) => name.startsWith(o))) return; let seed = 7; Math.random = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
    const c = new OfflineAudioContext({ numberOfChannels: 4, length: Math.round(seconds * RATE), sampleRate: RATE }), merge = new ChannelMergerNode(c, { numberOfInputs: 4 }), split = () => { const g = new GainNode(c, { channelCount: 2, channelCountMode: 'explicit' }), s = new ChannelSplitterNode(c, { numberOfOutputs: 2 }); connect.call(g, s); return [g, s]; };
    const [after, a] = split(), [before, b] = split(); connect.call(a, merge, 0, 0); connect.call(a, merge, 1, 1); connect.call(b, merge, 0, 2); connect.call(b, merge, 1, 3); c.destination.channelInterpretation = 'discrete'; connect.call(merge, c.destination); tap = { c, before, after }; made = 0; voices = []; timers = [];
    window.AudioContext = function () { return c; }; const s = new Sound(); s.volumes(own, music === null ? 0 : 0.6); s.place({ id: place }); const w0 = performance.now(); s.wake(); const waking = Math.round(performance.now() - w0); if (first) first(s); if (music !== null) { s.music.mood(music); s.music.start(); }
    const base = made; let k = 0, late = 0; const parts = []; const step = () => { const t = c.currentTime; if (t >= parts.length * 10) parts.push(performance.now()); if (!stall || t < stall[0] || t >= stall[1]) { for (const q of timers) if (t >= q.at) { const m = made; q.f(); q.at = t + q.ms; late = Math.max(late, made - m); } frame?.(s, t, 1 / 60); } };
    const next = () => { k++; const f = Math.ceil((k * 800) / 128) * 128; if (f >= c.length - 128) return; c.suspend(f / RATE).then(() => { try { step(); } catch (e) { say[name] = String(e); } next(); c.resume(); }); }; step(); next();
    const t = performance.now(), buf = await c.startRendering(), took = performance.now() - t; Math.random = real; tap = null;
    const busy = []; for (let q = 0.5; q < seconds; q += 1) busy.push(voices.filter((v) => v.from <= q && v.to > q).length); log[name] = { seconds, took: Math.round(took), base, perSecond: Math.round((made - base) / seconds), voices: [Math.max(...busy), Math.round(busy.reduce((x, y) => x + y, 0) / busy.length)], waking, burst: late, tenths: parts.slice(1).map((v, i) => +((v - parts[i]) / 10).toFixed(1)), error: say[name] };
    const all = new Float32Array(buf.length * 4); for (let i = 0; i < 4; i++) { const d = buf.getChannelData(i); for (let j = 0; j < d.length; j++) all[j * 4 + i] = d[j]; }
    for (let at = 0; at < all.length; at += 2e6) await fetch(`${HERE}put?name=${name}&at=${at}`, { method: 'POST', body: new Blob([all.slice(at, at + 2e6)]) });
  }
  const once = (name, f, s = 1.6) => render('fx-' + name, s, (() => { let done = false; return (x, t) => { if (!done && t >= 0.1) { done = true; f(x); } }; })());
  const me = (o = {}) => ({ speed: 23, mode: 'ground', ground: { kind: 'road' }, slide: 0, boosting: false, rail: null, balance: 0, finished: false, steer: 0, ...o, ...(o.on ? { ground: { kind: o.on } } : {}) }), FAR = { gap: 99, pan: 0 }, NONE = { sea: 0, tunnel: 0 };
  const E = { pop: { kind: 'pop', clean: false }, popClean: { kind: 'pop', clean: true }, landSoft: { kind: 'land', hard: 3, clean: false }, land: { kind: 'land', hard: 8, clean: false }, landHard: { kind: 'land', hard: 14, clean: false }, landClean: { kind: 'land', hard: 6, clean: true }, grind: { kind: 'grind', rail: { kind: 'rail' } }, offRail: { kind: 'offRail' }, bail: { kind: 'bail', vx: 0, vy: 0, vz: 0 }, trick1: { kind: 'trick', name: 'a', points: 90, count: 1 }, trick5: { kind: 'trick', name: 'a', points: 90, count: 5 }, bankSmall: { kind: 'banked', points: 90, boost: 0.06 }, bankBig: { kind: 'banked', points: 2000, boost: 0.75 }, lost: { kind: 'lost' }, clean: { kind: 'clean' }, tipped: { kind: 'tip', points: 90 }, near: { cue: 'near', pan: 0.7 }, shove: { kind: 'shove', hit: false, side: 1 }, shoveHit: { kind: 'shove', hit: true, side: 1 }, knockBin: { kind: 'knock', block: { kind: 'bin' } }, knockCrate: { kind: 'knock', block: { kind: 'crate' } }, scrape: { kind: 'scrape' }, push: { kind: 'push' }, respawn: { kind: 'respawn' }, fork: { kind: 'fork', route: 1 } };
  const fire = (s, e) => (e.cue ? s.cue(e.cue, e.pan) : s.event(e, 1, 0, true));
  for (const [k, e] of Object.entries(E)) await once(k, (s) => fire(s, e)); for (const q of ['tip', 'gain', 'loss', 'full', 'empty', 'manual', 'side', 'refuse', 'close', 'final', 'unlock', 'medal', 'win', 'podium', 'lose', 'done', 'pause', 'resume']) await once('cue-' + q, (s) => s.cue(q, 0), 3); await once('landFar', (s) => s.event(E.land, 0.1, 0.5, false)); await once('horn', (s) => s.horn(1, 0)); await once('beep', (s) => s.beep(false)); await once('beepGo', (s) => s.beep(true)); await once('tick', (s) => s.tick()); await once('choose', (s) => s.choose()); await once('thud', (s) => s.thud(1));
  await render('fx-boost', 1.6, (s, t, dt) => s.ride(me({ boosting: t > 0.1, speed: 0 }), dt, FAR, 1, NONE));
  await render('fx-flicker', 2.6, (s, t, dt) => s.ride(me({ boosting: t > 0.1 && Math.floor(t * 20) % 2 === 0, speed: 0 }), dt, FAR, 1, NONE));
  await render('fx-scrapes', 1.6, (s, t) => { if (t > 0.1 && t < 0.6) { s.event(E.scrape, 1, 0, true); s.event(E.scrape, 1, 0, true); } });
  const hold = (name, o, car = FAR, near = NONE, slow = 1) => render('run-' + name, 5, (s, t, dt) => s.ride(me(o), dt, car, slow, near));
  await hold('still', { speed: 0 }); await hold('road10', { speed: 10 }); await hold('road23', {}); await hold('road31', { speed: 31, boosting: true }); for (const k of ['walk', 'stairs', 'wood', 'ramp', 'roof', 'canal', 'top', 'ice', 'snow', 'metal', 'stone']) await hold(k, { on: k }); await hold('air', { mode: 'air' }); await hold('slide', { slide: 1, speed: 18 }); await hold('grindRail', { mode: 'grind', rail: { kind: 'rail' }, balance: 0.2 }); await hold('grindLedge', { mode: 'grind', rail: { kind: 'ledge' } }); await hold('engine', { speed: 0 }, { gap: 4, pan: 0 }); await hold('sea', { speed: 0 }, FAR, { sea: 1, tunnel: 0 }); await hold('tunnel', {}, FAR, { sea: 0, tunnel: 1 }); await hold('slow', { mode: 'air' }, FAR, NONE, 0.36);
  // What is heard around each course, standing still and at speed. The bells and gulls need a while.
  for (const p of ['harbour', 'neon', 'alps', 'isle']) { await render('run-air-' + p, 14, (s, t, dt) => s.ride(me({ speed: 0 }), dt, FAR, 1, NONE), { place: p }); await render('run-at-' + p, 6, (s, t, dt) => s.ride(me(), dt, FAR, 1, NONE), { place: p }); }
  // With "Sound" at 0 only the music is left, and nothing at all with that at 0 too.
  await render('silent', 6, (s, t, dt) => { s.ride(me({ boosting: true, slide: 1 }), dt, { gap: 3, pan: 0 }, 1, { sea: 1, tunnel: 1 }); if (t % 0.5 < dt) { for (const e of Object.values(E)) fire(s, e); for (const q of ['full', 'unlock', 'win']) s.cue(q); s.horn(1, 0); s.beep(true); s.tick(); s.choose(); s.thud(1); } }, { own: 0 });
  // The board stops being ridden, as when the results come up and nobody calls quiet().
  await render('left', 8, (s, t, dt) => { if (t < 3) s.ride(me(), dt, FAR, 1, NONE); });
  for (const m of [0, 1, 2]) await render('mood' + m, 34, null, { music: m });
  for (const p of ['harbour', 'neon', 'alps', 'isle']) for (const m of [1, 2, 3]) await render(`song-${p}-${m}`, 26, null, { music: m, place: p });
  // The menu's music, then Go at 6.3 s, the last stretch at 16.
  await render('go', 26, (() => { let went = false; return (s, t) => { if (t > 6.3 && !went) { went = true; s.music.mood(1); s.beep(true); } if (t > 16) s.music.mood(3); }; })(), { music: 0 });
  await render('moods', 34, (s, t) => s.music.mood(t < 7 ? 0 : t < 16 ? 1 : t < 25 ? 2 : 1), { music: 0 });
  await render('muffle', 20, (s, t) => s.music.muffle(t < 5 ? 0 : t < 10 ? 0.576 : t < 15 ? 0.8 : 0), { music: 1 });
  await render('stall02', 12, null, { music: 2, stall: [6, 6.42] }); await render('stall3', 12, null, { music: 2, stall: [4, 7] });
  // A typical moment, whole and in parts.
  const events = [[4, 'pop'], [5, 'landClean'], [6.2, 'trick1'], [7.4, 'bankBig'], [8.6, 'near'], [9.6, 'land'], [10.6, 'knockBin'], [11.6, 'shoveHit'], [12.6, 'landHard'], [14, 'bail']], moment = (bed, fx) => { let i = 0; return (s, t, dt) => { if (bed) s.ride(me(), dt, FAR, 1, NONE); while (fx && i < events.length && t >= events[i][0]) fire(s, E[events[i++][1]]); }; };
  await render('mix-bed', 16, moment(true, false)); await render('mix-music', 16, null, { music: 1 }); await render('mix-music2', 16, null, { music: 2 }); await render('mix-back', 16, moment(true, false), { music: 1 }); await render('mix-fx', 16, moment(false, true)); await render('mix-cues', 16, (() => { let i = 0; const l = ['tip', 'gain', 'loss', 'full', 'empty', 'manual', 'side', 'refuse', 'close', 'final']; return (s, t) => { if (i < l.length && t >= 1 + i * 1.4) s.cue(l[i++], 0); }; })()); await render('mix-all', 16, moment(true, true), { music: 1 });
  await render('mix-worst', 10, (() => { let k = 0; return (s, t, dt) => { const g = Math.floor(t * 2) % 3; s.ride(me({ speed: 31, boosting: true, slide: 1, mode: g === 1 ? 'grind' : 'ground', rail: { kind: 'rail' }, on: 'stairs' }), dt, { gap: 3, pan: 0 }, 1, { sea: 1, tunnel: 1 }); if (Math.floor(t * 2) > k) { k++; for (const n of ['landHard', 'bail', 'bankBig', 'knockBin', 'shoveHit', 'pop', 'near']) fire(s, E[n]); s.horn(1, 0); s.thud(1); } }; })(), { music: 2 });
  // Moments at which several things happen at once, over the ride and the music. What the game plays for each stands in main.ts, `heard`.
  const at = (list, music = 1) => [4, (() => { let i = 0; return (s, t, dt) => { s.ride(me(), dt, FAR, 1, NONE); while (i < list.length && t >= 2 + list[i][0]) fire(s, list[i++][1]); }; })(), { music }];
  await render('at-clean', ...at([[0, { kind: 'trick', name: 'Kickflip', points: 100, count: 1 }], [0, E.landClean], [0, E.clean], [0, { kind: 'trick', name: 'Clean Landing', points: 70, count: 2 }]])); await render('at-tip', ...at([[0, E.tipped]])); await render('at-refuse', ...at([[0, { cue: 'refuse' }]])); await render('at-near', ...at([[0, { kind: 'trick', name: 'Near Miss', points: 120, count: 2 }], [0, E.near]])); await render('at-full', ...at([[0, E.bankBig]])); await render('at-finish', ...at([[0.4, { cue: 'win' }]], 2)); await render('at-nothing', ...at([]));
  // Two minutes of race.
  await render('race', 126, (() => { let next = 5, k = 0; const names = Object.keys(E); return (s, t, dt) => { const g = t % 11, air = g > 4 && g < 5, on = ['road', 'road', 'walk', 'stairs', 'road', 'wood', 'canal'][Math.floor(t / 9) % 7], boost = t % 25 > 21; s.ride(me({ speed: t < 3 ? 0 : boost ? 30 : 23, boosting: boost, mode: air ? 'air' : g > 8 && g < 10 ? 'grind' : 'ground', rail: { kind: 'rail' }, slide: g > 6 && g < 7 ? 1 : 0, on }), dt, { gap: 99 - (t % 20) * 5, pan: 0 }, 1, { sea: t > 110 ? 1 : 0, tunnel: t > 95 && t < 105 ? 1 : 0 }); s.music.mood(t < 3 ? 0 : boost || t > 108 ? 2 : 1); if (t > next) { next += 0.9; fire(s, E[names[k++ % names.length]]); } }; })(), { music: 0 });
  await render('song', 126, (s, t) => s.music.mood(1), { music: 1 });
  return log;
};

await turn(); const browser = await chromium.launch({ channel: 'chrome', headless: true, args: ['--mute-audio', '--autoplay-policy=no-user-gesture-required'] });
const stop = setTimeout(() => { console.log('TIMEOUT'); browser.close().finally(() => process.exit(1)); }, +(process.env.LIMIT ?? 240000));
try {
  const page = await browser.newPage(), parts = {}; page.on('pageerror', (e) => console.log('[pageerror]', e.message)); page.on('console', (m) => { if (['error', 'warning'].includes(m.type())) console.log(m.text().slice(0, 400)); });
  await page.route(HERE + '**', async (r) => { const u = new URL(r.request().url()); if (u.pathname === '/sound.js') return r.fulfill({ contentType: 'text/javascript', body: code }); if (u.pathname === '/put') { (parts[u.searchParams.get('name')] ??= []).push(r.request().postDataBuffer()); return r.fulfill({ body: 'ok' }); } return r.fulfill({ contentType: 'text/html', body: '<!doctype html><title>audio</title>' }); });
  await page.goto(HERE); const t = Date.now(), log = await page.evaluate(bench, { HERE, only: only ? only.split(',') : [] }); console.log('rendered in', Date.now() - t, 'ms');
  for (const [n, p] of Object.entries(parts)) writeFileSync(`${out}/${n}.f32`, Buffer.concat(p)); writeFileSync(`${out}/log${only ? '-part' : ''}.json`, JSON.stringify(log, null, 1)); for (const [n, l] of Object.entries(log)) if (l.error) console.log(n, l.error);
} catch (e) { console.log(String(e).slice(0, 900)); process.exitCode = 1; } finally { clearTimeout(stop); await browser.close(); }
