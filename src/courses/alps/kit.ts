import { Color } from "three";
import type { Route } from "../../sim/route";
import { mix, noise } from "../../sim/math";
import { cross, type Mesher, norm, type Skin, sub, type V } from "../../world/mesher";
import { pt } from "../../world/works";

export const SNOW: Skin = { kind: "snow", p: 0, q: 0, tint: 0x6b6258 }, PACKED: Skin = { kind: "snow", p: 46, q: 150, tint: 0x6b6258 }, WALL: Skin = { kind: "snow", p: 9, q: 30, tint: 0x6f665c }, DIRTY: Skin = { kind: "snow", p: 88, q: 200, tint: 0x5d554c }, GREY: Skin = { kind: "snow", p: 40, q: 60, tint: 0x6b6258 };
export const TIMBER: Skin = { kind: "wood", tint: 0x6b4a30, p: 24 }, OLD: Skin = { kind: "wood", tint: 0x59432f, p: 20 }, PALE: Skin = { kind: "wood", tint: 0x9b7a55, p: 18 }, BEAM: Skin = { kind: "wood", tint: 0x4a3423, p: 40 }, IRON: Skin = { kind: "metal", p: 120, q: 120, tint: 0x2a2d2f, layer: "concrete" }, CONCRETE: Skin = { layer: "concrete", tint: 0xa9a79f, kind: "wall" }, DRY: Skin = { layer: "darkBrick", tint: 0xffffff };
export const GLAZE: Skin = { kind: "gloss", tint: 0xc3d3da, q: 40, layer: "plaster" };

