import { crossHeight, type Course, type Rail } from "../sim/course";
import { threadRoute, type Route, type Sample } from "../sim/route";
import { clamp, mix, rng, smooth } from "../sim/math";
import { Face, row } from "./houses";
import { type Land, strip } from "./land";
import { add, cross, lerp3, type Mesher, norm, type Skin, sub, type V } from "./mesher";
import { signAt } from "./surface";

export type Pick = (x: number, z: number, s?: number) => Mesher;
/** Things placed as copies of a scanned model. */
export interface Placed { name: string; x: number; y: number; z: number; yaw: number; scale?: number; pitch?: number; tilt?: number; id?: number }

const steel: Skin = { kind: "metal", p: 230, q: 95, tint: 0x9aa0a4, layer: "concrete" }, iron: Skin = { kind: "metal", p: 120, q: 125, tint: 0x24282a, layer: "concrete" }, stone: Skin = { layer: "concrete", tint: 0xc4bcae }, brass: Skin = { kind: "metal", p: 255, q: 80, tint: 0xb89a62, layer: "concrete" };
const pt = (r: Route, s: number, lat: number, up = 0): V => { const o = { x: 0, y: 0, z: 0 }; r.point(s, lat, o); return [o.x, r.height(s) + up, o.z]; };

export function rails(c: Course, pick: Pick) {
  for (const q of c.rails) {
    const r = c.routes[q.route], a = pt(r, q.s0, q.lat), m = pick(a[0], a[2], q.route ? undefined : q.s0), base = (s: number) => crossHeight(r, s, q.lat), line = (from: number, to: number, h: number, step = 2, lat = q.lat) => { const o: V[] = []; for (let s = from; s < to + step * 0.99; s += step) o.push(pt(r, Math.min(s, to), lat, h)); return o; };
    if (q.kind === "guard") {
      // Two folded steel beams on posts.
      const side = Math.sign(q.lat); for (let s = q.s0; s < q.s1; s += 3) { const p = pt(r, s, q.lat + side * 0.12, -0.5); m.box([p[0] - 0.05, p[1], p[2] - 0.05], [0.1, 0, 0], [0, q.h + 0.42, 0], [0, 0, 0.1], { ...steel, q: 130 }); }
      strip(m, r, q.s0, q.s1, 3, () => { const k = [[0.72, 0.02], [0.66, -0.05], [0.58, -0.05], [0.53, 0.02], [0.47, 0.02], [0.42, -0.05], [0.34, -0.05], [0.28, 0.02]].map(([y, o]) => ({ lat: q.lat + side * o, y })); return side > 0 ? k.reverse() : k; }, () => steel);
      strip(m, r, q.s0, q.s1, 3, () => { const k = [{ lat: q.lat + side * 0.03, y: 0.72 }, { lat: q.lat + side * 0.03, y: 0.28 }]; return side > 0 ? k : k.reverse(); }, () => ({ ...steel, tint: 0x6d7276 }));
      strip(m, r, q.s0, q.s1, 3, () => (side > 0 ? [{ lat: q.lat - 0.01, y: 0.725 }, { lat: q.lat + 0.05, y: 0.725 }] : [{ lat: q.lat - 0.05, y: 0.725 }, { lat: q.lat + 0.01, y: 0.725 }]), () => steel);
      for (let s = q.s0 + 6; s < q.s1; s += 12) { const p = pt(r, s, q.lat - side * 0.05, 0.5); m.block(p[0], p[1], p[2], 0.09, 0.09, 0.09, 0, { kind: "lamp", tint: 0xff7a30, p: 14 }); }
    } else if (q.kind === "rail" || q.kind === "pipe") {
      const h = q.h - 0.035; m.tube(line(q.s0, q.s1, h), q.kind === "pipe" ? 0.075 : 0.032, q.kind === "pipe" ? { ...steel, tint: 0xc47a3a, p: 120 } : { ...steel, tint: 0xc9cdd0, q: 60 }, 8, true);
      for (let s = q.s0 + 0.3; s < q.s1; s += 2.4) m.tube([pt(r, s, q.lat, base(s) - 0.1), pt(r, s, q.lat, h)], 0.026, iron, 6);
    } else {
      const w = q.kind === "bench" ? 0.24 : 0.3, top: Skin = q.kind === "bench" ? { kind: "wood", tint: 0x9a7450, p: 12 } : { layer: "concrete", tint: 0xe2dccf };
      strip(m, r, q.s0, q.s1, 2, () => [{ lat: q.lat - w, y: q.h }, { lat: q.lat + w, y: q.h }], () => top, "plank"); for (const sd of [-1, 1]) { strip(m, r, q.s0, q.s1, 2, () => { const k = [{ lat: q.lat + sd * w, y: q.h }, { lat: q.lat + sd * w, y: -0.2 }]; return sd > 0 ? k : k.reverse(); }, () => (q.kind === "bench" ? stone : { layer: "concrete", tint: 0xb9b0a2, kind: "wall" })); m.tube(line(q.s0, q.s1, q.h - 0.015, 2, q.lat + sd * w), 0.022, { ...steel, tint: 0xd8dadc, q: 50 }, 5); }
      for (const s of [q.s0, q.s1]) { const A = pt(r, s, q.lat - w), B = pt(r, s, q.lat + w), up = (v: V): V => [v[0], v[1] + q.h, v[2]], dn = (v: V): V => [v[0], v[1] - 0.2, v[2]]; if (s === q.s0) m.quad(dn(A), dn(B), up(B), up(A), stone); else m.quad(dn(B), dn(A), up(A), up(B), stone); }
    }
  }
}

