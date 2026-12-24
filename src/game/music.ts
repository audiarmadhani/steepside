import { clamp, rng } from "../sim/math";

const hz = (m: number) => 440 * 2 ** ((m - 69) / 12);
type Chord = [root: number, notes: number[]];
/** Four chords, each with its bass note. D minor, B flat, F, C, with the odd ninth to keep them warm. */
const CHORDS: Chord[] = [[38, [53, 57, 60, 64]], [34, [53, 57, 62, 65]], [41, [52, 57, 60, 67]], [36, [52, 55, 62, 67]]];
/** The other half of the song: G minor, A minor, D minor, C. */
const TURN: Chord[] = [[31, [53, 58, 62, 65]], [33, [52, 55, 60, 64]], [38, [53, 57, 60, 64]], [36, [52, 55, 60, 64]]];
// Sixteen steps to a bar. x is a full hit, g a ghost, o the octave above.
const KICK = [["x..x..x...x..x..", "x..x..x...x.xx.."], ["x.....x...x.....", "x.....x..x....x."], ["x...x...x...x...", "x...x...x...x.x."]];
const SNARE = ["....x..g.g..x...", "....x..g.g..x.gx", "....x.......x..g"];
const BASS = [["x..o..x...x.o.x.", "x..x..o.x...x.ox"], ["x.....x.....o...", "x.....x...x..o.."], ["x.x.o.x.x.x.o.xo", "x.x.o.x.x.o.x.ox"]];
const KEYS = ["x.....x...x.....", "x..x......x..x..", "..x...x...x..x.."];
/** Where the notes of a tune fall over two bars. */
const RHYTHM = [[0, 3, 6, 10, 13, 16, 19, 22, 26], [2, 4, 7, 10, 18, 20, 23, 28], [0, 6, 8, 11, 14, 16, 22, 27, 30], [3, 6, 8, 14, 19, 22, 24]];
/** D F G A C: every note of it sits well on every chord above. */
const SCALE = [69, 72, 74, 77, 79, 81, 84, 86];

/** A tune moves mostly by neighbours, sometimes by a leap, and does not rock between the same two notes. */
const STEPS = [-3, -2, -1, -1, -1, 0, 1, 1, 1, 2, 2];

/** Thirty-two bars: a groove, a tune over it, a quieter turn, and a second tune with a break. A race hears not quite two rounds, and the second is dressed differently. */
type Section = "groove" | "tune" | "turn" | "last";
const FORM: Section[] = ["groove", "tune", "turn", "last"];
type Note = { at: number; m: number; long: number };

/** Written for this game and played live, so it can follow the race: 0 menu, 1 riding, 2 flat out. */
export class Music {
  readonly bpm = 116;
  private readonly step = 60 / this.bpm / 4;
  private bus: GainNode; private low: BiquadFilterNode; private echo: DelayNode;
  /** Chords and pads. They dip under every kick, which keeps the drums clear at a low volume. */
  private soft: GainNode;
  private on = false; private timer = 0; private next = 0; private n = 0;
  private level = 0; private want = 0; private peak = 0; private hold = 0; private bar = -1; private from = 0; private cut = 18000;
  private r = rng(4); private tunes: Note[][] = [];
  /** Notes that are over, to be unplugged. Left to the garbage collector, thousands of silent nodes pile up in between and are still worked through. */
  private spent: [until: number, node: AudioNode][] = [];

  constructor(readonly c: AudioContext, out: AudioNode, readonly noise: AudioBuffer) {
    this.bus = new GainNode(c, { gain: 0.5 }); this.low = new BiquadFilterNode(c, { type: "lowpass", frequency: this.cut, Q: 0 }); this.bus.connect(this.low).connect(out);
    this.soft = new GainNode(c); this.soft.connect(this.bus);
    this.echo = new DelayNode(c, { delayTime: this.step * 3, maxDelayTime: 1 }); const back = new GainNode(c, { gain: 0.34 }), dull = new BiquadFilterNode(c, { type: "lowpass", frequency: 2400 }), w = new GainNode(c, { gain: 0.3 });
    this.echo.connect(dull).connect(back).connect(this.echo); dull.connect(w).connect(this.bus); this.write();
  }
  volume(v: number) { this.bus.gain.setTargetAtTime(v * 0.62, this.c.currentTime, 0.1); }
  start() { if (this.on) return; this.on = true; this.next = this.c.currentTime + 0.1; this.timer = window.setInterval(() => this.plan(), 50); }
  stop() { this.on = false; clearInterval(this.timer); }
  /** Heard from the next bar line. Even a short burst of speed counts, and flat out then lasts at least two bars. */
  mood(v: 0 | 1 | 2) { this.want = v; this.peak = v === 0 ? 0 : Math.max(this.peak, v); }
  /** In slow motion or a pause: everything but the bass falls away. */
  muffle(k: number) { const f = 18000 * 0.01 ** clamp(k, 0, 1); if (Math.abs(f / this.cut - 1) < 0.01) return; this.cut = f; this.low.frequency.setTargetAtTime(f, this.c.currentTime, 0.06); }

