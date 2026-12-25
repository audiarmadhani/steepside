import { clamp, rng } from "../sim/math";
import { type Song, SONGS } from "./songs";

const hz = (m: number) => 440 * 2 ** ((m - 69) / 12);
/** Where the notes of a tune fall over two bars. */
const RHYTHM = [[0, 3, 6, 10, 13, 16, 19, 22, 26], [2, 4, 7, 10, 18, 20, 23, 28], [0, 6, 8, 11, 14, 16, 22, 27, 30], [3, 6, 8, 14, 19, 22, 24]];
/** A tune moves mostly by neighbours, sometimes by a leap, and does not rock between the same two notes. */
const STEPS = [-3, -2, -1, -1, -1, 0, 1, 1, 1, 2, 2];

/** Thirty-two bars: a groove, a tune over it, a quieter turn, and a second tune with a break. A race hears not quite two rounds, and the second is dressed differently. */
type Section = "groove" | "tune" | "turn" | "last";
const FORM: Section[] = ["groove", "tune", "turn", "last"];
type Note = { at: number; m: number; long: number };

/** A plucked string: a burst of noise goes round and round and loses its edge each time. */
function pluck(m: number, seconds: number) {
  const f = hz(m), N = Math.round(26000 / f), rate = (N + 0.5) * f, n = Math.round(rate * seconds), b = new AudioBuffer({ length: n, sampleRate: rate }), d = b.getChannelData(0), r = rng(m), line = new Float32Array(N + 1); let y = 0, mean = 0, peak = 0;
  // Struck a fifth of the way along the string, with something soft.
  for (let i = 0; i <= N; i++) { y += (r() * 2 - 1 - y) * 0.42; line[i] = y; mean += y / (N + 1); } const from = line.map((v) => v - mean), at = Math.max(1, Math.round(N * 0.2)); for (let i = 0; i <= N; i++) line[i] = from[i] - 0.8 * from[(i + N + 1 - at) % (N + 1)];
  const loss = 0.5 ** (1 / (f * 0.42)); for (let i = 0, p = 0; i < n; i++) { const q = (p + 1) % (N + 1), v = line[p]; d[i] = v; line[p] = loss * (0.5 * v + 0.5 * line[q]); p = q; peak = Math.max(peak, Math.abs(v)); } for (let i = 0; i < n; i++) d[i] *= Math.min(1, (n - i) / 2000) / peak; return b;
}

/** Written for this game and played live, so it can follow the race: 0 menu, 1 riding, 2 flat out, 3 the last stretch. */
export type Level = 0 | 1 | 2 | 3;
export class Music {
  private s: Song = SONGS.harbour; private step = 60 / this.s.bpm / 4; private id = "harbour";
  private bus: GainNode; private low: BiquadFilterNode; private echo: DelayNode; private even: GainNode;
  /** Chords and pads. They dip under every kick, which keeps the drums clear at a low volume. */
  private soft: GainNode;
  private on = false; private timer = 0; private next = 0; private n = 0;
  private level: Level = 0; private want: Level = 0; private peak: Level = 0; private hold = 0; private bar = -1; private from = 0; private cut = 18000;
  private r = rng(4); private tunes: Note[][] = []; private strings: { m: number; b: AudioBuffer }[] = []; private was = 0;
  /** Notes that are over, to be unplugged. Left to the garbage collector, thousands of silent nodes pile up in between and are still worked through. */
  private spent: [until: number, node: AudioNode][] = [];