/** Arrows painted on the road ahead of every side way, bending the way it goes. */
export function arrows(c: Course, sides: readonly { side: number }[], pick: Pick) {
  const r = c.main, paint: Skin = { kind: "gloss", tint: 0xf0a83c, q: 90, layer: "plaster" };
  c.forks.forEach((f, i) => { const e = sides[i].side; for (const back of [58, 34, 14]) {
    const s0 = f.from - back, P = (l: number, s: number) => pt(r, s0 + s, e * (Math.min(2.1, r.near(s0).half * 0.55) + l), 0.016), q = (...k: [number, number][]) => { const v = k.map(([l, s]) => P(l, s)) as [V, V, V, V], m = pick(v[0][0], v[0][2], s0); e > 0 ? m.quad(v[0], v[1], v[2], v[3], paint) : m.quad(v[1], v[0], v[3], v[2], paint); };
q([-0.14, 0], [0.14, 0], [0.14, 3.1], [-0.14, 3.3]); q([-0.14, 3.3], [0.14, 3.1], [0.78, 3.95], [0.52, 4.25]); q([0.2, 4.7], [1.1, 3.5], [1.45, 5.1], [1.45, 5.1]);
  } });
}

export function ramps(c: Course, pick: Pick) {
  for (const q of c.ramps) {
    const r = c.routes[q.route], a = pt(r, q.s, q.lat), m = pick(a[0], a[2], q.route ? undefined : q.s), n = 8, wood = q.kind === "wood", deck: Skin = wood ? { kind: "wood", tint: 0xb08a5c, p: 22 } : { ...steel, tint: 0x8b9094, q: 110 }, h = (u: number) => u ** 1.35 * q.h + 0.015;
    for (let i = 0; i < n; i++) { const u0 = i / n, u1 = (i + 1) / n, A = pt(r, q.s + u0 * q.len, q.lat - q.half, h(u0)), B = pt(r, q.s + u0 * q.len, q.lat + q.half, h(u0)), C = pt(r, q.s + u1 * q.len, q.lat + q.half, h(u1)), D = pt(r, q.s + u1 * q.len, q.lat - q.half, h(u1)), low = (v: V, k: number): V => [v[0], v[1] - h(k) - 0.1, v[2]]; m.quad(D, A, B, C, deck, [u1 * q.len, 0, u0 * q.len, q.half * 2]); m.quad(low(D, u1), low(A, u0), A, D, { kind: "wood", tint: 0x6f5438, p: 30 }); m.quad(low(B, u0), low(C, u1), C, B, { kind: "wood", tint: 0x6f5438, p: 30 }); }
    const e = q.s + q.len, A = pt(r, e, q.lat - q.half, -0.1), B = pt(r, e, q.lat + q.half, -0.1); m.quad(B, A, [A[0], A[1] + q.h + 0.11, A[2]], [B[0], B[1] + q.h + 0.11, B[2]], { kind: "wood", tint: 0x5b4430, p: 30 }); m.tube([pt(r, e, q.lat - q.half, q.h + 0.01), pt(r, e, q.lat + q.half, q.h + 0.01)], 0.03, steel, 6, true);
    // Painted arrow points up the ramp.
    for (const k of [0.3, 0.55]) { const u = k * q.len, P = (du: number, l: number) => pt(r, q.s + u + du, q.lat + l, h((u + du) / q.len) + 0.012), s: Skin = { kind: "gloss", tint: 0xf0a83c, q: 90, layer: "plaster" }; m.quad(P(0, -0.7), P(0.22, -0.7), P(0.72, 0), P(0.5, 0), s); m.quad(P(0.5, 0), P(0.72, 0), P(0.22, 0.7), P(0, 0.7), s); }
  }
}