  /** Asks for the notes of the next quarter second. Steps that are already past are left out, never played late in a heap. */
  private plan() {
    const now = this.c.currentTime, late = Math.ceil((now - this.next) / this.step); this.spent = this.spent.filter(([until, node]) => until > now || node.disconnect());
    if (late > 0) { this.n += late; this.next += late * this.step; }
    while (this.next < now + 0.25) { this.play(this.n, this.next + (this.n % 2 ? this.step * 0.13 : 0)); this.n++; this.next += this.step; }
  }
  /** Two tunes of four bars. The second half answers the first: same rhythm, other ending. */
  private write() {
    const tune = (): Note[] => { const beat = RHYTHM[Math.floor(this.r() * RHYTHM.length)], out: Note[] = []; let k = 2 + Math.floor(this.r() * 4), was = -1, before = -1; for (const half of [0, 32]) { for (const [i, at] of beat.entries()) { if (half && i < beat.length / 2) { out.push({ ...out[i], at: at + 32 }); continue; } if (this.r() < 0.12) continue; for (let go = 0; go < 6; go++) { const to = k + STEPS[Math.floor(this.r() * STEPS.length)]; if (to >= 0 && to < SCALE.length && to !== before && !(to === k && k === was)) { before = was; was = k; k = to; break; } } out.push({ at: at + half, m: SCALE[k], long: Math.min(6, (beat[i + 1] ?? 34) - at) }); } } return out; };
    this.tunes = [tune(), tune()];
  }

  private env(t: number, a: number, peak: number, d: number, to: AudioNode = this.bus) { const g = new GainNode(this.c, { gain: 0 }); g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(peak, t + a); g.gain.exponentialRampToValueAtTime(0.0004, t + a + d); g.gain.linearRampToValueAtTime(0, t + a + d + 0.02); g.connect(to); this.spent.push([t + a + d + 0.1, g]); return g; }
  /** A tone, sliding to another over `slide` seconds if asked. */
  private osc(type: OscillatorType, f: number, t: number, len: number, to: AudioNode, detune = 0, end = 0, slide = 0) { const o = new OscillatorNode(this.c, { type, frequency: f, detune }); if (end) { o.frequency.setValueAtTime(f, t); o.frequency.exponentialRampToValueAtTime(end, t + slide); } o.connect(to); o.start(t); o.stop(t + len + 0.04); }
  private filter(t: number, f: number, end: number, d: number, Q: number, to: AudioNode) { const b = new BiquadFilterNode(this.c, { type: "lowpass", frequency: f, Q }); b.frequency.setValueAtTime(f, t); b.frequency.exponentialRampToValueAtTime(end, t + d); b.connect(to); return b; }
  private hiss(t: number, f: number, type: BiquadFilterType, peak: number, d: number, q = 0.8, a = 0.001) { const s = new AudioBufferSourceNode(this.c, { buffer: this.noise, loop: true }), b = new BiquadFilterNode(this.c, { type, frequency: f, Q: q }); s.connect(b).connect(this.env(t, a, peak, d)); s.start(t, this.r()); s.stop(t + a + d + 0.04); }