  constructor(readonly c: AudioContext, out: AudioNode, readonly noise: AudioBuffer, id = "harbour") {
    this.bus = new GainNode(c, { gain: 0.5 }); this.low = new BiquadFilterNode(c, { type: "lowpass", frequency: this.cut, Q: 0 }); this.even = new GainNode(c); this.bus.connect(this.even).connect(this.low).connect(out);
    this.soft = new GainNode(c); this.soft.connect(this.bus);
    this.echo = new DelayNode(c, { delayTime: this.step * 3, maxDelayTime: 1 }); const back = new GainNode(c, { gain: 0.34 }), dull = new BiquadFilterNode(c, { type: "lowpass", frequency: 2400 }), w = new GainNode(c, { gain: 0.3 });
    this.echo.connect(dull).connect(back).connect(this.echo); dull.connect(w).connect(this.bus); this.id = ""; this.song(id);
  }
  volume(v: number) { if (this.on) this.bus.gain.setTargetAtTime(v * 0.5, this.c.currentTime, 0.1); else this.bus.gain.value = v * 0.5; }
  start() { if (this.on) return; this.on = true; this.next = this.c.currentTime + 0.1; this.timer = window.setInterval(() => this.plan(), 50); }
  stop() { this.on = false; clearInterval(this.timer); }
  /** Every course has a song of its own. Changing it starts the new one at its beginning. */
  song(id: string) {
    if (!SONGS[id]) id = "harbour"; if (id === this.id) return; this.id = id; const s = (this.s = SONGS[id]), t = this.c.currentTime; this.step = 60 / s.bpm / 4; this.r = rng(s.seed); if ((s.comp === "strum" || s.lead === "string") && !this.strings.length) this.strings = [38, 45, 52, 59, 66, 73, 80].map((m) => ({ m, b: pluck(m, m < 50 ? 1.8 : 1.4) }));
    // The echo falls silent before its length changes, or it would slide in pitch.
    this.echo.delayTime.cancelScheduledValues(t); this.echo.delayTime.setValueAtTime(this.step * 3, t); this.even.gain.setTargetAtTime(s.gain, t, 0.05); this.again(this.level, 0.12);
  }
  /** From the first bar, right now: the race has begun. */
  restart() { this.again(1, 0.02); }
  private again(l: Level, wait: number) { const t = this.c.currentTime; for (const [, node] of this.spent) if (node instanceof GainNode) { if (node.gain.cancelAndHoldAtTime) node.gain.cancelAndHoldAtTime(t); else node.gain.cancelScheduledValues(t); node.gain.setTargetAtTime(0, t, 0.02); } this.n = 0; this.bar = -1; this.from = 0; this.hold = 0; this.level = 0; this.want = this.peak = l; this.was = 0; this.next = t + wait; this.write(); }
  /** Heard from the next bar line. Even a short burst of speed counts, and flat out then lasts at least two bars. */
  mood(v: Level) { this.want = v; this.peak = v === 0 ? 0 : (Math.max(this.peak, v) as Level); }
  /** In slow motion or a pause: everything but the bass falls away. */
  muffle(k: number) { const f = 18000 * 0.01 ** clamp(k, 0, 1); if (Math.abs(f / this.cut - 1) < 0.01) return; this.cut = f; this.low.frequency.setTargetAtTime(f, this.c.currentTime, 0.06); }

  /** Asks for the notes of the next quarter second. Steps that are already past are left out, never played late in a heap. */
  private plan() {
    const now = this.c.currentTime, late = Math.ceil((now - this.next) / this.step); this.spent = this.spent.filter(([until, node]) => until > now || node.disconnect());
    if (late > 0) { this.n += late; this.next += late * this.step; }
    while (this.next < now + 0.25) { this.play(this.n, this.next + (this.n % 2 ? this.step * this.s.swing : 0)); this.n++; this.next += this.step; }
  }
  /** Two tunes of four bars. The second half answers the first: same rhythm, other ending. */
  private write() {
    const tune = (): Note[] => { const beat = RHYTHM[Math.floor(this.r() * RHYTHM.length)], out: Note[] = []; let k = 2 + Math.floor(this.r() * 4), was = -1, before = -1; for (const half of [0, 32]) { for (const [i, at] of beat.entries()) { if (half && i < beat.length / 2) { out.push({ ...out[i], at: at + 32 }); continue; } if (this.r() < 0.12) continue; for (let go = 0; go < 6; go++) { const to = k + STEPS[Math.floor(this.r() * STEPS.length)]; if (to >= 0 && to < this.s.scale.length && to !== before && !(to === k && k === was)) { before = was; was = k; k = to; break; } } out.push({ at: at + half, m: this.s.scale[k], long: Math.min(6, (beat[i + 1] ?? 34) - at) }); } } return out; };
    this.tunes = [tune(), tune()];
  }

