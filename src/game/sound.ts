import { clamp, smooth } from "../sim/math";
import type { Event, Skater } from "../sim/skater";
import type { Ground } from "../sim/course";
import type { Ambience } from "../courses";
import { Music } from "./music";
import { type Made, type Noise, NOISES } from "./noises";
import { SONGS } from "./songs";

/** How each surface sounds under the wheels: how loud and bright it rolls, how much water hisses, and the joints that click past. `thump` is the pitch of something hollow underneath, `own` a rolling sound that only this ground has. */
interface Feel { roll: number; bright: number; wet: number; each: number; tap: number; click: number; thump?: number; own?: [Rough, number] }
type Rough = "plank" | "crunch" | "glass" | "plate" | "slabs";
const FEEL: Record<Ground["kind"], Feel> = {
  road: { roll: 1, bright: 1, wet: 1, each: 9, tap: 1250, click: 0.5 }, walk: { roll: 0.95, bright: 1.15, wet: 0.8, each: 2.6, tap: 1500, click: 0.8 }, stairs: { roll: 0.8, bright: 1.3, wet: 0.7, each: 1, tap: 1000, click: 1.5, thump: 130 },
  wood: { roll: 0.6, bright: 0.7, wet: 0.2, each: 1.4, tap: 560, click: 0.9, thump: 98, own: ["plank", 0.12] }, ramp: { roll: 0.85, bright: 0.75, wet: 0.2, each: 1.2, tap: 620, click: 0.8, thump: 120, own: ["plank", 0.1] }, top: { roll: 0.9, bright: 1.5, wet: 0.2, each: 1.1, tap: 1900, click: 0.7, thump: 185 },
  roof: { roll: 1.05, bright: 0.6, wet: 0.5, each: 4, tap: 700, click: 0.7, thump: 82 }, canal: { roll: 0.95, bright: 1.25, wet: 1.3, each: 5, tap: 1400, click: 0.6 },
  ice: { roll: 0.3, bright: 0.6, wet: 0.15, each: 7, tap: 2600, click: 0.3, own: ["glass", 0.075] }, snow: { roll: 0.2, bright: 0.4, wet: 0.1, each: 1e9, tap: 420, click: 0, own: ["crunch", 0.15] }, metal: { roll: 0.5, bright: 1, wet: 0.2, each: 2.4, tap: 1700, click: 0.8, thump: 160, own: ["plate", 0.15] }, stone: { roll: 0.7, bright: 1.05, wet: 0.15, each: 0.9, tap: 1150, click: 1, own: ["slabs", 0.16] },
};
/** What is heard around the courses that don't say so themselves. */
const AROUND: Record<string, Ambience> = { neon: { rain: 0.7, night: 1 }, alps: { wind: 1, bells: 1 }, isle: { cicadas: 1, gulls: 0.8 } };
/** Things that are heard once, along with something seen. */
export type Cue = "tip" | "gain" | "loss" | "full" | "empty" | "manual" | "side" | "refuse" | "near" | "close" | "final" | "unlock" | "medal" | "win" | "podium" | "lose" | "done" | "pause" | "resume";
/** D F G A C, the notes the music is built on, so that no cue clashes with it. */
const LADDER = [587.3, 698.5, 784, 880, 1046.5, 1174.7, 1396.9, 1568, 1760], REST: Partial<Record<Event["kind"], number>> = { scrape: 0.13, knock: 0.05, push: 0.25 };
type Name = "roll" | "wet" | "wind" | "slide" | "rail" | "ledge" | "engine" | "sea" | "tunnel" | "rival";
type Air = "rain" | "night" | "gusts" | "cicadas";
interface Loop { src: AudioBufferSourceNode; filter: BiquadFilterNode; gain: GainNode; pan: StereoPannerNode | null; end: AudioNode; live: boolean; since: number }

const made: Partial<Record<Noise, AudioBuffer>> = {}, keep = (n: Noise, { rate, data }: Made) => { const b = new AudioBuffer({ length: data.length, sampleRate: rate }); b.copyToChannel(data, 0); return (made[n] = b); }, noise = (n: Noise) => made[n] ?? keep(n, NOISES[n]());
const pole = (rate: number, hz: number) => { const k = 1 - Math.exp((-2 * Math.PI * hz) / rate); let y = 0; return (x: number) => (y += (x - y) * k); };


