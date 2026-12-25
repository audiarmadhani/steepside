import { type PerspectiveCamera, Vector3 } from "three";
import type { Terrain } from "../sim/course";
import type { Skater } from "../sim/skater";
import { clamp, ease, mix, noise, smooth, wrap } from "../sim/math";
import type { Actor } from "./actor";
import { FLOOR, type Landing, ROOF, Room, WALL } from "./room";

/** How fast walls, floors and roofs may move the camera, metres a second, and how far ahead they are seen coming. */
const YIELD = 4.5, AHEAD = 0.55, MOVE = 20, HOLD = 15, HEAD = 1.5;
/** A nudge that swings back by itself. */
class Spring { x = 0; private v = 0; constructor(private stiff: number, private damp: number) {} hit(v: number) { this.v += v; } clear() { this.x = this.v = 0; } step(dt: number) { for (let left = dt; left > 1e-6; left -= 1 / 240) { const h = Math.min(left, 1 / 240); this.v += (-this.stiff * this.x - this.damp * this.v) * h; this.x += this.v * h; } return this.x; } }

/** Follows close behind and low, so the road rushes past. */
export class Chase {
  yaw = 0; still = false; /** The view doesn't widen. */ calm = false; /** 0 to 1: how slow time runs. */ slow = 0; /** Where the rider will come down, while that matters. */ landing: Landing | null = null;
  private dist = 3.3; private high = 1.45; private fov = 64; private roll = 0; private shake = 0; private t = 0; private y = 0; private pitch = 0; private side = 0; private hang = 0; private dip = 0; private into = 0; private turn = 0; private lean = 0; private hero = 0; private fresh = true; private wasBack = false; private wasBoost = false;
  private off = new Vector3(); private was = new Vector3(); private push = 0; private lift = 0; private held = 0; private headY = HEAD; private near = 1; private seen: { route: number; age: number }[] = [];
  private back = new Spring(170, 15); private wide = new Spring(120, 13); private slide = new Spring(150, 15); private tip = new Spring(170, 17); private drop = new Spring(260, 20); readonly room: Room;
  constructor(readonly camera: PerspectiveCamera, readonly terrain: Terrain) { this.room = new Room(terrain); }
  cut() { this.fresh = true; }
  bump(k: number) { if (!this.still) this.shake = Math.min(1, this.shake + k); }
  /** Something passed closely on this side, -1 left or 1 right. */
  brush(side: number) { if (!this.still) { this.slide.hit(-side * 1.5); this.tip.hit(side * 0.42); } }
  /** Knocked by somebody, towards this side. */
  knock(side: number) { if (!this.still) { this.slide.hit(side * 3.2); this.tip.hit(-side * 0.9); this.bump(0.35); } }
  /** Down on the ground again, at so many metres a second. */
  land(hard: number, clean: boolean) { if (this.still) return; const k = clamp((hard - 3) / 14, 0, 1); this.drop.hit(-5.5 * k); if (clean) this.wide.hit(45); if (k > 0.35) this.bump(k * 0.4); }