  private env(t: number, a: number, peak: number, d: number, to: AudioNode = this.bus) { const g = new GainNode(this.c, { gain: 0 }); g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(peak, t + a); g.gain.exponentialRampToValueAtTime(0.0004, t + a + d); g.gain.linearRampToValueAtTime(0, t + a + d + 0.02); g.connect(to); this.spent.push([t + a + d + 0.1, g]); return g; }
  /** A tone, sliding to another over `slide` seconds if asked. */
  private osc(type: OscillatorType, f: number, t: number, len: number, to: AudioNode, detune = 0, end = 0, slide = 0) { const o = new OscillatorNode(this.c, { type, frequency: f, detune }); if (end) { o.frequency.setValueAtTime(f, t); o.frequency.exponentialRampToValueAtTime(end, t + slide); } o.connect(to); o.start(t); o.stop(t + len + 0.04); }
  private filter(t: number, f: number, end: number, d: number, Q: number, to: AudioNode) { const b = new BiquadFilterNode(this.c, { type: "lowpass", frequency: f, Q }); b.frequency.setValueAtTime(f, t); b.frequency.exponentialRampToValueAtTime(end, t + d); b.connect(to); return b; }
  private hiss(t: number, f: number, type: BiquadFilterType, peak: number, d: number, q = 0.8, a = 0.001) { const s = new AudioBufferSourceNode(this.c, { buffer: this.noise, loop: true }), b = new BiquadFilterNode(this.c, { type, frequency: f, Q: q }); s.connect(b).connect(this.env(t, a, peak, d)); s.start(t, this.r()); s.stop(t + a + d + 0.04); }

  /** Two sines, one bending the other: an electric piano, or with an odd ratio a bell. */
  private fm(t: number, m: number, len: number, peak: number, ratio: number, bend: number, fade: number, to: AudioNode = this.bus) { const f = hz(m), g = this.env(t, 0.003, peak, len, to), c = new OscillatorNode(this.c, { frequency: f }), mod = new GainNode(this.c, { gain: 0 }); mod.gain.setValueAtTime(f * bend, t); mod.gain.exponentialRampToValueAtTime(f * bend * 0.05, t + fade); this.osc("sine", f * ratio, t, len, mod); mod.connect(c.frequency); c.connect(g); c.start(t); c.stop(t + len + 0.04); return g; }
  private string(t: number, m: number, len: number, peak: number, to: AudioNode = this.bus) { const q = this.strings.reduce((a, b) => (Math.abs(b.m - m) < Math.abs(a.m - m) ? b : a)), g = this.env(t, 0.001, peak, len, to), s = new AudioBufferSourceNode(this.c, { buffer: q.b, playbackRate: 2 ** ((m - q.m) / 12) }); s.connect(g); s.start(t); s.stop(t + len + 0.04); return g; }

