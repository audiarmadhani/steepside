import type { Course } from "../sim/course";
import { profile } from "../sim/course";
import type { Route, Sample } from "../sim/route";
import { fbm, mix, smooth } from "../sim/math";
import { cross, type Mesher, type Skin, norm, sub, type V } from "./mesher";

/** Which square metres are taken, so buildings, streets and trees never overlap. */
export class Plan {
  private cells: Uint8Array;
  /** How high buildings stand on every square metre, and work that waits until all of them are up. */
  readonly tops: Float32Array; readonly later: (() => void)[] = [];
  constructor(readonly x0: number, readonly z0: number, readonly w: number, readonly h: number) { this.cells = new Uint8Array(w * h); this.tops = new Float32Array(w * h).fill(-1e4); this.floor = new Uint8Array(w * h); }
  /** Open ground that is drawn already, such as a quay. Houses may still stand on it, gardens and trees not. */
  private floor: Uint8Array; keep(x: number, z: number) { const i = Math.floor(x - this.x0), k = Math.floor(z - this.z0); if (i >= 0 && k >= 0 && i < this.w && k < this.h) this.floor[k * this.w + i] = 1; } kept(x: number, z: number) { const i = Math.floor(x - this.x0), k = Math.floor(z - this.z0); return i >= 0 && k >= 0 && i < this.w && k < this.h && !!this.floor[k * this.w + i]; }
  topAt(x: number, z: number) { const i = Math.floor(x - this.x0), k = Math.floor(z - this.z0); return i >= 0 && k >= 0 && i < this.w && k < this.h ? this.tops[k * this.w + i] : -1e4; }
  raise(a: V, b: V, c: V, d: V, y: number) { this.over(a, b, c, d, (x, z) => { const i = Math.floor(x - this.x0), k = Math.floor(z - this.z0), n = k * this.w + i; if (i >= 0 && k >= 0 && i < this.w && k < this.h) this.tops[n] = Math.max(this.tops[n], y); return true; }); }
  free(x: number, z: number) { const i = Math.floor(x - this.x0), k = Math.floor(z - this.z0); return i >= 0 && k >= 0 && i < this.w && k < this.h && !this.cells[k * this.w + i]; }
  take(x: number, z: number) { const i = Math.floor(x - this.x0), k = Math.floor(z - this.z0); if (i >= 0 && k >= 0 && i < this.w && k < this.h) this.cells[k * this.w + i] = 1; }
  /** Walks over a four-cornered plot. */
  private over(a: V, b: V, c: V, d: V, f: (x: number, z: number) => boolean): boolean {
    const n = Math.ceil(Math.max(Math.hypot(b[0] - a[0], b[2] - a[2]), Math.hypot(c[0] - d[0], c[2] - d[2])) / 0.7), m = Math.ceil(Math.max(Math.hypot(d[0] - a[0], d[2] - a[2]), Math.hypot(c[0] - b[0], c[2] - b[2])) / 0.7);
    for (let i = 0; i <= n; i++) for (let k = 0; k <= m; k++) { const u = i / n, v = k / m, x = mix(mix(a[0], b[0], u), mix(d[0], c[0], u), v), z = mix(mix(a[2], b[2], u), mix(d[2], c[2], u), v); if (!f(x, z)) return false; } return true;
  }
  fits(a: V, b: V, c: V, d: V) { return this.over(a, b, c, d, (x, z) => this.free(x, z)); }
  fill(a: V, b: V, c: V, d: V) { this.over(a, b, c, d, (x, z) => { this.take(x, z); return true; }); }
}

