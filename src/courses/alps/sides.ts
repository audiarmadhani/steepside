import type { Course } from "../../sim/course";
import { clamp, mix, noise, smooth } from "../../sim/math";
import { MARKS as M, SHEDS } from "./course";

/** Between two places along the road, fading in and out over some metres. */
export const within = (s: number, a: number, b: number, soft = 12) => smooth(a - soft, a + soft, s) * smooth(b + soft, b - soft, s);
/** What rises or falls beside the road. The land is shaped by it before the game is built, and drawn from it afterwards. */
export class Sides {
  /** Metres from the road's edge to the next route, up to 40, for every metre and both sides. */
  private room: Float32Array[];
  /** Where the shed tops lie beside the road, for every metre up to the end of the gallery: their near and far side in metres from its edge, and how high above it. */
  readonly shelf: ({ a: number; b: number; up: number } | undefined)[] = [];
  constructor(readonly c: Course) {
    const near = new Map<number, number>(), key = (x: number, z: number) => Math.round(x) * 8192 + Math.round(z), { main } = c;
    c.routes.forEach((r, ri) => { for (let s = 0; s <= (ri === SHEDS ? 46 : r.length); s += 0.7) { const p = r.near(s), w = p.half + p.walkL; for (let l = -w; l <= w; l += 0.7) { near.set(key(p.x + p.rx * l, p.z + p.rz * l), ri * 10000 + s); } } });
    this.room = [-1, 1].map((side) => Float32Array.from({ length: main.length + 1 }, (_, s) => { const p = main.samples[s], e = p.half + (side < 0 ? p.walkL : p.walkR); for (let d = 1; d < 40; d++) { const l = side * (e + d), hit = near.get(key(p.x + p.rx * l, p.z + p.rz * l)); if (hit !== undefined && (hit >= 10000 || Math.abs(hit - s) > 40)) return d; } return 40; }));
    // The narrowest place within a few metres counts, so that nothing juts into a mouth.
    this.room = this.room.map((a) => a.map((_, s) => { let v = 40; for (let k = -5; k <= 5; k++) v = Math.min(v, a[clamp(s + k, 0, main.length)]); return v; }));
    { const w = c.routes[SHEDS]; let hint = c.forks[SHEDS - 1].from, last = 0; for (let i = 0; i <= w.length && hint < M.out + 4; i++) { const p = w.samples[i], q = main.locate(p.x, p.z, hint), m = main.near(q.s), e = m.half + m.walkL, k = Math.round(q.s); hint = q.s; for (let j = last && k > last ? last + 1 : k; j <= k; j++) this.shelf[j] = { a: -q.lat - p.half - e, b: -q.lat + p.half - e, up: p.y - main.height(q.s) }; last = k; } }
  }
  space(s: number, side: number) { return this.room[side < 0 ? 0 : 1][clamp(Math.round(s), 0, this.c.main.length)]; }
  /** How far up the ploughed snow stands at the road's edge. */
  wall(s: number, side: number): number {
    const n = noise(s * 0.045 + side * 9, 3) - 0.5, k = noise(s * 0.21 + side * 5, 8) - 0.5; let h = within(s, 34, M.balcony - 6, 14) * (3.6 + n * 1.6 + k * 0.5);
    // Here and there one side is low, for the view.
    h *= 1 - 0.62 * (side > 0 ? within(s, 300, 372, 12) : within(s, 176, 214, 10));
    h = Math.max(h, within(s, M.turnoff + 30, M.leg1 + 20) * 1.7, within(s, M.leg1, M.swing) * mix(0.55 + n * 0.3, 1.6 + n, this.share(s, side)), within(s, M.larch + 14, M.lake - 40) * (0.8 + n * 0.8 + 0.3 * k), within(s, M.out + 14, M.bridge - 10) * 0.35);
    if (side > 0) h *= 1 - within(s, M.balcony + 6, M.turnoff + 22, 8); return h * smooth(2.5, 7, this.space(s, side));
  }
  private share(s: number, side: number) { let v = 0; for (let k = -10; k <= 10; k += 2) v += this.up(s + k) === side ? 1 : 0; return smooth(0, 1, v / 11); }
  /** On which side the slope goes up between the hairpins. */
  up(s: number) { return s < M.hair1 + 31 ? -1 : s < M.hair2 + 31 ? 1 : s < M.hair3 + 31 ? -1 : s < M.hair4 + 31 ? 1 : -1; }
  /** Heights the land has beside the road, as metres from its edge and metres above it. */
  shape(s: number, side: number): [number, number][] {
    const w = this.wall(s, side), o: [number, number][] = [], b = within(s, M.balcony + 4, M.turnoff + 40, 14), g = within(s, M.portal - 1, M.out + 6, side < 0 ? 5 : 14), shed = side < 0 && s < M.out + 4 ? this.shelf[Math.round(s)] : undefined;
    if (s > M.lake - 20 || (s > M.bridge - 12 && s < M.larch + 10)) return o;
    if (b > 0.02) o.push(...((side < 0 ? [[3, 5 * b], [7, 9.5 * b], [13, 14 * b]] : [[2.5, mix(w, -1.4, b)], [7, mix(w, -7, b)], [13, mix(w + 0.5, -14, b)]]) as [number, number][]));
    // The shed tops lie on a step in the slope. Close to the gallery a wall holds it up, so the ground stays low in front of that.
    else if (shed && shed.up > 1.6) { const { a, b: far, up } = shed, held = s > M.portal - 34, near = Math.max(a, 1.4); if (s < M.portal) { if (held) o.push([Math.max(1, near - 0.4), 0.05]); else if (w > 0.05 && near > 5) o.push([3, w]); } o.push([near + (held ? 1.2 : 0.2), up - 0.6], [Math.max(far, near + 2) + 0.7, up - 0.5], [far + 4.5, up + 2], [far + 11, up + 5.5]); }
    else if (g > 0.02) o.push(...((side < 0 ? [[2.6, 6.6 * g], [6, 8.4 * g], [12, 12 * g]] : [[3, -1 * g], [8, -6.5 * g], [13, -11 * g]]) as [number, number][]));
    else if (s > M.out && s < M.bridge - 12) o.push([4, 0.1], [9, 0.2], [15, 0.4], [21, 0.8]);
    else if (w > 0.05) o.push([3, w], [5.5, w * 1.04]);
    return o.filter(([d]) => d < this.space(s, side) - 3);
  }
}