  /** True when the picture has cut to another view. */
  update(a: Actor, s: Skater, dt: number, back = false): boolean {
    if (back !== this.wasBack) { this.wasBack = back; this.fresh = true; } const cut = this.fresh, k = (n: number) => (cut ? 1e3 : n), c = this.camera, C = this.terrain.course, room = this.room, real = dt / Math.max(0.3, 1 - this.slow / 1.5); this.t += dt; this.hero = cut ? 0 : ease(this.hero, s.mode === "air" ? this.slow : 0, this.slow > this.hero ? 13 : 4.5, real); const hero = this.hero;
    // The biggest jumps are seen from close by and from below, with the sky behind them.
    const fast = smooth(10, 34, s.speed), air = s.mode === "air" ? smooth(0.15, 0.9, s.air) : 0, fell = s.mode === "bail", r = C.routes[s.route], q = s.spots[s.route], ahead = r.near(q.s + 6 + s.speed * 0.35);
    // Tight bends are looked into early, and mouths of side ways a little.
    let sharp = 0; for (let d = 4; d < 8 + s.speed * 1.1; d += 3) sharp = Math.max(sharp, Math.abs(r.near(q.s + d).curve)); const tight = smooth(0.018, 0.045, sharp), far = r.near(q.s + 9 + s.speed * 0.75), bend = clamp(wrap(far.heading - a.heading), -1.3, 1.3);
    let lean = 0; if (!s.route && !fell) C.forks.forEach((f, i) => { const d = q.s - f.from; if (d > -70 && d < 14) lean = this.terrain.mouths[i].side * 0.105 * smooth(-70, -35, d) * smooth(14, 2, d); });
    const want = fell ? this.yaw + 0.25 * dt : a.heading + wrap(ahead.heading - a.heading) * 0.35 + bend * 0.14 * tight + lean * 0.3; if (cut) { this.yaw = want; this.y = a.at.y; this.pitch = this.push = this.lift = 0; this.near = 1; this.seen = []; for (const z of [this.back, this.wide, this.slide, this.tip, this.drop]) z.clear(); this.wasBoost = s.boosting; }
    this.yaw += wrap(want - this.yaw) * (1 - Math.exp(-(fell ? 2 : 6.5) * dt)); this.into = ease(this.into, fell ? 0 : bend * 0.3 * tight, k(4), dt); this.lean = ease(this.lean, lean, k(3.5), dt);
    // High up the camera hangs low, so that the street under the board can be seen.
    const land = (this.landing = fell ? null : room.landing(s)), high = land ? land.high : 0, hang = land ? smooth(1.7, 4, high) * smooth(0.05, 0.4, land.t) : 0; this.hang = ease(this.hang, hang, k(hang > this.hang ? 5 : 8), dt);
    if (s.boosting !== this.wasBoost) { this.wasBoost = s.boosting; if (!this.still) { this.back.hit(s.boosting ? 13 : -7); this.wide.hit(s.boosting ? 95 : -80); if (s.boosting) this.bump(0.12); } }
    this.dist = ease(this.dist, (fell ? 4.2 : 2.95 + fast * 0.55 + air * 0.9) + (s.boosting ? 0.45 : 0) + this.hang * 0.9, k(3), dt); this.high = ease(this.high, fell ? 2 : mix(1.32 + air * 0.35 - s.tuck * 0.22, 0.75, this.hang), k(4), dt); this.fov = ease(this.fov, this.calm ? 66 : 60 + fast * 15 + (s.boosting ? 11 : 0) + air * 3, k(4), dt); const keen = s.mode === "air" ? mix(s.vy < 0 ? 15 : 8, 14, this.hang) : 18; // Nobody is followed down a hole: the camera stops at its edge and looks after them.
    const hole = room.fallen(s); this.y = ease(this.y, hole ? Math.max(a.at.y, r.height(q.s) - 0.3) : a.at.y + (s.mode === "air" ? (s.vy / keen) * this.hang : 0), k(keen), dt); const edge = fell ? r.near(q.s) : null; this.side = ease(this.side, edge ? -Math.sign(q.lat) * clamp((Math.abs(q.lat) - edge.half + 2.5) * 0.5, 0, 1.6) : clamp(-s.steer * 0.38, -0.5, 0.5) - this.lean * 3 + this.hang * (this.turn ||= s.spots[s.route].lat > 0 ? -1 : 1) * 0.55, k(3.5), dt); if (this.hang < 0.02) this.turn = 0;
    const slope = fell ? clamp(r.near(q.s).slope, -0.5, 0.15) : s.mode === "ground" || s.mode === "grind" ? clamp(s.ground.slope, -0.4, 0.15) : clamp(s.vy / Math.max(12, s.speed), -0.45, 0.1) * 0.6; this.pitch = ease(this.pitch, slope, k(4), dt);
    const y = this.yaw + (back ? Math.PI : 0), fx = Math.sin(y), fz = -Math.cos(y), pitch = back ? -this.pitch : this.pitch, dist = mix(this.dist + this.back.step(dt), 3, hero) * this.near, side = this.side + this.slide.step(dt), O = this.off.set(-fx * dist - fz * side, mix(this.high - pitch * dist, 0.05, hero) + this.drop.step(dt), -fz * dist + fx * side);
    if (!hole) this.yield(a, s, dt, O, cut); if (!cut) { const m = O.distanceTo(this.was), top = MOVE * real; if (m > top) O.sub(this.was).multiplyScalar(top / m).add(this.was); } this.above(a, s, O, hole, cut ? 0 : dt); this.was.copy(O);
    this.shake = ease(this.shake, 0, 5, dt); const j = this.still ? 0 : this.shake * 0.14 + fast * fast * 0.007 + (s.boosting ? 0.009 : 0), n = (o: number) => (noise(this.t * 21, o) - 0.5) * 2 * j; const p = c.position.set(a.at.x + O.x + n(1), this.y + O.y + n(5), a.at.z + O.z + n(9));
    // Where to look. The rider's head always stays in the picture, whatever else is asked for.
    this.fov = clamp(this.fov, 40, 92); const open = clamp(mix(this.fov, 60, hero) + this.wide.step(dt), 40, 96), tall = Math.tan((open * Math.PI) / 360), broad = tall * c.aspect, reach = 5 + fast * 3, ty = this.y + mix(1.02, 0.85, s.tuck) + mix(pitch * reach + air * -0.25, 0.1, hero), tx = a.at.x + fx * reach, tz = a.at.z + fz * reach; let turn = Math.atan2(tx - p.x, -(tz - p.z)) + (back ? 0 : this.into + this.lean), up = Math.atan2(ty - p.y, Math.hypot(tx - p.x, tz - p.z));
    const low = land && !back ? Math.max(0, up - Math.atan2(land.y - p.y, Math.hypot(land.x - p.x, land.z - p.z)) - Math.atan(0.55 * tall)) * this.hang : 0; this.dip = ease(this.dip, low, k(6), dt); up -= this.dip * (1 - hero);
    const hx = a.at.x - p.x, hz = a.at.z - p.z, flat = Math.max(0.3, Math.hypot(hx, hz)), over = Math.atan2(a.at.y + (this.headY = ease(this.headY, a.fall ? a.fall.at[2].y - a.at.y : HEAD, k(9), dt)) - p.y, flat); turn = Math.atan2(hx, -hz) + clamp(wrap(turn - Math.atan2(hx, -hz)), -Math.atan(0.5 * broad), Math.atan(0.5 * broad)); up = clamp(up, over - Math.atan(0.74 * tall), over + Math.atan(0.6 * tall));
    c.up.set(0, 1, 0); c.lookAt(p.x + Math.sin(turn) * Math.cos(up), p.y + Math.sin(up), p.z - Math.cos(turn) * Math.cos(up)); this.roll = ease(this.roll, this.still ? 0 : -a.look.lean * 0.13, 5, dt); c.rotateZ(this.roll + this.tip.step(dt) * 0.35 + n(13) * 0.12); c.fov = open; c.updateProjectionMatrix(); this.fresh = false; return cut;
  }
  private head(a: Actor) { return a.at.y + HEAD; }