/** Every sound is made here, from noise and oscillators. No recordings. */
export class Sound {
  private ctx: AudioContext | null = null; private asleep: AudioContext | null = null; music: Music | null = null; volume = 0.8; musicVolume = 0.6;
  /** out is everything; under is the music and bed the running sounds, which both step aside (duck) for a moment when something hits; fx is what happens once. All but the music goes through own, the volume of the "Sound" setting. */
  private out!: GainNode; private own!: GainNode; private under!: GainNode; private bed!: GainNode; private aside!: GainNode; private fx!: GainNode; private wetGain!: GainNode;
  private white!: AudioBuffer; private loops!: Record<Name, Loop>; private last = new Map<AudioParam, number>(); private heard = new Map<string, number>(); private step = 0; private tapped = 0; private fed = -1; private boosted = -9; private spent: [until: number, node: AudioNode][] = [];
  private more = new Map<Rough | Air, Loop>(); private make: Record<Rough | Air, () => Loop> | null = null; private around: Ambience = {}; private song = "harbour"; private dead = false; private bell = 2; private gull = 5; private up = 1;

  /** All noises together take half a second to make. So that is done beside the page while the files of the game are on their way. What isn't there by the first key is made then. */
  constructor() { try { const w = new Worker(new URL("./noises.worker.ts", import.meta.url), { type: "module" }); w.onmessage = ({ data: [n, m] }: MessageEvent<[Noise, Made] | [null]>) => { if (!n) w.terminate(); else if (!made[n]) keep(n, m!); }; w.onerror = () => w.terminate(); } catch { /* Then at the first key. */ }
    // The first one makes the browser start its sound program, for which the page stands still: a moment later, then, when the files are on their way. Until a key is pressed it stays asleep.
    setTimeout(() => { if (!this.ctx && !this.dead) try { this.asleep = new AudioContext({ latencyHint: "interactive" }); } catch { /* wake() finds out. */ } }, 200); }

