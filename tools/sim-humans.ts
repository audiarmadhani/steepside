// Pretend people for the simulation: late eyes, on/off keys through the same ramp as the real controls, and mistakes.
import type { Block, Course, Rail, Ramp } from "../src/sim/course";
import type { Race } from "../src/sim/race";
import { REACH, type Input, type Skater } from "../src/sim/skater";
import { clamp, rng, wrap } from "../src/sim/math";
import { tooFast } from "../src/sim/rival";

export interface Habit {
  /** Seconds between seeing and doing, and how much of that is made up for by thinking ahead. */
  late: number; foresee: number;
  /** Wobble of the aim in radians, how far off it has to be before a key goes down, and the timing error of a jump in seconds. */
  shake: number; dead: number; timing: number;
  /** Seconds ahead an obstacle is noticed, and the chance it is noticed only at the last moment. */
  sight: number; miss: number;
  tuck: number; hop: number; blind: boolean; ramps: number; rails: number; forks: number; spins: number; manual: number; slide: boolean; boostAt: number; boostUse: number; shove: number; clean: number;
}
export const HABITS: Record<string, Habit> = {
  beginner: { late: 0.25, foresee: 0.35, shake: 0.13, dead: 0.13, timing: 0.13, sight: 1.3, miss: 0.14, tuck: 0.45, hop: 0.13, blind: true, ramps: 0.25, rails: 0.12, forks: 0.15, spins: 0.1, manual: 0, slide: false, boostAt: 0.5, boostUse: 0.35, shove: 0.25, clean: 0 },
  average: { late: 0.21, foresee: 0.7, shake: 0.06, dead: 0.08, timing: 0.07, sight: 1.9, miss: 0.04, tuck: 0.85, hop: 0.12, blind: false, ramps: 0.6, rails: 0.35, forks: 0.4, spins: 0.2, manual: 0.12, slide: false, boostAt: 0.35, boostUse: 1.5, shove: 0.8, clean: 0.15 },
  good: { late: 0.17, foresee: 0.9, shake: 0.025, dead: 0.05, timing: 0.035, sight: 2.5, miss: 0.01, tuck: 1, hop: 0.2, blind: false, ramps: 0.9, rails: 0.85, forks: 0.6, spins: 0.45, manual: 0.5, slide: true, boostAt: 0.15, boostUse: 20, shove: 1.5, clean: 0.6 },
};
/** Half-way between two others, to see that places follow skill all the way. */
const between = (a: Habit, b: Habit): Habit => Object.fromEntries(Object.entries(a).map(([k, v]) => [k, typeof v === "number" ? (v + (b[k as keyof Habit] as number)) / 2 : v])) as unknown as Habit;
HABITS.learner = between(HABITS.beginner, HABITS.average); HABITS.handy = between(HABITS.average, HABITS.good);
/** Good, but here for the score and not for the place. */
HABITS.showoff = { ...HABITS.good, hop: 1.2, manual: 0.8, spins: 0.7, rails: 1, ramps: 1 };
export const ABUSE = ["left", "right", "mash", "jump", "grab", "tuck", "grabhop"] as const;
export type Kind = "handsoff" | "beginner" | "learner" | "average" | "handy" | "good" | "showoff" | (typeof ABUSE)[number];

interface Seen { route: number; s: number; lat: number; yaw: number; speed: number; mode: string; balance: number; air: number; vy: number; high: number; boost: number; manual: boolean }
type Plan = { what: "hop" | "ramp" | "rail" | "gap"; at: number; hold: number; until: number; rail?: Rail; ramp?: Ramp; trick: "flip" | "grab" | "none"; trickAt: number; grabFor: number; dir: number; diry: number; spin: number };