/** The way down the steps, the canal and the roofs. */
export function sideRoutes(land: Land, pick: Pick) {
  const { course } = land, [main, stairs, roof, canal] = course.routes, onRoad = (x: number, y: number, z: number) => { const q = land.onMain(x, z); return !!q && Math.abs(q.y - y) < 0.7; };
  const parts = (r: Route, f: (m: Mesher, a: number, b: number) => void) => { for (let a = 0; a < r.length; a += 40) { const p = r.near(a + 20); f(pick(p.x, p.z), a, Math.min(r.length, a + 40)); } };
  parts(stairs, (m, a, b) => {
    for (let s = a; s < b; s++) {
      const p = stairs.near(s), q = pt(stairs, s + 0.5, 0); if (onRoad(q[0], q[1], q[2])) continue; const y = stairs.height(s + 0.5), y1 = stairs.height(s + 1.5), w = p.half, at = (u: number, l: number, h: number): V => { const o = { x: 0, y: 0, z: 0 }; stairs.point(u, l, o); return [o.x, h, o.z]; };
      // Broad steps, with a smooth strip for wheels down the middle.
      for (const [l0, l1] of [[-w, -0.7], [0.7, w]]) { m.quad(at(s, l0, y), at(s, l1, y), at(s + 0.9, l1, y), at(s + 0.9, l0, y), { layer: "cobble" }); m.quad(at(s + 0.9, l0, y), at(s + 0.9, l1, y), at(s + 1, l1, y), at(s + 1, l0, y), { layer: "concrete", tint: 0xe8e0d0 }); if (y1 < y - 0.01) m.quad(at(s + 1, l1, y1), at(s + 1, l0, y1), at(s + 1, l0, y), at(s + 1, l1, y), { layer: "concrete", tint: 0xa9a194 }); }
      const h0 = stairs.height(s) + 0.012, h1 = stairs.height(s + 1) + 0.012; m.quad(at(s, -0.7, h0), at(s, 0.7, h0), at(s + 1, 0.7, h1), at(s + 1, -0.7, h1), { layer: "concrete", tint: 0xcfc8ba });
      for (const e of [-1, 1]) { const l = e * (w + 0.02), lo = Math.min(y, y1) - 1.4, h0_ = stairs.height(s) + 0.75, h1_ = stairs.height(s + 1) + 0.75, A = at(s, l, 0), B = at(s + 1, l, 0), O = at(s, l + e * 0.35, 0), P = at(s + 1, l + e * 0.35, 0), k = (v: V, h: number): V => [v[0], h, v[2]]; const wall: Skin = { layer: "darkBrick", tint: 0xc9c0b4, kind: "wall" }; // Brick wall that follows the slope, under a coping stone that stands a little proud.
          const face = (a: V, b: V, ha: number, hb: number) => { const u0 = e < 0 ? s : -s, u1 = e < 0 ? s + 1 : -s - 1, i = [[a, lo, u0], [b, lo, u1], [b, hb, u1], [a, ha, u0]] as const, n: V = norm(cross(sub(b, a), [0, 1, 0])), g = i.map(([v, h, u]) => m.vertex(v[0], h, v[2], n, u, h - y + 1.4, wall)); m.face(g[0], g[1], g[2], g[3]); };
          e < 0 ? face(A, B, h0_, h1_) : face(B, A, h1_, h0_); e < 0 ? face(P, O, h1_, h0_) : face(O, P, h0_, h1_);
          const I0 = at(s, l - e * 0.04, 0), I1 = at(s + 1, l - e * 0.04, 0), O0 = at(s, l + e * 0.4, 0), O1 = at(s + 1, l + e * 0.4, 0), T = 0.1, side = (a: V, b: V, ha: number, hb: number) => m.quad(k(a, ha), k(b, hb), k(b, hb + T), k(a, ha + T), stone);
          if (e < 0) { side(I0, I1, h0_, h1_); side(O1, O0, h1_, h0_); m.quad(k(O0, h0_ + T), k(I0, h0_ + T), k(I1, h1_ + T), k(O1, h1_ + T), stone); } else { side(I1, I0, h1_, h0_); side(O0, O1, h0_, h1_); m.quad(k(I0, h0_ + T), k(O0, h0_ + T), k(O1, h1_ + T), k(I1, h1_ + T), stone); }
          if (s % 7 === 3) { const c = at(s + 0.5, l + e * 0.2, 0), H = (h0_ + h1_) / 2, hd = p.heading; m.block(c[0], H - 1.4, c[2], 0.46, 1.62, 0.46, hd, wall, stone); m.block(c[0], H + 0.22, c[2], 0.54, 0.09, 0.54, hd, stone); } }
    }
  });
  const n = canal.length, from = course.forks[2].from, to = course.forks[2].to, bank = (s: number) => mix(main.height(from), main.height(to), clamp(s / n, 0, 1));
  /** How far under the street the canal is here, from 0 to 1. */
  const covered = (s: number) => { let k = 0; for (let d = -10; d <= 10; d += 2) if (roofed(s + d)) k++; return k / 11; }, roofed = (s: number) => { const q = pt(canal, s + 1, 0), on = land.onMain(q[0], q[2]); return !!on && on.y - q[1] > 2; };
  parts(canal, (m, a, b) => {
    const lats = [-1, -0.9, -0.8, -0.68, -0.55, -0.25, -0.08, 0.08, 0.25, 0.55, 0.68, 0.8, 0.9, 1]; strip(m, canal, a, b, 2, (p, s) => lats.map((t) => ({ lat: t * p.half, y: crossHeight(canal, s, t * p.half) })), (k, s) => (k === 6 ? { kind: "water" } : { layer: "concrete", tint: k > 3 && k < 9 ? 0x9f9a8c : 0xbdb6a8, light: 0.26 * covered(s) }), "ground", onRoad);
    for (const e of [-1, 1]) {
      const top = (s: number) => { const q = pt(canal, s, e * (canal.near(s).half + 0.3)), on = land.onMain(q[0], q[2]); return Math.max(crossHeight(canal, s, e * canal.near(s).half), Math.min(bank(s) + 0.05, on ? on.y - 0.55 : 1e4) - canal.height(s)); };
      const near = (s: number) => { const q = pt(canal, s, e * (canal.near(s).half + 0.6)); return !!land.onMain(q[0], q[2]); };
      strip(m, canal, a, b, 2, (p, s) => { const l = e * p.half, k = [{ lat: l, y: crossHeight(canal, s, l) }, { lat: l, y: top(s) }]; return e > 0 ? k : k.reverse(); }, (_, s) => (near(s) && top(s) < 0.6 ? null : { layer: "darkBrick", tint: 0xb9b2a6, kind: "wall", light: 0.34 * covered(s) }), "ground");
      // A stone lip along the top, a course halfway, and piers that break up the brick.
      const clear = (s: number) => !near(s) && !near(s + 2) && s > 6 && s < n - 8 && top(s) - crossHeight(canal, s, e * canal.near(s).half) > 0.9;
      const lip = (out: number, high: number, low: (s: number) => number) => strip(m, canal, a, b, 2, (p, s) => { const l = e * p.half, y = low(s), k = [{ lat: l, y }, { lat: l - e * out, y }, { lat: l - e * out, y: y + high }, { lat: l, y: y + high }]; return e > 0 ? k : k.reverse(); }, (_, s) => (clear(s) ? stone : null), "ground");
      lip(0.07, 0.22, (s) => top(s) - 0.2); lip(0.04, 0.12, (s) => crossHeight(canal, s, e * canal.near(s).half) + 0.02);
      for (let s = a + 4; s < b; s += 8) { if (!clear(s) || !clear(s - 2)) continue; const l = e * (canal.near(s).half + 0.1), v = pt(canal, s, l), lo = crossHeight(canal, s, e * canal.near(s).half); m.block(v[0], v[1] + lo - 0.05, v[2], 0.4, top(s) - lo - 0.15, 0.62, canal.near(s).heading, { layer: "darkBrick", tint: 0x9a9086, kind: "wall" }); }
      // Quay, with a low wall and a rail.
      strip(m, canal, a, b, 2, (p, s) => { const k = [{ lat: e * p.half, y: top(s) }, { lat: e * (p.half + 0.4), y: top(s) }, { lat: e * (p.half + 5.2), y: top(s) - 0.02 }]; return e > 0 ? k : k.reverse(); }, (k, s) => (near(s) ? null : { layer: (e > 0 ? k : 1 - k) ? "cobble" : "concrete" }), "ground", (x, y, z) => { const q = land.onMain(x, z); return !!q && y < q.y + 0.4; });
      for (let s = a; s < b; s += 2) { if (near(s) || near(s + 2) || s < 8 || s > n - 10) continue; const h = top(s) + 0.95, h1 = top(s + 2) + 0.95, l = e * (canal.near(s).half + 0.15), l1 = e * (canal.near(s + 2).half + 0.15); m.tube([pt(canal, s, l, h - 1), pt(canal, s, l, h)], 0.028, iron, 5); m.tube([pt(canal, s, l, h), pt(canal, s + 2, l1, h1)], 0.032, iron, 5); m.tube([pt(canal, s, l, h - 0.45), pt(canal, s + 2, l1, h1 - 0.45)], 0.018, iron, 4); }
    }
  });
  // The street crosses the canal on a bridge.
  let under: number[] = []; for (let s = from; s < to; s++) { const p = main.samples[s], q = canal.locate(p.x, p.z); if (Math.abs(q.lat) < canal.near(q.s).half + 1 && canal.height(q.s) < p.y - 2.2) under.push(s); }
  if (under.length) { const a = under[0] - 3, b = under[under.length - 1] + 3, p = main.near((a + b) / 2), m = pick(p.x, p.z, (a + b) / 2); for (const e of [-1, 1]) { const edge = (q: Sample) => e * (q.half + q.walkL + 0.05); strip(m, main, a, b, 2, (q) => { const k = [{ lat: edge(q) + e * 0.34, y: 1.05 }, { lat: edge(q) + e * 0.34, y: -0.85 }]; return e > 0 ? k : k.reverse(); }, () => ({ layer: "darkBrick", tint: 0xd0c8ba, kind: "wall" })); strip(m, main, a, b, 2, (q) => { const k = [{ lat: edge(q), y: 0.05 }, { lat: edge(q), y: 1.05 }, { lat: edge(q) + e * 0.34, y: 1.05 }]; return e > 0 ? k : k.reverse(); }, (k) => ((e > 0 ? k : 1 - k) ? stone : { layer: "darkBrick", tint: 0xd0c8ba, kind: "wall" })); } strip(m, main, a, b, 2, (q) => [{ lat: q.half + q.walkR + 0.4, y: -0.85 }, { lat: -(q.half + q.walkL + 0.4), y: -0.85 }], () => ({ ...stone, light: 0.24 }));
    // Shallow ribs under the deck, as there is little headroom, with a lamp between every other pair.
    for (let s = a + 1.5, i = 0; s < b - 1; s += 3.2, i++) { const w = main.near(s).half + main.near(s).walkL + 0.3, A = pt(main, s, -w, -0.98), B = pt(main, s, w, -0.98), f = main.near(s); m.box(A, sub(B, A), [0, 0.16, 0], [f.fx * 0.42, 0, f.fz * 0.42], { ...stone, tint: 0xb3a998, light: 0.2 }, true); if (i % 2) for (const l of [-3.2, 3.2]) { m.tube([pt(main, s + 1.5, l - 0.6, -0.91), pt(main, s + 1.5, l + 0.6, -0.91)], 0.055, { kind: "lamp", tint: 0xffc27a, p: 90 }, 6, true); } } }

  // Roofs: one long low building per block, its roof the way down.
  const gapAt = (s: number) => course.gaps.some((g) => s >= g.from - 0.01 && s < g.to), offset = course.forks[1].from, r = rng(91);
  const runs: [number, number][] = []; let start = 0; for (let s = 0; s <= roof.length; s++) if (gapAt(s) || s === roof.length) { if (s - start > 4) runs.push([start, s]); start = s + 1; while (gapAt(start)) start++; s = start; }
  runs.forEach(([a, b], ri) => {
    const s0 = ri ? a : 24, mid = roof.near((a + b) / 2), m = pick(mid.x, mid.z);
    strip(m, roof, a, b, 1, (p) => [-1, -0.5, 0, 0.5, 1].map((t) => ({ lat: t * p.half, y: 0 })), (_, s) => ({ layer: s < 24 ? "concrete" : "asphaltFine", tint: 0xd8d2c6, q: s < 24 ? 0 : 1 }), "ground", onRoad);
    if (!ri) for (const e of [-1, 1]) strip(m, roof, 0, 24, 1, (p, s) => { const q = pt(roof, s, e * p.half), g = land.onMain(q[0], q[2]), k = [{ lat: e * (p.half + 0.01), y: 0.01 }, { lat: e * (p.half + 0.01), y: -Math.max(0.01, roof.height(s) - (g?.y ?? roof.height(s) - 3)) }]; return e > 0 ? k : k.reverse(); }, () => ({ kind: "wall", layer: "plaster", tint: 0x6f8586 }));
    for (const e of [-1, 1]) for (let s = s0; s < b - 0.5;) {
      const w = Math.min(9, b - s), z = s + w > b - 3 ? b : s + w, A = pt(roof, e < 0 ? z : s, e * 6.15), B = pt(roof, e < 0 ? s : z, e * 6.15), wall: Skin = { kind: "wall", layer: (["stucco", "plaster", "brick", "oldPlaster"] as const)[Math.floor(r() * 4)], tint: [0xc9a377, 0x8fa3a3, 0xe8d8c8, 0xb8745a, 0xb9c1b4][Math.floor(r() * 5)] };
      // Street heights under both ends; the wall fills whatever is between street and roof.
      const gy = (v: V) => { const q = main.locate(v[0], v[2]); return main.height(q.s) + 0.13; }, ga = gy(A), gb = gy(B), f = new Face(A, B, (ga + gb) / 2), base = Math.max(ga, gb) + 0.05, top = Math.min(A[1], B[1]), tall = top - base, P = (u: number, h: number): V => { const v = f.p(u, 0); return [v[0], h, v[2]]; };
      const tint: Skin = { ...wall }; m.quad(P(0, ga - 3), P(f.len, gb - 3), P(f.len, base), P(0, base), { layer: "darkBrick", tint: 0xc4bab0, kind: "wall" }, [0, -3, f.len, base - (ga + gb) / 2]);
      if (e > 0 || tall < 2.6) m.quad(P(0, base), P(f.len, base), P(f.len, B[1] + 0.02), P(0, A[1] + 0.02), tint, [0, 0.4, f.len, tall + 0.4]);
      else {
        const h = tall - 0.35, n = Math.max(1, Math.floor(f.len / 3)), glassy = r() < 0.8, trim: Skin = { kind: "gloss", tint: [0x24483f, 0x7c2f25, 0x2a3550, 0x1f2a2e][Math.floor(r() * 4)], q: 80, layer: "plaster" }; f.rect(m, 0, base, 0.2, base + h, 0, tint); f.rect(m, f.len - 0.2, base, f.len, base + h, 0, tint); m.quad(P(0, base + h), P(f.len, base + h), P(f.len, B[1] + 0.02), P(0, A[1] + 0.02), tint, [0, h, f.len, tall]);
        for (let k = 0; k < n; k++) { const u0 = mix(0.2, f.len - 0.2, k / n), u1 = mix(0.2, f.len - 0.2, (k + 1) / n), t = 0.08; f.rect(m, u0, base, u1, base + 0.4, 0.02, trim); f.rect(m, u0, base + 0.4, u0 + t, base + h, 0.02, trim); f.rect(m, u1 - t, base + 0.4, u1, base + h, 0.02, trim); f.rect(m, u0 + t, base + h - 0.5, u1 - t, base + h, 0.02, trim); if (glassy) f.rect(m, u0 + t, base + 0.4, u1 - t, base + h - 0.5, -0.1, { kind: "glass", tint: new Tint((u1 - u0) / 10, (h - 0.9) / 10, r()), p: Math.floor(r() * 250), q: r() < 0.7 ? 3 : 2 }, [0, 0, 1, 1]); else f.rect(m, u0 + t, base + 0.4, u1 - t, base + h - 0.5, -0.06, { kind: "metal", p: 90, q: 130, tint: 0x8a9092, layer: "tiles" }); }
        if (r() < 0.75) f.rect(m, f.len / 2 - 1.4, base + h - 0.47, f.len / 2 + 1.4, base + h - 0.03, 0.05, { kind: "sign", p: 45 }, signAt(Math.floor(r() * 24)));
      }
      // Low wall along the roof's edge.
      const q0 = P(0, A[1]), q1 = P(f.len, B[1]), inw = (v: V): V => add(v, f.n, -0.22), up = (v: V, k: number): V => [v[0], v[1] + k, v[2]]; m.quad(q0, q1, up(q1, 0.5), up(q0, 0.5), stone); m.quad(inw(q1), inw(q0), up(inw(q0), 0.5), up(inw(q1), 0.5), stone); m.quad(up(q0, 0.5), up(q1, 0.5), up(inw(q1), 0.5), up(inw(q0), 0.5), stone);
      s = z;
    }
    // End walls, facing the crossings.
    for (const [s, dir] of [[b, 1], [s0, -1]] as const) { if (dir < 0 && !ri) continue; const L = pt(roof, s, -6.15), R = pt(roof, s, 6.15), f = dir > 0 ? new Face(R, L) : new Face(L, R), y = L[1], g = main.height(main.locate(L[0], L[2]).s) - 3; f.rect(m, 0, g, f.len, y + 0.02, 0, { kind: "wall", layer: "brick", tint: 0xe8d8c8 }, [0, -2.9, f.len, y - g - 2.9]); f.bar(m, 0, y - 0.35, f.len, y + 0.02, -0.05, 0.16, stone); if (y - g > 5.5) f.rect(m, f.len / 2 - 3.4, y - 2.6, f.len / 2 + 3.4, y - 0.9, 0.04, { kind: "sign", p: 40 }, signAt(ri % 2 ? 13 : 17)); }
    // Stair heads and vents along the far edge, clear of the riding line.
    for (let s = s0 + 6; s < b - 5; s += 9 + r() * 6) { const q = 0, h = 0; void q; void h; unit(m, roof, s, r()); }
  });
  void offset;
}
import { Color as Tint } from "three";
/** Cooling units and vent pipes on the wall along the far edge of the roofs, out of the way of riders. */
function unit(m: Mesher, r: Route, s: number, k: number) {
  const h = r.near(s).heading, grey: Skin = { kind: "metal", p: 90, q: 135, tint: 0xa3a69f, layer: "concrete" }, dark: Skin = { kind: "metal", p: 60, q: 150, tint: 0x2c3032, layer: "concrete" }, P = (ds: number, lat: number, up: number) => pt(r, s + ds, lat, up), base = 0.5;
  if (k < 0.35) { for (const [ds, t] of [[0, 1.15], [0.55, 0.8]] as const) { m.tube([P(ds, 6.2, base), P(ds, 6.2, base + t)], 0.1, grey, 8); m.tube([P(ds, 6.2, base + t), P(ds, 6.2, base + t + 0.16)], 0.17, grey, 8, true); } return; }
  const c = P(0, 6.22, base), tall = 0.62 + k * 0.2; for (const e of [-0.36, 0.36]) { const q = P(e, 6.22, base); m.block(q[0], q[1], q[2], 0.5, 0.09, 0.08, h, dark); }
  m.block(c[0], c[1] + 0.09, c[2], 0.5, tall, 1, h, grey); m.block(c[0], c[1] + 0.09 + tall, c[2], 0.56, 0.05, 1.06, h, { ...grey, tint: 0xbec0b8 });
  // Fan and slats on the side that faces the roof.
  const mid = base + 0.09 + tall / 2; m.tube([P(-0.17, 5.98, mid), P(-0.17, 5.95, mid)], 0.27, dark, 12, true); m.tube([P(-0.17, 5.95, mid), P(-0.17, 5.935, mid)], 0.07, grey, 6, true);
  for (let i = 0; i < 6; i++) { const q = P(0.32, 5.965, base + 0.16 + (i * (tall - 0.16)) / 6); m.block(q[0], q[1], q[2], 0.03, 0.045, 0.24, h, dark); }
  m.tube([P(0.52, 6.25, base + 0.3), P(0.75, 6.25, base + 0.3), P(0.8, 6.25, base + 0.05)], 0.035, dark, 5);
}