  /** Browsers only allow sound after a key or click. */
  wake() {
    if (this.dead) return; try { this.begin(); this.music?.start(); } catch (e) { // Silent, then. Everything else goes on.
      this.dead = true; this.ctx = null; this.music = null; console.warn("No sound:", e); }
  }
  private begin() {
    if (this.ctx) { if (this.ctx.state !== "running" && !document.hidden) void this.ctx.resume().catch(() => {}); return; }
    const c = (this.ctx = this.asleep ?? new AudioContext({ latencyHint: "interactive" })), rate = c.sampleRate; void c.resume().catch(() => {});
    // The browser's compressor turns itself up again by a fixed amount, which `trim` takes back. The curve after it is a true ceiling: a straight line up to 0.7, then bending towards 0.92.
    const limit = new DynamicsCompressorNode(c, { threshold: -6, knee: 0, ratio: 12, attack: 0.002, release: 0.14 }), trim = new GainNode(c, { gain: 10 ** ((-0.6 * 6 * (1 - 1 / 12)) / 20) }), curve = new Float32Array(4097); for (let i = 0; i < 4097; i++) { const x = i / 2048 - 1, a = Math.abs(x); curve[i] = Math.sign(x) * (a < 0.7 ? a : 0.7 + 0.22 * Math.tanh((a - 0.7) / 0.22)); }
    this.out = new GainNode(c); this.own = new GainNode(c, { gain: this.volume }); this.own.connect(this.out); this.out.connect(limit).connect(trim).connect(new WaveShaperNode(c, { curve })).connect(c.destination);
    this.under = new GainNode(c); this.under.connect(this.out); this.aside = new GainNode(c); this.aside.connect(this.own); this.bed = new GainNode(c, { gain: 0 }); this.bed.connect(this.aside); this.fx = new GainNode(c); this.fx.connect(this.own);
    const ir = new AudioBuffer({ length: Math.round(rate * 1.2), sampleRate: rate, numberOfChannels: 2 }); for (let k = 0; k < 2; k++) { const d = ir.getChannelData(k), dull = pole(rate, 5200); for (let i = 0; i < d.length; i++) d[i] = dull(Math.random() * 2 - 1) * (1 - i / d.length) ** 3.2 * Math.min(1, i / 90); }
    const room = new ConvolverNode(c, { buffer: ir }); this.wetGain = new GainNode(c, { gain: 0.06 }); this.fx.connect(room).connect(this.wetGain).connect(this.own); this.bed.connect(room);

    this.white = noise("white"); const roll = noise("roll"), wind = noise("wind"), waves = noise("waves"), engine = noise("engine"), rail = noise("rail"), ledge = noise("ledge");
    const loop = (buffer: AudioBuffer, type: BiquadFilterType, frequency: number, Q = 0.7, place = false): Loop => { const src = new AudioBufferSourceNode(c, { buffer, loop: true }), filter = new BiquadFilterNode(c, { type, frequency, Q }), gain = new GainNode(c, { gain: 0 }), pan = place ? new StereoPannerNode(c) : null; src.connect(filter).connect(gain); if (pan) gain.connect(pan); src.start(0, Math.random() * buffer.duration); return { src, filter, gain, pan, end: pan ?? gain, live: false, since: 0 }; };
    this.loops = { roll: loop(roll, "lowpass", 400), wet: loop(this.white, "bandpass", 2600, 0.6), wind: loop(wind, "bandpass", 500, 0.4), slide: loop(this.white, "bandpass", 900, 1.6), rail: loop(rail, "highpass", 380), ledge: loop(ledge, "highpass", 260), engine: loop(engine, "lowpass", 500, 0.7, true), rival: loop(roll, "bandpass", 900, 0.6, true), sea: loop(waves, "lowpass", 700), tunnel: loop(roll, "bandpass", 170, 1.2) };
    this.make = { plank: () => loop(noise("plank"), "lowpass", 900), plate: () => loop(noise("plate"), "lowpass", 2600), slabs: () => loop(noise("slabs"), "lowpass", 2200), glass: () => loop(noise("glass"), "highpass", 1500), crunch: () => loop(noise("crunch"), "lowpass", 2200), rain: () => loop(noise("rain"), "lowpass", 7000), night: () => loop(noise("night"), "lowpass", 1100), gusts: () => loop(noise("gusts"), "lowpass", 1500), cicadas: () => loop(noise("cicadas"), "highpass", 2500) };
    this.music = new Music(c, this.under, this.white, this.song); this.music.volume(this.musicVolume);
    // A hidden tab runs its timers once a second, which would chop the music up. Better silent, and carry on afterwards.
    document.addEventListener("visibilitychange", () => { this.out.gain.cancelScheduledValues(c.currentTime); this.out.gain.setTargetAtTime(document.hidden ? 0 : 1, c.currentTime, 0.03); if (document.hidden) setTimeout(() => { if (document.hidden) void c.suspend(); }, 150); else void c.resume(); });
  }
  /** Everything but the music, and the music. */
  volumes(sound: number, music: number) { this.volume = sound; this.musicVolume = music; if (this.ctx) this.own.gain.setTargetAtTime(sound, this.ctx.currentTime, 0.05); this.music?.volume(music); }
  /** The course that is about to be ridden: its song and what is heard around it. */
  place(c: { id: string; ambience?: Ambience }) { this.around = c.ambience ?? AROUND[c.id] ?? {}; this.song = SONGS[c.id] ? c.id : "harbour"; this.up = 2 ** (SONGS[this.song].shift / 12); this.music?.song(this.song); }
  /** Glides to a value. Called every frame, so it does nothing when the value has hardly moved. */
  private set(p: AudioParam, v: number, t = 0.04) { const was = this.last.get(p); if (was !== undefined && Math.abs(was - v) <= Math.abs(was) * 0.004) return; this.last.set(p, v); p.setTargetAtTime(v, this.ctx!.currentTime, t); }
  /** Loudness of a running sound. One that has been silent for a second is unplugged and costs nothing. */
  private level(l: Loop, v: number, t = 0.04) { const now = this.ctx!.currentTime; if (v > 0.0005) { if (!l.live) { l.live = true; l.end.connect(this.bed); } l.since = now; } else { v = 0; if (l.live && now - l.since > 1) { l.live = false; l.end.disconnect(); } } this.set(l.gain.gain, v, t); }
  quiet() { if (!this.ctx) return; const now = this.ctx.currentTime; this.bed.gain.cancelScheduledValues(now); this.bed.gain.setTargetAtTime(0, now, 0.08); this.fed = -1; }
  /** The music and the rolling make room for something loud. */
  private duck(k: number, long = 0.1) { if (!this.ctx || k < 0.05) return; const t = this.ctx!.currentTime; for (const g of [this.under.gain, this.aside.gain]) { g.cancelScheduledValues(t); g.setTargetAtTime(1 - k, t, 0.006); g.setTargetAtTime(1, t + long, 0.12); } }

