import { clamp, rng, wrap } from "./math";
import { REACH, SKIN, noInput, type Input, type Skater } from "./skater";
import type { Rail } from "./course";
import type { Traffic } from "./traffic";
import type { Way } from "./tricks";

/** `daring` rails and gaps, `tricks` how much they jump, `temper` shoving, `forks` side ways. The rest tells them apart. */
export interface Nature { daring: number; tricks: number; temper: number; forks: number;
  /** The side of the road they like, -1 to 1 of its half width, and how much their line wanders. */
  side: number; loose: number;
  /** Favourite flips and grabs, by direction, and the share of flips. */
  flips: Way[]; grabs: Way[]; flip: number;
  /** Chance of rolling out of a landing on two wheels, and how they meet a rail: 0 straight, 1 back, 2 nose, 3 across. */
  manual: number; grind: number;
  /** How much boost they keep back for later, the chance of turning a big grab into a spin, and how often they misjudge: a thing in the road seen late, a flip begun too low. */
  save: number; spin: number; slip: number }

/** The most speed a bend of this curvature allows. */
export const cornering = (c: number, grip: number, turning: number) => { const k = 0.75 * c, turn = 2.2 * turning * (grip < 1 ? 0.45 + 0.55 * grip : 1); return k < 1e-4 ? 99 : (-1 + Math.sqrt(1 + (4 * 0.052 * turn) / k)) / (2 * 0.052); };
/** Is somebody coming up to a hairpin, or to a bend on ice, faster than they can turn there? Ordinary bends never ask for brakes. */
export function tooFast(me: Skater): boolean {
  if (me.route || me.speed < 9) return false; const R = me.course.main, { s, lat } = me.spots[0];
  for (let d = 4; d < 44; d += 5) { const c = Math.abs(R.near(s + d).curve), g = me.terrain.grip(0, s + d, lat); if (c < (g < 1 ? 0.014 : 0.034)) continue; const v = cornering(c, g, me.skill.turn); if (me.speed > Math.sqrt(v * v + 2 * 7 * g * Math.max(0, d - 6))) return true; }
  return false;
}
/** The last stretch, in metres. Whoever has boost left spends it here. */
const SPRINT = 420;
/** Something in the way: how far ahead it is met, half its length along the way, where it is, half the width to stay clear of, and how bad it is to hit. */
interface Thing { d: number; long: number; lat: number; half: number; cost: number }
/** Presses the same buttons a player would. */
export class Rival {
  readonly input: Input = noInput();
  private lane = 0; private laneT = 0; private hold = 0; private want: "" | "hop" | "rail" | "gap" | "ramp" = ""; private r: () => number; private wantFork = -1; private decided = new Set<number>(); private airPlan = 0; private shoveT = 2;
  private hopT = 4; private ramp = -1; private skip = -1; private rollT = 0; private was = "ground"; private lead = 0; private sting = 0; private rails = new Map<object, boolean>(); private trick: Way = "none"; private turn = 0; private late = 0;
  private goal = 0; private lookT = 0; private jam = false; private seen = new Map<object, number>(); private sore: Skater | null = null; private soreT = 0; private angry = false; private hurt = 0; private near: Rail[] = []; private nearT = 0;
  constructor(readonly me: Skater, readonly nature: Nature, seed: number) { this.r = rng(seed); this.lane = (this.r() - 0.5) * 3; }

  /** Seconds ahead at which they take notice of something. Now and then somebody is looking elsewhere. */
  private sight(o: object) { let v = this.seen.get(o); if (v === undefined) { v = this.r() < this.nature.slip ? 0.35 + this.r() * 0.3 : 1.9 + this.r() * 0.5; this.seen.set(o, v); } return v; }