/** Streets that cross the steep one, running off level to both sides. */
export function crossStreets(land: Land, pick: Pick): Route[] {
  const { course } = land, { main } = course, out: Route[] = [];
  course.crosses.forEach((c, i) => {
    for (const side of [-1, 1] as const) {
      const mid = c.s + c.len / 2, p = main.near(mid), l0 = p.half + 15 - 0.5, y0 = main.height(mid), P = (d: number) => { const o = { x: 0, y: 0, z: 0 }; main.point(mid, side * (l0 + d), o); return o; }, far = 105;
      const r = threadRoute(`cross${i}`, [P(0), P(35), P(70), P(far)], (t) => { const q = P(t * far); return mix(y0 - 0.01, Math.min(land.height(q.x, q.z) + 0.3, y0 + 9), smooth(0.05, 0.75, t)); }, () => 5, "town"); for (const q of r.samples) q.walkL = q.walkR = 2.4; out.push(r);
      for (let s = 0; s <= r.length; s++) { const q = r.samples[s]; for (let l = -7.6; l <= 7.6; l += 0.8) land.plan.take(q.x + q.rx * l, q.z + q.rz * l); }
      for (let a = 0; a < r.length; a += 40) { const q = r.near(a + 20), m = pick(q.x, q.z), b = Math.min(r.length, a + 40); strip(m, r, a, b, 2, (z) => [-1, -0.5, 0, 0.5, 1].map((t) => ({ lat: t * z.half, y: 0 })), () => ({ kind: "road", layer: "asphalt", p: 100, q: 1 }), "road"); for (const e of [-1, 1]) strip(m, r, a, b, 2, () => { const k = [[5, 0], [5.03, 0.13], [5.25, 0.13], [7.7, 0.13]].map(([l, y]) => ({ lat: e * l, y })); return e < 0 ? k.reverse() : k; }, () => ({ layer: "paving" })); }
    }
  });
  return out;
}