  private hit(o: { noise?: number; freq?: number; to?: number; type?: BiquadFilterType; q?: number; tone?: number; toneTo?: number; wave?: OscillatorType; gain?: number; time: number; delay?: number; pan?: number; attack?: number; bed?: boolean }) {
    const c = this.ctx; if (!c) return; const t = c.currentTime + (o.delay ?? 0), a = o.attack ?? 0.0015, end = t + Math.max(o.time, a + 0.01), side = clamp(o.pan ?? 0, -1, 1); const main = o.bed ? this.bed : this.fx; let to: AudioNode = main, k = Math.SQRT1_2; this.spent = this.spent.filter(([until, node]) => until > c.currentTime || node.disconnect()); if (side) { const p = new StereoPannerNode(c, { pan: side }); p.connect(main); to = p; k = 1; this.spent.push([end + 0.1, p]); }
    const env = (peak: number) => { const g = new GainNode(c, { gain: 0 }), top = Math.max(0.0005, peak * k); g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(top, t + a); g.gain.exponentialRampToValueAtTime(0.0004, end); g.gain.linearRampToValueAtTime(0, end + 0.015); g.connect(to); this.spent.push([end + 0.1, g]); return g; };
    if (o.noise) { const s = new AudioBufferSourceNode(c, { buffer: this.white, loop: true }), f0 = o.freq ?? 1000, f = new BiquadFilterNode(c, { type: o.type ?? "bandpass", frequency: f0, Q: o.q ?? 0.8 }); if (o.to) { f.frequency.setValueAtTime(f0, t); f.frequency.exponentialRampToValueAtTime(o.to, end); } s.connect(f).connect(env(o.noise * 2)); s.start(t, Math.random()); s.stop(end + 0.02); }
    if (o.tone) { const s = new OscillatorNode(c, { type: o.wave ?? "sine", frequency: o.tone }); if (o.toneTo) { s.frequency.setValueAtTime(o.tone, t); s.frequency.exponentialRampToValueAtTime(o.toneTo, end); } s.connect(env(o.gain ?? 0.3)); s.start(t); s.stop(end + 0.02); }
  }
  /** A clear little bell, for good news. */
  private note(f: number, gain: number, time: number, delay = 0) { f *= this.up; this.hit({ tone: f, gain, time, delay, wave: "triangle", attack: 0.003 }); this.hit({ tone: f * 3, gain: gain * 0.3, time: time * 0.4, delay }); }
  /** What happened to a skater, as heard from the player's place. */
  event(e: Event, near: number, pan: number, mine: boolean) {
    if (!this.ctx || near < 0.03) return; const n = near, up = this.up, now = this.ctx.currentTime, gap = REST[e.kind]; if (gap) { const k = e.kind + mine; if (now - (this.heard.get(k) ?? -9) < gap) return; this.heard.set(k, now); }
    switch (e.kind) {
      case "pop": this.duck(0.3 * n); this.hit({ noise: 1.3 * n, freq: 3300, to: 1300, q: 0.9, time: 0.05, pan }); this.hit({ tone: 430, toneTo: 210, gain: 0.55 * n, time: 0.07, wave: "triangle", pan }); this.hit({ tone: 190, toneTo: 85, gain: 0.6 * n, time: 0.1, pan }); if (e.clean && mine) this.note(1174.7, 0.11, 0.3, 0.02); break;
      case "land": { const k = clamp(e.hard / 13, 0.3, 1) * n; this.duck(0.5 * k); this.hit({ tone: 170, toneTo: 52, gain: 0.95 * k, time: 0.18, pan }); this.hit({ noise: 0.75 * k, freq: 1900, to: 500, time: 0.09, pan }); this.hit({ tone: 340, toneTo: 190, gain: 0.35 * k, time: 0.07, wave: "triangle", pan }); this.hit({ noise: 0.5 * k, freq: 3400, time: 0.045, delay: 0.038, pan }); break; }
      case "clean": if (mine) { this.note(880, 0.13, 0.35, 0.05); this.note(1174.7, 0.13, 0.4, 0.11); } break;
      case "tip": if (mine) { this.duck(0.35); for (const [d, k] of [[0, 1], [0.075, 0.7]]) { this.hit({ noise: 0.9 * k, freq: 2100, to: 900, q: 1.2, time: 0.05, delay: d }); this.hit({ tone: 300, toneTo: 150, gain: 0.5 * k, time: 0.08, delay: d, wave: "triangle" }); } } break;
      case "grind": this.duck(0.3 * n); this.hit({ noise: 0.7 * n, freq: 3600, to: 2200, q: 1.5, time: 0.1, pan }); this.hit({ tone: 240, toneTo: 130, gain: 0.4 * n, time: 0.08, pan }); if (e.rail.kind !== "ledge" && e.rail.kind !== "bench") for (const [f, g, t] of [[1183, 0.2, 0.4], [1931, 0.16, 0.3], [2874, 0.1, 0.22]]) this.hit({ tone: f, gain: g * n, time: t, pan }); break;
      case "offRail": for (const [f, g] of [[1090, 0.16], [1780, 0.11]]) this.hit({ tone: f, gain: g * n, time: 0.28, pan }); this.hit({ noise: 0.3 * n, freq: 2800, time: 0.04, pan }); break;
      case "bail": this.duck(0.6 * n); this.hit({ noise: 0.9 * n, freq: 1500, to: 220, time: 0.32, pan }); this.hit({ tone: 125, toneTo: 42, gain: 0.95 * n, time: 0.28, pan }); for (const d of [0.17, 0.34, 0.52]) { this.hit({ noise: 0.55 * n, freq: 2300 - d * 1500, time: 0.07, delay: d, q: 1.4, pan }); this.hit({ tone: 230 - d * 160, toneTo: 110 - d * 60, gain: 0.4 * n, time: 0.1, delay: d, pan }); } break;
      case "trick": if (mine && !e.name.startsWith("Clean ")) this.note(LADDER[clamp(e.count - 1, 0, LADDER.length - 1)], 0.24, 0.26); break;
      case "banked": if (mine && e.points) { this.duck(0.2); for (const [i, f] of [587.3, 698.5, 880, 1174.7].entries()) if (i < 2 + e.boost * 8) this.note(f, 0.23, 0.42, i * 0.06); } break;
      case "lost": if (mine) { this.hit({ tone: 440 * up, toneTo: 293.7 * up, gain: 0.2, time: 0.2, wave: "triangle" }); this.hit({ tone: 293.7 * up, toneTo: 146.8 * up, gain: 0.24, time: 0.42, delay: 0.13, wave: "triangle" }); } break;
      case "shove": this.hit({ noise: 0.5 * n, freq: 700, to: 2000, time: 0.14, attack: 0.04, pan }); if (e.hit) { this.duck(0.45 * n); this.hit({ tone: 165, toneTo: 62, gain: 0.8 * n, time: 0.14, delay: 0.03, pan }); this.hit({ noise: 0.7 * n, freq: 1100, time: 0.08, delay: 0.03, pan }); } break;
      case "knock": { const bin = e.block.kind === "bin"; this.duck(0.35 * n); this.hit({ noise: 0.7 * n, freq: bin ? 1600 : 1100, to: 500, time: 0.18, pan }); this.hit({ tone: 210, toneTo: 100, gain: 0.5 * n, time: 0.12, pan }); for (const f of bin ? [610, 947, 1430] : [330, 520]) this.hit({ tone: f * (0.95 + Math.random() * 0.1), gain: (bin ? 0.13 : 0.22) * n, time: bin ? 0.45 : 0.1, pan }); break; }
      case "scrape": this.hit({ noise: 0.5 * n, freq: 1500, to: 900, time: 0.17, q: 1.2, attack: 0.01, pan }); break;
      case "push": this.hit({ noise: 0.3 * n, freq: 1100, to: 420, time: 0.18, attack: 0.05, pan }); break;
      case "respawn": if (mine) { this.hit({ noise: 0.3, freq: 500, to: 1900, time: 0.3, attack: 0.14 }); this.note(587.3, 0.1, 0.3, 0.12); } break;
      default: // The rest is a cue: it needs to know more than what happened.
    }
  }
  /** Something is shown that ought to be heard as well. `pan` is the side it is on. */
  cue(c: Cue, pan = 0) {
    if (!this.ctx) return; const up = this.up, line = (l: [number, number, number, number][]) => { for (const [f, g, t, d] of l) this.note(f, g, t, d); };
    switch (c) {
      case "tip": this.hit({ tone: 1250, toneTo: 930, gain: 0.46, time: 0.07, wave: "triangle", pan }); this.hit({ noise: 0.6, freq: 2600, time: 0.03, q: 2, pan }); break;
      case "gain": line([[880, 0.21, 0.16, 0], [1174.7, 0.24, 0.3, 0.07]]); break;
      case "loss": this.hit({ tone: 440 * up, toneTo: 415 * up, gain: 0.3, time: 0.12, wave: "triangle" }); this.hit({ tone: 349.2 * up, toneTo: 330 * up, gain: 0.32, time: 0.22, delay: 0.09, wave: "triangle" }); break;
      case "full": line([[1174.7, 0.12, 0.2, 0], [1568, 0.12, 0.2, 0.05], [2349.3, 0.12, 0.5, 0.1]]); this.hit({ noise: 0.16, freq: 5000, to: 9000, time: 0.4, attack: 0.15 }); break;
      case "empty": this.hit({ noise: 0.5, freq: 2200, to: 350, time: 0.34, attack: 0.01 }); this.hit({ tone: 220 * up, toneTo: 98 * up, gain: 0.24, time: 0.26, wave: "triangle" }); break;
      case "manual": this.hit({ noise: 0.5, freq: 2900, time: 0.035, q: 1.6 }); this.hit({ tone: 210, toneTo: 390, gain: 0.3, time: 0.12, wave: "triangle" }); break;
      case "side": this.hit({ noise: 0.6, freq: 400, to: 2400, time: 0.4, q: 0.9, attack: 0.16, pan }); line([[698.5, 0.15, 0.3, 0.1], [1046.5, 0.16, 0.5, 0.18]]); break;
      case "refuse": this.hit({ tone: 330, toneTo: 210, gain: 0.55, time: 0.08, wave: "triangle" }); this.hit({ noise: 0.9, freq: 1200, time: 0.035 }); break;
      case "near": this.duck(0.25); this.hit({ noise: 1.3, freq: 600, to: 3200, q: 1, time: 0.16, attack: 0.09, pan: pan * 0.4 }); this.hit({ noise: 1.1, freq: 3000, to: 500, q: 1, time: 0.26, attack: 0.02, delay: 0.12, pan }); this.hit({ tone: 330, toneTo: 170, gain: 0.18, time: 0.3, attack: 0.09, pan }); break;
      case "close": for (const d of [0, 0.09]) this.hit({ noise: 0.85, freq: 1800, to: 900, time: 0.08, q: 1.5, delay: d, pan }); break;
      case "final": this.hit({ noise: 0.5, freq: 700, to: 6000, time: 0.9, attack: 0.7 }); line([[587.3, 0.2, 0.14, 0], [587.3, 0.2, 0.14, 0.14], [880, 0.24, 0.6, 0.28]]); break;
      case "unlock": this.duck(0.35, 0.8); line([[587.3, 0.2, 0.3, 0], [698.5, 0.2, 0.3, 0.09], [880, 0.2, 0.3, 0.18], [1046.5, 0.2, 0.3, 0.27], [1174.7, 0.24, 0.9, 0.36]]); this.hit({ noise: 0.15, freq: 7000, time: 0.9, delay: 0.36, attack: 0.02 }); break;
      case "medal": this.duck(0.4, 1); this.hit({ noise: 0.6, freq: 3200, time: 0.03 }); for (const [f, g, t] of [[587.3, 0.2, 1.4], [880, 0.2, 1.3], [1396.9, 0.18, 1.2]]) this.note(f, g, t, 0.02); line([[1174.7, 0.18, 0.5, 0.5], [1760, 0.2, 1, 0.62]]); break;
      case "win": this.duck(0.55, 1.6); line([[587.3, 0.24, 0.2, 0], [587.3, 0.2, 0.12, 0.17], [880, 0.24, 0.24, 0.26], [1174.7, 0.26, 0.9, 0.5], [880, 0.18, 0.9, 0.5], [698.5, 0.18, 0.9, 0.5], [1396.9, 0.22, 1.3, 0.95], [1046.5, 0.18, 1.3, 0.95]]); this.hit({ noise: 0.5, freq: 6500, time: 1.4, delay: 0.5, attack: 0.005 }); this.hit({ tone: 146.8 * up, gain: 0.4, time: 1, delay: 0.5, wave: "triangle" }); break;
      case "podium": this.duck(0.45, 1); line([[698.5, 0.22, 0.24, 0], [880, 0.22, 0.24, 0.15], [1046.5, 0.24, 1, 0.32], [698.5, 0.18, 1, 0.32]]); this.hit({ tone: 174.6 * up, gain: 0.34, time: 0.9, delay: 0.32, wave: "triangle" }); break;
      case "done": this.duck(0.4, 0.8); line([[587.3, 0.2, 0.3, 0], [880, 0.22, 0.9, 0.16]]); this.hit({ tone: 146.8 * up, gain: 0.32, time: 0.8, delay: 0.16, wave: "triangle" }); break;
      case "lose": this.duck(0.45, 1.2); line([[698.5, 0.2, 0.35, 0], [587.3, 0.2, 0.4, 0.22], [440, 0.22, 1.1, 0.46]]); this.hit({ tone: 174.6 * up, toneTo: 146.8 * up, gain: 0.34, time: 1, delay: 0.46, wave: "triangle" }); break;
      case "pause": this.hit({ tone: 587.3 * up, toneTo: 392 * up, gain: 0.18, time: 0.16, wave: "triangle" }); this.hit({ noise: 0.3, freq: 1600, to: 300, time: 0.2 }); break;
      case "resume": this.hit({ tone: 392 * up, toneTo: 587.3 * up, gain: 0.18, time: 0.16, wave: "triangle" }); this.hit({ noise: 0.26, freq: 300, to: 1600, time: 0.2, attack: 0.1 }); break;
    }
  }
  horn(near: number, pan: number) { for (const f of [392, 494]) for (const d of [0, 0.2]) this.hit({ tone: f, gain: 0.15 * near, time: 0.17, attack: 0.008, delay: d, wave: "sawtooth", pan }); }
  beep(last: boolean) { if (last) this.music?.restart(); this.note(last ? 880 : 440, 0.24, last ? 0.7 : 0.2); if (last) this.note(1174.7, 0.16, 0.7); }
  tick() { this.hit({ noise: 0.15, freq: 2600, time: 0.03, q: 2 }); this.hit({ tone: 440 * this.up, gain: 0.08, time: 0.06, wave: "triangle" }); }
  choose() { this.note(587.3, 0.13, 0.2); this.note(880, 0.13, 0.25, 0.05); }
  thud(k: number) { this.duck(0.3 * k); this.hit({ tone: 150, toneTo: 52, gain: 0.5 * k, time: 0.13 }); this.hit({ noise: 0.4 * k, freq: 1000, time: 0.08 }); }