  private kick(t: number) {
    const d = this.s.drums; this.soft.gain.setTargetAtTime(d === "hands" ? 0.85 : 0.55, t, 0.006); this.soft.gain.setTargetAtTime(1, t + 0.07, d === "machine" ? 0.12 : 0.07);
    if (d === "kit") { this.osc("sine", 150, t, 0.24, this.env(t, 0.002, 0.72, 0.21), 0, 46, 0.085); this.hiss(t, 3200, "bandpass", 0.16, 0.014); }
    else if (d === "machine") { this.osc("sine", 165, t, 0.5, this.env(t, 0.002, 0.8, 0.46), 0, 41, 0.12); this.osc("triangle", 90, t, 0.1, this.env(t, 0.001, 0.3, 0.09), 0, 50, 0.08); this.hiss(t, 1800, "bandpass", 0.2, 0.02); }
    else if (d === "drive") { this.osc("sine", 190, t, 0.18, this.env(t, 0.001, 0.62, 0.15), 0, 52, 0.06); this.hiss(t, 4200, "bandpass", 0.2, 0.012); }
    else { this.osc("sine", 128, t, 0.3, this.env(t, 0.003, 0.5, 0.26), 0, 78, 0.09); this.hiss(t, 420, "lowpass", 0.22, 0.05); }
  }
  private snare(t: number, k: number, full: boolean) {
    const d = this.s.drums;
    if (d === "kit" || d === "drive") { const up = d === "drive" ? 1.25 : 1; this.hiss(t, 1900 * up, "bandpass", 0.5 * k, 0.14 / up, 0.6); if (full) { this.hiss(t, 6000, "highpass", 0.2 * k, 0.1); this.osc("triangle", 230 * up, t, 0.1, this.env(t, 0.001, 0.36 * k, 0.09), 0, 165 * up, 0.06); } }
    // Several hands that never clap quite together.
    else if (d === "machine") { for (const q of full ? [0, 0.011, 0.024] : [0]) this.hiss(t + q, 1300, "bandpass", 0.42 * k, 0.02, 1.1); this.hiss(t + 0.03, 1500, "bandpass", 0.5 * k, 0.26, 0.8); if (full) this.osc("triangle", 180, t, 0.14, this.env(t, 0.001, 0.3 * k, 0.12), 0, 120, 0.07); }
    // A flat hand on a skin, or fingers at its edge.
    else if (full) { this.osc("triangle", 330, t, 0.09, this.env(t, 0.001, 0.34 * k, 0.08), 0, 255, 0.04); this.hiss(t, 2300, "bandpass", 0.42 * k, 0.05, 0.9); } else this.osc("sine", 430, t, 0.12, this.env(t, 0.001, 0.75 * k, 0.1), 0, 350, 0.04);
  }
  private hat(t: number, how: string, i: number, L: Level) {
    const d = this.s.drums, k = 0.8 + this.r() * 0.4, open = how === "o";
    if (d === "hands") this.hiss(t, 5600, "bandpass", (open ? 0.17 : i % 2 ? 0.07 : 0.1) * k, 0.05, 0.9, 0.012);
    else if (d === "machine") this.hiss(t, 9000, "highpass", (i % 4 ? 0.06 : 0.1) * k, 0.028);
    else this.hiss(t, d === "drive" ? 7600 : 8200, "highpass", (open ? (d === "drive" ? 0.16 : 0.13) : i % 2 ? 0.045 : 0.075) * k, open && (L > 1 || d === "drive") ? 0.12 : 0.035);
  }
  private bassNote(t: number, m: number, len: number, L: Level, gap: number) {
    const f = hz(m), kind = this.s.low;
    if (kind === "string") { this.string(t, m, Math.max(len, 0.5), 0.5); this.osc("sine", f, t, len, this.env(t, 0.006, 0.26, Math.max(len, 0.3))); return; }
    if (kind === "bounce") { const lp = this.filter(t, L ? 1900 : 500, 300, len, 2, this.env(t, 0.003, 0.26, len)); this.osc("square", f, t, len, lp); this.osc("sine", f, t, len, this.env(t, 0.004, 0.24, len)); return; }
    if (kind === "growl") { const long = Math.min(gap * 1.05, 0.9), lp = this.filter(t, L ? 1250 : 380, 170, long, 7, this.env(t, 0.006, 0.3, long + 0.05)), from = this.was || f; for (const q of [-14, 14]) { const o = new OscillatorNode(this.c, { type: "sawtooth", frequency: from, detune: q }); o.frequency.setValueAtTime(from, t); o.frequency.exponentialRampToValueAtTime(f, t + 0.05); o.connect(lp); o.start(t); o.stop(t + long + 0.1); } this.osc("sine", f < 50 ? f * 2 : f, t, long, this.env(t, 0.006, 0.27, long)); this.was = f; return; }
    const lp = this.filter(t, L ? 1500 : 420, L ? 260 : 190, len, 3, this.env(t, 0.005, L ? 0.31 : 0.28, len)); this.osc("sawtooth", f, t, len, lp, -5); this.osc("square", f, t, len, lp, 6); this.osc("sine", f, t, len, this.env(t, 0.005, 0.18, len));
  }
  private chord(t: number, notes: number[], i: number, L: Level, bar: number) {
    const s = this.step, kind = this.s.comp;
    if (kind === "piano") for (const [k, m] of notes.entries()) { const g = this.fm(t + k * 0.008, m, i === 0 ? s * 7 : s * 4, 0.16, 2.003, 1.5, 0.45, this.soft); if (k > 1) g.connect(this.echo); }
    else if (kind === "stab") for (const m of notes) { const len = s * 1.7, g = this.env(t, 0.004, 0.075, len, this.soft), lp = this.filter(t, 2600, 420, len, 4, g); this.osc("sawtooth", hz(m), t, len, lp, -10); this.osc("sawtooth", hz(m), t, len, lp, 10); g.connect(this.echo); }
    // One bell at a time, up and down through the chord.
    else if (kind === "bells") { const run = [0, 1, 2, 3, 2, 1, 3, 2], m = notes[run[(i / 2 + (bar % 2) * 3) % 8 | 0]] + 12, g = this.fm(t, m, L ? 0.5 : 1.1, 0.1, 3.5, 1.1, 0.16, this.soft); if (i % 4 === 0) g.connect(this.echo); }
    // Down on the beat, up in between, and shorter then.
    else { const down = i % 4 === 0, l = down ? notes : [...notes].reverse().slice(0, 3), k0 = down ? 1 : 0.62; for (const [k, m] of [notes[0] - 12, ...l].entries()) if (k || down) this.string(t + k * (down ? 0.014 : 0.009), m, down ? 0.9 : 0.45, 0.2 * k0 * (0.9 + this.r() * 0.2), this.soft); }
  }
  private leadNote(t: number, m: number, len: number, round: number) {
    const kind = this.s.lead;
    if (kind === "bell") { const g = this.fm(t, m + 12, Math.max(0.6, len * 1.4), 0.13, 3.5, 1.5, 0.3); g.connect(this.echo); this.osc("triangle", hz(m), t, len, this.env(t, 0.008, 0.09, len)); return; }
    if (kind === "string") { this.string(t, m, Math.max(0.7, len * 1.3), 0.44).connect(this.echo); if (round) this.string(t + 0.012, m - 12, 0.6, 0.2); return; }
    if (kind === "glide") { const g = this.env(t, 0.02, 0.135, len * 1.25), lp = this.filter(t, 2300, 620, len * 1.2, 5, g), f = hz(m), o = new OscillatorNode(this.c, { type: "sawtooth", frequency: f }), wave = new OscillatorNode(this.c, { frequency: 5.4 }), deep = new GainNode(this.c, { gain: 0 }); o.frequency.setValueAtTime(f * 0.89, t); o.frequency.exponentialRampToValueAtTime(f, t + 0.07); deep.gain.setValueAtTime(0, t); deep.gain.linearRampToValueAtTime(14, t + len); wave.connect(deep).connect(o.detune); o.connect(lp); g.connect(this.echo); for (const q of [o, wave]) { q.start(t); q.stop(t + len * 1.25 + 0.06); } this.osc("square", f / 2, t, len, lp, 5); return; }
    const g = this.env(t, 0.003, 0.125, len), lp = this.filter(t, 3600, 800, len, 2, g); if (!round) g.connect(this.echo); this.osc(round ? "triangle" : "square", hz(m), t, len, lp, 4); this.osc("sawtooth", hz(m), t, len, lp, -7);
  }

