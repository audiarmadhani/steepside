import type { Course } from "../sim/course";
import { crossHeight } from "../sim/course";
import type { Route, Sample } from "../sim/route";
import { clamp, fbm, mix, smooth } from "../sim/math";
import { cross, type Mesher, type Skin, norm, sub, type V } from "./mesher";

/** Which square metres are taken, so buildings, streets and trees never overlap. */
export class Plan {
  readonly x0 = -520; readonly z0 = -2760; readonly w = 1120; readonly h = 2960; private cells = new Uint8Array(this.w * this.h);
  /** How high buildings stand on every square metre, and work that waits until all of them are up. */
  readonly tops = new Float32Array(this.w * this.h).fill(-1e4); readonly later: (() => void)[] = [];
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

export class Land {
  readonly plan = new Plan(); private low = new Float32Array(Math.ceil(this.plan.w / 2) * Math.ceil(this.plan.h / 2)).fill(1e4); private trend: Float32Array; private middle: Float32Array;
  /** Where the harbour wall stands. */
  readonly coast: number;
  constructor(readonly course: Course) {
    const { main, zones } = course; this.coast = main.samples[zones.pier[0] + 52].z;
    // The hill's own fall towards the sea, and where the road runs across it, for every metre of the way.
    const n = this.plan.h + 400, sum = new Float32Array(n), mid = new Float32Array(n), c = new Float32Array(n);
    for (const p of main.samples) { const k = clamp(Math.round(-p.z), 0, n - 1); sum[k] += p.y; mid[k] += p.x; c[k]++; }
    let y = main.samples[0].y, x = 0; for (let k = 0; k < n; k++) { if (c[k]) { y = sum[k] / c[k]; x = mid[k] / c[k]; } sum[k] = y; mid[k] = x; }
    const blur = (a: Float32Array, r: number) => { const o = new Float32Array(n); let s = 0; for (let k = -r; k <= r; k++) s += a[clamp(k, 0, n - 1)]; for (let k = 0; k < n; k++) { o[k] = s / (2 * r + 1); s += a[clamp(k + r + 1, 0, n - 1)] - a[clamp(k - r, 0, n - 1)]; } return o; };
    this.trend = blur(blur(sum, 24), 24); this.middle = blur(blur(mid, 60), 60);
    course.routes.forEach((r, ri) => { if (ri === 2) return; for (let s = 0; s <= r.length; s++) { const p = r.samples[s]; if (ri === 0 && s > zones.pier[0] + 60) break; const a = p.half + Math.max(p.walkL, 0) + 1, b = p.half + Math.max(p.walkR, 0) + 1; for (let l = -a; l <= b; l += 1) { this.lower(p.x + p.rx * l, p.z + p.rz * l, p.y - (ri === 3 ? 0.9 : 0.4)); } for (let l = -a + 1; l <= b - 1; l += 0.8) { this.plan.take(p.x + p.rx * l, p.z + p.rz * l); this.plan.take(p.x + p.rx * l + p.fx * 0.5, p.z + p.rz * l + p.fz * 0.5); } } });
  }
  private lower(x: number, z: number, y: number) { const i = Math.floor((x - this.plan.x0) / 2), k = Math.floor((z - this.plan.z0) / 2), w = Math.ceil(this.plan.w / 2); if (i >= 0 && k >= 0 && i < w && k < this.plan.h / 2) this.low[k * w + i] = Math.min(this.low[k * w + i], y); }
  road(z: number) { return this.middle[clamp(Math.round(-z), 0, this.middle.length - 1)]; }