  /** Loops that not every course needs. */
  private extra(n: Rough | Air, v: number, t = 0.04) { let l = this.more.get(n); if (!l) { if (v <= 0.0005) return null; this.more.set(n, (l = this.make![n]())); } this.level(l, v, t); return l; }
  /** Keeps the running sounds up for a moment. They fade by themselves when nobody calls this any more: after the finish, in a replay, or when frames stop. */
  private feed(k = 1) { const now = this.ctx!.currentTime; if (now - this.fed <= 0.1 && this.fed >= 0) return; this.fed = now; const g = this.bed.gain; g.cancelScheduledValues(now); g.setTargetAtTime(k, now, 0.05); g.setTargetAtTime(0, now + 0.35, 0.12); }
  /** The weather and whatever lives there. `k` goes down in tunnels, and at speed, when the wind covers it. */
  private air(k: number, dt: number) {
    const a = this.around; this.extra("rain", (a.rain ?? 0) * 0.05 * (0.25 + 0.75 * k), 0.3); this.extra("night", (a.night ?? 0) * 0.07 * k, 0.3); this.extra("gusts", (a.wind ?? 0) * 0.08 * k, 0.3); this.extra("cicadas", (a.cicadas ?? 0) * 0.032 * k, 0.3);
    if (a.bells && (this.bell -= dt) <= 0) { this.bell = 1.4 + Math.random() * 4; const f = 540 + Math.floor(Math.random() * 4) * 74, pan = Math.random() * 1.6 - 0.8; let d = 0; for (let i = 0, n = 2 + Math.floor(Math.random() * 3); i < n; i++) { for (const [q, g, t] of [[1, 0.05, 0.3], [1.52, 0.035, 0.22], [2.63, 0.016, 0.12]]) this.hit({ tone: f * q, gain: g * a.bells * k, time: t, delay: d, pan, bed: true, attack: 0.004 }); d += 0.16 + Math.random() * 0.3; } }
    if (a.gulls && (this.gull -= dt) <= 0) { this.gull = 4 + Math.random() * 9; const f = 1050 + Math.random() * 350, pan = Math.random() * 1.6 - 0.8; let d = 0; for (let i = 0, n = 2 + Math.floor(Math.random() * 4); i < n; i++) { const g = 0.045 * a.gulls * k * (1 - i * 0.12); this.hit({ tone: f * 0.75, toneTo: f * 1.25, gain: g, time: 0.09, delay: d, wave: "sawtooth", pan, bed: true, attack: 0.03 }); this.hit({ tone: f * 1.25, toneTo: f * 0.72, gain: g, time: 0.26, delay: d + 0.08, wave: "sawtooth", pan, bed: true, attack: 0.012 }); d += 0.34 + Math.random() * 0.12; } }
  }
  /** Behind the menus only the place itself is heard. */
  rest(dt: number, sea = 0) { if (!this.ctx) return; this.feed(0.8); for (const n of ["roll", "wet", "wind", "slide", "rail", "ledge", "engine", "tunnel", "rival"] as const) this.level(this.loops[n], 0); for (const n of ["plank", "crunch", "glass", "plate", "slabs"] as const) if (this.more.has(n)) this.extra(n, 0); this.level(this.loops.sea, sea * 0.09, 0.3); this.air(1, dt); }
  /** Somebody else's wheels, close by. */
  rival(gap: number, pan: number, speed: number) { if (!this.ctx) return; this.level(this.loops.rival, smooth(9, 1.5, gap) * clamp(speed / 20, 0, 1) * 0.11, 0.08); this.set(this.loops.rival.pan!.pan, clamp(pan, -0.9, 0.9), 0.08); }