export interface Ground {
  /** The part of the world that is kept track of, in whole metres: west, north, width, length. Everything within 300 m of a route unless given. */
  box?: [number, number, number, number];
  /** Where a route doesn't stand on the ground: roofs, bridges, piers. Nothing is dug or kept free there. */
  loose?: (route: number, s: number) => boolean;
  /** How far the ground lies below a route. 0.4 m unless given. */
  below?: (route: number) => number;
}
/** The ground beside the course. This one follows the height of the roads and rolls gently further off; a course with a coast, a valley or a mountain overrides `height`. */
export class Land {
  readonly plan: Plan; private low: Float32Array; private wide: number; private posts: { x: number; y: number; z: number }[] = [];
  constructor(readonly course: Course, o: Ground = {}) {
    if (!o.box) { let x0 = 1e9, x1 = -1e9, z0 = 1e9, z1 = -1e9; for (const r of course.routes) for (const p of r.samples) { x0 = Math.min(x0, p.x); x1 = Math.max(x1, p.x); z0 = Math.min(z0, p.z); z1 = Math.max(z1, p.z); } o.box = [Math.floor(x0 - 300), Math.floor(z0 - 300), Math.ceil(x1 - x0 + 600), Math.ceil(z1 - z0 + 600)]; }
    this.plan = new Plan(...o.box); this.wide = Math.ceil(this.plan.w / 2); this.low = new Float32Array(this.wide * Math.ceil(this.plan.h / 2)).fill(1e4);
    for (let i = 0; i <= course.main.length; i += 10) if (!o.loose?.(0, i)) this.posts.push(course.main.samples[i]);
    course.routes.forEach((r, ri) => { const under = o.below?.(ri) ?? 0.4; for (let s = 0; s <= r.length; s++) { if (o.loose?.(ri, s)) continue; const p = r.samples[s], a = p.half + Math.max(p.walkL, 0) + 1, b = p.half + Math.max(p.walkR, 0) + 1; for (let l = -a; l <= b; l += 1) this.lower(p.x + p.rx * l, p.z + p.rz * l, p.y + p.tilt * l - under); for (let l = -a + 1; l <= b - 1; l += 0.8) { this.plan.take(p.x + p.rx * l, p.z + p.rz * l); this.plan.take(p.x + p.rx * l + p.fx * 0.5, p.z + p.rz * l + p.fz * 0.5); } } });
  }
  /** Digs the ground away below a height at one place. */
  lower(x: number, z: number, y: number) { const i = Math.floor((x - this.plan.x0) / 2), k = Math.floor((z - this.plan.z0) / 2); if (i >= 0 && k >= 0 && i < this.wide && k < this.plan.h / 2) this.low[k * this.wide + i] = Math.min(this.low[k * this.wide + i], y); }

  /** Natural height of the ground, without the cut made for the road. Called some hundred thousand times while a course is built. */
  height(x: number, z: number): number {
    let w = 0, h = 0, near = 1e9; for (const p of this.posts) { const d = (p.x - x) ** 2 + (p.z - z) ** 2, k = 1 / (d + 60) ** 2; near = Math.min(near, d); w += k; h += k * p.y; } const d = Math.sqrt(near);
    return h / w + (fbm(x * 0.011 + 5, z * 0.011) - 0.5) * smooth(12, 120, d) * 24 + (fbm(x * 0.06, z * 0.06, 3) - 0.5) * smooth(8, 30, d) * 2;
  }
  /** The same, pushed below every road and canal nearby. */
  carved(x: number, z: number): number {
    let y = this.height(x, z); const w = this.wide, i = Math.floor((x - this.plan.x0) / 2), k = Math.floor((z - this.plan.z0) / 2);
    for (let a = -2; a <= 2; a++) for (let b = -2; b <= 2; b++) { const q = (k + b) * w + i + a; if (i + a >= 0 && i + a < w && k + b >= 0 && q < this.low.length) y = Math.min(y, this.low[q]); } return y;
  }

