import { type PerspectiveCamera, Vector3 } from "three";
import type { Terrain } from "../sim/course";
import type { Skater } from "../sim/skater";
import { clamp, ease, mix, noise, smooth, wrap } from "../sim/math";
import type { Actor } from "./actor";

/** Follows close behind and low, so the road rushes past. */
export class Chase {
  yaw = 0; private dist = 3.3; private high = 1.45; private fov = 64; private roll = 0; private shake = 0; private t = 0; private look = new Vector3(); private pos = new Vector3(); private y = 0; private pitch = 0; private side = 0; private route = 0; private fresh = true; still = false;
  constructor(readonly camera: PerspectiveCamera, readonly terrain: Terrain) {}
  cut() { this.fresh = true; }
  bump(k: number) { if (!this.still) this.shake = Math.min(1, this.shake + k); }
  update(a: Actor, s: Skater, dt: number, back = false) {
    this.t += dt; const c = this.camera, fast = smooth(10, 34, s.speed), air = s.mode === "air" ? smooth(0.15, 0.9, s.air) : 0, fell = s.mode === "bail", r = this.terrain.course.routes[s.route], q = s.spots[s.route], ahead = r.near(q.s + 6 + s.speed * 0.35), want = fell ? this.yaw + 0.25 * dt : a.heading + wrap(ahead.heading - a.heading) * 0.35;
    if (this.fresh) { this.yaw = want; this.y = a.at.y; this.pitch = 0; } this.yaw += wrap(want - this.yaw) * (1 - Math.exp(-(fell ? 2 : 6.5) * dt)); const k = (n: number) => (this.fresh ? 1e3 : n);
    this.dist = ease(this.dist, (fell ? 4.2 : 2.95 + fast * 0.55 + air * 0.9) + (s.boosting ? 0.45 : 0), k(3), dt); this.high = ease(this.high, fell ? 2 : 1.32 + air * 0.35 - s.tuck * 0.22, k(4), dt); this.fov = ease(this.fov, 60 + fast * 15 + (s.boosting ? 11 : 0) + air * 3, k(4), dt); this.y = ease(this.y, a.at.y, k(s.mode === "air" ? (s.vy < 0 ? 15 : 8) : 18), dt); this.side = ease(this.side, clamp(-s.steer * 0.38, -0.5, 0.5), k(3.5), dt); const slope = fell ? clamp(r.near(q.s).slope, -0.5, 0.15) : s.mode === "ground" || s.mode === "grind" ? clamp(s.ground.slope, -0.4, 0.15) : clamp(s.vy / Math.max(12, s.speed), -0.45, 0.1) * 0.6; this.pitch = ease(this.pitch, slope, k(4), dt);
    const y = this.yaw + (back ? Math.PI : 0), fx = Math.sin(y), fz = -Math.cos(y), pitch = back ? -this.pitch : this.pitch; this.pos.set(a.at.x - fx * this.dist - fz * this.side, this.y + this.high - pitch * this.dist, a.at.z - fz * this.dist + fx * this.side);
    // Never inside a wall or under the street.
    let best = -1e9; if (s.mode !== "air" || this.fresh) this.route = s.route; const R = this.terrain.course, on = this.route, wide = R.routes[on].locate(a.at.x, a.at.z, s.spots[on].s), wp = R.routes[on].near(wide.s), inside = Math.abs(wide.lat) < wp.half + Math.max(wp.walkL, wp.walkR); for (const i of on ? [on, 0] : [0]) { const e = R.routes[i], z = e.locate(this.pos.x, this.pos.z, s.spots[i].s), p = e.near(z.s), lo = -(p.half + p.walkL) + 0.35, hi = p.half + p.walkR - 0.35; if (i === on && inside && (z.lat < lo || z.lat > hi)) { const d = clamp(z.lat, lo, hi) - z.lat; this.pos.x += p.rx * d; this.pos.z += p.rz * d; } const h = e.height(z.s); if (h < this.y + 2.5 && z.lat > lo - 0.5 && z.lat < hi + 0.5) best = Math.max(best, h); } if (best > -1e8) this.pos.y = Math.max(this.pos.y, best + 0.55);
    this.shake = ease(this.shake, 0, 5, dt); const j = this.still ? 0 : this.shake * 0.14 + fast * fast * 0.007 + (s.boosting ? 0.009 : 0), n = (o: number) => (noise(this.t * 21, o) - 0.5) * 2 * j; c.position.copy(this.pos).add(new Vector3(n(1), n(5), n(9)));
    const reach = 5 + fast * 3; this.look.set(a.at.x + fx * reach, this.y + mix(1.02, 0.85, s.tuck) + pitch * reach + air * -0.25, a.at.z + fz * reach); c.up.set(0, 1, 0); c.lookAt(this.look); this.roll = ease(this.roll, this.still ? 0 : -a.look.lean * 0.13, 5, dt); c.rotateZ(this.roll + n(13) * 0.12); c.fov = this.fov; c.updateProjectionMatrix(); this.fresh = false;
  }
}

/** Cameras standing beside the course, for the replay. */
export class Trackside {
  private left = 0; private kind = 0; private at = new Vector3(); private fov = 40; private n = 0;
  constructor(readonly camera: PerspectiveCamera, readonly terrain: Terrain) {}
  /** True when the picture has just cut to another camera. */
  update(target: Vector3, heading: number, speed: number, dt: number): boolean {
    const main = this.terrain.course.main, c = this.camera; this.left -= dt; let cut = false; const away = this.at.distanceTo(target);
    if (this.left <= 0 || (this.kind !== 2 && away > 60)) { cut = true; this.n++; this.kind = this.n % 4; const q = main.locate(target.x, target.z), s = Math.min(main.length - 2, q.s + 12 + speed * 1.1), p = main.near(s), side = this.n % 2 ? 1 : -1; main.point(s, side * (p.half + (this.kind === 1 ? -0.6 : 0.9)), this.at); this.at.y = Math.max(main.height(s), target.y - 1) + [0.45, 0.28, 0, 3.4][this.kind]; this.left = this.kind === 2 ? 3.4 : 3.9; this.fov = this.kind === 1 ? 62 : 46; if (Math.abs(target.y - main.height(q.s)) > 2.2 || Math.abs(q.lat) > p.half + p.walkL + 2) this.kind = 2; }
    if (this.kind === 2) { const a = heading + 2.5 + Math.sin(this.n) * 0.3, d = 3.1; c.position.set(target.x - Math.sin(a) * d, target.y + 0.75, target.z + Math.cos(a) * d); this.fov = 58; } else c.position.copy(this.at);
    c.up.set(0, 1, 0); c.lookAt(target.x, target.y + 0.85, target.z); const d = c.position.distanceTo(target); c.fov = this.kind === 2 ? 58 : clamp(this.fov * (9 / Math.max(5, d)) ** 0.75, 11, 66); c.updateProjectionMatrix(); return cut;
  }
  restart() { this.left = 0; }
}
