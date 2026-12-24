import { clamp, smooth } from "../sim/math";
import type { Event, Skater } from "../sim/skater";
import type { Ground } from "../sim/course";
import { Music } from "./music";

/** How each surface sounds under the wheels: how loud and bright it rolls, how much water hisses, and the joints that click past. `thump` is the pitch of something hollow underneath. */
interface Feel { roll: number; bright: number; wet: number; each: number; tap: number; click: number; thump?: number }
const FEEL: Record<Ground["kind"], Feel> = {
  road: { roll: 1, bright: 1, wet: 1, each: 9, tap: 1250, click: 0.5 }, walk: { roll: 0.95, bright: 1.15, wet: 0.8, each: 2.6, tap: 1500, click: 0.8 }, stairs: { roll: 0.8, bright: 1.3, wet: 0.7, each: 1, tap: 1000, click: 1.5, thump: 130 },
  wood: { roll: 1.1, bright: 0.7, wet: 0.3, each: 1.4, tap: 560, click: 0.9, thump: 98 }, ramp: { roll: 1.25, bright: 0.75, wet: 0.2, each: 1.2, tap: 620, click: 0.8, thump: 120 }, top: { roll: 0.9, bright: 1.5, wet: 0.2, each: 1.1, tap: 1900, click: 0.7, thump: 185 },
  roof: { roll: 1.05, bright: 0.6, wet: 0.5, each: 4, tap: 700, click: 0.7, thump: 82 }, canal: { roll: 0.95, bright: 1.25, wet: 1.3, each: 5, tap: 1400, click: 0.6 },
};
/** D F G A C, the notes the music is built on, so that no cue clashes with it. */
const LADDER = [587.3, 698.5, 784, 880, 1046.5, 1174.7, 1396.9, 1568, 1760], REST: Partial<Record<Event["kind"], number>> = { scrape: 0.13, knock: 0.05, near: 0.15, push: 0.25 };
type Name = "roll" | "wet" | "wind" | "slide" | "rail" | "ledge" | "engine" | "sea" | "tunnel";
interface Loop { src: AudioBufferSourceNode; filter: BiquadFilterNode; gain: GainNode; pan: StereoPannerNode | null; end: AudioNode; live: boolean; since: number }

/** A stretch of noise shaped by `f` that ends exactly where it begins: the shaping first runs over the last third of a second, so it starts in the state it will end in. All come out equally strong. Dull sounds need only half the samples. */
function round(rate: number, seconds: number, f: (white: number, at: number, i: number) => number) {
  const n = Math.round(rate * seconds), b = new AudioBuffer({ length: n, sampleRate: rate }), d = b.getChannelData(0), w = new Float32Array(n); for (let i = 0; i < n; i++) w[i] = Math.random() * 2 - 1;
  for (let i = n - Math.round(rate / 3); i < n; i++) f(w[i], i / n, i); for (let i = 0; i < n; i++) d[i] = f(w[i], i / n, i);
  let m = 0, p = 0; for (const v of d) m += v / n; for (const v of d) p += (v - m) ** 2 / n; const g = 0.25 / Math.sqrt(p || 1); for (let i = 0; i < n; i++) d[i] = (d[i] - m) * g; return b;
}
/** Things that ring: each mode is a pitch, how long it rings in seconds, and how strongly. */
function ringing(rate: number, modes: [number, number, number][]) { const m = modes.map(([f, t, g]) => { const r = Math.exp(-1 / (t * rate)); return { a: 2 * r * Math.cos((2 * Math.PI * f) / rate), b: r * r, g: g * Math.sqrt(1 - r * r) * Math.sin((2 * Math.PI * f) / rate), y: 0, z: 0 }; }); return (x: number) => { let s = 0; for (const q of m) { const y = q.a * q.y - q.b * q.z + x * q.g; q.z = q.y; q.y = y; s += y; } return s; }; }
const pole = (rate: number, hz: number) => { const k = 1 - Math.exp((-2 * Math.PI * hz) / rate); let y = 0; return (x: number) => (y += (x - y) * k); }, TAU = Math.PI * 2;

