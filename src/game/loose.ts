import { Matrix4, Quaternion, Vector3 } from "three";
import { type Block, crossHeight, type Terrain } from "../sim/course";
import { clamp } from "../sim/math";
import type { Skater } from "../sim/skater";
import { matrixOf, type Props } from "../world/props";
import type { Sparks } from "./sparks";

interface Thing { id: number; route: number; p: Vector3; v: Vector3; q: Quaternion; w: Vector3; scale: number; asleep: number }
const M = new Matrix4(), S = new Vector3(), Q = new Quaternion();
/** Bins, crates and chairs that were hit and are now flying down the street. */
export class Loose {
  private things: Thing[] = []; readonly log: { at: number; id: number; route: number; vx: number; vz: number }[] = [];
  constructor(readonly props: Props, readonly terrain: Terrain, readonly fx: Sparks) {}
  reset() { for (const t of this.things) { const p = this.props.placed(t.id); if (p) this.props.move(t.id, matrixOf(p)); } this.things = []; }
  knock(b: Block, s: Skater, at: number) { this.log.push({ at, id: b.id, route: b.route, vx: s.vx, vz: s.vz }); this.launch(b.id, b.route, s.vx, s.vz); }
  launch(id: number, route: number, vx: number, vz: number) {
    const p = this.props.placed(id); if (!p || this.things.some((t) => t.id === id)) return; const m = matrixOf(p).clone(), pos = new Vector3(), q = new Quaternion(), sc = new Vector3(); m.decompose(pos, q, sc); const r = (k: number) => Math.sin(id * 7.3 + k * 3.1);
    this.things.push({ id, route, p: pos, v: new Vector3(vx * 0.95 + r(1) * 2.5, 3.4 + r(2) * 1.2, vz * 0.95 + r(3) * 2.5), q, w: new Vector3(vz * 0.45 + r(4) * 3, r(5) * 6, -vx * 0.45 + r(6) * 3), scale: sc.x, asleep: 0 }); for (let i = 0; i < 14; i++) this.fx.add("chip", pos.x, pos.y + 0.4, pos.z, vx * 0.6 + (Math.random() - 0.5) * 6, 1 + Math.random() * 4, vz * 0.6 + (Math.random() - 0.5) * 6, 0.012 + Math.random() * 0.025, 1.4, 0, pos.y + 0.02);
  }
  update(dt: number) {
    for (const t of this.things) { if (t.asleep > 0.6) continue; const R = this.terrain.course.routes[t.route]; t.v.y -= 13 * dt; t.p.addScaledVector(t.v, dt); const q = R.locate(t.p.x, t.p.z), near = R.near(q.s), lo = -(near.half + near.walkL) + 0.4, hi = near.half + near.walkR - 0.4, y = R.height(q.s) + crossHeight(R, q.s, clamp(q.lat, lo, hi));
      if (q.lat < lo || q.lat > hi) { const out = (q.lat < lo ? lo : hi) - q.lat; t.p.x += near.rx * out; t.p.z += near.rz * out; const w = t.v.x * near.rx + t.v.z * near.rz; t.v.x -= near.rx * w * 1.4; t.v.z -= near.rz * w * 1.4; }
      // Resting height grows with how far it has tipped over, so it lies on its side and doesn't sink.
      const up = Math.abs(S.set(0, 1, 0).applyQuaternion(t.q).y), low = y + (1 - up) * 0.26 * t.scale; if (t.p.y < low) { t.p.y = low; if (t.v.y < 0) t.v.y *= -0.32; const f = Math.exp(-2.1 * dt * (Math.abs(t.v.y) < 1 ? 1.6 : 1)); t.v.x *= f; t.v.z *= f; t.w.multiplyScalar(Math.exp(-2.6 * dt)); }
      t.asleep = t.v.length() < 0.5 && t.p.y < low + 0.05 ? t.asleep + dt : 0; const a = t.w.length() * dt; if (a > 1e-5) t.q.premultiply(Q.setFromAxisAngle(S.copy(t.w).normalize(), a)).normalize(); this.props.move(t.id, M.compose(t.p, t.q, S.setScalar(t.scale))); }
  }
}