/** The tunnel under the old town, with its two mouths. */
export function tunnel(land: Land, pick: Pick) {
  const { main, zones } = land.course, [t0, t1] = [zones.tunnel[0] + 4, zones.tunnel[1] - 2], half = 7.05, spring = 3.4, rise = 2.9, arch = (t: number) => { const a = Math.PI * t; return { lat: -Math.cos(a) * half, y: spring + Math.sin(a) * rise }; };
  for (let a = t0; a < t1; a += 38) {
    const b = Math.min(t1, a + 38), p = main.near((a + b) / 2), m = pick(p.x, p.z, (a + b) / 2);
    strip(m, main, a, b, 2, () => [{ lat: -half, y: 1.9 }, { lat: -half, y: -0.1 }], () => ({ layer: "tiles", tint: 0x3f5a57, light: 0.5 })); strip(m, main, a, b, 2, () => [{ lat: half, y: -0.1 }, { lat: half, y: 1.9 }], () => ({ layer: "tiles", tint: 0x3f5a57, light: 0.5 }));
    strip(m, main, a, b, 2, () => [{ lat: -half, y: spring }, { lat: -half, y: 1.9 }], () => ({ layer: "tiles", tint: 0xe2d9c4, light: 0.62 })); strip(m, main, a, b, 2, () => [{ lat: half, y: 1.9 }, { lat: half, y: spring }], () => ({ layer: "tiles", tint: 0xe2d9c4, light: 0.62 }));
    strip(m, main, a, b, 2, () => Array.from({ length: 13 }, (_, k) => arch(1 - k / 12)), (k) => ({ layer: "concrete", tint: 0xcfc6b4, light: 0.5 - 0.02 * Math.abs(k - 6) }));
    for (let s = a + 4; s < b; s += 8) for (const e of [-1, 1]) { const A = pt(main, s - 0.9, e * 4.9, spring + 1.95), B = pt(main, s + 0.9, e * 4.9, spring + 1.95); m.tube([A, B], 0.07, { kind: "lamp", tint: 0xffc27a, p: 120 }, 6, true); m.tube([pt(main, s - 1, e * 4.98, spring + 2.03), pt(main, s + 1, e * 4.98, spring + 2.03)], 0.09, iron, 6); }
    for (const e of [-1, 1]) m.tube(Array.from({ length: Math.ceil((b - a) / 4) + 1 }, (_, k) => pt(main, Math.min(b, a + k * 4), e * 6.85, 3.1)), 0.06, { kind: "metal", p: 120, q: 140, tint: 0x8c5a3a }, 6);
  }
  for (const [s, dir] of [[t0, -1], [t1, 1]] as const) {
    const p = main.near(s), m = pick(p.x, p.z, s), top = 8.6, W = 17, y = main.height(s), q = (l: number, h: number): V => { const o = { x: 0, y: 0, z: 0 }; main.point(s, l, o); return [o.x, y + h, o.z]; }, wall: Skin = { layer: "darkBrick", tint: 0xd6cdbf, kind: "wall" }, Q = (a: V, b: V, c: V, d: V, k: Skin) => (dir < 0 ? m.quad(a, b, c, d, k) : m.quad(b, a, d, c, k));
    Q(q(-W, -3), q(-half, -3), q(-half, top), q(-W, top), wall); Q(q(half, -3), q(W, -3), q(W, top), q(half, top), wall); const N = 16; for (let k = 0; k < N; k++) { const a = arch(k / N), b = arch((k + 1) / N); Q(q(a.lat, a.y), q(b.lat, b.y), q(b.lat, top), q(a.lat, top), wall); const o = (v: { lat: number; y: number }, g: number): V => { const f = 1 + g / half; return add(q(v.lat * f, spring + (v.y - spring) * f), [p.fx, 0, p.fz], dir * 0.22); }; Q(o(a, 0), o(b, 0), o(b, 0.6), o(a, 0.6), stone); }
    for (const e of [-1, 1]) { const c = q(e * (half + 0.55), -1); m.block(c[0], c[1], c[2], 1.05, spring + 1, 0.75, p.heading, stone); } const c = q(0, top - 0.45); m.block(c[0], c[1], c[2], W * 2, 0.6, 0.9, p.heading, stone); const f = dir < 0 ? new Face(q(-3.2, 0), q(3.2, 0)) : new Face(q(3.2, 0), q(-3.2, 0)); f.rect(m, 0.4, y + 6.85, 6, y + 8, 0.3, { kind: "sign", p: 80 }, signAt(dir < 0 ? 25 : 24));
  }
  // Town goes on above, on its own level.
  const deck = main.height(t0) + 8.4; for (let a = t0; a < t1 - 1; a += 30) { const b = Math.min(t1, a + 30), p = main.near((a + b) / 2), m = pick(p.x, p.z, (a + b) / 2), o = (s: number, l: number): V => { const v = { x: 0, y: 0, z: 0 }; main.point(s, l, v); return [v.x, deck, v.z]; }; m.quad(o(a, -17), o(a, 17), o(b, 17), o(b, -17), { layer: "paving" }); for (const e of [-1, 1]) { const A = o(a, e * 17), B = o(b, e * 17), f = e < 0 ? new Face(B, A) : new Face(A, B); f.rect(m, 0, deck - 20, f.len, deck, 0, { layer: "darkBrick", kind: "wall", tint: 0xc9c0b4 }, [0, 1, f.len, 21]); } }
  for (let l = -17; l <= 17; l++) for (let s = t0; s < t1; s++) { const o = pt(main, s, l); land.plan.take(o[0], o[2]); }
  return { t0, t1, deck };
}