export class Human {
  readonly input: Input = { x: 0, y: 0, jump: false, flip: false, grab: false, grind: false, boost: false, shoveL: false, shoveR: false };
  tries: { rail: Rail; t: number; got: boolean }[] = [];
  private seen: Seen[] = []; private r: () => number; private t = 0; private x = 0; private key = 0; private keyT = 0; private drift = 0; private lane = 0; private laneT = 0;
  private plan: Plan | null = null; private rolled = new Map<object | string, number>(); private fork = -1; private boosting = false; private boostT = 0; private tucking = true; private tuckT = 0; private shoveT = 0; private manualFor = 0; private cleaning = false; private cleanAt = 0; private landed = 0; private lastMode = "ground"; private mashT = 0; private leaveAt = 0;
  constructor(readonly me: Skater, readonly race: Race, readonly kind: Kind, seed: number, readonly only?: number) { this.r = rng(seed * 7919 + 13); this.lane = (this.r() - 0.5) * 3; }
  private bell() { return (this.r() + this.r() + this.r() - 1.5) * 1.155 * 1.73; }
  private roll(key: object | string) { let v = this.rolled.get(key); if (v === undefined) { v = this.r(); this.rolled.set(key, v); } return v; }

  private on = 0;
  think(dt: number): Input {
    const { me, input: i, r } = this; this.t += dt; const H = HABITS[this.kind];
    i.jump = i.flip = i.grab = i.grind = i.boost = i.shoveL = i.shoveR = false; i.x = i.y = 0;
    if (this.kind === "handsoff") return i;
    if (!H) return this.abuse(dt);
    // Over a gap the rider counts as being above the road below. People keep looking at the roof they jumped for.
    const c: Course = me.course; if (me.route || me.mode !== "air" || !this.on || !c.gaps.some((g) => g.route === this.on && me.spots[this.on].s > g.from - 1 && me.spots[this.on].s < g.to + 2 && Math.abs(me.spots[this.on].lat) < 8)) this.on = me.route;
    const spot = me.spots[this.on];
    this.seen.push({ route: this.on, s: spot.s, lat: spot.lat, yaw: me.yaw, speed: me.speed, mode: me.mode, balance: me.balance, air: me.air, vy: me.vy, high: me.y - c.routes[this.on].height(spot.s), boost: me.boost, manual: me.manual });
    const n = Math.round(H.late / dt); if (this.seen.length > n + 2) this.seen.shift();
    const a = this.seen[0], b = this.seen[Math.min(1, this.seen.length - 1)], ahead = H.late * H.foresee;
    if (a.mode === "bail") { this.plan = null; this.fork = -1; this.x = 0; return i; }
    const R = c.routes[a.route], s = a.s + a.speed * ahead, slew = wrap(b.yaw - a.yaw) / dt, yaw = a.yaw + clamp(slew, -2, 2) * ahead, lat = a.lat + Math.sin(wrap(a.yaw - R.near(a.s).heading)) * a.speed * ahead, p = R.near(s), v = Math.max(8, a.speed);
    this.drift += (-this.drift * 0.9 * dt) + this.bell() * H.shake * Math.sqrt(1.8 * dt);

    this.laneT -= dt; if (this.laneT <= 0) { this.laneT = 1.5 + r() * 3; const near = R.near(s + v); this.lane = (this.kind === "beginner" ? 0 : clamp(near.curve * 70, -1, 1) * near.half * 0.4) + (r() - 0.5) * near.half * 0.8; }
    let goal = a.route ? clamp(this.lane * 0.4, -1, 1) : this.lane;

    if (a.route) this.fork = -1; else for (const f of c.forks) {
      const go = this.only === undefined ? this.roll(f) < H.forks : this.only === f.route;
      if (go && s > f.from - 50 && s < f.from + 32) { const q = c.routes[f.route], t = q.near(Math.max(1, s - f.from + 16)); goal = R.locate(t.x, t.z, s + 14).lat; this.fork = f.route; } else if (this.fork === f.route) this.fork = -1;
      // Somebody who is not going that way keeps off the mouth when they can.
      if (!go && this.only !== undefined && s > f.from - 40 && s < f.from + 40) { const q = c.routes[f.route], t = q.near(12), side = Math.sign(R.locate(t.x, t.z, f.from + 12).lat); goal = -side * p.half * 0.35; }
    }
    const curvy = Math.max(Math.abs(R.near(s + v * 0.5).curve), Math.abs(R.near(s + v).curve));
    this.choose(a, s, lat, v, curvy, H, dt); const P = this.plan;
    if (P?.rail && a.mode !== "air") goal = P.rail.lat - Math.sign(P.rail.lat || 1) * 0.35; else if (P?.rail) goal = P.rail.lat; if (P?.ramp) goal = P.ramp.lat;

    // What is in the way, as far as it has been noticed.
    if (a.mode !== "grind") {
      let left = 0, right = 0; const dodge = (key: object, bs: number, bl: number, half: number, sight: number) => { const d = bs - s, seenAt = v * (this.roll(key) < H.miss ? sight * 0.35 : sight); if (d < -1.5 || d > seenAt) return; const room = half + 0.9 + H.shake * 2; if (Math.abs(bl - goal) > room && Math.abs(bl - lat) > room) return; const from = Math.abs(lat - bl) < 3 && d < v * 0.8 ? lat : goal; if (from >= bl) right = Math.max(right, bl + room - goal); else left = Math.max(left, goal - (bl - room)); };
      for (const q of me.terrain.blocks(a.route) as Block[]) if (!q.soft && !(P?.ramp && Math.abs(q.lat - goal) > q.lw + 0.5)) dodge(q, q.s - q.ls, q.lat, q.lw, H.sight);
      if (a.route === 0) for (const t of this.race.traffic.cars) { const gap = t.s - s; if (gap < -4 || gap > 80) continue; const meet = gap / Math.max(3, v - t.speed); if (meet < H.sight + 0.6 && meet > -0.3) dodge(t, s + Math.min(gap, v * 0.7), t.lat, 0.95, 9); }
      goal += right > left ? right : -left; if (!P?.rail && this.fork < 0) { const edge = p.half + Math.min(0.8, a.route ? 0 : p.walkR) - 0.8; goal = clamp(goal, -edge, edge); }
    }
    // Steering: a key is down or it isn't.
    let aim = R.near(s + v * 0.3).heading + clamp((goal - lat) * (this.kind === "beginner" ? 0.09 : 0.11), -0.45, 0.45) + this.drift;
    // In a fork's mouth the eyes are on the side way, not on the road.
    if (this.fork > 0 && s > c.forks[this.fork - 1].from - 4) { const q = c.routes[this.fork], m = R.point(s, lat, { x: 0, y: 0, z: 0 }), at = q.locate(m.x, m.z); aim = q.near(at.s + v * 0.35).heading + clamp(-at.lat * 0.12, -0.5, 0.5) + this.drift; }
    const off = wrap(aim - yaw); this.keyT -= dt;
    if (this.keyT <= 0) { const want = Math.abs(off) > (this.key ? H.dead * 0.4 : H.dead) ? Math.sign(off) : 0; if (want !== this.key) { this.key = want; this.keyT = 0.07; } }
    let want = this.key;

    if (a.mode === "ground") {
      this.tuckT -= dt; if (this.tuckT <= 0) { this.tuckT = 1 + r() * 2; this.tucking = r() < H.tuck; }
      i.y = this.tucking && curvy < 0.03 ? 1 : 0; if (H.slide && curvy > 0.03 && a.speed > 21 && Math.abs(off) > 0.18) i.y = -1; if (this.kind === "beginner" && Math.abs(off) > 0.45 && a.speed > 15) i.y = -1;
      if (tooFast(me)) { i.y = -1; this.boosting = false; }
      if (this.manualFor > 0) { this.manualFor -= dt; if (curvy < 0.02 && Math.abs(goal - lat) < 2.2) { i.grab = true; const bal = a.balance; want = Math.abs(bal) > 0.16 ? -Math.sign(bal) : 0; i.y = 0; } else this.manualFor = 0; }
      this.boostT -= dt; if (this.boosting ? a.boost < 0.03 || curvy > 0.035 || this.boostT < 0 : a.boost > H.boostAt && curvy < (this.kind === "beginner" ? 0.05 : 0.022) && r() < H.boostUse * dt) { this.boosting = !this.boosting; this.boostT = this.kind === "beginner" ? 0.4 + r() : 4; } i.boost = this.boosting;
      this.shoveT -= dt; if (this.shoveT <= 0) for (const o of this.race.skaters) if (o !== me && o.route === a.route && o.mode !== "bail" && Math.hypot(o.spots[o.route].s - s, o.spots[o.route].lat - lat) < REACH && r() < H.shove * dt * 3) { this.shoveT = 1; const right = o.spots[o.route].lat > lat === r() < 0.93; if (right) i.shoveR = true; else i.shoveL = true; }
    }
    if (a.mode === "grind") { const bal = a.balance; want = Math.abs(bal) > 0.17 ? -Math.sign(bal) : 0; if (this.lastMode !== "grind") this.leaveAt = this.t + 0.7 + r() * 3; i.boost = a.boost > H.boostAt && this.kind !== "beginner"; if (this.kind === "good" && this.t > this.leaveAt - 0.25) { i.jump = this.t < this.leaveAt; if (!i.jump) { this.plan = { what: "hop", at: 0, hold: 0, until: this.t, trick: r() < 0.6 ? "flip" : "none", trickAt: 0.12, grabFor: 0, dir: 0, diry: 0, spin: 0 }; this.leaveAt = this.t + 9; } } }

    // The jump itself and what is done in the air.
    if (P && P.what !== "hop" && P.until > this.t + 1.5) this.plan = null;
    if (this.plan && a.mode !== "grind") {
      const P = this.plan; if (this.t < P.until && this.t >= P.until - P.hold) i.jump = true;
      if (this.t > P.until + 3) this.plan = null;
      const live = this.t - P.until; if (me.mode === "air" && live > 0) {
        const below = me.y - c.routes[me.route].height(me.spots[me.route].s), land = below > 0 ? (me.vy + Math.sqrt(Math.max(0, me.vy ** 2 + 31 * below))) / 15.5 : 0;
        if (P.what === "rail") { if (live > 0.1) i.grind = true; if (i.grind && !this.tries.some((q) => q.rail === P.rail && this.t - q.t < 2)) this.tries.push({ rail: P.rail!, t: this.t, got: false }); }
        else if (P.trick === "flip" && live > P.trickAt && live < P.trickAt + 0.1 && (this.kind === "beginner" || land > 0.35)) { i.flip = true; want = P.dir; i.y = P.diry; }
        else if (P.trick === "grab" && live > 0.12 && live < P.grabFor && (this.kind === "beginner" || land > 0.22)) { i.grab = true; want = P.spin && (this.kind === "beginner" || land > 0.42) ? P.spin : live < 0.2 ? P.dir : 0; }
        else if (this.cleaning && land < 0.26 && land > -this.cleanAt) { i.jump = true; }
      } else if (live > 0.4) this.plan = null;
    }
    if (this.lastMode === "air" && me.mode === "ground") { if (r() < H.manual && !this.plan?.rail) this.manualFor = 0.8 + r() * 1.8; }
    // Letting go of the jump button at touchdown, early or late by as much as their timing is off.
    if (this.lastMode !== "air" && me.mode === "air") { this.cleaning = r() < H.clean; this.cleanAt = this.bell() * H.timing; } if (this.lastMode === "air" && me.mode === "ground") this.landed = this.t; if (this.cleaning && me.mode === "ground" && this.t - this.landed < this.cleanAt) i.jump = true;
    this.lastMode = me.mode; for (const q of this.tries) if (me.rail === q.rail) q.got = true;
    this.x += (want - this.x) * Math.min(1, dt * (want ? 9 : 16)); i.x = Math.abs(this.x) < 0.02 ? 0 : this.x; if (i.flip) i.x = P?.dir ?? 0; return i;
  }