/** Every sound is made here, from noise and oscillators. No recordings. */
export class Sound {
  private ctx: AudioContext | null = null; music: Music | null = null; volume = 0.8; musicVolume = 0.6;
  /** out is everything; under is the music and the running sounds, which step aside for a moment when something hits; fx is what happens once. */
  private out!: GainNode; private under!: GainNode; private bed!: GainNode; private fx!: GainNode; private wetGain!: GainNode;
  private white!: AudioBuffer; private loops!: Record<Name, Loop>; private last = new Map<AudioParam, number>(); private heard = new Map<string, number>(); private step = 0; private tapped = 0; private fed = -1; private boosted = -9; private spent: [until: number, node: AudioNode][] = [];

  /** Browsers only allow sound after a key or click. */
  wake() {
    if (this.ctx) { if (this.ctx.state !== "running" && !document.hidden) void this.ctx.resume(); return; }
    const c = (this.ctx = new AudioContext({ latencyHint: "interactive" })), R = c.sampleRate;
    // The browser's compressor turns itself up again by a fixed amount, which `trim` takes back. The curve after it is a true ceiling: a straight line up to 0.7, then bending towards 0.92.
    const limit = new DynamicsCompressorNode(c, { threshold: -6, knee: 0, ratio: 12, attack: 0.002, release: 0.14 }), trim = new GainNode(c, { gain: 10 ** ((-0.6 * 6 * (1 - 1 / 12)) / 20) }), curve = new Float32Array(4097); for (let i = 0; i < 4097; i++) { const x = i / 2048 - 1, a = Math.abs(x); curve[i] = Math.sign(x) * (a < 0.7 ? a : 0.7 + 0.22 * Math.tanh((a - 0.7) / 0.22)); }
    this.out = new GainNode(c, { gain: this.volume }); this.out.connect(limit).connect(trim).connect(new WaveShaperNode(c, { curve })).connect(c.destination);
    this.under = new GainNode(c); this.under.connect(this.out); this.bed = new GainNode(c, { gain: 0 }); this.bed.connect(this.under); this.fx = new GainNode(c); this.fx.connect(this.out);
    const ir = new AudioBuffer({ length: Math.round(R * 1.2), sampleRate: R, numberOfChannels: 2 }); for (let k = 0; k < 2; k++) { const d = ir.getChannelData(k), dull = pole(R, 5200); for (let i = 0; i < d.length; i++) d[i] = dull(Math.random() * 2 - 1) * (1 - i / d.length) ** 3.2 * Math.min(1, i / 90); }
    const room = new ConvolverNode(c, { buffer: ir }); this.wetGain = new GainNode(c, { gain: 0.06 }); this.fx.connect(room).connect(this.wetGain).connect(this.out); this.bed.connect(room);

    this.white = round(R, 2, (w) => w); const D = 24000, a = pole(D, 320), b = pole(D, 70), p = pole(D, 700), p2 = pole(D, 90), sea = pole(D, 420), sub = pole(D, 60), en = pole(D, 300);
    // Soft wheels on asphalt: a grainy rumble without the depths, which only eat room. Wind comes in gusts. The engine is the pitch of its firing and the pipes above it.
    const roll = round(D, 2.3, (w, t) => { const y = a(w); return (y - b(y)) * (1 + 0.22 * Math.sin(TAU * 13 * t) + 0.16 * Math.sin(TAU * 29 * t)); }), wind = round(D, 5.3, (w, t) => { const y = p(w); return (y - p2(y)) * (1 + 0.28 * Math.sin(TAU * 2 * t) + 0.2 * Math.sin(TAU * 5 * t + 1)); }), waves = round(D, 7.1, (w, t) => { const y = sea(w); return (y - sub(y)) * (0.6 + 0.4 * Math.sin(TAU * t) + 0.25 * Math.sin(TAU * 3 * t + 2)); });
    const engine = round(D, 1, (w, t) => { let s = en(w) * 1.2; for (let k = 1; k < 13; k++) s += (Math.sin(TAU * 46 * k * t + k * k) * (k % 2 ? 0.7 : 1)) / k ** 0.8; return s * (1 + 0.12 * Math.sin(TAU * 11 * t)); });
    // Trucks on steel: a rough edge drags over it and the rail rings at pitches that belong to no chord. Stone rings far shorter and grates more.
    const chatter = (often: number, rough: number) => (w: number, i: number) => w * rough * (0.6 + 0.4 * Math.sin(i * 0.0061) ** 2) + (Math.abs(w) > 1 - often ? w * 9 : 0), steel = ringing(R, [[517, 0.01, 0.6], [1183, 0.016, 0.8], [1931, 0.012, 1], [2874, 0.009, 0.9], [4127, 0.006, 0.8], [5630, 0.004, 0.6]]), stone = ringing(R, [[410, 0.006, 1], [930, 0.005, 1], [2150, 0.003, 1.1], [3700, 0.002, 0.8]]), hard = chatter(0.0016, 0.55), grate = chatter(0.004, 0.8);
    const rail = round(R, 2.9, (w, _, i) => steel(hard(w, i)) + w * 0.12), ledge = round(R, 2.6, (w, _, i) => stone(grate(w, i)) + w * 0.1);
    const loop = (buffer: AudioBuffer, type: BiquadFilterType, frequency: number, Q = 0.7, place = false): Loop => { const src = new AudioBufferSourceNode(c, { buffer, loop: true }), filter = new BiquadFilterNode(c, { type, frequency, Q }), gain = new GainNode(c, { gain: 0 }), pan = place ? new StereoPannerNode(c) : null; src.connect(filter).connect(gain); if (pan) gain.connect(pan); src.start(0, Math.random() * buffer.duration); return { src, filter, gain, pan, end: pan ?? gain, live: false, since: 0 }; };
    this.loops = { roll: loop(roll, "lowpass", 400), wet: loop(this.white, "bandpass", 2600, 0.6), wind: loop(wind, "bandpass", 500, 0.4), slide: loop(this.white, "bandpass", 900, 1.6), rail: loop(rail, "highpass", 380), ledge: loop(ledge, "highpass", 260), engine: loop(engine, "lowpass", 500, 0.7, true), sea: loop(waves, "lowpass", 700), tunnel: loop(roll, "bandpass", 170, 1.2) };
    this.music = new Music(c, this.under, this.white); this.music.volume(this.musicVolume);
    // A hidden tab runs its timers once a second, which would chop the music up. Better silent, and carry on afterwards.
    document.addEventListener("visibilitychange", () => { this.out.gain.cancelScheduledValues(c.currentTime); this.out.gain.setTargetAtTime(document.hidden ? 0 : this.volume, c.currentTime, 0.03); if (document.hidden) setTimeout(() => { if (document.hidden) void c.suspend(); }, 150); else void c.resume(); });
  }
  volumes(all: number, music: number) { this.volume = all; this.musicVolume = music; if (this.ctx) this.out.gain.setTargetAtTime(all, this.ctx.currentTime, 0.05); this.music?.volume(music); }
  /** Glides to a value. Called every frame, so it does nothing when the value has hardly moved. */
  private set(p: AudioParam, v: number, t = 0.04) { const was = this.last.get(p); if (was !== undefined && Math.abs(was - v) <= Math.abs(was) * 0.004) return; this.last.set(p, v); p.setTargetAtTime(v, this.ctx!.currentTime, t); }
  /** Loudness of a running sound. One that has been silent for a second is unplugged and costs nothing. */
  private level(l: Loop, v: number, t = 0.04) { const now = this.ctx!.currentTime; if (v > 0.0005) { if (!l.live) { l.live = true; l.end.connect(this.bed); } l.since = now; } else { v = 0; if (l.live && now - l.since > 1) { l.live = false; l.end.disconnect(); } } this.set(l.gain.gain, v, t); }
  quiet() { if (!this.ctx) return; const now = this.ctx.currentTime; this.bed.gain.cancelScheduledValues(now); this.bed.gain.setTargetAtTime(0, now, 0.08); this.fed = -1; }
  /** The music and the rolling make room for something loud. */
  private duck(k: number) { if (!this.ctx || k < 0.05) return; const g = this.under.gain, t = this.ctx!.currentTime; g.cancelScheduledValues(t); g.setTargetAtTime(1 - k, t, 0.006); g.setTargetAtTime(1, t + 0.1, 0.12); }

