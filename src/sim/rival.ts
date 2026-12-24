import { clamp, rng, wrap } from "./math";
import { noInput, type Input, type Skater } from "./skater";
import type { Traffic } from "./traffic";

export interface Nature { daring: number; tricks: number; temper: number; forks: number }

/** Presses the same buttons a player would. */
export class Rival {
  readonly input: Input = noInput();
  private lane = 0; private laneT = 0; private hold = 0; private want: "" | "pop" | "rail" = ""; private r: () => number; private wantFork = -1; private decided = new Set<number>(); private airPlan = 0; private shoveT = 2;
  constructor(readonly me: Skater, readonly nature: Nature, seed: number) { this.r = rng(seed); this.lane = (this.r() - 0.5) * 3; }

  think(all: readonly Skater[], traffic: Traffic, player: Skater | null, dt: number): Input {
    const { me, input: i, r } = this, c = me.course, R = c.routes[me.route], { s, lat } = me.spots[me.route], p = R.near(s), ahead = 5 + me.speed * 0.55;
    i.flip = i.grab = i.grind = i.boost = i.shoveL = i.shoveR = false; i.y = 0; i.x = 0;
    if (me.mode === "bail") { i.jump = false; return i; }
    this.laneT -= dt; if (this.laneT <= 0) { this.laneT = 2 + r() * 3; const near = R.near(s + ahead * 2); this.lane = clamp(near.curve * 90, -1, 1) * near.half * 0.45 + (r() - 0.5) * near.half * 0.7; }
    let goal = this.lane;

    if (me.route === 0) c.forks.forEach((f) => {
      if (!this.decided.has(f.route) && s > f.from - 60 && s < f.from) { this.decided.add(f.route); if (r() < this.nature.forks) this.wantFork = f.route; }
      if (this.wantFork === f.route && s > f.from - 45 && s < f.from + 32) { const q = c.routes[f.route], t = q.near(Math.max(1, s - f.from + 14)), a = R.locate(t.x, t.z, s + 12); goal = a.lat; } else if (this.wantFork === f.route && s >= f.from + 32) this.wantFork = -1;
    });
    if (me.route === 2) { goal = 0; for (const g of c.gaps) if (s > g.from - 9 && s < g.from && me.mode === "ground") this.want = "pop"; }
    if (me.route === 3 || me.route === 1) goal = clamp(this.lane * 0.4, -1, 1);

    // Steer round whatever is in the lane: things standing about, cars, riders on the ground.
    const reach = ahead * 1.7; let left = 0, right = 0;
    const dodge = (bs: number, bl: number, half: number) => { const d = bs - s; if (d < -1.5 || d > reach || Math.abs(bl - goal) > half + 1) return; if (goal >= bl) right = Math.max(right, bl + half + 1.15 - goal); else left = Math.max(left, goal - (bl - half - 1.15)); };
    for (const b of me.terrain.blocks(me.route)) if (!b.soft) dodge(b.s - b.ls, b.lat, b.lw);
    if (me.route === 0) for (const t of traffic.cars) { const gap = t.s - s; if (gap > -4 && gap < 55) { const meet = (gap / Math.max(4, me.speed - t.speed)) ; if (meet < 2.4 && meet > 0) dodge(s + Math.min(gap, reach), t.lat, 1); } }
    goal += right > left ? right : -left; const edge = p.half + Math.min(1.4, me.route ? 0 : p.walkR) - 0.7; if (me.route !== 0 || this.wantFork < 0) goal = clamp(goal, -edge, edge);

    if (me.mode === "ground") {
      let target = p.heading + clamp((goal - lat) * 0.13, -0.5, 0.5) + p.curve * me.speed * 0.12;
      // In the mouth of a side way they look down that way, not down the road.
      if (this.wantFork > 0 && me.route === 0 && s > c.forks[this.wantFork - 1].from - 4) { const q = c.routes[this.wantFork], at = q.locate(me.x, me.z); target = q.near(at.s + me.speed * 0.3).heading + clamp(-at.lat * 0.13, -0.5, 0.5); }
      const off = wrap(target - me.yaw); i.x = clamp(off * 4.2, -1, 1); if (Math.abs(i.x) < 0.12) i.x = 0;
      const sharp = Math.max(Math.abs(R.near(s + ahead).curve), Math.abs(R.near(s + ahead * 1.8).curve)); if (sharp < 0.012 && Math.abs(i.x) < 0.3) i.y = 1;
      const lag = player ? player.progress - me.progress : 0;
      if (me.boost > 0.35 && sharp < 0.016 && (lag > -6 || r() < 0.0004)) i.boost = true; if (me.boosting && me.boost > 0.04 && sharp < 0.016) i.boost = true;

      if (!this.want && r() < dt * 0.55 * this.nature.tricks) this.want = "pop";
      for (const q of c.rails) if (q.route === me.route && !this.want && q.s0 > s + 6 && q.s0 < s + 10 && Math.abs(q.lat - lat) < 2.4 && r() < 0.06 * this.nature.daring) this.want = "rail";
      // Nobody jumps out of the start or from almost standing still.
      if (!this.hold && (me.time < 3 || me.speed < 9)) this.want = "";
      if (this.want) { this.hold += dt; i.jump = me.speed < 9 || this.hold < (this.want === "rail" ? 0.22 : 0.36); if (!i.jump) { this.airPlan = this.want === "rail" ? 3 : r() < 0.6 ? 1 : 2; this.want = ""; this.hold = 0; } } else i.jump = false;
      this.shoveT -= dt; if (this.shoveT <= 0) for (const o of all) { if (o === me || o.route !== me.route || o.mode === "bail") continue; const d = o.spots[o.route].lat - lat; if (Math.abs(o.spots[o.route].s - s) < 1.3 && Math.abs(d) < 1.7) { this.shoveT = 2.5 + r() * 3; if (r() < this.nature.temper) { if (d < 0) i.shoveL = true; else i.shoveR = true; } } }
    } else if (me.mode === "air") {
      i.jump = false; i.x = clamp((goal - lat) * 0.25, -0.35, 0.35); if (this.airPlan === 3) { i.grind = true; const q = c.rails.find((k) => k.route === me.route && s > k.s0 - 3 && s < k.s1 && Math.abs(k.lat - lat) < 2.4); if (q) i.x = clamp((q.lat - lat) * 0.9, -1, 1); }
      else if (this.airPlan === 1 && me.air > 0.08 && me.air < 0.2 && me.vy > 1.5) { i.flip = true; const k = r(); i.x = k < 0.25 ? -1 : k < 0.5 ? 1 : 0; i.y = k > 0.88 ? 1 : 0; }
      else if (this.airPlan === 2 && me.vy > -2.2) i.grab = true;
    } else { i.jump = false; i.x = clamp(-me.balance * 1.5, -1, 1); }
    return i;
  }
}