  private choose(a: Seen, s: number, lat: number, v: number, curvy: number, H: Habit, dt: number) {
    if (this.plan || this.fork > 0 || a.mode !== "ground") return; const c = this.me.course, r = this.r, late = this.bell() * H.timing;
    const make = (what: Plan["what"], wait: number, hold: number, more: Partial<Plan> = {}) => { const k = r(); this.plan = { what, at: this.t, hold, until: this.t + Math.max(0.05, wait + late), trick: r() < 0.6 ? "flip" : "grab", trickAt: H.blind ? r() * 0.55 : 0.08 + r() * 0.14, grabFor: H.blind ? 0.2 + r() * 0.7 : 2, dir: k < 0.25 ? -1 : k < 0.5 ? 1 : 0, diry: k > 0.85 ? 1 : 0, spin: r() < H.spins ? (r() < 0.5 ? -1 : 1) : 0, ...more }; };
    for (const g of c.gaps) if (g.route === a.route && s < g.from && s > g.from - v * 0.62) { make("gap", (g.from - 2.2 - s) / v, 0.4, { trick: H.blind ? "none" : "flip" }); return; }
    for (const q of c.ramps) if (q.route === a.route && q.s > s && q.s - s < v * 1.2 && q.s - s > v * 0.7 && Math.abs(q.lat - lat) < 3 && !this.rolled.has(q) && this.roll(q) < H.ramps) { make("ramp", (q.s + q.len * 0.8 - s) / v, 0.4, { ramp: q }); return; }
    // Nobody lines up for a rail on the far side of a gap.
    for (const q of c.rails) if (q.route === a.route && !this.rolled.has(q) && !c.gaps.some((g) => g.route === a.route && g.from > s && g.from < q.s0)) {
      const long = q.s1 - q.s0 > 60, near = long ? s > q.s0 && s < q.s1 - 45 : q.s0 - s < v * 1.6 && q.s0 - s > v * 0.9; if (!near || Math.abs(q.lat - lat) > 6 || this.roll(q) > H.rails) continue;
      make("rail", long ? 1.3 : (q.s0 - s) / v - 0.12, 0.2, { rail: q }); return;
    }
    if (r() < H.hop * dt && (H.blind || curvy < 0.015)) make("hop", 0.15 + r() * 0.35, 0.15 + r() * 0.35);
  }

  private abuse(dt: number) {
    const i = this.input, r = this.r; if (this.kind === "left") i.x = -1; if (this.kind === "right") i.x = 1; if (this.kind === "tuck") { i.y = 1; i.boost = true; } if (this.kind === "grab") i.grab = true; if (this.kind === "jump") i.jump = this.t % 0.5 < 0.35;
    if (this.kind === "grabhop") { i.grab = this.me.mode === "ground" && this.t % 1.2 < 0.9; i.jump = this.t % 1.2 > 0.95; i.flip = this.me.mode === "air" && this.me.air > 0.08 && this.me.air < 0.15; i.y = 0; }
    if (this.kind === "mash") { this.mashT -= dt; if (this.mashT <= 0) { this.mashT = 0.1 + r() * 0.4; const k = () => r() < 0.4; this.held = { x: Math.floor(r() * 3) - 1, y: Math.floor(r() * 3) - 1, jump: k(), flip: k(), grab: k(), grind: k(), boost: k(), shoveL: k(), shoveR: k() }; } Object.assign(i, this.held); }
    return i;
  }
  private held: Partial<Input> = {};
}