  /** Is a point on a side way, with so much room beside it. */
  onSide(x: number, z: number, room = 0.6) { return this.course.routes.some((r, i) => { if (!i) return false; const q = r.locate(x, z), p = r.near(q.s); return q.s > 0 && q.s < r.length && Math.abs(q.lat) < p.half + room; }); }
  /** Is a point on the main road's own surface, and how high is that. */
  onMain(x: number, z: number, hint = -1): { s: number; lat: number; y: number } | null {
    const m = this.course.main, q = m.locate(x, z, hint), p = m.near(q.s); return q.lat > -(p.half + p.walkL) && q.lat < p.half + p.walkR ? { ...q, y: m.height(q.s) } : null;
  }
}
/** A sheet of ground over a grid of places, shaded smoothly. `town` picks paved ground, `drop` leaves squares out. Give `xs` and `zs` in rising and falling order. */
export function ground(mesher: (z: number) => Mesher, xs: number[], zs: number[], height: (x: number, z: number) => number, town: (x: number, z: number) => boolean = () => false, drop?: (x: number, z: number) => boolean, skin?: (x: number, z: number) => Skin) {
  const rows = zs.map((z) => xs.map((x): V => [x, height(x, z), z])), paint = skin ?? ((x: number, z: number): Skin => ({ kind: "land", p: town(x, z) ? 1 : 0, layer: "grass" })), nr = (i: number, k: number): V => { const a = rows[i][Math.max(0, k - 1)], b = rows[i][Math.min(rows[i].length - 1, k + 1)], c = rows[Math.max(0, i - 1)][k], d = rows[Math.min(rows.length - 1, i + 1)][k], dx = (b[1] - a[1]) / (b[0] - a[0]), dz = (d[1] - c[1]) / (d[2] - c[2] || 1), l = Math.hypot(dx, 1, dz); return [-dx / l, 1 / l, -dz / l]; };
  for (let i = 0; i < rows.length - 1; i++) { const M = mesher(zs[i]), ids = [0, 1].map((e) => rows[i + e].map((p, k) => M.vertex(...p, nr(i + e, k), p[0], p[2], paint(p[0], p[2])))); for (let k = 0; k < rows[i].length - 1; k++) { if (drop?.(rows[i][k][0], rows[i][k][2])) continue; M.face(ids[0][k], ids[0][k + 1], ids[1][k + 1], ids[1][k]); } }
}

/** One strip of ground along a route: points across, joined from metre to metre. Heights are above the route's line; the lean of banked bends is added here. */
export function strip(m: Mesher, r: Route, from: number, to: number, step: number, across: (p: Sample, s: number) => { lat: number; y: number }[], skin: (k: number, s: number) => Skin | null, uv: "road" | "ground" | "plank" = "ground", skip?: (x: number, y: number, z: number, s: number) => boolean, origin = 0) {
  for (let s = from; s < to; s += step) {
    const e = Math.min(to, s + step), p = r.near(s + 0.01), A = across(p, s), B = across(p, e), at = (q: number, c: { lat: number; y: number }): V => { const o = { x: 0, y: 0, z: 0 }; r.point(q, c.lat, o); return [o.x, r.height(q) + c.y + r.near(q).tilt * c.lat, o.z]; };
    for (let k = 0; k < A.length - 1; k++) {
      const sk = skin(k, s); if (!sk) continue; const a = at(s, A[k]), b = at(s, A[k + 1]), c = at(e, B[k + 1]), d = at(e, B[k]);
      if (skip?.((a[0] + c[0]) / 2, (a[1] + c[1]) / 2, (a[2] + c[2]) / 2, (s + e) / 2)) continue;
      const pa = r.near(s), pb = r.near(e), tilt = (q: Sample, x: V, y: V): V => norm(cross(sub(y, x), [q.fx, q.slope, q.fz])), n0 = tilt(pa, a, b), n1 = tilt(pb, d, c);
      const flat = Math.abs(n0[1]) > 0.5, w = (v: V, l: number, q: number, y: number): [number, number] => (uv === "road" ? [l, q - origin] : uv === "plank" ? [q, l] : flat ? [v[0], v[2]] : [q, y]);
      const V0 = w(a, A[k].lat, s, A[k].y), V1 = w(b, A[k + 1].lat, s, A[k + 1].y), V2 = w(c, B[k + 1].lat, e, B[k + 1].y), V3 = w(d, B[k].lat, e, B[k].y);
      const se = sk.fade === undefined ? sk : { ...sk, light: sk.fade }; m.face(m.vertex(...a, n0, V0[0], V0[1], sk), m.vertex(...b, n0, V1[0], V1[1], sk), m.vertex(...c, n1, V2[0], V2[1], se), m.vertex(...d, n1, V3[0], V3[1], se));
    }
  }
}