  /** The best line to `goal`: every place across the road is tried, and the way over there counts as much as the place. */
  private line(goal: number, keen: number, edge: number, things: readonly Thing[]): number {
    // With something ahead they stay with what they have decided, instead of dithering in front of it.
    const { me } = this, stay = things.length ? 0.7 : 0.2, { lat } = me.spots[me.route], lag = 1.5 + me.speed * 0.16, lo = Math.min(-edge, goal), hi = Math.max(edge, goal); let best = goal, low = Infinity, worst = 0;
    for (let k = -1; k <= Math.ceil((hi - lo) / 0.45); k++) {
      const l = k < 0 ? goal : Math.min(hi, lo + k * 0.45); let cost = Math.abs(l - goal) * keen + Math.abs(l - this.goal) * stay, bad = 0;
      for (const q of things) for (const end of [Math.max(0, q.d - q.long), q.d + q.long]) { if (end < 0) continue; const at = l + (lat - l) * Math.exp(-0.13 * Math.max(0, end - lag)), deep = q.half + 0.15 - Math.abs(at - q.lat); if (deep > 0) { const c = q.cost * Math.min(1, 0.3 + deep); cost += c; if (deep > 0.15) bad += c; } }
      if (cost < low) { low = cost; best = l; worst = bad; }
    }
    this.jam = worst > 12; return best;
  }

