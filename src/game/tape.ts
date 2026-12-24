import { Vector3 } from "three";
import { mix, wrap } from "../sim/math";
import type { Skater } from "../sim/skater";
import type { Car } from "../sim/traffic";
import type { CarSpot } from "../world/cars";
import { type Actor, FRAME } from "./actor";

const CAR = 6, BODY = 52;
/** A whole run, thirty pictures a second, for the replay and for the ghost. */
export class Tape {
  readonly hz = 30; count = 0; along: number[] = []; private people: Float32Array[] = []; private cars: Float32Array[] = []; private falls: Map<number, Float32Array>[]; private due = 0; private spots: CarSpot[];
  /** Moments worth showing again, in seconds, with how good they were. */
  readonly moments: { at: number; worth: number }[] = [];
  constructor(private actors: number, cars: readonly Car[]) { this.falls = Array.from({ length: actors }, () => new Map()); this.spots = cars.map((c) => ({ ...c })); }
  get length() { return Math.max(0, (this.count - 1) / this.hz); }
  mark(worth: number) { this.moments.push({ at: this.length, worth }); }

  write(dt: number, actors: readonly Actor[], cars: readonly Car[], me: Skater) {
    this.due += dt; if (this.due < 1 / this.hz) return; this.due = Math.min(this.due - 1 / this.hz, 1 / this.hz); const p = new Float32Array(FRAME * this.actors), c = new Float32Array(CAR * cars.length);
    actors.forEach((a, i) => { a.write(p, i * FRAME); if (a.fall) { const b = new Float32Array(BODY); a.fall.at.forEach((j, k) => j.toArray(b, k * 3)); a.fall.board.p.toArray(b, 45); a.fall.board.q.toArray(b, 48); this.falls[i].set(this.count, b); } });
    cars.forEach((k, i) => c.set([k.x, k.y, k.z, k.yaw, k.pitch, k.roll], i * CAR)); this.people.push(p); this.cars.push(c); this.along.push(me.progress); this.count++;
  }
  /** Shows a moment. Returns the cars as they stood. */
  play(t: number, actors: readonly Actor[], dt: number): CarSpot[] {
    const f = Math.min(Math.max(0, t * this.hz), this.count - 1.001), i = Math.floor(f), k = f - i, a = this.people[i], b = this.people[i + 1] ?? a;
    actors.forEach((x, n) => { const p = this.falls[n].get(i), q = this.falls[n].get(i + 1) ?? p; if (p && q) this.lie(x, p, q, k); else { const o = new Float32Array(FRAME * 2); o.set(a.subarray(n * FRAME, (n + 1) * FRAME)); o.set((q && !p ? a : b).subarray(n * FRAME, (n + 1) * FRAME), FRAME); x.rider.board.group.quaternion.identity(); x.read(o, 0, FRAME, k, dt); } });
    const c = this.cars[i], d = this.cars[i + 1] ?? c; this.spots.forEach((s, n) => { const o = n * CAR, far = Math.hypot(d[o] - c[o], d[o + 2] - c[o + 2]) > 5, u = far ? 0 : k; s.x = mix(c[o], d[o], u); s.y = mix(c[o + 1], d[o + 1], u); s.z = mix(c[o + 2], d[o + 2], u); s.yaw = c[o + 3] + wrap(d[o + 3] - c[o + 3]) * u; s.pitch = mix(c[o + 4], d[o + 4], u); s.roll = mix(c[o + 5], d[o + 5], u); }); return this.spots;
  }
  private lie(x: Actor, p: Float32Array, q: Float32Array, k: number) {
    const at = Array.from({ length: 15 }, (_, i) => new Vector3().fromArray(p, i * 3).lerp(new Vector3().fromArray(q, i * 3), k)), g = x.rider.board.group; x.shade.visible = false; x.group.position.copy(at[0]); x.at.copy(at[0]); x.at.y -= 0.3; x.group.quaternion.identity(); x.rider.body.rotation.set(0, 0, 0); g.position.fromArray(p, 45).lerp(new Vector3().fromArray(q, 45), k).sub(at[0]); g.quaternion.fromArray(p, 48); x.rider.limp(at.map((j) => j.sub(x.at).add(new Vector3(0, -0.3, 0))));
  }
  /** The player's own part, at half the rate. */
  ghost() { const n = Math.ceil(this.count / 2), frames = new Float32Array(n * FRAME), along = new Float32Array(n); for (let i = 0; i < n; i++) { frames.set(this.people[i * 2].subarray(0, FRAME), i * FRAME); along[i] = this.along[i * 2]; } return { hz: this.hz / 2, frames, along }; }
}