  /** Natural height of the ground, without the cut made for the road. */
  height(x: number, z: number): number {
    const { main, zones } = this.course, end = zones.pier[0] + 40, base = (zz: number) => (zz > 0 ? this.trend[0] + 90 * (1 - Math.exp(-zz / 260)) : this.trend[clamp(Math.round(-zz), 0, this.trend.length - 1)]);
    let w = 0, h = 0, near = 1e9; for (let i = 0; i <= end; i += 5) { const p = main.samples[i], d = (p.x - x) ** 2 + (p.z - z) ** 2; if (d < near) near = d; if (d > 40000) continue; const k = 1 / (d + 6) ** 2; w += k; h += k * (p.y - base(p.z)); }
    const d = Math.sqrt(near), off = x - this.road(z), rural = smooth(-1050, -850, z), side = off < 0 ? smooth(70, 420, -off) * 95 : -smooth(90, 430, off) * 130;
    let y = base(z) + (w ? (h / w) * Math.exp(-Math.max(0, d - 12) / 90) : 0) + side * mix(0.55, 1, rural) + (fbm(x * 0.011 + 5, z * 0.011) - mix(0.5, 0.66, rural)) * smooth(9, 80, d) * mix(8, 44, rural) + (fbm(x * 0.06, z * 0.06, 3) - 0.5) * smooth(8, 30, d) * mix(0.6, 5, rural);
    // The shore: a harbour wall ahead and a rocky coast to the right.
    y = Math.max(y, z < this.coast + 130 && off < 200 ? 1.9 : -40); return z < this.coast ? mix(y, -9, smooth(0, 5, this.coast - z)) : y;
  }
  /** The same, pushed below every road and canal nearby. */
  carved(x: number, z: number): number {
    let y = this.height(x, z); const w = Math.ceil(this.plan.w / 2), i = Math.floor((x - this.plan.x0) / 2), k = Math.floor((z - this.plan.z0) / 2);
    for (let a = -2; a <= 2; a++) for (let b = -2; b <= 2; b++) { const q = (k + b) * w + i + a; if (i + a >= 0 && i + a < w && k + b >= 0 && q < this.low.length) y = Math.min(y, this.low[q]); } return y;
  }