  private hit(o: { noise?: number; freq?: number; to?: number; type?: BiquadFilterType; q?: number; tone?: number; toneTo?: number; wave?: OscillatorType; gain?: number; time: number; delay?: number; pan?: number; attack?: number }) {
    const c = this.ctx; if (!c) return; const t = c.currentTime + (o.delay ?? 0), a = o.attack ?? 0.0015, end = t + Math.max(o.time, a + 0.01), side = clamp(o.pan ?? 0, -1, 1); let to: AudioNode = this.fx, k = Math.SQRT1_2; this.spent = this.spent.filter(([until, node]) => until > c.currentTime || node.disconnect()); if (side) { const p = new StereoPannerNode(c, { pan: side }); p.connect(this.fx); to = p; k = 1; this.spent.push([end + 0.1, p]); }
    const env = (peak: number) => { const g = new GainNode(c, { gain: 0 }), top = Math.max(0.0005, peak * k); g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(top, t + a); g.gain.exponentialRampToValueAtTime(0.0004, end); g.gain.linearRampToValueAtTime(0, end + 0.015); g.connect(to); this.spent.push([end + 0.1, g]); return g; };
    if (o.noise) { const s = new AudioBufferSourceNode(c, { buffer: this.white, loop: true }), f0 = o.freq ?? 1000, f = new BiquadFilterNode(c, { type: o.type ?? "bandpass", frequency: f0, Q: o.q ?? 0.8 }); if (o.to) { f.frequency.setValueAtTime(f0, t); f.frequency.exponentialRampToValueAtTime(o.to, end); } s.connect(f).connect(env(o.noise * 2)); s.start(t, Math.random()); s.stop(end + 0.02); }
    if (o.tone) { const s = new OscillatorNode(c, { type: o.wave ?? "sine", frequency: o.tone }); if (o.toneTo) { s.frequency.setValueAtTime(o.tone, t); s.frequency.exponentialRampToValueAtTime(o.toneTo, end); } s.connect(env(o.gain ?? 0.3)); s.start(t); s.stop(end + 0.02); }
  }
  /** A clear little bell, for good news. */
  private note(f: number, gain: number, time: number, delay = 0) { this.hit({ tone: f, gain, time, delay, wave: "triangle", attack: 0.003 }); this.hit({ tone: f * 3, gain: gain * 0.3, time: time * 0.4, delay }); }
  /** What happened to a skater, as heard from the player's place. */
  event(e: Event, near: number, pan: number, mine: boolean) {
    if (!this.ctx || near < 0.03) return; const n = near, now = this.ctx.currentTime, gap = REST[e.kind]; if (gap) { const k = e.kind + mine; if (now - (this.heard.get(k) ?? -9) < gap) return; this.heard.set(k, now); }
    switch (e.kind) {
      case "pop": this.duck(0.3 * n); this.hit({ noise: 1.3 * n, freq: 3300, to: 1300, q: 0.9, time: 0.05, pan }); this.hit({ tone: 430, toneTo: 210, gain: 0.55 * n, time: 0.07, wave: "triangle", pan }); this.hit({ tone: 190, toneTo: 85, gain: 0.6 * n, time: 0.1, pan }); if (e.clean && mine) this.note(1174.7, 0.11, 0.3, 0.02); break;
      case "land": { const k = clamp(e.hard / 13, 0.3, 1) * n; this.duck(0.5 * k); this.hit({ tone: 170, toneTo: 52, gain: 0.95 * k, time: 0.18, pan }); this.hit({ noise: 0.75 * k, freq: 1900, to: 500, time: 0.09, pan }); this.hit({ tone: 340, toneTo: 190, gain: 0.35 * k, time: 0.07, wave: "triangle", pan }); this.hit({ noise: 0.5 * k, freq: 3400, time: 0.045, delay: 0.038, pan }); if (e.clean && mine) { this.note(880, 0.13, 0.35, 0.05); this.note(1174.7, 0.13, 0.4, 0.11); } break; }
      case "grind": this.duck(0.3 * n); this.hit({ noise: 0.7 * n, freq: 3600, to: 2200, q: 1.5, time: 0.1, pan }); this.hit({ tone: 240, toneTo: 130, gain: 0.4 * n, time: 0.08, pan }); if (e.rail.kind !== "ledge" && e.rail.kind !== "bench") for (const [f, g, t] of [[1183, 0.2, 0.4], [1931, 0.16, 0.3], [2874, 0.1, 0.22]]) this.hit({ tone: f, gain: g * n, time: t, pan }); break;
      case "offRail": for (const [f, g] of [[1090, 0.16], [1780, 0.11]]) this.hit({ tone: f, gain: g * n, time: 0.28, pan }); this.hit({ noise: 0.3 * n, freq: 2800, time: 0.04, pan }); break;
      case "bail": this.duck(0.6 * n); this.hit({ noise: 0.9 * n, freq: 1500, to: 220, time: 0.32, pan }); this.hit({ tone: 125, toneTo: 42, gain: 0.95 * n, time: 0.28, pan }); for (const d of [0.17, 0.34, 0.52]) { this.hit({ noise: 0.55 * n, freq: 2300 - d * 1500, time: 0.07, delay: d, q: 1.4, pan }); this.hit({ tone: 230 - d * 160, toneTo: 110 - d * 60, gain: 0.4 * n, time: 0.1, delay: d, pan }); } break;
      case "trick": if (mine) this.note(LADDER[clamp(e.count - 1, 0, LADDER.length - 1)], 0.24, 0.26); break;
      case "banked": if (mine) { this.duck(0.2); for (const [i, f] of [587.3, 698.5, 880, 1174.7].entries()) if (i < 2 + e.boost * 8) this.note(f, 0.23, 0.42, i * 0.06); } break;
      case "lost": if (mine) { this.hit({ tone: 440, toneTo: 293.7, gain: 0.2, time: 0.2, wave: "triangle" }); this.hit({ tone: 293.7, toneTo: 146.8, gain: 0.24, time: 0.42, delay: 0.13, wave: "triangle" }); } break;
      case "near": if (mine) { this.duck(0.25); this.hit({ noise: 1.1, freq: 700, to: 3000, q: 1, time: 0.3, attack: 0.1 }); this.hit({ tone: 180, toneTo: 330, gain: 0.16, time: 0.24, attack: 0.08 }); } break;
      case "shove": this.hit({ noise: 0.5 * n, freq: 700, to: 2000, time: 0.14, attack: 0.04, pan }); if (e.hit) { this.duck(0.45 * n); this.hit({ tone: 165, toneTo: 62, gain: 0.8 * n, time: 0.14, delay: 0.03, pan }); this.hit({ noise: 0.7 * n, freq: 1100, time: 0.08, delay: 0.03, pan }); } break;
      case "knock": { const bin = e.block.kind === "bin"; this.duck(0.35 * n); this.hit({ noise: 0.7 * n, freq: bin ? 1600 : 1100, to: 500, time: 0.18, pan }); this.hit({ tone: 210, toneTo: 100, gain: 0.5 * n, time: 0.12, pan }); for (const f of bin ? [610, 947, 1430] : [330, 520]) this.hit({ tone: f * (0.95 + Math.random() * 0.1), gain: (bin ? 0.13 : 0.22) * n, time: bin ? 0.45 : 0.1, pan }); break; }
      case "scrape": this.hit({ noise: 0.5 * n, freq: 1500, to: 900, time: 0.17, q: 1.2, attack: 0.01, pan }); break;
      case "push": this.hit({ noise: 0.3 * n, freq: 1100, to: 420, time: 0.18, attack: 0.05, pan }); break;
      case "respawn": if (mine) { this.hit({ noise: 0.3, freq: 500, to: 1900, time: 0.3, attack: 0.14 }); this.note(587.3, 0.1, 0.3, 0.12); } break;
      default: // A fork only says which way was taken; the ground says the rest.
    }
  }
  horn(near: number, pan: number) { for (const f of [392, 494]) for (const d of [0, 0.2]) this.hit({ tone: f, gain: 0.15 * near, time: 0.17, attack: 0.008, delay: d, wave: "sawtooth", pan }); }
  beep(last: boolean) { this.note(last ? 880 : 440, 0.24, last ? 0.7 : 0.2); if (last) this.note(1174.7, 0.16, 0.7); }
  tick() { this.hit({ noise: 0.15, freq: 2600, time: 0.03, q: 2 }); this.hit({ tone: 440, gain: 0.08, time: 0.06, wave: "triangle" }); }
  choose() { this.note(587.3, 0.13, 0.2); this.note(880, 0.13, 0.25, 0.05); }
  thud(k: number) { this.duck(0.3 * k); this.hit({ tone: 150, toneTo: 52, gain: 0.5 * k, time: 0.13 }); this.hit({ noise: 0.4 * k, freq: 1000, time: 0.08 }); }