/** Posts, sheds, boats and the finish. */
export function harbour(land: Land, pick: Pick): Placed[] {
  const { main, zones, finish } = land.course, from = zones.pier[0] + 60, r = rng(33), out: Placed[] = [], wood: Skin = { kind: "wood", tint: 0x54483e, p: 24 };
  for (let s = from; s < main.length; s += 6) { const p = main.near(s), m = pick(p.x, p.z, s), w = p.half + p.walkL; for (const e of [-1, 1]) { const a = pt(main, s, e * w, -0.2); m.tube([[a[0], -7, a[2]], a], 0.22, wood, 8); if (s % 12 < 6) { const c = pt(main, s, e * (w + 0.05)); m.tube([[c[0], c[1] - 0.2, c[2]], [c[0], c[1] + 1.15, c[2]]], 0.09, wood, 6, true); } } m.tube([pt(main, s, -w, -0.9), pt(main, s, w, -0.9)], 0.14, wood, 6); }
  for (let a = from; a < main.length - 1; a += 40) { const b = Math.min(main.length, a + 40), p = main.near(a + 20), m = pick(p.x, p.z, a + 20); for (const e of [-1, 1]) for (const h of [1.08, 0.62]) m.tube(Array.from({ length: Math.ceil((b - a) / 4) + 1 }, (_, k) => pt(main, Math.min(b, a + k * 4), e * (main.near(Math.min(b, a + k * 4)).half + main.near(Math.min(b, a + k * 4)).walkL + 0.05), h)), h > 1 ? 0.045 : 0.025, h > 1 ? { kind: "wood", tint: 0x8a6d50, p: 10 } : iron, 6); }
  // Fishing sheds on their own platforms beside the pier.
  for (const [ds, e, w, d, tint] of [[78, -1, 24, 11, 0x9a3f32], [112, 1, 20, 10, 0x4b6d72], [150, -1, 18, 10, 0xc7a35a], [206, 1, 26, 12, 0x8c4a38], [262, -1, 22, 11, 0x5d7469]] as const) {
    const s = from + ds, p = main.near(s), m = pick(p.x, p.z, s), l = p.half + p.walkL + 0.6, y = main.height(s), A = pt(main, e > 0 ? s + w : s, e * l), B = pt(main, e > 0 ? s : s + w, e * l), C = pt(main, e > 0 ? s : s + w, e * (l + d)), D = pt(main, e > 0 ? s + w : s, e * (l + d)), f = new Face(A, B, y), board: Skin = { kind: "wood", tint, p: 20 }, top = y + 4.6, trim: Skin = { kind: "gloss", tint: 0xe5dccb, q: 100, layer: "plaster" }; land.plan.fill(A, B, C, D);
    for (const [i, j] of [[A, B], [B, C], [C, D], [D, A]] as const) { const g = new Face(i, j, y); g.rect(m, 0, y - 1, g.len, top, 0, board); g.bar(m, 0, y - 0.1, 0.18, top, 0, 0.05, trim); g.bar(m, g.len - 0.18, y - 0.1, g.len, top, 0, 0.05, trim); for (let u = 2.2; u < g.len - 2; u += 4.4) { g.bar(m, u - 0.12, y + 1.28, u + 1.52, y + 2.92, 0, 0.05, trim); g.rect(m, u, y + 1.4, u + 1.4, y + 2.8, 0.07, { kind: "glass", tint: new Tint(0.14, 0.14, r()), p: Math.floor(r() * 250), q: r() < 0.6 ? 1 : 0 }, [0, 0, 1, 1]); } }
    const r0 = lerp3(A, D, 0.5), r1 = lerp3(B, C, 0.5), rise = 3; r0[1] = r1[1] = top + rise; const ov = (v: V, o: V): V => { const k = norm(sub(v, o)); return [v[0] + k[0] * 0.6, top - 0.3, v[2] + k[2] * 0.6]; }, t: Skin = { layer: "slate" }; m.quad(ov(A, D), ov(B, C), r1, r0, t, [0, 0, w, 7]); m.quad(ov(C, B), ov(D, A), r0, r1, t, [0, 0, w, 7]); const u = (v: V): V => [v[0], top, v[2]]; m.quad(u(B), u(C), r1, r1, board, [0, 5, d, 6]); m.quad(u(D), u(A), r0, r0, board, [0, 5, d, 6]); f.rect(m, w / 2 - 2.6, y + 3.2, w / 2 + 2.6, y + 4.4, 0.08, { kind: "sign", p: 45 }, signAt([16, 21, 18, 25, 2][ds % 5]));
    for (let k = 0; k <= 4; k++) for (const q of [lerp3(A, D, 1), lerp3(B, C, 1)]) { const v = lerp3(q, q === C ? D : C, k / 8); m.tube([[v[0], -7, v[2]], [v[0], y - 0.9, v[2]]], 0.2, wood, 6); } m.quad([A[0], y - 0.9, A[2]], [D[0], y - 0.9, D[2]], [C[0], y - 0.9, C[2]], [B[0], y - 0.9, B[2]], wood);
  }
  // Boats at their moorings.
  for (const [ds, off, len, tint] of [[60, 24, 9, 0x2a4a5a], [100, -26, 12, 0x8a2f27], [150, 27, 10, 0xd9d0bd], [215, -27, 14, 0x24483f], [250, 30, 8, 0xc9892f], [300, -24, 10, 0xe5dccb], [120, 46, 11, 0x5a3a2a], [230, 52, 13, 0x3a4a5a]] as const) boat(pick, pt(main, from + ds, off), main.near(from + ds).heading + (r() - 0.5) * 0.7, len, tint, r);
  // Finish gate.
  for (const [s, i] of [[finish, 26], [22, 27]] as const) { const p = main.near(s), m = pick(p.x, p.z, s), w = p.half + (i === 26 ? 1.6 : 0.5), y = main.height(s), truss: Skin = { kind: "metal", p: 150, q: 110, tint: 0x33393d }; for (const e of [-1, 1]) { for (const k of [-0.25, 0.25]) m.tube([pt(main, s + k, e * w, -0.3), pt(main, s + k, e * w, 5.7)], 0.06, truss, 6); for (let h = 0; h < 5.6; h += 0.7) m.tube([pt(main, s - 0.25, e * w, h), pt(main, s + 0.25, e * w, h + 0.7)], 0.03, truss, 4); } const A = pt(main, s, -w), B = pt(main, s, w), f = new Face(A, B, y), g = new Face(B, A, y); f.bar(m, 0, y + 4.4, f.len, y + 5.8, -0.2, 0.2, truss); const c = f.len / 2, sw = Math.min(3.4, c - 0.3); f.rect(m, c - sw, y + 4.45, c + sw, y + 5.75, 0.22, { kind: "sign", p: 150 }, signAt(i)); g.rect(m, c - sw, y + 4.45, c + sw, y + 5.75, 0.22, { kind: "sign", p: 150 }, signAt(24)); for (let u = 0.4; u < f.len; u += 1.1) f.rect(m, u, y + 4.2, u + 0.22, y + 4.38, 0.18, { kind: "lamp", tint: 0xffc07a, p: 90 }); for (let k = 0; k < 10; k++) for (let j = 0; j < 2; j++) if ((k + j) % 2) m.quad(...([[0, 0], [1, 0], [1, 1], [0, 1]].map(([a, b]) => pt(main, s + 0.5 * (j + b), mix(-p.half, p.half, (k + a) / 10), 0.015)) as [V, V, V, V]), { kind: "gloss", tint: 0xe9e2d2, q: 90, layer: "plaster" }); }
  void out; return out;
}
export function boat(pick: Pick, at: V, yaw: number, len: number, tint: number, r: () => number) {
  const m = pick(at[0], at[2]), c = Math.cos(yaw), q = Math.sin(yaw), P = (x: number, y: number, z: number): V => [at[0] + c * x - q * z, y, at[2] + q * x + c * z], w = len * 0.16, n = 10, prof = (t: number) => Math.sin(Math.min(1, t * 1.35 + 0.28) * Math.PI * 0.5) * (1 - smooth(0.55, 1, t) ** 1.6), hull: Skin = { kind: "gloss", tint, q: 60, layer: "plaster" }, top = (t: number) => 0.95 + 0.55 * t ** 2;
  for (let i = 0; i < n; i++) { const a = i / n, b = (i + 1) / n, za = (0.5 - a) * len, zb = (0.5 - b) * len; for (const e of [-1, 1]) { const A = P(e * w * prof(a) * 0.7, -0.4, za), B = P(e * w * prof(b) * 0.7, -0.4, zb), C = P(e * w * prof(b), top(b), zb), D = P(e * w * prof(a), top(a), za); e > 0 ? m.quad(A, B, C, D, hull) : m.quad(B, A, D, C, hull); } m.quad(P(-w * prof(a), top(a) - 0.2, za), P(w * prof(a), top(a) - 0.2, za), P(w * prof(b), top(b) - 0.2, zb), P(-w * prof(b), top(b) - 0.2, zb), { kind: "wood", tint: 0x9a7a58, p: 12 }); } m.quad(P(-w * prof(0), -0.4, len / 2), P(w * prof(0), -0.4, len / 2), P(w * prof(0), top(0), len / 2), P(-w * prof(0), top(0), len / 2), hull);
  const cab = P(0, 0.8, len * 0.12); m.block(cab[0], 0.8, cab[2], w * 1.15, 1.7, len * 0.24, yaw, { kind: "gloss", tint: 0xe5dccb, q: 80, layer: "plaster" }); m.block(cab[0], 1.75, cab[2], w * 1.18, 0.55, len * 0.245, yaw, { kind: "glass", tint: new Tint(0.1, 0.05, r()), p: 9, q: r() < 0.5 ? 1 : 0 }); m.tube([P(0, 1, -len * 0.06), P(0, len * 0.62, -len * 0.05)], 0.055, { kind: "wood", tint: 0xa08560, p: 9 }, 6); m.tube([P(0, len * 0.6, -len * 0.05), P(0, top(0.95), -len * 0.46)], 0.012, iron, 3); m.tube([P(0, len * 0.6, -len * 0.05), P(0, 1, len * 0.48)], 0.012, iron, 3); m.tube([P(0, 1.95, -len * 0.05), P(0, 2.15, len * 0.36)], 0.05, { kind: "wood", tint: 0xa08560, p: 9 }, 5);
}
void ({} as Rail); void row; void brass;
