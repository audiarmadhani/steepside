import { Terrain, type Course } from "./course";
import { clamp, mix, rng } from "./math";
import { cornering, Rival, type Nature } from "./rival";
import { CRUISE, REACH, Skater, type Input, type Skill } from "./skater";
import { Traffic } from "./traffic";

export interface Person { id: string; name: string; line: string; skill: Skill; nature: Nature }
export const PEOPLE: Person[] = [
  { id: "juno", name: "Juno Hale", line: "Quick feet, quick turns", skill: { speed: 0.99, turn: 1.1, pop: 1.02, balance: 1.05 }, nature: { daring: 0.8, tricks: 1, temper: 0.35, forks: 0.6, side: -0.6, loose: 0.9, flips: ["left", "down", "left"], grabs: ["up"], flip: 0.9, manual: 0.25, grind: 2, save: 0.2, spin: 0.35, slip: 0.032 } },
  { id: "teo", name: "Teo Varga", line: "Grew up on this hill", skill: { speed: 1.02, turn: 1, pop: 1, balance: 1 }, nature: { daring: 0.6, tricks: 0.7, temper: 0.5, forks: 0.7, side: 0, loose: 0.4, flips: ["none", "none", "up"], grabs: ["none"], flip: 0.6, manual: 0.2, grind: 0, save: 0.3, spin: 0.2, slip: 0.025 } },
  { id: "marlow", name: "Marlow Okoye", line: "Heavy, fast, hard to move", skill: { speed: 1.045, turn: 0.92, pop: 0.95, balance: 0.95 }, nature: { daring: 0.4, tricks: 0.5, temper: 0.85, forks: 0.35, side: 0.1, loose: 0.5, flips: ["right"], grabs: ["down", "right"], flip: 0.15, manual: 0.1, grind: 1, save: 0.45, spin: 0, slip: 0.035 } },
  { id: "ines", name: "Ines Calder", line: "Lives on the handrails", skill: { speed: 0.985, turn: 1.04, pop: 1.07, balance: 1.25 }, nature: { daring: 1, tricks: 1.2, temper: 0.2, forks: 0.8, side: 0.8, loose: 0.6, flips: ["right", "none"], grabs: ["right"], flip: 0.6, manual: 0.15, grind: 3, save: 0.25, spin: 0.3, slip: 0.034 } },
  { id: "dov", name: "Dov Lind", line: "Never seems to hurry", skill: { speed: 1.01, turn: 1.02, pop: 0.98, balance: 1.12 }, nature: { daring: 0.5, tricks: 0.8, temper: 0.3, forks: 0.5, side: -0.3, loose: 0.25, flips: ["down"], grabs: ["left", "left", "up"], flip: 0.35, manual: 0.7, grind: 0, save: 0.55, spin: 0.25, slip: 0.015 } },
];
const LANES = [0, -1.7, 1.7, -3.2, 3.2];
export const STEP = 1 / 120;
/** How hard the others ride: 0 Relaxed, 1 Even, 2 Fierce. */
export type Level = 0 | 1 | 2;
/** `FORMS`: what the three numbers in a course's `field` are for. `pace`: how fast rivals ride against a player of ordinary pace, as a share of their best. `wish`: where they like to be, in metres ahead of the player. */
const LEVELS: { pace: number; wish: number[] }[] = [
  { pace: 0.77, wish: [40, 5, -25, -60] },
  { pace: 0.805, wish: [60, 25, -20, -50] },
  { pace: 0.829, wish: [80, 45, 10, -30] },
], PLAIN = 1.03, FORMS = [0.87, 1.02, 1.18];

/** The speed somebody good has at every metre of the main road. What the player does is measured against it, so that a flat or icy stretch doesn't make them look slow. */
export function parOf(c: Course): Float32Array {
  const R = c.main, n = R.length + 1, v = new Float32Array(n).fill(40), T = new Terrain(c);
  for (let s = 0; s < n; s++) { const g = T.grip(0, s, 0); v[s] = Math.min(v[s], cornering(Math.abs(R.near(s).curve), g, 1)); }
  for (let s = n - 2; s >= 0; s--) v[s] = Math.min(v[s], Math.sqrt(v[s + 1] ** 2 + 2 * 7 * T.grip(0, s, 0)));
  let q = 3; for (let s = 0; s < n; s++) { q = Math.min(v[s], Math.max(3, q)); v[s] = Math.max(q, Math.min(v[s], 16)); const run = R.near(s).style.run ?? 13, a = -R.near(s).slope * 11.5 - (q / (CRUISE + 2.6)) ** 2 * 1.3 - Math.max(0, q - CRUISE - 2.6) * 3.6 + (q < run ? 5.2 * (1 - q / run) : 0); q = Math.sqrt(Math.max(9, q * q + 2 * a)); }
  return v;
}