  /** Whatever happens, not under the ground. */
  private above(a: Actor, s: Skater, O: Vector3, hole: boolean, dt: number) { let need = 0; for (const { route: i } of this.seen) { const q = this.terrain.course.routes[i].locate(a.at.x + O.x, a.at.z + O.z, s.spots[i].s); if (q.s < 0 || q.s > this.terrain.course.routes[i].length || Math.abs(this.room.aside(i, q.s, q.lat, WALL + 0.25)) > 0) continue; const f = this.room.floor(i, q.s, q.lat); if (f < a.at.y + (i === s.route ? (hole ? 20 : 2.6) : 0.8)) need = Math.max(need, f + 0.2 - this.y - O.y); } this.held = dt ? this.held + clamp(need - this.held, -HOLD * 0.6 * dt, HOLD * dt) : need; O.y += this.held; }

  /** Keeps the way from the lens to the rider free of walls, floors, roofs and whatever stands about. Everything is seen coming, so it gives way slowly. */
  private yield(a: Actor, s: Skater, dt: number, O: Vector3, cut: boolean) {
    const room = this.room, R = this.terrain.course.routes, v = s.speed, fell = s.mode === "bail"; for (const z of this.seen) z.age += dt; const mine = this.seen.find((z) => z.route === s.route); if (mine) mine.age = 0; else this.seen.unshift({ route: s.route, age: 0 }); this.seen = this.seen.filter((z) => z.age < 1);
    const S = this.seen.map((z) => ({ i: z.route, own: z.route === s.route, r: R[z.route], at: R[z.route].locate(a.at.x + O.x, a.at.z + O.z, s.spots[z.route].s) })), own = S.find((z) => z.own)!, me = s.spots[s.route], T = [0, 0.05, 0.1, 0.16, 0.23, 0.31, 0.4, 0.5, AHEAD + 0.05];
    // Sideways: the least that keeps it on one of the routes the rider was on just now, now and in the next half second.
    let side = 0, room0 = Infinity; for (const z of S) { let need = 0; if (z.at.s < 0 || z.at.s > z.r.length) continue; for (const t of T) { const along = z.at.s + (z.own ? v * t : 0), d = room.aside(z.i, along, z.at.lat, fell ? -0.5 : 0) || (z.own ? room.round(s, z.i, along, z.at.lat, me.lat) : 0), k = Math.max(0, Math.abs(d) - YIELD * t); if (k > Math.abs(need)) need = Math.sign(d) * k; } if (Math.abs(need) < room0) { room0 = Math.abs(need); side = z.own ? need : need * Math.sign(z.r.near(z.at.s).rx * own.r.near(own.at.s).rx + z.r.near(z.at.s).rz * own.r.near(own.at.s).rz || 1); } }
    const step = (was: number, to: number) => (cut ? to : was + clamp(to - was, -YIELD * dt, YIELD * dt)); this.push = step(this.push, Math.abs(side) > Math.abs(this.push) ? side : ease(this.push, side, 7, dt)); const p = own.r.near(own.at.s); O.x += p.rx * this.push; O.z += p.rz * this.push; const lat = own.at.lat + this.push;
    // Up and down, measured from the height the camera follows.
    let low = -1e9, high = 1e9; const lag = this.y - a.at.y, G = (t: number) => (s.mode === "air" ? Math.max(a.at.y + s.vy * t - 7.75 * t * t, own.r.height(me.s + v * t) - 6) : a.at.y + (fell ? 0 : own.r.height(me.s + v * t) - own.r.height(me.s))), dip = s.mode === "air" ? this.landing?.t ?? 9 : 9;
    for (const t of T) {
      const go = v * t, y = (t < dip ? G(t) : own.r.height(me.s + v * t)) + lag * Math.exp(-12 * t), ys = Math.max(y, -1e9), head = y + HEAD + 0.15;
      for (const z of S) { const along = z.at.s + (z.own ? go : 0); if (along < 0 || along > z.r.length || Math.abs(room.aside(z.i, along, z.at.lat + (z.own ? this.push : 0), WALL + 0.35)) > 0) continue; let f = room.floor(z.i, along, z.at.lat + (z.own ? this.push : 0)); if (f > a.at.y + (z.own ? 2.4 : 0.8)) continue; f = Math.max(f, room.top(s, z.i, along, z.own ? lat : z.at.lat, t) + 0.12); low = Math.max(low, f + FLOOR - ys - YIELD * t); }
      // Under a roof, and not looking over or under the edge of one.
      const from = own.at.s + go, to = me.s + go, n = Math.max(1, Math.ceil(Math.abs(to - from))); for (let i = 0; i < n; i++) { const u = i / n, roof = room.ceil(s.route, from + (to - from) * u, mix(lat, me.lat, u)); if (roof > 1e8 || (roof < head - 0.25 && u > 0.6)) continue; high = Math.min(high, (roof - ROOF - head * u) / (1 - u) - ys + YIELD * t); }
    }
    const to = clamp(O.y, low, Math.max(low, high)) - O.y; this.lift = step(this.lift, Math.abs(to) > Math.abs(this.lift) || to * this.lift < 0 ? to : ease(this.lift, to, 6, dt)); O.y += this.lift;
    // When all that isn't enough, closer: but not so close that the rider fades out.
    let free = 1; const x = a.at.x, z = a.at.z, hy = this.head(a) - 0.1, routes = S.map((q) => q.i), hint = (i: number) => s.spots[i].s; for (let i = 1; i <= 5; i++) { const u = i / 5; if (room.solid(s, routes, x + O.x * u, mix(hy, this.y + O.y, u), z + O.z * u, hint)) { free = Math.max(0.6, (i - 1) / 5); break; } } this.near = cut ? 1 : clamp(ease(this.near, free < 1 ? this.near * 0.6 : 1, free < 1 ? 6 : 2.5, dt), 0.6, 1);
  }
}
