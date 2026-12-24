import { buildCourse, Terrain, type Course } from "./course";
import { clamp, rng } from "./math";
import { Rival, type Nature } from "./rival";
import { Skater, type Input, type Skill } from "./skater";
import { Traffic } from "./traffic";

export interface Person { id: string; name: string; line: string; skill: Skill; nature: Nature }
export const PEOPLE: Person[] = [
  { id: "juno", name: "Juno Hale", line: "Quick feet, quick turns", skill: { speed: 0.99, turn: 1.1, pop: 1.02, balance: 1.05 }, nature: { daring: 0.8, tricks: 1, temper: 0.35, forks: 0.6 } },
  { id: "teo", name: "Teo Varga", line: "Grew up on this hill", skill: { speed: 1.02, turn: 1, pop: 1, balance: 1 }, nature: { daring: 0.6, tricks: 0.7, temper: 0.5, forks: 0.7 } },
  { id: "marlow", name: "Marlow Okoye", line: "Heavy, fast, hard to move", skill: { speed: 1.045, turn: 0.92, pop: 0.95, balance: 0.95 }, nature: { daring: 0.4, tricks: 0.5, temper: 0.85, forks: 0.35 } },
  { id: "ines", name: "Ines Calder", line: "Lives on the handrails", skill: { speed: 0.985, turn: 1.04, pop: 1.07, balance: 1.25 }, nature: { daring: 1, tricks: 1.2, temper: 0.2, forks: 0.8 } },
  { id: "dov", name: "Dov Lind", line: "Never seems to hurry", skill: { speed: 1.01, turn: 1.02, pop: 0.98, balance: 1.12 }, nature: { daring: 0.5, tricks: 0.8, temper: 0.3, forks: 0.5 } },
];
const LANES = [0, -1.7, 1.7, -3.2, 3.2];
export const STEP = 1 / 120;
/** The slowest a rival will go to stay within sight of the player, as a share of their own pace. */
const EASY = 0.62;

export class Race {
  readonly course: Course; readonly terrain: Terrain; readonly traffic: Traffic; readonly skaters: Skater[]; readonly rivals: (Rival | null)[]; readonly people: Person[];
  /** Counts up to 0, which is the start. */
  clock = -3.6; readonly gone = new Set<number>(); order: number[] = []; readonly finishes: { who: number; time: number }[] = [];
  private readonly wish: number[];
  constructor(who: string, withRivals = true, readonly auto = false, course = buildCourse(), seed = 1) {
    this.course = course; this.terrain = new Terrain(course); this.traffic = new Traffic(course, 11, seed + 2);
    const me = PEOPLE.find((p) => p.id === who) ?? PEOPLE[0]; this.people = withRivals ? [me, ...PEOPLE.filter((p) => p !== me)] : [me];
    this.skaters = this.people.map((p, i) => new Skater(this.terrain, p.skill, LANES[i], this.gone));
    this.rivals = this.people.map((p, i) => (i || auto ? new Rival(this.skaters[i], p.nature, seed * 31 + i * 7) : null)); this.order = this.people.map((_, i) => i);
    this.skaters.forEach((s, i) => { s.seed = 1 + (Math.imul(seed + 11, 48271 + i * 7919) >>> 2); s.cars = this.traffic.cars; });
    // Where each rival would like to be around the player: one up the road and the others behind for a quick player, more of them ahead of a slow one. A different one each race.
    const r = rng(seed * 97 + 5), spots = [-64, -36, -14, 10]; this.wish = this.people.map((_, i) => (i ? spots.splice(Math.floor(r() * spots.length), 1)[0] : 0));
  }
  step(input: Input | null) {
    const before = this.clock; this.clock += STEP; if (before < 0 && this.clock >= 0) for (const s of this.skaters) s.frozen = false;
    const player = this.skaters[0]; this.traffic.step(this.skaters, STEP);
    this.skaters.forEach((s, i) => {
      const rival = this.rivals[i]; s.step(rival ? rival.think(this.skaters, this.traffic, i ? player : null, STEP) : input!, STEP);
      // Rivals far up the road ride a bit below their best and those behind dig in, always within what a rider can do. Their top speed changes slowly, a few percent a second.
      if (i) { const want = player.finished ? 1 : clamp(1 - (s.progress - player.progress - this.wish[i]) / 105, EASY, 1); s.pace += clamp(want - s.pace, -0.06 * STEP, 0.06 * STEP); }
      if (s.finished && !this.finishes.some((f) => f.who === i)) this.finishes.push({ who: i, time: s.time });
    });
    this.meet();
    const place = new Map(this.finishes.map((f, k) => [f.who, k])); this.order.sort((a, b) => (place.has(a) || place.has(b) ? (place.get(a) ?? 99) - (place.get(b) ?? 99) : this.skaters[b].progress - this.skaters[a].progress));
  }
  private meet() {
    const S = this.skaters;
    for (let i = 0; i < S.length; i++) for (let j = 0; j < S.length; j++) {
      const a = S[i], b = S[j]; if (i === j || a.mode === "bail" || b.mode === "bail" || a.route !== b.route) continue;
      const ds = b.spots[b.route].s - a.spots[a.route].s, dl = b.spots[b.route].lat - a.spots[a.route].lat; if (Math.abs(ds) > 1.8 || Math.abs(b.y - a.y) > 1.2) continue;
      if (a.shoveT > 0.55 && Math.abs(ds) < 1.5 && Math.abs(dl) < 1.9 && Math.sign(dl || a.shoveSide) === a.shoveSide && b.stagger < 0.4) { b.hit(a.shoveSide, 5); a.shoveT = 0.5; a.boost = Math.min(1, a.boost + 0.08); a.emit({ kind: "shove", hit: true, side: a.shoveSide }); }
      if (i < j && Math.abs(ds) < 0.9 && Math.abs(dl) < 0.62) { const p = a.course.routes[a.route].near(a.spots[a.route].s), side = Math.sign(dl || 1), push = (0.62 - Math.abs(dl)) * 3; a.vx -= p.rx * side * push; a.vz -= p.rz * side * push; b.vx += p.rx * side * push; b.vz += p.rz * side * push; }
    }
  }
}