  private turn(bar: number) {
    this.bar = bar; const was = this.level, top = Math.max(this.want, this.peak) as Level; this.peak = this.want;
    if (was >= 2 && top < 2 && this.want > 0 && this.hold > 0) this.hold--; else { this.level = top; if (top >= 2) this.hold = 1; }
    if (!was && this.level) { this.from = bar; this.write(); } else if (bar > this.from && (bar - this.from) % 32 === 0) this.write();
    // The last stretch is a little louder than all that came before.
    if (this.level !== was) this.even.gain.setTargetAtTime(this.s.gain * [1, 1, 1.08, 1.3][this.level], this.c.currentTime + 0.2, 0.1); return (this.level >= 2 && was < 2) || (this.level === 3 && was < 3) || (!was && this.level > 0);
  }
  private play(n: number, t: number) {
    const i = n % 16, bar = Math.floor(n / 16), burst = bar !== this.bar && this.turn(bar), L = this.level, s = this.step, S = this.s, end = L === 3;
    const at = bar - this.from, round = Math.floor(at / 32) % 2, part = at % 32, section = FORM[Math.floor(part / 8)], calm = section === "turn" && L < 2, [root, notes] = (section === "turn" ? S.turn : S.chords)[at % 4];
    const rest = L > 0 && !end && part >= 28 && part < 30, fill = at % (end ? 4 : 8) === (end ? 3 : 7), style = L >= 2 ? 2 : calm ? 1 : 0;
    if (L > 0 && !rest) {
      if (S.kick[style][bar % 2][i] === "x") this.kick(t);
      const q = S.snare[fill ? 1 : calm ? 2 : L >= 2 ? 3 : 0][i]; if (q !== ".") this.snare(t, (q === "x" ? 1 : 0.22) * (calm ? 0.7 : 1), q === "x");
      const h = end && i % 2 === 0 ? "x" : S.hat[style][i]; if (h !== ".") this.hat(t, h, i, L);
    } else if (L === 0 && i % 8 === 4) this.hiss(t, 7000, "highpass", 0.05, 0.05);
    if (burst && i === 0) this.hiss(t, 5200, "highpass", 0.2, 1.3, 0.5);
    if (L > 0 && part === 31 && i === 8) this.hiss(t, 3000, "bandpass", 0.07, 0.05, 0.7, s * 7.6);

    const line = S.bass[style][bar % 2], b = line[i]; if (L > 0 ? b !== "." && (!rest || i === 0) : i === 0) { let gap = 1; while (gap < 16 && line[(i + gap) % 16] === ".") gap++; this.bassNote(t, root + (b === "o" ? 12 : 0), L === 0 ? s * 10 : rest ? s * 12 : s * 1.8, L, (L ? gap : 8) * s); }
    if (L > 0 ? S.keys[calm ? 2 : round][i] === "x" : S.comp === "bells" ? i % 4 === 0 : i === 0 || i === 10) this.chord(t, notes, i, L, bar);
    // A slow pad, two chords' notes to a bar.
    if (i === 0) for (const m of notes.slice(1)) { const len = s * 15, lp = new BiquadFilterNode(this.c, { type: "lowpass", frequency: (S.comp === "strum" ? 500 : 900) + L * 500 }); lp.connect(this.env(t, 0.5, S.comp === "strum" ? 0.016 : 0.03, len, this.soft)); this.osc("sawtooth", hz(m + 12), t, len + 0.5, lp, -9); this.osc("sawtooth", hz(m + 12), t, len + 0.5, lp, 9); }
    // The tunes. Flat out, whatever tune is due plays, and a run of sixteenths goes with it. At the end the tune is doubled an octave up.
    const which = section === "tune" ? 0 : section === "last" ? 1 : L >= 2 ? round : -1;
    if (L > 0 && which >= 0) for (const q of this.tunes[which]) if (q.at === (at % 4) * 16 + i) { const len = s * (q.long + 0.6); this.leadNote(t, q.m, len, round); if (end) this.osc("triangle", hz(q.m + 12), t, len, this.env(t, 0.004, 0.07, len)); }
    if (L >= 2 ? i % 2 === 0 || round || end : L === 1 && (calm || (round && section === "groove")) && i % 4 !== 0) { const m = notes[(i * 3 + (bar % 2)) % 4] + 12, len = s * 1.6, g = this.env(t, 0.002, L >= 2 ? 0.055 : 0.045, len, this.soft); this.osc("triangle", hz(m), t, len, g); if (i % 4 === 2) g.connect(this.echo); }
  }
}
