import { clamp, ease, mix, rng, smooth } from "./math";
import type { Course } from "./course";
import { SKIN, type Skater } from "./skater";

/** `speed` is what it does now, downhill positive; `cruise` what it does on a free road. `aside` is 1 when it has pulled over. */
export interface Car { s: number; lat: number; speed: number; cruise: number; aside: number; dir: 1 | -1; style: number; paint: number; x: number; y: number; z: number; yaw: number; pitch: number; horn: number; roll: number; /** Metres into a side street, where cars use them: below 0 on the way out of one, above 0 on the way in. */ out: number }
/** The bend out of a side street, and how far into it cars wait. */
const BEND = 5, ARC = BEND * Math.PI / 2, DEEP = ARC + 20;
/** Cars on the main road, driving on the right. They loop round within their part of town. */
export class Traffic {
  readonly cars: Car[] = [];
  private readonly from: number; private readonly to: number;
  constructor(readonly course: Course, seed = 3) {
    const plan = course.traffic; if (!plan) { this.from = this.to = 0; return; }
    const r = rng(seed); { this.from = plan.from; this.to = plan.to; } const { count, along = 8.5, against = 6.5, oneWay } = plan;
    for (let i = 0; i < count; i++) { const dir = oneWay || i % 5 < 2 ? 1 : -1 as const; this.cars.push({ s: mix(this.from + 60, this.to, (i + 0.5 + (r() - 0.5) * 0.6) / count), lat: 0, speed: 0, aside: 0, cruise: dir > 0 ? along + r() * 2 : -(against + r() * 2), dir: dir as 1 | -1, style: Math.floor(r() * 4) * (plan.small ? 0 : 1) - (plan.small ? 1 : 0), paint: Math.floor(r() * 7), x: 0, y: 0, z: 0, yaw: 0, pitch: 0, horn: 0, roll: r() * 9, out: 0 }); }
    this.step([], 0);
  }
  step(skaters: readonly Skater[], dt: number) {
    const R = this.course.main;
    if (this.course.traffic?.streets) this.streets(skaters, dt); else for (const c of this.cars) {
      const p = R.near(c.s); let v = c.cruise, free = 1;
      for (const o of this.cars) if (o !== c && o.dir === c.dir) { const gap = (o.s - c.s) * c.dir; if (gap > 0 && gap < 12) free = Math.min(free, smooth(5, 12, gap)); }
      // They brake for anybody lying, standing or dawdling in their lane.
      for (const k of skaters) if (k.route === 0) { const gap = (k.spots[0].s - c.s) * c.dir, slow = k.mode === "bail" || k.speed < 6 || (c.dir > 0 && k.speed < c.cruise + 1); if (gap > 0 && gap < 16 && Math.abs(k.spots[0].lat - c.lat) < 1.6 && slow) { free = Math.min(free, smooth(5, 16, gap)); if (c.horn <= 0 && c.speed * c.dir > (k.mode === "bail" ? 0 : k.speed) + 1.5) c.horn = 2.5; } }
      // They come round again only where nobody can see it happen, neither here nor there. Until then they pull over and wait near the end.
      const seen = (at: number, back: number, on: number) => skaters.some((k) => { const d = at - k.progress; return d > -back && d < on; }), end = c.dir > 0 ? this.to : this.from, start = c.dir > 0 ? this.from : this.to, left = (end - c.s) * c.dir;
      if (left < 40) { if (!seen(c.s, 12, 300) && !seen(start, 60, 420)) { if (left < 14) { c.s = start; c.aside = 0; free = 1; } } else { free = Math.min(free, clamp((left - 1) / 30, 0, 1)); c.aside = ease(c.aside, 1, 0.9, dt); } }
      else if (c.aside > 0.3 || (free < 0.1 && left < 110 && Math.abs(c.speed) < 1)) c.aside = ease(c.aside, 1, 0.9, dt);
      v *= free; c.speed = dt ? v : c.cruise; c.s += v * dt; c.roll += Math.abs(v) * dt; c.horn = Math.max(0, c.horn - dt);
      // Parked cars stand on the right of the steep street, so traffic keeps close to the middle.
      c.lat = c.dir * mix(Math.min(1.75, p.half * 0.4), Math.max(1.75, p.half - 1.1), c.aside); R.point(c.s, c.lat, c); c.yaw = p.heading + (c.dir > 0 ? 0 : Math.PI); c.pitch = Math.atan(p.slope) * c.dir;
    }
    if (!dt) return;
    for (const k of skaters) {
      if (k.route !== 0 || k.mode === "bail") continue;
      const p = R.near(k.spots[0].s), along = k.vx * p.fx + k.vz * p.fz;
      for (const c of this.cars) {
        const ds = k.spots[0].s - c.s, dl = k.spots[0].lat - c.lat; if (Math.abs(ds) > 80) continue;
        // The horn goes by time, not by distance: early enough to get out of the way at any speed, from behind as well.
        const meet = (Math.abs(ds) - 2.2) / Math.max(0.1, (c.speed - along) * Math.sign(ds)); if (ds * c.dir > 0 && meet < 1.6 && Math.abs(dl) < 1.4 && Math.abs(c.speed) > 2 && c.horn <= 0) c.horn = 2.5;
        if (Math.abs(ds) < 2.5 && k.y < c.y + 1.25) k.close(c, dl, 0.9, true);
        if (Math.abs(ds) > 2.35 || Math.abs(dl) > 0.88 + SKIN || k.y > c.y + 1.25) continue;
        // Square on is a fall; brushing past a corner or a door only shoves you away.
        if (Math.abs(dl) < 0.6) k.bail(Math.sign(dl || 1) * 3, "car", c); else k.nudge(Math.sign(dl), 0.9 + SKIN - Math.abs(dl));
      }
    }
  }
  /** The same for cars that use the side streets. They wait in there, out of everybody's way, until the road is clear for seven seconds. */
  private streets(skaters: readonly Skater[], dt: number) {
    const R = this.course.main, L = this.to - this.from, far = (c: Car) => (c.dir > 0 ? c.s - this.from : this.to - c.s) * (c.out ? 0 : 1) + (c.out > 0 ? L : 0) + c.out;
    for (const c of this.cars) {
      let free = 1; const at = far(c); for (const o of this.cars) if (o !== c && o.dir === c.dir) { const gap = far(o) - at; if (gap > 0 && gap < 12) free = Math.min(free, smooth(5, 12, gap)); }
      for (const k of skaters) if (k.route === 0 && !c.out) { const gap = (k.spots[0].s - c.s) * c.dir, slow = k.mode === "bail" || k.speed < 6 || (c.dir > 0 && k.speed < c.cruise + 1); if (gap > 0 && gap < 16 && Math.abs(k.spots[0].lat - c.lat) < 1.6 && slow) { free = Math.min(free, smooth(5, 16, gap)); if (c.horn <= 0 && c.speed * c.dir > (k.mode === "bail" ? 0 : k.speed) + 1.5) c.horn = 2.5; } }
      const near = (s: number, up: number, down: number) => skaters.some((k) => { const d = s - k.progress; return d > -down && d < up; }), start = c.dir > 0 ? this.from : this.to, end = c.dir > 0 ? this.to : this.from;
      // Nobody pulls out in front of a rider.
      if (c.out < -ARC && c.out > -ARC - 4 && near(start, 210, 25)) free = 0;
      if (c.out > 0) { free = Math.min(free, clamp((DEEP - c.out) / 8, 0, 1)); if (c.out > DEEP - 1 && !near(end, 110, 30) && !near(start, 210, 40) && !this.cars.some((o) => o !== c && o.dir === c.dir && o.out < 0 && o.out < 7 - DEEP)) { c.out = -DEEP; c.s = start; } }
      const v = Math.abs(c.cruise) * free * (c.out ? 0.8 : 1), go = v * dt; c.speed = dt ? v * c.dir : c.cruise; c.roll += go; c.horn = Math.max(0, c.horn - dt);
      if (c.out < 0) c.out = Math.min(0, c.out + go); else if (c.out > 0) c.out += go; else { c.s += go * c.dir; const left = (end - c.s) * c.dir; if (left <= 0) c.out = Math.max(0.01, -left); }
      const d = Math.abs(c.out), bend = Math.min(d, ARC) / BEND, on = Math.min(1.75, R.near(c.s).half * 0.4), s0 = c.out ? (c.out < 0 ? start - c.dir * BEND * Math.sin(bend) : end + c.dir * BEND * Math.sin(bend)) : c.s;
      const p = R.near(s0); c.s = c.out ? s0 : c.s; c.lat = c.dir * (on + BEND * (1 - Math.cos(bend)) + Math.max(0, d - ARC)); R.point(c.s, c.lat, c); const mid = (c.out < 0 ? start : end) + (((c.out < 0 ? start : end) === this.from) ? -7 : 7); if (c.out) c.y = mix(c.y, R.height(mid), smooth(7, 16, Math.abs(c.lat))); c.yaw = p.heading + (c.dir > 0 ? 0 : Math.PI) + (c.out < 0 ? -bend : bend); c.pitch = Math.atan(p.slope) * c.dir * Math.cos(bend);
    }
  }
}
