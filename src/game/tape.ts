import { Quaternion, Vector3 } from "three";
import { clamp, mix, wrap } from "../sim/math";
import type { Skater } from "../sim/skater";
import type { Car } from "../sim/traffic";
import type { CarSpot } from "../world/cars";
import { type Actor, FRAME } from "./actor";

const CAR = 6, BODY = 52, HZ = 30, GHOST = 15;
/** Where the player was on the course at one moment of a recording. */
export interface Spot { t: number; x: number; y: number; z: number; route: number; s: number; lat: number; along: number; speed: number; mode: Skater["mode"]; heading: number; boosting: boolean }
/** A whole run for the replay and for the ghost: about thirty pictures a second, each with the time it was shown at, so it plays evenly on any screen. */
export class Tape {
  count = 0; private times: number[] = []; private people: Float32Array[] = []; private cars: Float32Array[] = []; private falls: Map<number, Float32Array>[]; private spots: CarSpot[]; private hint = 0;
  /** The player's way, one for every picture. */
  readonly path: Spot[] = [];
  /** Moments worth showing again, in seconds, with how good they were and how much time round them belongs to it. */
  readonly moments: { at: number; worth: number; before: number; after: number }[] = [];
  /** Seconds since the recording began, now. */
  length = 0; private from = 0;
  constructor(private actors: number, cars: readonly Car[]) { this.falls = Array.from({ length: actors }, () => new Map()); this.spots = cars.map((c) => ({ ...c })); }
  mark(worth: number, before = 1.7, after = 1.7) { this.moments.push({ at: this.length, worth, before, after }); }