  /** The running sounds of the player's own board, and what is around them. */
  ride(s: Skater, dt: number, car: { gap: number; pan: number }, slow: number, near: { sea: number; tunnel: number }) {
    if (!this.ctx) return; const L = this.loops, now = this.ctx.currentTime, v = s.speed, on = s.mode === "ground" ? 1 : 0, feel = FEEL[s.ground.kind] ?? FEEL.road, S = 0.35 + 0.65 * slow, fast = clamp(v / 26, 0, 1.2);
    // Fades by itself when nobody calls this any more: after the finish, in a replay, or when frames stop.
    if (now - this.fed > 0.1 || this.fed < 0) { this.fed = now; const g = this.bed.gain; g.cancelScheduledValues(now); g.setTargetAtTime(1, now, 0.05); g.setTargetAtTime(0, now + 0.35, 0.12); }
    this.level(L.roll, on * fast * feel.roll * 0.17); this.set(L.roll.filter.frequency, (220 + v * 42) * feel.bright * S); this.level(L.wet, on * fast ** 1.5 * feel.wet * 0.026); this.set(L.wet.filter.frequency, (1500 + v * 60) * S);
    this.level(L.wind, smooth(7, 34, v) * 0.125 + (s.mode === "air" ? 0.035 : 0) + (s.boosting ? 0.04 : 0)); this.set(L.wind.filter.frequency, (300 + v * 24 + (s.boosting ? 350 : 0)) * S);
    this.level(L.slide, on * Math.abs(s.slide) * smooth(3, 16, v) * 0.55); this.set(L.slide.filter.frequency, (850 + v * 26) * S);
    const g = s.mode === "grind" ? 1 : 0, dull = s.rail?.kind === "ledge" || s.rail?.kind === "bench", rate = (0.82 + v * 0.008 + s.balance * 0.05 + Math.sin(now * 11) * 0.012 + Math.sin(now * 27) * 0.008) * S; this.level(L.rail, g && !dull ? 0.2 : 0, 0.02); this.level(L.ledge, g && dull ? 0.2 : 0, 0.02); if (g) this.set((dull ? L.ledge : L.rail).src.playbackRate, rate);
    this.level(L.engine, smooth(34, 3, car.gap) * 0.26); this.set(L.engine.pan!.pan, clamp(car.pan, -0.9, 0.9)); this.set(L.engine.src.playbackRate, S); this.level(L.sea, near.sea * 0.09); this.level(L.tunnel, near.tunnel * (0.04 + 0.08 * on * fast)); this.set(this.wetGain.gain, 0.05 + near.tunnel * 0.3, 0.2);
    // With an almost empty meter the boost flickers on and off, so the cue waits for a real pause.
    if (s.boosting) { if (now - this.boosted > 1) { this.duck(0.25); this.hit({ noise: 0.8, freq: 500, to: 3200, q: 0.8, time: 0.55, attack: 0.12 }); this.hit({ tone: 146.8, toneTo: 440, gain: 0.26, time: 0.45, attack: 0.05, wave: "triangle" }); } this.boosted = now; }
    // Joints between slabs, planks and steps click under the wheels: front pair, then back pair. At speed they come too fast to tell apart, so they are thinned out.
    if (on) { this.step += v * dt * slow; if (this.step > feel.each) { this.step %= feel.each; if (now - this.tapped > 0.085) { this.tapped = now; const q = clamp(v / 20, 0.1, 1) * feel.click, wide = feel.each / Math.max(1, v) > 0.11; for (const d of wide ? [0, 0.67 / Math.max(6, v)] : [0]) this.hit({ noise: 0.17 * q * (0.8 + Math.random() * 0.4), freq: feel.tap * S, time: 0.03, q: 1.4, delay: d }); if (feel.thump) this.hit({ tone: feel.thump * S, gain: 0.13 * q, time: 0.07 }); } } }
  }
}