/** A place to build at: x to the right, y up, z forwards along a heading. */
export class Frame {
  readonly r: V; readonly f: V;
  constructor(readonly m: Mesher, readonly at: V, readonly yaw: number) { this.f = [Math.sin(yaw), 0, -Math.cos(yaw)]; this.r = [Math.cos(yaw), 0, Math.sin(yaw)]; }
  p(x: number, y: number, z: number): V { const { at, r, f } = this; return [at[0] + r[0] * x + f[0] * z, at[1] + y, at[2] + r[2] * x + f[2] * z]; }
  box(x0: number, y0: number, z0: number, x1: number, y1: number, z1: number, s: Skin, top: Skin = s, bottom = true) { const { r, f } = this, a = x1 - x0, b = z1 - z0; this.m.box(this.p(x0, y0, z0), [r[0] * a, 0, r[2] * a], [0, y1 - y0, 0], [f[0] * b, 0, f[2] * b], s, bottom, top); }
  /** Four corners given in this frame, anticlockwise from the front. */
  quad(a: V, b: V, c: V, d: V, s: Skin, uv?: [number, number, number, number]) { this.m.quad(this.p(...a), this.p(...b), this.p(...c), this.p(...d), s, uv); }
  tube(pts: V[], radius: number, s: Skin, sides = 6, caps = false) { this.m.tube(pts.map((q) => this.p(...q)), radius, s, sides, caps); }
}
/** A smooth skin over rows of points: drifts, drapes, arches. Seen from the side that `rows` runs up to when the points go left to right. */
export function sheet(m: Mesher, rows: V[][], skin: Skin | ((i: number, k: number) => Skin), uv?: (i: number, k: number, p: V) => [number, number], flip = false, hide?: (p: V) => boolean) {
  const n = rows.length, w = rows[0].length, N = rows.map((row, i) => row.map((_, k) => { const a = rows[Math.max(0, i - 1)][k], b = rows[Math.min(n - 1, i + 1)][k], c = row[Math.max(0, k - 1)], d = row[Math.min(w - 1, k + 1)], q = norm(cross(sub(d, c), sub(b, a))); return (flip ? [-q[0], -q[1], -q[2]] : q) as V; })), ids = new Map<Skin, Int32Array>();
  // A corner is made once for every skin that meets there, as skins don't blend.
  const at = (i: number, k: number, s: Skin) => { let id = ids.get(s); if (!id) ids.set(s, (id = new Int32Array(n * w).fill(-1))); if (id[i * w + k] < 0) { const p = rows[i][k], t: [number, number] = uv ? uv(i, k, p) : [p[0], p[2]]; id[i * w + k] = m.vertex(...p, N[i][k], t[0], t[1], s); } return id[i * w + k]; };
  for (let i = 0; i < n - 1; i++) for (let k = 0; k < w - 1; k++) { if (hide) { const a = rows[i][k], b = rows[i + 1][k + 1]; if (hide([(a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2])) continue; } const s = typeof skin === "function" ? skin(i, k) : skin; flip ? m.face(at(i, k + 1, s), at(i, k, s), at(i + 1, k, s), at(i + 1, k + 1, s)) : m.face(at(i, k, s), at(i, k + 1, s), at(i + 1, k + 1, s), at(i + 1, k, s)); }
}
/** Icicles along an edge. */
export function icicles(m: Mesher, a: V, b: V, r: () => number, long = 0.6, every = 0.16) {
  const L = Math.hypot(...sub(b, a)), n = Math.floor(L / every); for (let i = 0; i < n; i++) { const t = (i + r()) / n, h = long * (0.15 + r() ** 2.5) * (0.5 + noise(i * 0.3, long * 7)), w = 0.012 + h * 0.035, p: V = [mix(a[0], b[0], t), mix(a[1], b[1], t), mix(a[2], b[2], t)]; if (h < 0.06) continue; const id = [0, 1, 2].map((k) => { const q = k * 2.09 + i; return m.vertex(p[0] + Math.cos(q) * w, p[1] + 0.02, p[2] + Math.sin(q) * w, [Math.cos(q) * 0.5, 0.75, Math.sin(q) * 0.5], 0, 0, GLAZE); }), tip = m.vertex(p[0], p[1] - h, p[2], [0, 0.6, 0], 0, 1, GLAZE); for (let k = 0; k < 3; k++) m.tri(id[k], id[(k + 1) % 3], tip); for (let k = 0; k < 3; k++) m.tri(id[(k + 1) % 3], id[k], tip); }
}
/** Rounded snow lying on something flat between four corners, thickest in the middle. */
export function cap(m: Mesher, a: V, b: V, c: V, d: V, thick: number, seed = 0, skin: Skin = SNOW, nu = 0, nv = 0) {
  const lu = Math.hypot(...sub(b, a)), lv = Math.hypot(...sub(d, a)), U = nu || Math.max(3, Math.min(14, Math.ceil(lu / 0.9))), W = nv || Math.max(3, Math.min(10, Math.ceil(lv / 0.9))), up = norm(cross(sub(b, a), sub(d, a))), s = up[1] < 0 ? -1 : 1, rows: V[][] = [];
  const at = (u: number, v: number): V => [0, 1, 2].map((k) => mix(mix(a[k], b[k], u), mix(d[k], c[k], u), v)) as V;
  for (let k = -1; k <= W + 1; k++) rows.push(Array.from({ length: U + 3 }, (_, j) => { const i = j - 1, u = Math.min(1, Math.max(0, i / U)), v = Math.min(1, Math.max(0, k / W)), p = at(u, v), rim = i < 0 || k < 0 || i > U || k > W, e = Math.min(u * lu, (1 - u) * lu, v * lv, (1 - v) * lv), h = rim ? 0 : thick * (0.55 + 0.45 * Math.min(1, e / 0.5)) * (0.8 + 0.4 * noise(p[0] * 0.7 + seed, p[2] * 0.7)); return [p[0] + up[0] * s * h * 0.3, p[1] + h, p[2] + up[2] * s * h * 0.3] as V; }));
  sheet(m, rows, skin, undefined, s < 0);
}
/** Glass that may be lit, sized in metres. */
export const pane = (r: () => number, w: number, h: number, lit: boolean): Skin => ({ kind: "glass", tint: new Color(w / 10, h / 10, r()), p: Math.floor(r() * 250), q: lit ? 1 : 0 });
/** Points along a route at one distance to the side. */
export const along = (r: Route, a: number, b: number, step: number, lat: number | ((s: number) => number), up: number | ((s: number) => number)) => { const o: V[] = []; for (let s = a; s < b + step * 0.5; s += step) { const q = Math.min(s, b); o.push(pt(r, q, typeof lat === "number" ? lat : lat(q), typeof up === "number" ? up : up(q))); } return o; };