  think(all: readonly Skater[], traffic: Traffic, player: Skater | null, dt: number): Input {
    const { me, input: i, r, nature: N } = this, c = me.course, R = c.routes[me.route], { s, lat } = me.spots[me.route], p = R.near(s), ahead = 5 + me.speed * 0.55;
    i.flip = i.grab = i.grind = i.boost = i.shoveL = i.shoveR = false; i.y = 0; i.x = 0;
    if (me.mode === "bail") { i.jump = false; this.want = ""; this.hold = this.rollT = this.soreT = 0; this.was = "bail"; return i; }
    this.laneT -= dt; if (this.laneT <= 0) { this.laneT = 2 + r() * 3; const near = R.near(s + ahead * 2); this.lane = clamp(near.curve * 90, -1, 1) * near.half * 0.45 + (N.side * 0.35 + (r() - 0.5) * N.loose) * near.half; }
    let goal = this.lane, keen = 1;

    // Being passed stings: for a few seconds they spend whatever boost they have.
    const lag = player ? player.progress - me.progress : 0; if (this.lead < -1 && lag > 1) { this.sting = 5; this.lead = lag; } else if (lag < -1 || !player) this.lead = lag; this.sting -= dt;
    // A shove puts them off for a moment. Then the hot-tempered go after whoever it was, and the others get out of reach.
    this.soreT -= dt; this.hurt -= dt; if (me.stagger > 0.9 && this.hurt <= 0) { this.hurt = 0.45; this.sore = all.reduce<Skater | null>((a, o) => (o !== me && o.shoveT > 0.2 && Math.hypot(o.x - me.x, o.z - me.z) < 3.5 ? o : a), null); this.soreT = this.sore ? 5 : 0; this.angry = r() < N.temper; this.want = ""; this.hold = this.rollT = 0; if (this.angry) this.shoveT = Math.min(this.shoveT, 0.6 + r() * 0.6); }
    if (this.soreT > 0 && this.sore && this.sore.route === me.route && this.sore.mode !== "bail") { const o = this.sore.spots[me.route], d = o.s - s, side = Math.sign(lat - o.lat) || 1; if (Math.abs(d) < 9) { goal = o.lat + side * (this.angry ? 1.15 : 2.6); if (this.angry && d > 0.5) this.sting = Math.max(this.sting, 0.1); } }
    // Nobody takes off beside or right behind the player, where they would hang over their head.
    const crowd = player && player.mode !== "bail" && Math.abs(player.route ? player.progress - me.progress : player.spots[0].s - me.progress) < 9 + 1.4 * Math.abs(me.speed - player.speed) && Math.hypot(player.x - me.x, player.z - me.z) < 9 + 1.4 * Math.abs(me.speed - player.speed);

    if (me.route === 0) c.forks.forEach((f) => {
      if (!this.decided.has(f.route) && s > f.from - 60 && s < f.from) { this.decided.add(f.route); if (r() < N.forks) this.wantFork = f.route; }
      if (this.wantFork === f.route && s > f.from - 45 && s < f.from + 32) { const q = c.routes[f.route], t = q.near(Math.max(1, s - f.from + 14)), a = R.locate(t.x, t.z, s + 12); goal = a.lat; keen = 4; } else if (this.wantFork === f.route && s >= f.from + 32) this.wantFork = -1;
    });
    // Side ways are narrow. Over a gap they keep to the middle, and jump just before it.
    const gaps = me.terrain.gaps(me.route), hole = gaps.some((g) => s > g.from - 40 && s < g.to); if (me.route || hole) goal = hole ? 0 : clamp(this.lane * 0.4, -1, 1); if (hole) keen = 4; for (const g of gaps) if (s > g.from - 9 && s < g.from && me.mode === "ground") this.want = "gap";
    // A ramp not far off their line is what they came for, and somewhere to boost to. Without a wish to fly they go round it.
    const ramps = me.terrain.ramps(me.route); let ramp = -1; if (!hole && this.wantFork < 0) ramps.forEach((q, n) => { if (q.s < s - q.len - 1 || q.s > s + me.speed * 1.7 || (ramp >= 0 && ramps[ramp].s < q.s)) return; ramp = n; }); if (ramp !== this.ramp && me.mode === "ground") this.ramp = -1;
    if (ramp >= 0 && me.mode === "ground") { const q = ramps[ramp]; if (ramp !== this.ramp && ramp !== this.skip) { if (Math.abs(q.lat - lat) < 4 && r() < 0.45 + 0.5 * N.tricks) this.ramp = ramp; else this.skip = ramp; } if (crowd && this.ramp === ramp && s < q.s - 5) { this.ramp = -1; this.skip = ramp; }
      if (this.ramp === ramp) { goal = q.lat; keen = 3; if (Math.abs(q.lat - lat) < q.half && s > q.s + q.len * 0.86 - 0.36 * me.speed) this.want = "ramp"; } }

    // Those who like rails go looking for them.
    this.nearT -= dt; if (this.nearT <= 0 || (this.near[0] && this.near[0].route !== me.route)) { this.nearT = 0.2; this.near = c.rails.filter((q) => q.route === me.route && q.s1 > s - 2 && q.s0 < s + 80); }
    let rail: object | null = null; if (me.mode === "ground" && this.ramp < 0 && !hole && this.wantFork < 0) for (const q of this.near) if (q.route === me.route && q.s0 > s + 5 && q.s0 < s + 34 && Math.abs(q.lat - lat) < 7) { if (!this.rails.has(q)) this.rails.set(q, r() < N.daring * N.daring * 0.6); if (this.rails.get(q)) { goal = q.lat - Math.sign(q.lat || 1) * 0.6; keen = 2; rail = q; break; } }

    // Twenty times a second they look at what is on the way and choose a line through it.
    const edge = p.half + Math.min(1.4, me.route ? 0 : p.walkR) - 0.7; if (me.route !== 0 || this.wantFork < 0) goal = clamp(goal, -edge, edge);
    this.lookT -= dt; if (this.lookT <= 0) {
      this.lookT = 0.05; const things: Thing[] = [], v = Math.max(5, me.speed);
      for (const b of me.terrain.blocks(me.route)) { const d = b.s - s; if (b.soft || d < -b.ls - 1 || d - b.ls > v * 2.4 || me.gone.has(b.id) || d - b.ls > v * this.sight(b)) continue; things.push({ d, long: b.ls + 0.6, lat: b.lat, half: b.lw + SKIN + 0.2, cost: 30 }); }
      for (const [n, q] of ramps.entries()) if (n !== this.ramp && q.s + q.len > s && q.s - s < v * 1.8) things.push({ d: q.s + q.len / 2 - s, long: q.len / 2, lat: q.lat, half: q.half + 0.4, cost: 9 });
      for (const q of this.near) if (q.route === me.route && q !== rail && q.kind !== "guard" && q.s1 > s && q.s0 - s < v * 1.4) things.push({ d: Math.max(0, (q.s0 + q.s1) / 2 - s), long: Math.min((q.s1 - q.s0) / 2, (q.s1 - s) / 2), lat: q.lat, half: 0.65, cost: 6 });
      if (me.route === 0) for (const t of traffic.cars) { const gap = t.s - s, close = me.speed - t.speed; if (gap < -4 || gap > 110) continue; if (Math.abs(gap) < 3) { things.push({ d: 1, long: 3, lat: t.lat, half: 1.4, cost: 40 }); continue; } if (close < 1) continue; const meet = Math.max(0, gap - 2.3) / close; if (gap > 0 && meet < 0.7 + this.sight(t)) things.push({ d: meet * v + 2, long: 2 + (4.6 / close) * v * 0.5, lat: t.lat, half: 1.5, cost: 40 }); }
      for (const o of all) { if (o === me || o.route !== me.route) continue; const q = o.spots[o.route], d = q.s - s, close = me.speed - o.speed;
        if (o.mode === "bail") { if (d > -1 && d < v * 1.8) things.push({ d, long: 1, lat: q.lat, half: 0.9, cost: 18 }); continue; }
        // Past somebody slower with an arm's length between, and never straight in front of the player or where the player's picture is taken from.
        if (o === this.sore && this.angry && this.soreT > 0) continue; if (Math.abs(d) < 1.4) things.push({ d: 1, long: 2, lat: q.lat, half: 0.95, cost: 8 }); else if (d > 0 && close > 0.5 && d / close < 1.5) things.push({ d: (d / close) * v, long: 3, lat: q.lat, half: 1.05, cost: 8 });
        if (o === player && !hole && d < 0 && d > -7) things.push({ d: 2, long: 8, lat: q.lat, half: 1.3, cost: 5 }); if (o === player && !hole && d > 0 && d < 7 && close < 2.5) things.push({ d: 2, long: 6, lat: q.lat, half: 1.1, cost: 4 }); }
      this.goal = this.line(goal, keen, edge, things);
    }
    goal = this.goal;

    this.hopT -= dt; if (this.was === "air" && me.mode === "ground" && r() < N.manual) this.rollT = 0.7 + r() * 1.3; if (this.was !== "air" && me.mode === "air") this.hopT = Math.max(this.hopT, 4); this.was = me.mode;
    if (me.mode === "ground") {
      let target = p.heading + clamp((goal - lat) * 0.13, -0.5, 0.5) + p.curve * me.speed * 0.12;
      // In the mouth of a side way they look down that way, not down the road.
      if (this.wantFork > 0 && me.route === 0 && s > c.forks[this.wantFork - 1].from - 4) { const q = c.routes[this.wantFork], at = q.locate(me.x, me.z); target = q.near(at.s + me.speed * 0.3).heading + clamp(-at.lat * 0.13, -0.5, 0.5); }
      const off = wrap(target - me.yaw); i.x = clamp(off * 4.2, -1, 1); if (Math.abs(i.x) < 0.12) i.x = 0;
      const sharp = Math.max(Math.abs(R.near(s + ahead).curve), Math.abs(R.near(s + ahead * 1.8).curve)); if (sharp < 0.012 && Math.abs(i.x) < 0.3 && this.hurt <= 0) i.y = 1; const brake = tooFast(me) || (this.jam && me.speed > 9); if (brake) i.y = -1;
      // A sharp corner at speed is slid round.
      if (!brake && me.speed > 25.5 && p.curve * off > 0 && Math.abs(p.curve) > 0.016 && Math.abs(off) > 0.09) { i.y = -1; i.x = Math.sign(off) * Math.max(0.4, Math.abs(i.x)); }
      // Boost goes when there is more than they like to keep. The impatient spend it right out of the start. Before the last stretch they put some by, and there they spend it all.
      const left = c.finish - me.progress, keep = this.sting > 0 || left < SPRINT || (me.time < 12 && N.save < 0.4) ? 0.08 : left < SPRINT * 2 ? Math.max(0.6, N.save) : N.save; if (sharp < 0.016 && this.hurt <= 0 && (me.boost > keep || (me.boosting && me.boost > (left < SPRINT * 2 && left > SPRINT ? keep - 0.2 : 0.02)))) i.boost = true; if (brake) i.boost = false;
      if (this.rollT > 0) { this.rollT -= dt; if (sharp < 0.016 && !this.want && Math.abs(goal - lat) < 1.6) { i.grab = true; i.x = clamp(-me.balance * 1.7, -1, 1); i.y = 0; } else this.rollT = 0; }

      // Without a ramp, a rail or a gap they only hop now and then.
      if (!this.want && !crowd && this.hopT <= 0 && sharp < 0.014 && r() < dt * 0.16 * N.tricks && !gaps.some((g) => g.drop && s > g.from - 34 && s < g.from - 9)) this.want = "hop"; // Never just before a pit: they would come down in it.
      if (!crowd && this.hopT <= 2) for (const q of this.near) if (q.route === me.route && !this.want && q.s0 > s + 6 && q.s0 < s + 10 && Math.abs(q.lat - lat) < 2.4 && r() < 0.09 * N.daring) this.want = "rail";
      // Nobody jumps out of the start or from almost standing still.
      if (!this.hold && this.want !== "gap" && (me.time < 3 || me.speed < 9)) this.want = "";
      if (this.want) { this.hold += dt; i.jump = me.speed < 9 || (this.want === "ramp" ? me.ground.kind !== "ramp" || s < ramps[this.ramp]?.s + ramps[this.ramp]?.len * 0.8 : this.hold < (this.want === "rail" ? 0.22 : this.want === "hop" ? 0.26 : 0.36)); if (this.hold > 1.2) i.jump = false;
        if (!i.jump) { this.airPlan = this.want === "rail" ? 3 : r() < N.flip ? 1 : 2; const of = this.airPlan === 1 ? N.flips : N.grabs; this.trick = of[Math.floor(r() * of.length)]; this.turn = r() < N.spin ? (r() < 0.5 ? -1 : 1) : 0; this.late = this.want !== "gap" && r() < N.slip ? 0.16 + r() * 0.1 : 0; this.want = ""; this.hold = 0; } } else i.jump = false;
      this.shoveT -= dt; if (this.shoveT <= 0 && this.hurt <= 0) for (const o of all) { if (o === me || o.route !== me.route || o.mode === "bail") continue; const d = o.spots[o.route].lat - lat; if (Math.hypot(o.spots[o.route].s - s, d) < REACH - 0.1) { this.shoveT = 2.5 + r() * 3; if (r() < N.temper || (o === this.sore && this.angry && this.soreT > 0)) { if (d < 0) i.shoveL = true; else i.shoveR = true; if (o === this.sore) this.soreT = 0; } } }
    } else if (me.mode === "air") {
      // Over a hole what counts is its far side, not the bottom.
      const over = gaps.find((g) => s > g.from - 1 && s < g.to), h = Math.max(0, me.y - (over ? Math.max(me.ground.y, R.height(over.to + 1)) : me.ground.y)), land = (me.vy + Math.sqrt(Math.max(0, me.vy ** 2 + 31 * h))) / 15.5, put = () => { i.x = this.trick === "left" ? -1 : this.trick === "right" ? 1 : 0; i.y = this.trick === "up" ? 1 : this.trick === "down" ? -1 : 0; };
      i.jump = false; i.x = clamp((goal - lat) * 0.25, -0.35, 0.35); if (this.airPlan === 3) { i.grind = true; const q = c.rails.find((k) => k.route === me.route && s > k.s0 - 3 && s < k.s1 && Math.abs(k.lat - lat) < 2.4); if (q) { i.x = clamp((q.lat - lat) * 0.9, -0.45, 0.45); if (N.grind === 3 && Math.abs(q.lat - lat) < 0.6) i.x = Math.sign(q.lat - lat || 1) * 0.6; i.y = N.grind === 1 ? -1 : N.grind === 2 ? 1 : 0; } }
      // Once in a while somebody waits too long with a flip, and meets the road before the board has come round.
      else if (this.airPlan === 1 && !me.flip && me.air > 0.08 && (this.late ? land < this.late && land > 0.1 && me.vy < 0 : land > 0.66)) { i.flip = me.air % 0.1 < 0.05; put(); this.trick = N.flips[Math.floor(me.air * 97) % N.flips.length]; }
      else if (this.airPlan === 2 && me.air > 0.12 && land > 0.16) { i.grab = true; if (!me.grab) { put(); if (land < 0.85) this.turn = 0; } else if (this.turn) i.x = land > 0.42 ? this.turn : 0; }
    } else { i.jump = false; i.x = clamp(-me.balance * 1.5, -1, 1); }
    return i;
  }
}