export interface RoadPaint {
  /** Lamplight on the road and pavements, 0 to 1. */
  glow?: (s: number) => number;
  /** Open country: a low concrete edge, a path and grass that falls away, instead of kerbs and paving. */
  rural?: (s: number) => boolean;
  /** Stretches the course draws itself, with everything beside them. Gaps are always left out. */
  leave?: [number, number][];
  /** The road's own surface and what lies beside it, where it isn't asphalt and paving. `part` counts outwards: 0 the kerb's face, 1 its top, 2 and 3 the pavement, 4 the grass. */
  road?: (s: number) => Skin | undefined; beside?: (s: number, part: number, wide: number, side: number) => Skin | null | undefined;
  /** Mark crossings with stripes. */
  stripes?: boolean;
}
/** Street level things: the road itself, kerbs and pavements, and the ground beside it. */
export function mainRoad(land: Land, pick: (s: number) => Mesher, o: RoadPaint = {}) {
  const { main, crosses, gaps } = land.course, inCross = (s: number) => crosses.find((c) => s >= c.s && s < c.s + c.len), glow = o.glow ?? (() => 0), rural = o.rural ?? (() => false), leave: [number, number][] = [...(o.leave ?? []), ...gaps.filter((g) => !g.route).map((g): [number, number] => [g.from, g.to])];
  const chunked = (from: number, to: number, f: (m: Mesher, a: number, b: number) => void) => { for (let a = from; a < to;) { const b = Math.min(to, (Math.floor(a / 110) + 1) * 110); f(pick(a), a, b); a = b; } };
  const cuts = [0, ...leave.flat(), ...crosses.flatMap((c) => [c.s, c.s + c.len]), main.length].sort((a, b) => a - b);
  for (let i = 0; i < cuts.length - 1; i++) if (cuts[i + 1] > cuts[i] && !leave.some(([a, b]) => cuts[i] >= a && cuts[i] < b)) chunked(cuts[i], cuts[i + 1], (m, a, b) => {
    const c = inCross(a);
    if (c) { strip(m, main, a, b, 1, (p) => [-1, -0.75, -0.5, -0.25, 0, 0.25, 0.5, 0.75, 1].map((t) => ({ lat: t * (p.half + 0.01), y: 0 })), (_, s) => o.road?.(s) ?? { kind: "road", layer: "asphaltFine", p: Math.min(255, main.near(a).half * 20), q: o.stripes === false ? 3 : 2 }, "road", undefined, c.s); return; }
    strip(m, main, a, b, 2, (p) => Array.from({ length: 9 }, (_, k) => ({ lat: ((k - 4) / 4) * (p.half - 0.02), y: 0 })), (_, s) => o.road?.(s) ?? { kind: "road", layer: "asphalt", p: Math.min(255, main.near(s).half * 20), q: rural(s) ? 0 : 1, light: glow(s) }, "road");
    const open = rural(a), last = open ? 4 : 3;
    for (const side of [-1, 1]) {
      const wide = (p: Sample) => (side < 0 ? p.walkL : p.walkR), order = <T,>(x: T[]) => (side < 0 ? x.reverse() : x);
      // Kerb and pavement; in a square, open cobbles.
      strip(m, main, a, b, 2, (p, s) => { const h = p.half, w = wide(p), up = profile(main, s, side * (h + 0.3)); return order([[h - 0.02, 0], [h + 0.02, up], [h + 0.24, up], [h + Math.max(0.3, w * 0.5), up], [h + Math.max(0.4, w) + 0.35, up + 0.01], ...(open ? [[h + w + 2.6, -0.55]] : [])].map(([l, y]) => ({ lat: side * l, y }))); },
        (k, s) => { const i = side < 0 ? last - k : k, w = wide(main.near(s)), own = o.beside?.(s, i, w, side); if (own !== undefined) return own; return i === 4 || (rural(s) && i === 3) ? { kind: "land", layer: "grass" } : rural(s) ? { layer: "concrete", tint: i < 2 ? 0xb8b2a6 : 0x978c7b } : w > 5 ? { layer: "cobble" } : i < 2 ? { layer: "concrete", tint: 0xcfc9bd, light: glow(s) } : { layer: "paving", light: glow(s) }; }, "ground");
    }
  });
}