  /** Call once for every picture shown, with the moment it shows. */
  write(clock: number, actors: readonly Actor[], cars: readonly Car[], me: Skater) {
    if (!this.count) this.from = clock; const t = (this.length = clock - this.from); if (this.count && t < this.times[this.count - 1] + 1 / HZ - 0.004) return; const p = new Float32Array(FRAME * this.actors), c = new Float32Array(CAR * cars.length);
    actors.forEach((a, i) => { a.write(p, i * FRAME); if (a.fall) { const b = new Float32Array(BODY); a.fall.at.forEach((j, k) => j.toArray(b, k * 3)); a.fall.board.p.toArray(b, 45); a.fall.board.q.toArray(b, 48); this.falls[i].set(this.count, b); } });
    cars.forEach((k, i) => c.set([k.x, k.y, k.z, k.yaw, k.pitch, k.roll], i * CAR)); this.people.push(p); this.cars.push(c); this.times.push(t); const a = actors[0], q = me.spots[me.route]; this.path.push({ t, x: a.at.x, y: a.at.y, z: a.at.z, route: me.route, s: q.s, lat: q.lat, along: me.progress, speed: me.speed, mode: me.mode, heading: a.heading, boosting: me.boosting }); this.count++;
  }
  /** The picture at or just before a moment, and how far on to the next one. */
  private find(t: number): [number, number] {
    const T = this.times, n = T.length; let i = clamp(this.hint, 0, n - 1); if (T[i] > t || (T[i + 8] ?? 1e9) < t) { let lo = 0, hi = n - 1; while (lo < hi) { const m = (lo + hi + 1) >> 1; if (T[m] <= t) lo = m; else hi = m - 1; } i = lo; } while (i < n - 1 && T[i + 1] <= t) i++; this.hint = i;
    return i >= n - 1 ? [Math.max(0, n - 2), 1] : [i, clamp((t - T[i]) / (T[i + 1] - T[i]), 0, 1)];
  }
  /** Where the player was. */
  spot(t: number): Spot { const [i, k] = this.find(t), a = this.path[i], b = this.path[i + 1] ?? a, far = Math.hypot(b.x - a.x, b.z - a.z) > 5, u = far ? 0 : k; return { ...(k > 0.5 && !far ? b : a), t, x: mix(a.x, b.x, u), y: mix(a.y, b.y, u), z: mix(a.z, b.z, u), s: a.route === b.route ? mix(a.s, b.s, u) : k > 0.5 && !far ? b.s : a.s, along: mix(a.along, b.along, u), heading: a.heading + wrap(b.heading - a.heading) * u }; }
  /** Where everybody else and all cars were. */
  others(t: number) { const [i, k] = this.find(t), a = this.people[i], b = this.people[i + 1] ?? a; return Array.from({ length: this.actors - 1 }, (_, n) => { const o = (n + 1) * FRAME; return { x: mix(a[o], b[o], k), y: mix(a[o + 1], b[o + 1], k), z: mix(a[o + 2], b[o + 2], k) }; }); }
  traffic(t: number) { const [i] = this.find(t), c = this.cars[i]; return this.spots.map((_, n) => ({ x: c[n * CAR], y: c[n * CAR + 1], z: c[n * CAR + 2], yaw: c[n * CAR + 3] })); }
  /** Shows a moment. Returns the cars as they stood. */
  play(t: number, actors: readonly Actor[], dt: number): CarSpot[] {
    const [i, k] = this.find(t), a = this.people[i], b = this.people[i + 1] ?? a;
    actors.forEach((x, n) => { const p = this.falls[n].get(i), q = this.falls[n].get(i + 1) ?? p; if (p && q) this.lie(x, p, q, k); else { const o = new Float32Array(FRAME * 2); o.set(a.subarray(n * FRAME, (n + 1) * FRAME)); o.set((q && !p ? a : b).subarray(n * FRAME, (n + 1) * FRAME), FRAME); x.rider.board.group.quaternion.identity(); x.read(o, 0, FRAME, k, dt); } });
    const c = this.cars[i], d = this.cars[i + 1] ?? c; this.spots.forEach((s, n) => { const o = n * CAR, far = Math.hypot(d[o] - c[o], d[o + 2] - c[o + 2]) > 5, u = far ? 0 : k; s.x = mix(c[o], d[o], u); s.y = mix(c[o + 1], d[o + 1], u); s.z = mix(c[o + 2], d[o + 2], u); s.yaw = c[o + 3] + wrap(d[o + 3] - c[o + 3]) * u; s.pitch = mix(c[o + 4], d[o + 4], u); s.roll = mix(c[o + 5], d[o + 5], u); }); return this.spots;
  }
  private lie(x: Actor, p: Float32Array, q: Float32Array, k: number) {
    const at = Array.from({ length: 15 }, (_, i) => new Vector3().fromArray(p, i * 3).lerp(new Vector3().fromArray(q, i * 3), k)), g = x.rider.board.group; x.shade.visible = false; x.group.position.copy(at[0]); x.at.copy(at[0]); x.at.y -= 0.3; x.group.quaternion.identity(); x.rider.body.rotation.set(0, 0, 0); g.position.fromArray(p, 45).lerp(new Vector3().fromArray(q, 45), k).sub(at[0]); g.quaternion.fromArray(p, 48).slerp(new Quaternion().fromArray(q, 48), k); x.rider.limp(at.map((j) => j.sub(x.at).add(new Vector3(0, -0.3, 0))));
  }
  /** The player's own part, evenly spaced and at half the rate. */
  ghost() {
    const n = Math.max(1, Math.floor(this.length * GHOST)), frames = new Float32Array(n * FRAME), along = new Float32Array(n);
    for (let j = 0; j < n; j++) { const [i, k] = this.find(j / GHOST), a = this.people[i], b = this.people[i + 1] ?? a, o = j * FRAME; frames.set((k > 0.5 ? b : a).subarray(0, FRAME), o); if (Math.hypot(b[0] - a[0], b[2] - a[2]) < 5) { const flip = a[3] * b[3] + a[4] * b[4] + a[5] * b[5] + a[6] * b[6] < 0 ? -1 : 1; for (let m = 0; m < 7; m++) frames[o + m] = mix(a[m], b[m] * (m > 2 ? flip : 1), k); } along[j] = this.spot(j / GHOST).along; }
    return { hz: GHOST, frames, along };
  }
}