  /** Is a point on the main road's own surface, and how high is that. */
  onMain(x: number, z: number, hint = -1): { s: number; lat: number; y: number } | null {
    const m = this.course.main, q = m.locate(x, z, hint), p = m.near(q.s); return q.lat > -(p.half + p.walkL) && q.lat < p.half + p.walkR ? { ...q, y: m.height(q.s) } : null;
  }
}

/** One strip of ground along a route: points across, joined from metre to metre. */
export function strip(m: Mesher, r: Route, from: number, to: number, step: number, across: (p: Sample, s: number) => { lat: number; y: number }[], skin: (k: number, s: number) => Skin | null, uv: "road" | "ground" | "plank" = "ground", skip?: (x: number, y: number, z: number, s: number) => boolean, origin = 0) {
  for (let s = from; s < to; s += step) {
    const e = Math.min(to, s + step), p = r.near(s + 0.01), A = across(p, s), B = across(p, e), at = (q: number, c: { lat: number; y: number }): V => { const o = { x: 0, y: 0, z: 0 }; r.point(q, c.lat, o); return [o.x, r.height(q) + c.y, o.z]; };
    for (let k = 0; k < A.length - 1; k++) {
      const sk = skin(k, s); if (!sk) continue; const a = at(s, A[k]), b = at(s, A[k + 1]), c = at(e, B[k + 1]), d = at(e, B[k]);
      if (skip?.((a[0] + c[0]) / 2, (a[1] + c[1]) / 2, (a[2] + c[2]) / 2, (s + e) / 2)) continue;
      const pa = r.near(s), pb = r.near(e), tilt = (q: Sample, x: V, y: V): V => norm(cross(sub(y, x), [q.fx, q.slope, q.fz])), n0 = tilt(pa, a, b), n1 = tilt(pb, d, c);
      const flat = Math.abs(n0[1]) > 0.5, w = (v: V, l: number, q: number, y: number): [number, number] => (uv === "road" ? [l, q - origin] : uv === "plank" ? [q, l] : flat ? [v[0], v[2]] : [q, y]);
      const V0 = w(a, A[k].lat, s, A[k].y), V1 = w(b, A[k + 1].lat, s, A[k + 1].y), V2 = w(c, B[k + 1].lat, e, B[k + 1].y), V3 = w(d, B[k].lat, e, B[k].y);
      m.face(m.vertex(...a, n0, V0[0], V0[1], sk), m.vertex(...b, n0, V1[0], V1[1], sk), m.vertex(...c, n1, V2[0], V2[1], sk), m.vertex(...d, n1, V3[0], V3[1], sk));
    }
  }
}

/** Street level things: the road itself, kerbs and pavements, and the ground beside it. */
export function mainRoad(land: Land, pick: (s: number) => Mesher) {
  const { main, zones, crosses } = land.course, inCross = (s: number) => crosses.find((c) => s >= c.s && s < c.s + c.len), canal = land.course.routes[3];
  const chunked = (from: number, to: number, f: (m: Mesher, a: number, b: number) => void) => { for (let a = from; a < to;) { const b = Math.min(to, (Math.floor(a / 110) + 1) * 110); f(pick(a), a, b); a = b; } };
  // Lamplight from windows and strings of bulbs: strongest in the market, and again in the tunnel.
  const glow = (s: number) => 0.55 * smooth(zones.market[0] - 6, zones.market[0] + 26, s) * (1 - smooth(zones.tunnel[0] - 16, zones.tunnel[0] + 6, s)) + 0.4 * smooth(zones.tunnel[0] - 16, zones.tunnel[0] + 10, s) * (1 - smooth(zones.tunnel[1] - 14, zones.tunnel[1], s));
  const cuts = [0, zones.pier[0] + 60, ...crosses.flatMap((c) => [c.s, c.s + c.len]), main.length].sort((a, b) => a - b);
  for (let i = 0; i < cuts.length - 1; i++) chunked(cuts[i], cuts[i + 1], (m, a, b) => {
    const c = inCross(a), wood = zones.pier[0] + 60;
    if (a >= wood) { pier(m, a, b); return; }
    if (c) { strip(m, main, a, b, 1, (p) => [-1, -0.75, -0.5, -0.25, 0, 0.25, 0.5, 0.75, 1].map((t) => ({ lat: t * (p.half + 0.01), y: 0 })), () => ({ kind: "road", layer: "asphaltFine", p: Math.min(255, main.near(a).half * 20), q: 2 }), "road", undefined, c.s); return; }
    const rural = (s: number) => s < zones.hill[1] - 6;
    strip(m, main, a, b, 2, (p) => Array.from({ length: 9 }, (_, k) => ({ lat: ((k - 4) / 4) * (p.half - 0.02), y: 0 })), (_, s) => ({ kind: "road", layer: "asphalt", p: Math.min(255, main.near(s).half * 20), q: rural(s) ? 0 : 1, light: glow(s) }), "road");
    for (const side of [-1, 1]) {
      const wide = (p: Sample) => (side < 0 ? p.walkL : p.walkR), order = <T,>(x: T[]) => (side < 0 ? x.reverse() : x);
      // Kerb and pavement; in the square, open cobbles.
      strip(m, main, a, b, 2, (p, s) => { const h = p.half, w = wide(p), up = crossHeight(main, s, side * (h + 0.3)); return order([[h - 0.02, 0], [h + 0.02, up], [h + 0.24, up], [h + Math.max(0.3, w * 0.5), up], [h + Math.max(0.4, w) + 0.35, up + 0.01], ...(a < zones.hill[1] ? [[h + w + 2.6, -0.55]] : [])].map(([l, y]) => ({ lat: side * l, y }))); },
        (k, s) => { const last = a < zones.hill[1] ? 4 : 3, i = side < 0 ? last - k : k; return i === 4 || (rural(s) && i === 3) ? { kind: "land", layer: "grass" } : rural(s) ? { layer: i < 2 ? "concrete" : "asphaltFine", tint: 0xb8b2a6 } : wide(main.near(s)) > 5 ? { layer: "cobble" } : i < 2 ? { layer: "concrete", tint: 0xcfc9bd, light: glow(s) } : { layer: s > zones.market[0] && s < zones.tunnel[0] ? "cobble" : "paving", light: glow(s) }; }, "ground");
    }
    void canal;
  });
  function pier(m: Mesher, a: number, b: number) {
    strip(m, main, a, b, 4, (p) => [-1, -0.5, 0, 0.5, 1].map((t) => ({ lat: t * (p.half + p.walkL + 0.3), y: 0 })), () => ({ kind: "wood", tint: 0x8d7a66, p: 24 }), "plank");
    for (const side of [-1, 1]) strip(m, main, a, b, 4, (p) => { const l = p.half + p.walkL + 0.3; const q = [{ lat: side * l, y: 0 }, { lat: side * l, y: -0.7 }]; return side < 0 ? q.reverse() : q; }, () => ({ kind: "wood", tint: 0x5d5046, p: 30 }));
  }
}