/** How fast somebody rides when riding, as a share of the par speed: over the whole ride at first, later over the last minute or so. Braking, standing and lying about say nothing about that and are left out. Until there is something to go by they are taken for fairly quick. Somebody who suddenly rides much better is noticed within a quarter of a minute (`lately`). */
class Meter {
  form = 1.12; private lately = 1.12; private ridden = 15; private brake = 9;
  read(k: Skater, input: Input, par: Float32Array) {
    if (input.y < -0.4) this.brake = 0; else this.brake += STEP; if (k.mode === "bail" || k.fresh > 0 || k.speed < 5 || k.wrongWay || this.brake < 3) return;
    const now = clamp(k.speed / par[clamp(Math.round(k.progress), 0, par.length - 1)], 0.4, 1.5); this.ridden = Math.min(50, this.ridden + STEP); this.form += ((now - this.form) * STEP) / this.ridden; this.lately += ((now - this.lately) * STEP) / 10; const gap = this.lately - 0.1 - this.form; if (gap > 0) this.form += (gap * STEP) / 3;
  }
}

export class Race {
  readonly course: Course; readonly terrain: Terrain; readonly traffic: Traffic; readonly skaters: Skater[]; readonly rivals: (Rival | null)[]; readonly people: Person[];
  /** Counts up to 0, which is the start. */
  clock = -3.6; readonly gone = new Set<number>(); order: number[] = []; readonly finishes: { who: number; time: number }[] = [];
  private readonly wish: number[]; private readonly own: number[]; private readonly par: Float32Array; private readonly paid = new Map<number, number>();
  /** What the others took it easy at so far, on average, and for how long. */
  private easy = 0; private easyT = 0;
  /** How the player rides. The others go by it. */
  readonly meter = new Meter();
  constructor(who: string, withRivals: boolean, readonly auto: boolean, course: Course, seed = 1, readonly level: Level = 1) {
    this.course = course; this.terrain = new Terrain(course); this.traffic = new Traffic(course, seed + 2);
    const me = PEOPLE.find((p) => p.id === who) ?? PEOPLE[0]; this.people = withRivals ? [me, ...PEOPLE.filter((p) => p !== me)] : [me];
    this.skaters = this.people.map((p, i) => new Skater(this.terrain, p.skill, LANES[i], this.gone));
    this.rivals = this.people.map((p, i) => (i || auto ? new Rival(this.skaters[i], p.nature, seed * 31 + i * 7) : null)); this.order = this.people.map((_, i) => i);
    this.skaters.forEach((s, i) => { s.seed = 1 + (Math.imul(seed + 11, 48271 + i * 7919) >>> 2); s.cars = this.traffic.cars; });
    // Where each rival would like to be around the player, and how good a day they have. Different in every race.
    this.par = parOf(course); const r = rng(seed * 97 + 5), spots = [...LEVELS[level].wish]; this.wish = this.people.map((_, i) => (i ? spots.splice(Math.floor(r() * spots.length), 1)[0] : 0)); this.own = this.people.map(() => (r() - 0.5) * 0.06);
  }
  step(input: Input | null) {
    const before = this.clock; this.clock += STEP; if (before < 0 && this.clock >= 0) for (const s of this.skaters) s.frozen = false;
    const player = this.skaters[0]; this.traffic.step(this.skaters, STEP);
    this.skaters.forEach((s, i) => {
      const rival = this.rivals[i]; s.step(rival ? rival.think(this.skaters, this.traffic, i ? player : null, STEP) : input!, STEP);
      if (i) { if (!s.finished && this.rested > 0) s.fill(0.08 * this.rested * STEP); const want = player.finished ? 1 : this.wanted(i, s.progress - player.progress); s.pace += clamp(want - s.pace, -0.02 * STEP, (0.03 + 0.03 * this.rested) * STEP); }
      if (s.finished && !this.finishes.some((f) => f.who === i)) { this.finishes.push({ who: i, time: s.time }); this.finishes.sort((a, b) => a.time - b.time); }
    });
    if (this.clock > 3 && !player.finished) { this.meter.read(player, this.rivals[0]?.input ?? input!, this.par); if (this.clock > 25) { this.easyT += STEP; this.easy += ((this.base() - this.easy) * STEP) / this.easyT; } } this.meet();
    const place = new Map(this.finishes.map((f, k) => [f.who, k])); this.order.sort((a, b) => (place.has(a) || place.has(b) ? (place.get(a) ?? 99) - (place.get(b) ?? 99) : this.skaters[b].progress - this.skaters[a].progress));
  }
  /** Rivals ride about as well as the player, a bit better than a slow one and a bit worse than a quick one, and never change it so fast that it shows. Whoever dawdles and then rides in earnest finds that they have something left as well. */
  private base() { const [a, b, c] = this.course.field ?? [1, 1, 1], [x, y, z] = FORMS, q = this.meter.form, f = clamp(q, 0.78, 1.4) - PLAIN; return (LEVELS[this.level].pace + 0.96 * f + 1.92 * f * f) * (q < y ? mix(a, b, clamp((q - x) / (y - x), 0, 1)) : mix(b, c, clamp((q - y) / (z - y), 0, 1))); }
  /** 0 to 1. Pace and boost come from it. The first half minute, which is flat on some courses, doesn't count. */
  private get rested() { return this.easyT ? clamp((this.base() - this.easy - 0.05) / 0.08, 0, 1) : 0; }
  /** Being away from where they like to be moves them a few percent, more if they are behind. Far ahead they ride their own race, and on the last stretch everybody does. */
  private wanted(i: number, lead: number) { const off = this.wish[i] - lead, near = (1 - clamp((lead - 120) / 180, 0, 1)) * clamp((this.course.finish - this.skaters[0].progress) / 300 - 1, 0, 1); return clamp(this.base() + 0.1 * this.rested + this.own[i] + clamp(off / 80, -1, 1) * (off > 0 ? 0.07 : 0.05) * near, 0.62, 1.07 + 0.01 * this.level); }
  private meet() {
    const S = this.skaters;
    for (let i = 0; i < S.length; i++) for (let j = 0; j < S.length; j++) {
      const a = S[i], b = S[j]; if (i === j || a.mode === "bail" || b.mode === "bail" || a.route !== b.route) continue;
      const ds = b.spots[b.route].s - a.spots[a.route].s, dl = b.spots[b.route].lat - a.spots[a.route].lat; if (Math.abs(ds) > 1.8 || Math.abs(b.y - a.y) > 1.2) continue;
      if (a.shoveT > 0.55 && Math.hypot(ds, dl) < REACH && Math.sign(dl || a.shoveSide) === a.shoveSide && b.stagger < 0.4 && b.safe <= 0) {
        b.hit(a.shoveSide, 5); a.shoveT = 0.5; a.emit({ kind: "shove", hit: true, side: a.shoveSide }); const pair = i * 9 + j; if (this.clock - (this.paid.get(pair) ?? -9) > 4) { this.paid.set(pair, this.clock); a.fill(0.08); }
      }
      // Two in one place drift apart, in the air as gently as on the ground. Slowly, at the start, they need more room.
      const room = Math.min(a.speed, b.speed) < 8 ? 0.95 : 0.78; if (i < j && Math.abs(ds) < 0.9 && Math.abs(dl) < room) { const p = a.course.routes[a.route].near(a.spots[a.route].s), side = Math.sign(dl || 1), apart = ((b.vx - a.vx) * p.rx + (b.vz - a.vz) * p.rz) * side, push = Math.max(0, 0.4 + (room - Math.abs(dl)) * 3 - apart) / 2; a.vx -= p.rx * side * push; a.vz -= p.rz * side * push; b.vx += p.rx * side * push; b.vz += p.rz * side * push; }
    }
  }
}
