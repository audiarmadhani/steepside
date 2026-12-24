import { Quaternion, Vector3 } from "three";
import type { Terrain } from "../sim/course";
import type { Skater } from "../sim/skater";
import { clamp } from "../sim/math";

/** Which joints are tied together. The later pairs only keep the trunk from folding up. */
const TIES: [number, number][] = [[0, 1], [1, 2], [1, 3], [1, 4], [3, 4], [3, 5], [4, 6], [5, 7], [6, 8], [0, 9], [0, 10], [9, 10], [9, 11], [10, 12], [11, 13], [12, 14], [0, 3], [0, 4], [9, 3], [10, 4], [9, 4], [10, 3], [1, 9], [1, 10], [2, 3], [2, 4]];
const APART: [number, number, number][] = [[7, 8, 0.2], [11, 12, 0.14], [13, 14, 0.16], [5, 0, 0.24], [6, 0, 0.24], [11, 1, 0.3], [12, 1, 0.3], [13, 0, 0.36], [14, 0, 0.36], [7, 0, 0.18], [8, 0, 0.18], [2, 11, 0.24], [2, 12, 0.24]];
const FAT = [0.13, 0.13, 0.12, 0.08, 0.08, 0.05, 0.05, 0.04, 0.04, 0.12, 0.12, 0.07, 0.07, 0.07, 0.07];

/** A body falling down the street, and its board carrying on alone. */
export class Fall {
  readonly at: Vector3[]; private was: Vector3[]; private rest: number[]; private hint: number; private left = 0; private g = { y: 0, slope: 0, side: 0, route: 0, s: 0, lat: 0, kind: "road" as const, found: true };
  readonly board = { p: new Vector3(), v: new Vector3(), q: new Quaternion(), spin: new Vector3() }; speed = 0; thump = 0;
  constructor(joints: Vector3[], readonly terrain: Terrain, readonly skater: Skater, vx: number, vy: number, vz: number, board: Vector3, turn: Quaternion, seed: number) {
    this.at = joints.map((j) => j.clone()); this.rest = TIES.map(([a, b]) => joints[a].distanceTo(joints[b])); this.hint = skater.spots[skater.route].s; const c = joints[0], tip = 3.2 + (seed % 5) * 0.5, l = Math.hypot(vx, vz) || 1, ax = -vz / l, az = vx / l, side = seed % 2 ? 1 : -1;
    // Feet stop first, so the body pitches forwards over them, with a little twist.
    this.was = this.at.map((p) => { const h = p.y - c.y + 0.35, wx = vx * (0.82 + h * 0.3), wz = vz * (0.82 + h * 0.3), ox = (p.z - c.z) * side * 1.6, oz = -(p.x - c.x) * side * 1.6; void ax; void az; return p.clone().sub(new Vector3(wx + ox, vy + (tip * h) / 3, wz + oz).multiplyScalar(1 / 120)); });
    this.board.p.copy(board); this.board.v.set(vx * 1.12 + side * 1.5, 2.2, vz * 1.12); this.board.q.copy(turn); this.board.spin.set(side * 4, 3.5, side * 9);
  }
  private ground(x: number, z: number, y: number) { const t = this.terrain, r = t.course.routes[this.skater.route], q = r.locate(x, z, this.hint), p = r.near(q.s); q.lat = clamp(q.lat, -(p.half + p.walkL), p.half + p.walkR); return t.surface(this.skater.route, q, y, this.g, this.skater.gone).y; }
  update(dt: number) { this.left += Math.min(dt, 0.05); while (this.left > 1 / 120) { this.step(1 / 120); this.left -= 1 / 120; } }
  private step(dt: number) {
    const { at, was } = this, r = this.terrain.course.routes[this.skater.route]; this.hint = r.locate(at[0].x, at[0].z, this.hint).s; const p0 = r.near(this.hint), lo = -(p0.half + p0.walkL) + 0.45, hi = p0.half + p0.walkR - 0.45; let hit = 0;
    at.forEach((p, i) => { const vx = (p.x - was[i].x) * 0.9985, vy = (p.y - was[i].y) * 0.9985, vz = (p.z - was[i].z) * 0.9985; was[i].copy(p); p.x += vx; p.y += vy - 15.5 * dt * dt; p.z += vz; });
    for (let k = 0; k < 7; k++) { TIES.forEach(([a, b], i) => { const A = at[a], B = at[b], dx = B.x - A.x, dy = B.y - A.y, dz = B.z - A.z, d = Math.hypot(dx, dy, dz) || 1e-5, f = ((d - this.rest[i]) / d) * 0.5; A.x += dx * f; A.y += dy * f; A.z += dz * f; B.x -= dx * f; B.y -= dy * f; B.z -= dz * f; }); for (const [a, b, m] of APART) { const A = at[a], B = at[b], dx = B.x - A.x, dy = B.y - A.y, dz = B.z - A.z, d = Math.hypot(dx, dy, dz) || 1e-5; if (d >= m) continue; const f = ((d - m) / d) * 0.5; A.x += dx * f; A.y += dy * f; A.z += dz * f; B.x -= dx * f; B.y -= dy * f; B.z -= dz * f; } }
    at.forEach((p, i) => { const y = this.ground(p.x, p.z, p.y) + FAT[i]; if (p.y < y) { const vy = p.y - was[i].y; hit = Math.max(hit, -vy / dt); p.y = y; const grip = 0.055; was[i].x += (p.x - was[i].x) * grip; was[i].z += (p.z - was[i].z) * grip; was[i].y = p.y + vy * 0.22; } const lat = (p.x - p0.x) * p0.rx + (p.z - p0.z) * p0.rz, out = lat < lo ? lo - lat : lat > hi ? hi - lat : 0; if (out) { p.x += p0.rx * out; p.z += p0.rz * out; was[i].x += p0.rx * out; was[i].z += p0.rz * out; } });
    if (hit > 3) this.thump = Math.max(this.thump, hit); this.speed = at[0].distanceTo(was[0]) / dt;
    const b = this.board; b.v.y -= 15.5 * dt; b.p.addScaledVector(b.v, dt); const by = this.ground(b.p.x, b.p.z, b.p.y); if (b.p.y < by) { b.p.y = by; if (b.v.y < 0) b.v.y *= -0.3; b.v.x *= 0.994; b.v.z *= 0.994; b.spin.x *= 0.9; b.spin.z *= 0.9; b.spin.y *= 0.99; const up = new Vector3(0, 1, 0).applyQuaternion(b.q), want = up.y >= 0 ? 1 : -1; b.q.premultiply(new Quaternion().slerp(new Quaternion().setFromUnitVectors(up, new Vector3(0, want, 0)), 0.12)); if (want < 0) b.p.y = by + 0.1; }
    const w = b.spin, a = w.length() * dt; if (a > 1e-5) b.q.premultiply(new Quaternion().setFromAxisAngle(w.clone().normalize(), a)).normalize();
  }
}
