import { mix, rng, smooth } from "./math";
import type { Course } from "./course";
import type { Skater } from "./skater";

export interface Car { s: number; lat: number; speed: number; dir: 1 | -1; style: number; paint: number; x: number; y: number; z: number; yaw: number; pitch: number; horn: number; roll: number }
/** Cars on the main road, driving on the right. They loop round within their part of town. */
export class Traffic {
  readonly cars: Car[] = [];
  private readonly from: number; private readonly to: number;
  constructor(readonly course: Course, count = 11, seed = 3) {
    const r = rng(seed); this.from = 170; this.to = course.zones.tunnel[1] - 10;
    for (let i = 0; i < count; i++) { const dir = i % 5 < 2 ? 1 : -1 as const; this.cars.push({ s: mix(this.from + 60, this.to, (i + 0.5 + (r() - 0.5) * 0.6) / count), lat: 0, speed: dir > 0 ? 8.5 + r() * 2 : -(6.5 + r() * 2), dir: dir as 1 | -1, style: Math.floor(r() * 4), paint: Math.floor(r() * 7), x: 0, y: 0, z: 0, yaw: 0, pitch: 0, horn: 0, roll: r() * 9 }); }
    this.step([], 0);
  }
  step(skaters: readonly Skater[], dt: number) {
    const R = this.course.main;
    for (const c of this.cars) {
      const p = R.near(c.s); let v = c.speed;
      for (const o of this.cars) if (o !== c && o.dir === c.dir) { const gap = (o.s - c.s) * c.dir; if (gap > 0 && gap < 12) v *= smooth(5, 12, gap); }
      // They brake for anybody lying or standing in their lane.
      for (const k of skaters) if (k.route === 0) { const gap = (k.spots[0].s - c.s) * c.dir; if (gap > 0 && gap < 14 && Math.abs(k.spots[0].lat - c.lat) < 1.6 && (k.speed < 6 || k.mode === "bail")) v *= smooth(4, 14, gap); }
      c.s += v * dt; c.roll += Math.abs(v) * dt; c.horn = Math.max(0, c.horn - dt);
      // They come round again only where nobody can see it happen. Until then they wait at the end.
      const seen = (at: number) => skaters.some((k) => { const d = at - k.progress; return d > -60 && d < 420; });
      if (c.s > this.to) c.s = seen(this.from) ? this.to : this.from; if (c.s < this.from) c.s = seen(this.to) ? this.from : this.to;
      // Parked cars stand on the right of the steep street, so traffic keeps close to the middle.
      c.lat = c.dir > 0 ? Math.min(1.75, p.half * 0.4) : -Math.min(1.75, p.half * 0.4); R.point(c.s, c.lat, c); c.yaw = p.heading + (c.dir > 0 ? 0 : Math.PI); c.pitch = Math.atan(p.slope) * c.dir;
    }
    if (!dt) return;
    for (const k of skaters) {
      if (k.route !== 0 || k.mode === "bail") continue;
      for (const c of this.cars) {
        const ds = k.spots[0].s - c.s, dl = k.spots[0].lat - c.lat; if (Math.abs(ds) > 40) continue;
        if (ds < 0 && ds > -28 && c.dir < 0 && Math.abs(dl) < 1.3 && c.horn <= 0) c.horn = 2.5;
        if (Math.abs(ds) < 2.5) k.close(c, Math.abs(dl) - 0.88);
        if (Math.abs(ds) > 2.35 || Math.abs(dl) > 1.1 || k.y > c.y + 1.25) continue;
        // Square on is a fall; brushing past a corner or a door only shoves you away.
        if (Math.abs(dl) < 0.6) k.bail(Math.sign(dl || 1) * 3);
        else { const p = R.near(k.spots[0].s), side = Math.sign(dl), out = (k.vx * p.rx + k.vz * p.rz) * side, push = Math.max(0, 4 - out); k.vx += p.rx * side * push; k.vz += p.rz * side * push; }
      }
    }
  }
}