  private turn(bar: number) {
    this.bar = bar; const was = this.level, top = Math.max(this.want, this.peak); this.peak = this.want;
    if (was === 2 && top < 2 && this.want > 0 && this.hold > 0) this.hold--; else { this.level = top; if (top === 2) this.hold = 1; }
    if (!was && this.level) { this.from = bar; this.write(); } else if (bar > this.from && (bar - this.from) % 32 === 0) this.write();
    return this.level === 2 && was < 2;
  }
  private play(n: number, t: number) {
    const i = n % 16, bar = Math.floor(n / 16), burst = bar !== this.bar && this.turn(bar), L = this.level, s = this.step;
    const at = bar - this.from, round = Math.floor(at / 32) % 2, part = at % 32, section = FORM[Math.floor(part / 8)], calm = section === "turn" && L < 2, [root, notes] = (section === "turn" ? TURN : CHORDS)[at % 4];
    const rest = L > 0 && part >= 28 && part < 30, fill = at % 8 === 7, style = L === 2 ? 2 : calm ? 1 : 0;
    if (L > 0 && !rest) {
      if (KICK[style][bar % 2][i] === "x") { this.osc("sine", 150, t, 0.24, this.env(t, 0.002, 0.72, 0.21), 0, 46, 0.085); this.hiss(t, 3200, "bandpass", 0.16, 0.014); this.soft.gain.setTargetAtTime(0.55, t, 0.006); this.soft.gain.setTargetAtTime(1, t + 0.07, 0.07); }
      const q = SNARE[fill ? 1 : calm ? 2 : 0][i]; if (q !== ".") { const k = (q === "x" ? 1 : 0.22) * (calm ? 0.7 : 1); this.hiss(t, 1900, "bandpass", 0.5 * k, 0.14, 0.6); if (q === "x") { this.hiss(t, 6000, "highpass", 0.2 * k, 0.1); this.osc("triangle", 230, t, 0.1, this.env(t, 0.001, 0.36 * k, 0.09), 0, 165, 0.06); } }
      const open = i % 4 === 2; if (!calm || i % 2 === 0) this.hiss(t, 8200, "highpass", (open ? 0.13 : i % 2 ? 0.045 : 0.075) * (0.8 + this.r() * 0.4), open && L > 1 ? 0.12 : 0.035);
    } else if (L === 0 && i % 8 === 4) this.hiss(t, 7000, "highpass", 0.05, 0.05);
    if (burst && i === 0) this.hiss(t, 5200, "highpass", 0.2, 1.3, 0.5);
    if (L > 0 && part === 31 && i === 8) this.hiss(t, 3000, "bandpass", 0.07, 0.05, 0.7, s * 7.6);

    const b = BASS[style][bar % 2][i]; if (L > 0 ? b !== "." && (!rest || i === 0) : i === 0) {
      const f = hz(root + (b === "o" ? 12 : 0)), len = L === 0 ? s * 10 : rest ? s * 12 : s * 1.8;
      const lp = this.filter(t, L ? 1500 : 420, L ? 260 : 190, len, 3, this.env(t, 0.005, L ? 0.31 : 0.28, len)); this.osc("sawtooth", f, t, len, lp, -5); this.osc("square", f, t, len, lp, 6); this.osc("sine", f, t, len, this.env(t, 0.005, 0.18, len));
    }
    // Electric piano: two sines, one bending the other.
    if (L > 0 ? KEYS[calm ? 2 : round][i] === "x" : i === 0 || i === 10) for (const [k, m] of notes.entries()) { const q = t + k * 0.008, f = hz(m), len = i === 0 ? s * 7 : s * 4, g = this.env(q, 0.004, 0.16, len, this.soft), c = new OscillatorNode(this.c, { frequency: f }), mod = new GainNode(this.c, { gain: 0 }); mod.gain.setValueAtTime(f * 1.5, q); mod.gain.exponentialRampToValueAtTime(f * 0.08, q + 0.45); this.osc("sine", f * 2.003, q, len, mod); mod.connect(c.frequency); c.connect(g); c.start(q); c.stop(q + len + 0.04); if (k > 1) g.connect(this.echo); }
    // A slow pad, two chords' notes to a bar.
    if (i === 0) for (const m of notes.slice(1)) { const len = s * 15, lp = new BiquadFilterNode(this.c, { type: "lowpass", frequency: 900 + L * 500 }); lp.connect(this.env(t, 0.5, 0.03, len, this.soft)); this.osc("sawtooth", hz(m + 12), t, len + 0.5, lp, -9); this.osc("sawtooth", hz(m + 12), t, len + 0.5, lp, 9); }
    // The tunes. Flat out, whatever tune is due plays, and a run of sixteenths goes with it.
    const which = section === "tune" ? 0 : section === "last" ? 1 : L === 2 ? round : -1;
    if (L > 0 && which >= 0) for (const q of this.tunes[which]) if (q.at === (at % 4) * 16 + i) { const len = s * (q.long + 0.6), g = this.env(t, 0.003, 0.125, len), lp = this.filter(t, 3600, 800, len, 2, g); if (!round) g.connect(this.echo); this.osc(round ? "triangle" : "square", hz(q.m), t, len, lp, 4); this.osc("sawtooth", hz(q.m), t, len, lp, -7); }
    if (L === 2 ? i % 2 === 0 || round : L === 1 && (calm || (round && section === "groove")) && i % 4 !== 0) { const m = notes[(i * 3 + (bar % 2)) % 4] + 12, len = s * 1.6, g = this.env(t, 0.002, L === 2 ? 0.055 : 0.045, len, this.soft); this.osc("triangle", hz(m), t, len, g); if (i % 4 === 2) g.connect(this.echo); }
  }
}