  /** The running sounds of the player's own board, and what is around them. */
  ride(s: Skater, dt: number, car: { gap: number; pan: number }, slow: number, near: { sea: number; tunnel: number }) {
    if (!this.ctx) return; const L = this.loops, now = this.ctx.currentTime, v = s.speed, on = s.mode === "ground" ? 1 : 0, feel = FEEL[s.ground.kind] ?? FEEL.road, S = 0.35 + 0.65 * slow, fast = clamp(v / 26, 0, 1.2);
    this.feed(); this.air((1 - near.tunnel) * (1 - 0.45 * smooth(8, 30, v)), dt);
    this.level(L.roll, on * fast * feel.roll * 0.17); this.set(L.roll.filter.frequency, (220 + v * 42) * feel.bright * S); this.level(L.wet, on * fast ** 1.5 * feel.wet * 0.026); this.set(L.wet.filter.frequency, (1500 + v * 60) * S);
    for (const n of ["plank", "crunch", "glass", "plate", "slabs"] as const) { const mine = feel.own?.[0] === n, l = this.extra(n, mine ? on * fast * feel.own![1] : 0); if (l && mine) this.set(l.src.playbackRate, (0.72 + v * 0.013) * S, 0.08); }
    this.level(L.wind, smooth(7, 34, v) * 0.125 + (s.mode === "air" ? 0.035 : 0) + (s.boosting ? 0.04 : 0)); this.set(L.wind.filter.frequency, (300 + v * 24 + (s.boosting ? 350 : 0)) * S);
    this.level(L.slide, on * Math.abs(s.slide) * smooth(3, 16, v) * 0.55); this.set(L.slide.filter.frequency, (850 + v * 26) * S);
    const g = s.mode === "grind" ? 1 : 0, dull = s.rail?.kind === "ledge" || s.rail?.kind === "bench", rate = (0.82 + v * 0.008 + s.balance * 0.05 + Math.sin(now * 11) * 0.012 + Math.sin(now * 27) * 0.008) * S; this.level(L.rail, g && !dull ? 0.2 : 0, 0.02); this.level(L.ledge, g && dull ? 0.2 : 0, 0.02); if (g) this.set((dull ? L.ledge : L.rail).src.playbackRate, rate);
    this.level(L.engine, smooth(34, 3, car.gap) * 0.26); this.set(L.engine.pan!.pan, clamp(car.pan, -0.9, 0.9)); this.set(L.engine.src.playbackRate, S); this.level(L.sea, near.sea * 0.09); this.level(L.tunnel, near.tunnel * (0.04 + 0.08 * on * fast)); this.set(this.wetGain.gain, 0.05 + near.tunnel * 0.3, 0.2);
    // With an almost empty meter the boost flickers on and off, so the cue waits for a real pause.
    if (s.boosting) { if (now - this.boosted > 1) { this.duck(0.25); this.hit({ noise: 0.8, freq: 500, to: 3200, q: 0.8, time: 0.55, attack: 0.12 }); this.hit({ tone: 146.8 * this.up, toneTo: 440 * this.up, gain: 0.26, time: 0.45, attack: 0.05, wave: "triangle" }); } this.boosted = now; }
    // Joints between slabs, planks and steps click under the wheels: front pair, then back pair. At speed they come too fast to tell apart, so they are thinned out.
    if (on) { this.step += v * dt * slow; if (this.step > feel.each) { this.step %= feel.each; if (now - this.tapped > 0.085) { this.tapped = now; const q = clamp(v / 20, 0.1, 1) * feel.click, wide = feel.each / Math.max(1, v) > 0.11; for (const d of wide ? [0, 0.67 / Math.max(6, v)] : [0]) this.hit({ noise: 0.17 * q * (0.8 + Math.random() * 0.4), freq: feel.tap * S, time: 0.03, q: 1.4, delay: d }); if (feel.thump) this.hit({ tone: feel.thump * S, gain: 0.13 * q, time: 0.07 }); } } }
  }
}
