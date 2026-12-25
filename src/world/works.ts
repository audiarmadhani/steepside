import { Color as Tint } from "three";
import { type Course, profile } from "../sim/course";
import { threadRoute, type Route, type Sample } from "../sim/route";
import { clamp, mix, rng, smooth } from "../sim/math";
import { barrel, Face, ivy, line, wall } from "./houses";
import { type Land, strip } from "./land";
import { add, type Mesher, type Skin, sub, type V } from "./mesher";
import { muralAt, signAt } from "./surface";

export type Pick = (x: number, z: number, s?: number) => Mesher;
/** Things placed as copies of a scanned model. */
export interface Placed { name: string; x: number; y: number; z: number; yaw: number; scale?: number; /** Along, up and across, on top of the scale, so that copies of one rock differ. */ stretch?: [number, number, number]; pitch?: number; tilt?: number; id?: number }

export const steel: Skin = { kind: "metal", p: 230, q: 95, tint: 0x9aa0a4, layer: "concrete" }, iron: Skin = { kind: "metal", p: 120, q: 125, tint: 0x24282a, layer: "concrete" }, stone: Skin = { layer: "concrete", tint: 0xc4bcae };
/** A point beside a route, so many metres above its surface. */
export const pt = (r: Route, s: number, lat: number, up = 0): V => { const o = { x: 0, y: 0, z: 0 }; r.point(s, lat, o); return [o.x, r.deck(s, lat) + up, o.z]; };

/** How a course marks what people can do tricks on, and its signs to the side ways. All of it is optional. */
export interface Marks {
  /** The one colour of everything you can trick on: ramp lips, ledge edges, rail ends, arrows. Take one that reads against the course's own ground. Worn mustard unless given. */
  paint?: number;
  /** The dark between the stripes at the edge of a gap, and how worn all paint is, 0 to 1. */
  dark?: number; wear?: number;
  /** The signs before the side ways: what they are made of, their ground, letters and arrow. Give the same object as `marks` of the Scenery, which paints them. */
  sign?: "steel" | "neon" | "wood" | "tile"; back?: string; ink?: string; arrow?: string; font?: string;
  /** Paints the big wall picture (`muralAt`), 2048 by 256. */
  mural?: (x: CanvasRenderingContext2D, w: number, h: number) => void;
}
export const MUSTARD = 0xd9992b;
/** The skin of a painted mark. */
export const paint = (o: Marks = {}, tint = o.paint ?? MUSTARD): Skin => ({ kind: "gloss", tint, q: 105, p: Math.round(40 + 214 * (o.wear ?? 0.4)), layer: "plaster" });
/** An arrow painted on a route, pointing along it, `len` metres from tail to tip. */
export function arrow(m: Mesher, r: Route, s: number, lat: number, len: number, skin: Skin, wide = 0.62) {
  const P = (d: number, l: number) => pt(r, s + d, lat + l, profile(r, s + d, lat + l) + 0.02), neck = len - 1.15; for (let d = 0; d < neck - 0.01; d += 1) { const e = Math.min(neck, d + 1); m.quad(P(d, -0.13), P(d, 0.13), P(e, 0.13), P(e, -0.13), skin); } const t = P(len, 0); m.quad(P(neck - 0.12, -wide), P(neck, 0), t, t, skin); m.quad(P(neck, 0), P(neck - 0.12, wide), t, t, skin);
}

export function rails(c: Course, pick: Pick, o: Marks = {}) {
  const mark = paint(o);
  for (const q of c.rails) {
    const r = c.routes[q.route], a = pt(r, q.s0, q.lat), m = pick(a[0], a[2], q.route ? undefined : q.s0), base = (s: number) => profile(r, s, q.lat), line = (from: number, to: number, h: number, step = 2, lat = q.lat) => { const o: V[] = []; for (let s = from; s < to + step * 0.99; s += step) o.push(pt(r, Math.min(s, to), lat, h)); return o; };
    if (q.kind === "guard") {
      // A folded steel beam, front and back, held off its posts by blocks. A painted stretch on top and a reflector every twelve metres, and painted ends.
      const side = Math.sign(q.lat), W = [[0.72, 0.02], [0.66, -0.05], [0.58, -0.05], [0.53, 0.02], [0.47, 0.02], [0.42, -0.05], [0.34, -0.05], [0.28, 0.02]], back: Skin = { ...steel, tint: 0x7b8185, q: 130 }, post: Skin = { ...steel, tint: 0x868c90, q: 140 };
      const beam = (off: number, skin: (k: number, s: number) => Skin, out: boolean) => strip(m, r, q.s0, q.s1, 3, () => { const k = W.map(([y, o]) => ({ lat: q.lat + side * (o + off), y })); return side > 0 === out ? k : k.reverse(); }, skin), end = (s: number) => s < q.s0 + 2.9 || s > q.s1 - 3;
      beam(0, (_, s) => (end(s) ? mark : steel), false); beam(0.022, () => back, true);
      strip(m, r, q.s0, q.s1, 3, () => (side > 0 ? [{ lat: q.lat - 0.012, y: 0.725 }, { lat: q.lat + 0.055, y: 0.725 }] : [{ lat: q.lat - 0.055, y: 0.725 }, { lat: q.lat + 0.012, y: 0.725 }]), (_, s) => (end(s) || Math.round((s - q.s0) / 3) % 4 === 2 ? mark : { ...steel, q: 55 }));
      for (let s = q.s0 + 1.5; s < q.s1; s += 3) { const p = pt(r, s, q.lat + side * 0.2, -0.5), h = r.near(s).heading, b = pt(r, s, q.lat + side * 0.085, 0.34); m.block(p[0], p[1], p[2], 0.13, q.h + 0.46, 0.09, h, post); m.block(b[0], b[1], b[2], 0.13, 0.32, 0.07, h, post); }
      for (const [s, k] of [[q.s0, -1], [q.s1, 1]] as const) { const A = pt(r, s, q.lat), p = r.near(s), n: V[] = Array.from({ length: 5 }, (_, i) => { const t = (i / 4) * Math.PI, l = side * (0.1 - Math.cos(t) * 0.1 - 0.03), f = k * Math.sin(t) * 0.16; return [A[0] + p.rx * l + p.fx * f, A[1] + 0.27, A[2] + p.rz * l + p.fz * f]; }); for (let i = 0; i < 4; i++) { const [B, C] = side * k > 0 ? [n[i], n[i + 1]] : [n[i + 1], n[i]]; m.quad(C, B, [B[0], B[1] + 0.47, B[2]], [C[0], C[1] + 0.47, C[2]], mark); } }
      for (let s = q.s0 + 6; s < q.s1; s += 12) { const p = pt(r, s, q.lat - side * 0.05, 0.5); m.block(p[0], p[1], p[2], 0.09, 0.09, 0.09, 0, { kind: "lamp", tint: 0xff7a30, p: 14 }); }
    } else if (q.kind === "rail" || q.kind === "pipe") {
      // Bare metal where boards slide, paint on both ends, which bend down to the ground.
      const pipe = q.kind === "pipe", h = q.h - 0.035, R = pipe ? 0.075 : 0.034, E = pipe ? 1.2 : 0.9, foot = (s: number, k: number): V[] => [pt(r, s, q.lat, base(s) - 0.05), pt(r, s, q.lat, h - 0.16), pt(r, s + k * 0.05, q.lat, h - 0.05), pt(r, s + k * 0.17, q.lat, h)];
      m.tube(line(q.s0 + E, q.s1 - E, h), R, pipe ? { ...steel, tint: 0xd08a4c, p: 200, q: 62 } : { ...steel, tint: 0xe2e5e6, p: 255, q: 42 }, 8); if (!pipe) m.tube(line(q.s0 + E, q.s1 - E, h - 0.03), R + 0.008, mark, 6); // Paint below the bare metal, to find it by from far off.
      m.tube([...foot(q.s0, 1), pt(r, q.s0 + E, q.lat, h)], R + 0.004, mark, 8); m.tube([pt(r, q.s1 - E, q.lat, h), ...foot(q.s1, -1).reverse()], R + 0.004, mark, 8);
      for (let s = q.s0 + 2.4; s < q.s1 - 1; s += 2.4) m.tube([pt(r, s, q.lat, base(s) - 0.1), pt(r, s, q.lat, h)], 0.03, pipe ? iron : mark, 6);
    } else {
      // A painted edge along both sides with the steel angle that boards slide on, and both ends all paint.
      const bench = q.kind === "bench", w = bench ? 0.24 : 0.3, top: Skin = bench ? { kind: "wood", tint: 0x9a7450, p: 12 } : { layer: "concrete", tint: 0xe2dccf }, face: Skin = bench ? stone : { layer: "concrete", tint: 0xb9b0a2, kind: "wall" }, X = bench ? 0.07 : 0.1;
      strip(m, r, q.s0, q.s1, 2, () => [-w, X - w, w - X, w].map((l) => ({ lat: q.lat + l, y: q.h })), (k, s) => (k === 1 && s > q.s0 + 0.1 && s < q.s1 - 2.1 ? top : k === 1 ? { ...mark, p: 210 } : mark), "plank");
      for (const sd of [-1, 1]) { strip(m, r, q.s0, q.s1, 2, () => { const k = [q.h, q.h - 0.11, -0.2].map((y) => ({ lat: q.lat + sd * w, y })); return sd > 0 ? k : k.reverse(); }, (k) => ((sd > 0 ? k : 1 - k) ? face : mark)); m.tube(line(q.s0, q.s1, q.h - 0.012, 2, q.lat + sd * w), 0.02, { ...steel, tint: 0xe2e5e6, p: 255, q: 45 }, 5); }
      for (const s of [q.s0, q.s1]) { const A = pt(r, s, q.lat - w), B = pt(r, s, q.lat + w), up = (v: V, h: number): V => [v[0], v[1] + h, v[2]], f = (a: V, b: V) => { m.quad(up(a, -0.2), up(b, -0.2), up(b, q.h * 0.35), up(a, q.h * 0.35), face); m.quad(up(a, q.h * 0.35), up(b, q.h * 0.35), up(b, q.h), up(a, q.h), mark); }; s === q.s0 ? f(A, B) : f(B, A); }
    }
  }
}

/** Arrows painted on the road ahead of every side way, bending the way it goes. */
export function arrows(c: Course, sides: readonly { side: number }[], pick: Pick, o: Marks = {}) {
  const r = c.main, skin = paint(o);
  c.forks.forEach((f, i) => { const e = sides[i].side; for (const back of [58, 34, 14]) {
    const s0 = f.from - back, P = (l: number, s: number) => pt(r, s0 + s, e * (Math.min(2.1, r.near(s0).half * 0.55) + l), 0.016), q = (...k: [number, number][]) => { const v = k.map(([l, s]) => P(l, s)) as [V, V, V, V], m = pick(v[0][0], v[0][2], s0); e > 0 ? m.quad(v[0], v[1], v[2], v[3], skin) : m.quad(v[1], v[0], v[3], v[2], skin); };
    q([-0.14, 0], [0.14, 0], [0.14, 3.1], [-0.14, 3.3]); q([-0.14, 3.3], [0.14, 3.1], [0.78, 3.95], [0.52, 4.25]); q([0.2, 4.7], [1.1, 3.5], [1.45, 5.1], [1.45, 5.1]);
  } });
}

/** Ramps, the two arrows on the ground before each of them, and the striped edges of gaps. */
export function ramps(c: Course, pick: Pick, o: Marks = {}) {
  const mark = paint(o), thick: Skin = { ...mark, p: Math.max(0, (mark.p ?? 0) - 40) };
  for (const q of c.ramps) {
    const r = c.routes[q.route], a = pt(r, q.s, q.lat), m = pick(a[0], a[2], q.route ? undefined : q.s), n = 8, wood = q.kind === "wood", deck: Skin = wood ? { kind: "wood", tint: 0xb08a5c, p: 22 } : { kind: "plate", tint: 0x807a70, p: 130, q: 130 }, side: Skin = wood ? { kind: "wood", tint: 0x6f5438, p: 30 } : { kind: "plate", tint: 0x5b4c42, p: 230, q: 150 }, h = (u: number) => u ** 1.35 * q.h + 0.015, X = 0.13, P = (u: number, l: number, up = 0) => pt(r, q.s + u * q.len, q.lat + l, h(u) + up), H = q.half, e = q.s + q.len;
    for (let i = 0; i < n; i++) {
      const u0 = i / n, u1 = (i + 1) / n, A = P(u0, -H), B = P(u0, H), C = P(u1, H), D = P(u1, -H), low = (v: V, k: number): V => [v[0], v[1] - h(k) - 0.1, v[2]], sag = (v: V): V => [v[0], v[1] - 0.09, v[2]]; m.quad(D, A, B, C, deck, [u1 * q.len, 0, u0 * q.len, H * 2]);
      for (const [p0, p1, k0, k1] of [[D, A, u1, u0], [B, C, u0, u1]] as const) { m.quad(low(p0, k0), low(p1, k1), p1, p0, side); m.quad(sag(p0), sag(p1), p1, p0, thick); }
      // Painted edges, and the lip.
      m.quad(P(u0, -H, 0.006), P(u0, X - H, 0.006), P(u1, X - H, 0.006), P(u1, -H, 0.006), mark); m.quad(P(u0, H - X, 0.006), P(u0, H, 0.006), P(u1, H, 0.006), P(u1, H - X, 0.006), mark);
    }
    const lip = 1 - 0.34 / q.len; m.quad(P(lip, X - H, 0.007), P(lip, H - X, 0.007), P(1, H - X, 0.007), P(1, X - H, 0.007), mark);
    const L = pt(r, e, q.lat - H, -0.1), R = pt(r, e, q.lat + H, -0.1), up = (v: V, k: number): V => [v[0], v[1] + k, v[2]]; m.quad(R, L, up(L, q.h + 0.11), up(R, q.h + 0.11), { ...side, tint: wood ? 0x5b4430 : 0x51443c }); const out = r.near(e), f = (v: V): V => [v[0] + out.fx * 0.012, v[1], v[2] + out.fz * 0.012]; m.quad(f(up(R, q.h - 0.08)), f(up(L, q.h - 0.08)), f(up(L, q.h + 0.1)), f(up(R, q.h + 0.1)), thick); m.tube([pt(r, e, q.lat - H, q.h + 0.01), pt(r, e, q.lat + H, q.h + 0.01)], 0.03, { ...steel, q: 45 }, 6, true);
    // Painted arrows point up the ramp.
    for (const k of [0.24, 0.5]) { const u = k * q.len, G = (du: number, l: number) => pt(r, q.s + u + du, q.lat + l, h((u + du) / q.len) + 0.012); m.quad(G(0, -0.8), G(0.3, -0.8), G(0.85, 0), G(0.55, 0), mark); m.quad(G(0.55, 0), G(0.85, 0), G(0.3, 0.8), G(0, 0.8), mark); }
    // Two more on the ground before it, beside the water where there is a stream down the middle.
    for (const back of [17.5, 11.5]) for (const lat of r.role.bowl && Math.abs(q.lat) < 1 ? [q.lat - 1.2, q.lat + 1.2] : [q.lat]) { const s = q.s - back, clear = s > 1 && !c.gaps.some((g) => g.route === q.route && s < g.to + 0.5 && s + 3.4 > g.from - 0.5) && !c.ramps.some((k) => k !== q && k.route === q.route && Math.abs(k.lat - lat) < k.half + 0.6 && s < k.s + k.len && s + 3.4 > k.s) && !c.blocks.some((b) => b.route === q.route && !b.soft && Math.abs(b.lat - lat) < b.lw + 0.5 && s < b.s + b.ls && s + 3.4 > b.s - b.ls); if (clear) { const v = pt(r, s, lat); arrow(pick(v[0], v[2], q.route ? undefined : s), r, s, lat, 3.4, mark); } }
  }
  gapLips(c, pick, o);
}
/** A band of slanted stripes where the ground ends, and a plain one where it goes on. */
export function gapLips(c: Course, pick: Pick, o: Marks = {}) {
  const mark = paint(o), dark = paint(o, o.dark ?? 0x1b1c1e); for (const g of c.gaps) {
    const r = c.routes[g.route], p = r.near(g.from), v = pt(r, g.from, 0), m = pick(v[0], v[2], g.route ? undefined : g.from), wide = (q: Sample, e: number) => q.half + (g.route ? 0 : Math.min(8, e < 0 ? q.walkL : q.walkR)), P = (s: number, l: number, up: number) => { const w = r.near(Math.round(s - 0.01)), k = clamp(l, -wide(w, -1), wide(w, 1)); return pt(r, s, k, profile(r, s, k) + up); }, L = -wide(p, -1), R = wide(p, 1);
    for (let l = L; l < R - 0.05; l += 0.9) { const e = Math.min(R, l + 0.9), s0 = g.from - 0.75, s1 = g.from - 0.01; m.quad(P(s0, l, 0.02), P(s0, e, 0.02), P(s1, e, 0.02), P(s1, l, 0.02), dark); m.quad(P(s0, l, 0.026), P(s0, Math.min(R, l + 0.45), 0.026), P(s1, Math.min(R, l + 0.9), 0.026), P(s1, l + 0.45, 0.026), mark); m.quad(P(g.to + 0.03, l, 0.02), P(g.to + 0.03, e, 0.02), P(g.to + 0.4, e, 0.02), P(g.to + 0.4, l, 0.02), mark); }
  }
}

/** A route in pieces of 40 m, each with the mesher that covers it. */
const parts = (r: Route, pick: Pick, f: (m: Mesher, a: number, b: number) => void) => { for (let a = 0; a < r.length; a += 40) { const p = r.near(a + 20); f(pick(p.x, p.z), a, Math.min(r.length, a + 40)); } };
/** Is a point in the surface of the main road, where a side way's own ground has to stop. */
export const onRoad = (land: Land) => (x: number, y: number, z: number) => { const q = land.onMain(x, z); return !!q && Math.abs(q.y - y) < 0.7; };

const BRICK: Skin = { layer: "darkBrick", tint: 0xc9c0b4, kind: "wall" };
/** Flights of steps with landings between them, a smooth strip for wheels down the middle and a low wall that comes down in steps on both sides; gives back the middle of the top of every piece of wall. The ground stays an even slope for the sim; steps are never more than a few centimetres off it. */
export function steps(land: Land, pick: Pick, stairs: Route, o: { wall?: Skin; tread?: Skin; landing?: Skin; /** Metres of steps and of flat between them. */ flight?: number; flat?: number; /** Or the exact flights, from and to in metres, for stairs whose ride has flights of its own: deep sloping treads, a strip as wide as the smooth patch, walls clear of the lane, and nothing over the holes. */ exact?: { flights: [number, number][]; holes: [number, number][]; strip: number }; marks?: Marks } = {}): V[] {
  const tops: V[] = [], hidden = onRoad(land), flight = o.flight ?? 9, flat = o.flat ?? 5, tread = o.tread ?? { layer: "concrete", tint: 0xb3a997 }, landing = o.landing ?? { layer: "cobble" }, brick = o.wall ?? BRICK, nose: Skin = { layer: "concrete", tint: 0xe9e1d0 }, dark: Skin = { layer: "concrete", tint: o.exact ? 0xa1978a : 0x5f594e }, riser: Skin = { layer: "concrete", tint: 0x978f80 }, strip_: Skin = { layer: "concrete", tint: 0xcfc8ba }, G = 0.62, K = o.exact?.strip ?? 0.7;
  const H = (s: number) => stairs.height(s), at = (s: number, l: number, h: number): V => { const v = { x: 0, y: 0, z: 0 }; stairs.point(s, l, v); return [v.x, h, v.z]; }, half = (s: number) => stairs.near(s).half, on = (s: number, l: number) => { const q = at(s, l, H(s)); return hidden(q[0], q[1], q[2]); }, X = o.exact, stepped = (s: number) => (X ? X.flights.some(([a, b]) => s > a && s < b) : s % (flight + flat) < flight), out = X ? 0.2 : 0;
  // How far out a side reaches before it runs into the main road's pavement.
  const seen = new Map<number, number>(), edge = (s: number, d: number) => { const key = Math.round(s * 100) * d, k = seen.get(key); if (k !== undefined) return k; let l = K; const h = half(s) + out; if (!on(s, d * h) && !on(s, d * K)) l = h; else while (l < h && !on(s, d * (l + 0.1))) l += 0.1; l = Math.min(l, h); seen.set(key, l); return l; };
  /** Where one piece ends and the next begins: every step, or for exact flights also every end of a flight and of a hole. */
  const marks = X ? [0, stairs.length, ...X.flights.flat(), ...X.holes.flat()].sort((p, q) => p - q) : [], all: [number, number][] = []; if (X) for (let i = 0; i + 1 < marks.length; i++) { const a = marks[i], b = marks[i + 1], c = (a + b) / 2, n = Math.max(1, Math.round((b - a) / (stepped(c) ? 1.2 : 1.6))); if (b - a > 0.01 && !X.holes.some(([p, q]) => c > p && c < q)) for (let k = 0; k < n; k++) all.push([mix(a, b, k / n), mix(a, b, (k + 1) / n)]); }
  const cuts = (a: number, b: number): [number, number][] => { if (X) return all.filter(([s]) => s >= a && s < b); const l: [number, number][] = []; for (let s = Math.ceil(a / G - 1e-6) * G; s < b - 1e-6; s += G) l.push([s, Math.min(stairs.length, s + G)]); return l; };
  parts(stairs, pick, (m, a, b) => {
    // One piece is one step, or as much of a landing.
    for (const [s, e] of cuts(a, b)) {
      const c = (s + e) / 2, low = H(e), up = stepped(c) && H(s) - low > 0.02;
      if (!on(c, 0)) { const h0 = H(s) + 0.012, h1 = low + 0.012; m.quad(at(s, -K, h0), at(s, K, h0), at(e, K, h1), at(e, -K, h1), strip_); }
      for (const d of [-1, 1]) {
        const E0 = edge(s + 0.001, d), E1 = edge(e, d); if (E0 + E1 < 2 * K + 0.02) continue; const w0 = d * E0, w1 = d * E1, k = d * K, q = (A: V, B: V, C: V, D: V, z: Skin) => (d > 0 ? m.quad(A, B, C, D, z) : m.quad(B, A, D, C, z));
        if (E1 < half(e) + out - 0.01) q(at(e, w1, low - 0.6), at(s, w0, low - 0.6), at(s, w0, up ? low : H(s)), at(e, w1, low), riser);
        if (!up) { q(at(s, k, H(s)), at(s, w0, H(s)), at(e, w1, low), at(e, k, low), landing); continue; }
        // Deep treads slope with the hill, so that wheels are never far from the stone.
        if (X) { const y = H(s) - Math.min(0.13, (H(s) - low) * 0.5), w = (t: number) => mix(w0, w1, t), f = (t: number, l: number, h = mix(y, low, t)) => at(mix(s, e, t), l, h); q(f(0, k), f(0, w0), f(0.07, w(0.07)), f(0.07, k), dark); q(f(0.07, k), f(0.07, w(0.07)), f(0.8, w(0.8)), f(0.8, k), tread); q(f(0.8, k), f(0.8, w(0.8)), f(1, w1), f(1, k), nose); q(f(0, w0), f(0, k), f(0, k, H(s)), f(0, w0, H(s)), riser); const A = at(s, k, y - 0.03), B = at(e, k, low - 0.03), C = at(e, k, low + 0.012), D = at(s, k, H(s) + 0.012); d > 0 ? m.quad(A, B, C, D, strip_) : m.quad(B, A, D, C, strip_); continue; }
        // The tread lies at the height of its lower edge, dark where it meets the step above and pale at its lip.
        const w = (t: number) => mix(w0, w1, t), f = (t: number, l: number, h = low) => at(mix(s, e, t), l, h); q(f(0, k), f(0, w0), f(0.13, w(0.13)), f(0.13, k), dark); q(f(0.13, k), f(0.13, w(0.13)), f(0.82, w(0.82)), f(0.82, k), tread); q(f(0.82, k), f(0.82, w(0.82)), f(1, w1), f(1, k), nose);
        q(f(0, w0), f(0, k), f(0, k, H(s)), f(0, w0, H(s)), riser); const A = at(s, k, low - 0.02), B = at(e, k, low - 0.02), C = at(e, k, low + 0.012), D = at(s, k, H(s) + 0.012); d > 0 ? m.quad(A, B, C, D, riser) : m.quad(B, A, D, C, riser);
      }
    }
  });
  // Walls in level stretches, so that they come down like the steps do, with a pier where each flight begins.
  const long = (s: number) => (X && Math.abs(stairs.near(s + 1.5).curve) > 0.006 ? 1.75 : 3.5);
  for (const d of [-1, 1]) for (let s = 0, e = 0; s < stairs.length - 1; s = e) {
    e = Math.min(stairs.length, s + long(s)); if (X?.holes.some(([a, b]) => e > a && s < b)) continue; const l = (q: number) => d * (half(q) + 0.17 + out); if (on(s, l(s) + d * 0.2) || on(e, l(e) + d * 0.2)) continue; const A = at(s, l(s), H(s)), B = at(e, l(e), H(e)), m = pick(A[0], A[2]), top = Math.max(H(s), H(e)) + 0.72; tops.push(at((s + e) / 2, (l(s) + l(e)) / 2, top));
    d < 0 ? wall(m, A, B, top - A[1], top - B[1], brick, { thick: 0.34, down: 1.4, ends: true }) : wall(m, B, A, top - B[1], top - A[1], brick, { thick: 0.34, down: 1.4, ends: true });
    if (X ? X.flights.some(([a, b]) => Math.min(Math.abs(s - a), Math.abs(s - b)) < long(s) / 2) : Math.round(s / 3.5) % 4 === 0) { const hd = stairs.near(s).heading; m.block(A[0], A[1] - 1.4, A[2], 0.56, 2.45, 0.56, hd, brick, stone); m.block(A[0], A[1] + 1.05, A[2], 0.66, 0.11, 0.66, hd, stone); }
  }
  for (const s of X ? X.flights.map(([, b]) => b + 1).filter((s) => !X.holes.some(([a]) => a > s && a < s + 4)) : Array.from({ length: Math.max(0, Math.ceil((stairs.length - 13 - flight) / (flight + flat))) }, (_, i) => flight + 1 + i * (flight + flat))) { const v = pt(stairs, s, 0); if (!on(s, 0) && !on(s + 3, 0)) arrow(pick(v[0], v[2]), stairs, s, 0, 2.6, paint(o.marks), 0.46); }
  return tops;
}

/** What gives a walled channel places to remember. Everything by metres along it and side (-1 left, 1 right); all optional. */
export interface Banks {
  /** The big wall picture along the wall, and which part of it. */
  murals?: { from: number; to: number; side: number; part?: [number, number] }[];
  /** Pipes in the wall that pour water, ladders, washing lines from bank to bank, pipes crossing overhead, boards laid over the stream, ivy hanging from the top. */
  falls?: [number, number][]; ladders?: [number, number][]; lines?: number[]; pipes?: number[]; planks?: number[]; ivy?: [number, number][];
  /** Metres between the lamps on the walls, 0 for none, and between the joints in the concrete. */
  lamps?: number; joints?: number;
}
/** A walled channel with curved sides and a stream down the middle, quays along the top, and a bridge where the main road passes over it. The route needs a `bowl`. */
export function channel(land: Land, pick: Pick, canal: Route, fork: { from: number; to: number }, o: Banks = {}) {
  const { main } = land.course, hidden = onRoad(land), n = canal.length, { from, to } = fork, bank = (s: number) => mix(main.height(from), main.height(to), clamp(s / n, 0, 1)), half = (s: number) => canal.near(s).half, low = (s: number) => profile(canal, s, half(s));
  /** How far under the street the canal is here, from 0 to 1. */
  const roofed = Array.from({ length: Math.ceil(n) + 1 }, (_, s) => { const q = pt(canal, s + 1, 0), on = land.onMain(q[0], q[2]); return !!on && on.y - q[1] > 2; }), covered = (s: number) => { let k = 0; for (let d = -10; d <= 10; d += 2) if (roofed[clamp(Math.round(s + d), 0, roofed.length - 1)]) k++; return k / 11; };
  // Wall lamps stand on both sides in turn and light the wall around them.
  const gap = o.lamps ?? 0, lamps: [number, number][] = []; if (gap) for (let s = 30, i = 0; s < n - 40; s += gap, i++) if (covered(s) < 0.2) lamps.push([s, i % 2 ? 1 : -1]); const shine = (s: number, e: number) => lamps.reduce((k, [q, d]) => k + (d === e ? 0.62 : 0.12) * Math.exp(-(((s - q) / 2.3) ** 2)), 0), glow = (skin: Skin, s: number, f: (s: number) => number): Skin => ({ ...skin, light: Math.min(1, f(s)), fade: Math.min(1, f(Math.min(n, s + 2))) });
  const top = (s: number, e: number) => { const q = pt(canal, s, e * (half(s) + 0.3)), on = land.onMain(q[0], q[2]); return Math.max(low(s), Math.min(bank(s) + 0.05, on ? on.y - 0.55 : 1e4) - canal.height(s)); }, near = (s: number, e: number) => { const q = pt(canal, s, e * (half(s) + 0.6)); return !!land.onMain(q[0], q[2]); };
  parts(canal, pick, (m, a, b) => {
    const lats = [-1, -0.9, -0.8, -0.68, -0.55, -0.25, -0.08, 0.08, 0.25, 0.55, 0.68, 0.8, 0.9, 1]; strip(m, canal, a, b, 2, (_, s) => lats.map((t) => ({ lat: t * half(s), y: profile(canal, s, t * half(s)) })), (k, s) => (k > 3 && k < 9 ? null : glow({ layer: "concrete", tint: 0xbdb6a8 }, s, (q) => 0.26 * covered(q) + (k < 2 || k > 10 ? 0.5 : 0.2) * shine(q, k < 6 ? -1 : 1))), "ground", hidden);
    // The bed, with the stream winding down its middle.
    strip(m, canal, a, b, 2, (_, s) => lats.slice(4, 10).map((t) => ({ lat: t * half(s), y: profile(canal, s, t * half(s)) })), (_, s) => glow({ kind: "water", p: 2, q: Math.round(half(s) * 9), tint: 0xb1aa9b }, s, (q) => 0.26 * covered(q)), "road", hidden);
    for (const e of [-1, 1]) {
      const T = (s: number) => top(s, e), N = (s: number) => near(s, e), turn = <X,>(k: X[]) => (e > 0 ? k : k.reverse());
      strip(m, canal, a, b, 2, (_, s) => turn([{ lat: e * half(s), y: low(s) }, { lat: e * half(s), y: T(s) }]), (_, s) => (N(s) && T(s) < 0.6 ? null : glow({ layer: "darkBrick", tint: 0xb9b2a6, kind: "wall" }, s, (q) => 0.34 * covered(q) + shine(q, e))), "ground");
      // A coping along the top and a stone ledge where brick meets concrete, both without a break, and piers that break up the brick.
      const clear = (s: number) => !N(s) && !N(s + 2) && s > 6 && s < n - 8 && T(s) - low(s) > 0.9;
      const lip = (out: number, high: number, y: (s: number) => number, on: (s: number) => boolean) => strip(m, canal, a, b, 2, (_, s) => { const l = e * half(s), h = y(s); return turn([{ lat: l, y: h }, { lat: l - e * out, y: h }, { lat: l - e * out, y: h + high }, { lat: l, y: h + high }]); }, (_, s) => (on(s) ? stone : null), "ground");
      lip(0.12, 0.24, (s) => T(s) - 0.22, clear); lip(0.09, 0.16, (s) => low(s) - 0.05, (s) => low(s) > 0.5 && T(s) - low(s) > 0.6 && s > 6 && s < n - 8 && !hidden(...pt(canal, s + 1, e * half(s), low(s))));
      const painted = (s: number) => o.murals?.some((q) => q.side === e && s > q.from - 0.6 && s < q.to + 0.6); for (let s = a + 4; s < b; s += 8) { if (!clear(s) || !clear(s - 2) || painted(s)) continue; const l = e * (half(s) + 0.1), v = pt(canal, s, l), lo = low(s); m.block(v[0], v[1] + lo - 0.05, v[2], 0.4, T(s) - lo - 0.15, 0.62, canal.near(s).heading, { layer: "darkBrick", tint: 0x9a9086, kind: "wall" }); }
      // Quay, with a rail.
      for (let s = a; s < b; s++) if (!N(s)) for (let l = half(s); l < half(s) + 5.2; l += 0.8) { const q = pt(canal, s, e * l); land.plan.keep(q[0], q[2]); }
      strip(m, canal, a, b, 2, (_, s) => turn([{ lat: e * (half(s) - 0.12), y: T(s) + 0.02 }, { lat: e * (half(s) + 0.4), y: T(s) + 0.02 }, { lat: e * (half(s) + 5.2), y: T(s) }]), (k, s) => (N(s) ? null : (e > 0 ? k : 1 - k) ? { layer: "cobble" } : stone), "ground", (x, y, z) => { const q = land.onMain(x, z); return !!q && y < q.y + 0.4; });
      for (let s = a; s < b; s += 2) { if (N(s) || N(s + 2) || s < 8 || s > n - 10) continue; const h = T(s) + 0.95, h1 = T(s + 2) + 0.95, l = e * (half(s) + 0.15), l1 = e * (half(s + 2) + 0.15); m.tube([pt(canal, s, l, h - 1), pt(canal, s, l, h)], 0.028, iron, 5); m.tube([pt(canal, s, l, h), pt(canal, s + 2, l1, h1)], 0.032, iron, 5); m.tube([pt(canal, s, l, h - 0.45), pt(canal, s + 2, l1, h1 - 0.45)], 0.018, iron, 4); }
    }
  });
  banks(pick, canal, o, lamps, low, top, hidden);
  // The street crosses the canal on a bridge.
  let under: number[] = []; for (let s = from; s < to; s++) { const p = main.samples[s], q = canal.locate(p.x, p.z); if (Math.abs(q.lat) < canal.near(q.s).half + 1 && canal.height(q.s) < p.y - 2.2) under.push(s); }
  if (under.length) { const a = under[0] - 3, b = under[under.length - 1] + 1, thick = (s: number) => { const v = pt(main, s, 0), q = canal.locate(v[0], v[2]); return clamp(v[1] - canal.height(q.s) - 2.35, 0.3, 0.85); }, p = main.near((a + b) / 2), m = pick(p.x, p.z, (a + b) / 2); for (const e of [-1, 1]) { const edge = (q: Sample) => e * (q.half + q.walkL + 0.05);
    // Low down, where riders come out close under it, the parapet is an iron rail, so that the view stays open.
    const thin = (s: number) => thick(s) < 0.8; for (let s = a; s < b; s += 2) if (thin(s)) { const z = Math.min(b, s + 2), l = edge(main.near(s)) + e * 0.17, l1 = edge(main.near(z)) + e * 0.17; for (const [q, w] of z >= b ? [[s, l], [z, l1]] : [[s, l]]) m.tube([pt(main, q, w, 0), pt(main, q, w, 1.02)], 0.032, iron, 5); for (const h of [1, 0.55]) m.tube([pt(main, s, l, h), pt(main, z, l1, h)], h > 0.9 ? 0.034 : 0.02, iron, 5); }
    strip(m, main, a, b, 2, (q) => { const k = [{ lat: edge(q) - e * 0.05, y: 0.05 }, { lat: edge(q) + e * 0.34, y: 0.05 }]; return e > 0 ? k : k.reverse(); }, (_, s) => (thin(s) ? stone : null));
    strip(m, main, a, b, 2, (q, s) => { const k = [{ lat: edge(q) + e * 0.34, y: 1.05 }, { lat: edge(q) + e * 0.34, y: 0.05 }, { lat: edge(q) + e * 0.34, y: -thick(s) }]; return e > 0 ? k : k.reverse(); }, (k, s) => (thin(s) && !(e > 0 ? k : 1 - k) ? null : { layer: "darkBrick", tint: 0xd0c8ba, kind: "wall" })); strip(m, main, a, b, 2, (q) => { const k = [{ lat: edge(q), y: 0.05 }, { lat: edge(q), y: 1.05 }, { lat: edge(q) + e * 0.34, y: 1.05 }]; return e > 0 ? k : k.reverse(); }, (k, s) => (thin(s) ? null : (e > 0 ? k : 1 - k) ? stone : { layer: "darkBrick", tint: 0xd0c8ba, kind: "wall" })); } strip(m, main, a, b, 2, (q, s) => [{ lat: q.half + q.walkR + 0.4, y: -thick(s) }, { lat: -(q.half + q.walkL + 0.4), y: -thick(s) }], () => ({ ...stone, light: 0.24 }));
    // The deck and its parapets have ends too.
    for (const [s, d] of [[a, -1], [b, 1]] as const) { const q = main.near(s), W = q.half + q.walkL + 0.39, y = main.height(s), P = (l: number) => pt(main, s, l, 0), F = (l: number, r: number) => (d < 0 ? new Face(P(l), P(r)) : new Face(P(r), P(l))), base = F(-W, W); base.rect(m, 0, y - thick(s), base.len, y + 0.04, 0, stone); if (thick(s) >= 0.8) for (const e of [-1, 1]) { const f = e < 0 ? F(-W, -W + 0.34) : F(W - 0.34, W); f.rect(m, 0, y, f.len, y + 1.05, 0, { layer: "darkBrick", tint: 0xd0c8ba, kind: "wall" }); } }
    // Shallow ribs under the deck, as there is little headroom, with a lamp between every other pair.
    for (let s = a + 1.5, i = 0; s < b - 1; s += 3.2, i++) { if (thick(s) < 0.85) continue; const w = main.near(s).half + main.near(s).walkL + 0.3, A = pt(main, s, -w, -0.98), B = pt(main, s, w, -0.98), f = main.near(s); m.box(A, sub(B, A), [0, 0.16, 0], [f.fx * 0.42, 0, f.fz * 0.42], { ...stone, tint: 0xb3a998, light: 0.2 }, true); if (i % 2) for (const l of [-3.2, 3.2]) { m.tube([pt(main, s + 1.5, l - 0.6, -0.91), pt(main, s + 1.5, l + 0.6, -0.91)], 0.055, { kind: "lamp", tint: 0xffc27a, p: 90 }, 6, true); } } }
}

/** Everything on the walls and across the top of a channel. */
function banks(pick: Pick, r: Route, o: Banks, lamps: [number, number][], low: (s: number) => number, top: (s: number, e: number) => number, hidden: (x: number, y: number, z: number) => boolean) {
  // The ground as it is drawn: straight between the same places across.
  const across = [0, 0.25, 0.55, 0.68, 0.8, 0.9, 1], bed = (s: number, l: number) => { const H = r.near(s).half, t = clamp(Math.abs(l) / H, 0, 1), k = Math.max(1, across.findIndex((x) => x >= t)), a = across[k - 1], b = across[k]; return mix(profile(r, s, a * H), profile(r, s, b * H), (t - a) / (b - a)); };
  const rand = rng(57), half = (s: number) => r.near(s).half, P = (s: number, e: number, h: number, out = 0): V => pt(r, s, e * (half(s) - out), h), M = (s: number) => { const v = pt(r, s, 0); return pick(v[0], v[2]); }, dark: Skin = { kind: "metal", p: 140, q: 150, tint: 0x4d3a2e, layer: "concrete" }, grey: Skin = { ...iron, tint: 0x3a4042 };
  for (const q of o.murals ?? []) { const [u0, u1] = q.part ?? [0, 1], n = Math.round(q.to - q.from), h = (s: number) => [low(s) + 0.16, top(s, q.side) - 0.26]; for (let i = 0; i < n; i++) { const a = mix(q.from, q.to, i / n), b = mix(q.from, q.to, (i + 1) / n), [ya, za] = h(a), [yb, zb] = h(b), L = (t: number) => mix(u0, u1, q.side < 0 ? t : 1 - t), [, v0, , v1] = muralAt(); q.side < 0 ? M(a).quad(P(a, -1, ya, 0.02), P(b, -1, yb, 0.02), P(b, -1, zb, 0.02), P(a, -1, za, 0.02), { kind: "mural", layer: "plaster", tint: 0xb9b2a6, p: 40, q: 1 }, [L(i / n), v0, L((i + 1) / n), v1]) : M(a).quad(P(b, 1, yb, 0.02), P(a, 1, ya, 0.02), P(a, 1, za, 0.02), P(b, 1, zb, 0.02), { kind: "mural", layer: "plaster", tint: 0xb9b2a6, p: 90, q: 1 }, [L((i + 1) / n), v0, L(i / n), v1]); } }
  // A pipe through the wall; its water falls in a bent sheet and runs down the concrete to the stream.
  for (const [s, e] of o.falls ?? []) {
    const m = M(s), y = low(s) + 1.05, R = 0.3; m.tube([P(s, e, y, -0.2), P(s, e, y, 0.42)], R, dark, 12); m.tube([P(s, e, y, 0.36), P(s, e, y, 0.43)], R + 0.05, dark, 12); m.tube([P(s, e, y, 0.05), P(s, e, y, 0.02)], R + 0.14, stone, 12, true); m.tube([P(s, e, y, 0.4), P(s, e, y, 0.405)], R - 0.02, { kind: "plain", layer: "asphaltFine", tint: 0x111111, dry: true }, 10, true);
    const w = 0.24, N = 7, fall = Array.from({ length: N + 1 }, (_, i) => { const t = i / N; return { out: 0.42 + t * 0.62, y: mix(y - 0.16, bed(s, half(s) - 1.04), t * t) }; }), water: Skin = { kind: "water", p: 1 }; for (let i = 0; i < N; i++) { const a = fall[i], b = fall[i + 1], k = w * (1 + i * 0.05), q = w * (1.05 + i * 0.05), v = [P(s - k * e, e, a.y, a.out), P(s + k * e, e, a.y, a.out), P(s + q * e, e, b.y, b.out), P(s - q * e, e, b.y, b.out)] as const; const uv = (x: number): [number, number, number, number] => [x, -(i + 1) * 0.24, 0.48 - x, -i * 0.24]; e > 0 ? m.quad(v[2], v[3], v[0], v[1], water, uv(0)) : m.quad(v[3], v[2], v[1], v[0], water, uv(0)); e > 0 ? m.quad(v[3], v[2], v[1], v[0], water, uv(0.48)) : m.quad(v[2], v[3], v[0], v[1], water, uv(0.48)); }
    // Down the slope, in a widening film.
    const l0 = half(s) - 1.02, l1 = half(s) * 0.2; for (let i = 0; i < 8; i++) { const a = mix(l0, l1, i / 8), b = mix(l0, l1, (i + 1) / 8), k = 0.3 + i * 0.07, q = k + 0.07, f = (d: number, l: number) => pt(r, s + d + (l0 - l) * 0.25, e * l, bed(s, l) + 0.02); const v = [f(-k, a), f(k, a), f(q, b), f(-q, b)] as const, skin: Skin = { kind: "water", p: 2, q: Math.round(k * 46), tint: 0xb1aa9b }; e > 0 ? m.quad(v[0], v[1], v[2], v[3], skin, [-k, a, k, b]) : m.quad(v[1], v[0], v[3], v[2], skin, [-k, a, k, b]); }
  }
  for (const [s, e] of o.ladders ?? []) { const m = M(s), y0 = low(s) - 0.25, y1 = top(s, e) + 0.95; for (const d of [-0.24, 0.24]) m.tube([P(s + d, e, y0, 0.16), P(s + d, e, y1, 0.16), P(s + d, e, y1 + 0.12, 0), P(s + d, e, y1 - 0.1, -0.3)], 0.026, grey, 6); for (let y = y0 + 0.15; y < y1 - 0.7; y += 0.3) m.tube([P(s - 0.24, e, y, 0.16), P(s + 0.24, e, y, 0.16)], 0.016, grey, 4); }
  for (const [s, e] of lamps) { const m = M(s), y = top(s, e) - 0.62; m.tube([P(s, e, y + 0.2, 0), P(s, e, y + 0.24, 0.3), P(s, e, y + 0.12, 0.36)], 0.022, grey, 5); m.tube([P(s, e, y + 0.13, 0.36), P(s, e, y + 0.07, 0.36)], 0.17, grey, 9, true); m.tube([P(s, e, y + 0.07, 0.36), P(s, e, y - 0.08, 0.36)], 0.075, { kind: "lamp", tint: 0xffc07a, p: 120 }, 7, true); }
  for (const s of o.lines ?? []) { const a = pt(r, s, -half(s) - 0.35, top(s, -1)), b = pt(r, s + 0.8, half(s + 0.8) + 0.35, top(s + 0.8, 1)); line(M(s), a, b, 2.75, rand); }
  // A fat pipe on a light frame, from bank to bank.
  for (const s of o.pipes ?? []) { const m = M(s), h = 1.25, w = half(s) + 0.9, Q = (l: number, y: number) => pt(r, s, l, y + Math.max(top(s, -1), top(s, 1))); m.tube([Q(-w, 0), Q(-w, h - 0.3), Q(0.3 - w, h), Q(w - 0.3, h), Q(w, h - 0.3), Q(w, 0)], 0.24, { ...dark, tint: 0x6e7f7c, q: 120 }, 10); for (const l of [-w + 1.2, 0, w - 1.2]) m.tube([Q(l - 0.09, h), Q(l + 0.09, h)], 0.3, { ...dark, tint: 0x596866 }, 10, true); for (const d of [h - 0.75]) m.tube([Q(-w, d), Q(w, d)], 0.045, grey, 6); for (let l = -w, i = 0; l < w - 0.5; l += 1.05, i++) m.tube([Q(l, i % 2 ? h - 0.2 : h - 0.75), Q(l + 1.05, i % 2 ? h - 0.75 : h - 0.2)], 0.03, grey, 4); m.tube([Q(-w, -0.1), Q(-w, h - 0.75)], 0.07, grey, 6); m.tube([Q(w, -0.1), Q(w, h - 0.75)], 0.07, grey, 6); }
  for (const s of o.planks ?? []) { const m = M(s), w = half(s) * 0.34; for (let i = 0; i < 7; i++) { const a = s + i * 0.31, k = (rand() - 0.5) * 0.3, y = 0.045 + rand() * 0.012, A = pt(r, a, -w + k, y), B = pt(r, a, w + k, y), f = r.near(a); m.box(A, sub(B, A), [0, -0.05, 0], [f.fx * 0.27, 0, f.fz * 0.27], { kind: "wood", tint: [0x7d6a54, 0x8a7558, 0x6b5b49][i % 3], p: 27 }, true); m.quad(A, B, [B[0] + f.fx * 0.27, B[1], B[2] + f.fz * 0.27], [A[0] + f.fx * 0.27, A[1], A[2] + f.fz * 0.27], { kind: "wood", tint: [0x7d6a54, 0x8a7558, 0x6b5b49][i % 3], p: 27 }, [0, 0, 0.27, w * 2]); } }
  for (const [s, e] of o.ivy ?? []) { const a = P(e < 0 ? s : s + 3.4, e, 0, 0.13), b = P(e < 0 ? s + 3.4 : s, e, 0, 0.13), f = new Face(a, b); ivy(M(s), f, 0, f.len, r.height(s) + top(s, e) - 1.7, r.height(s) + top(s, e) + 0.12, rand, true); }
  // Joints in the concrete, which count the metres.
  if (o.joints) for (let s = 12; s < r.length - 8; s += o.joints) { const H = half(s), m = M(s), t = [-1, -0.9, -0.8, -0.68, -0.55, -0.25, 0.25, 0.55, 0.68, 0.8, 0.9, 1], Q = (k: number, d: number) => pt(r, s + d, t[k] * H, profile(r, s, t[k] * H) + 0.012); for (let k = 0; k < 11; k++) { if (k === 5) continue; const v = Q(k, 0); if (hidden(...v)) continue; m.quad(v, Q(k + 1, 0), Q(k + 1, 0.04), Q(k, 0.04), { layer: "concrete", tint: 0x77726a }); } }
}

/** What stands on and over the roofs, by metres along them. Nothing of it is in anybody's way: it is flat on the ground, on the edge walls or more than three metres up. */
export interface Tops { /** A water tank on a frame that spans the roof. */ tanks?: number[]; /** Washing from edge to edge. */ lines?: number[]; /** Metres between skylights, aerials and chimneys, 0 for none. */ lights?: number; aerials?: number; stacks?: number }
/** One long low building per block with its flat roof as the way down, broken where the route has gaps. The first 24 metres are a slope up from the street. */
export function roofs(land: Land, pick: Pick, roof: Route, o: Tops = {}, marks: Marks = {}) {
  const { course } = land, { main } = course, hidden = onRoad(land), index = course.routes.indexOf(roof), r = rng(91), half = (s: number) => roof.near(s).half;
  const runs: [number, number][] = []; let start = 0; for (const g of [...course.gaps.filter((q) => q.route === index).sort((a, b) => a.from - b.from), { from: roof.length, to: roof.length }]) { if (g.from - start > 4) runs.push([start, g.from]); start = g.to; }
  runs.forEach(([a, b], ri) => {
    const s0 = ri ? a : 24, mid = roof.near((a + b) / 2), m = pick(mid.x, mid.z);
    strip(m, roof, a, b, 1, (_, s) => [-1, -0.5, 0, 0.5, 1].map((t) => ({ lat: t * half(s), y: 0 })), (_, s) => (s < 24 ? { kind: "plate", tint: 0x77726a, p: 115, q: 135 } : { layer: "asphaltFine", tint: 0xd8d2c6, q: 1 }), "ground", hidden);
    // The way up is a plate deck with painted edges.
    if (!ri) for (const e of [-1, 1]) strip(m, roof, 0, 24, 1, (_, s) => { const k = [{ lat: e * half(s), y: 0.008 }, { lat: e * (half(s) - 0.16), y: 0.008 }]; return e > 0 ? k.reverse() : k; }, () => paint(marks), "ground", hidden);
    if (!ri) for (const e of [-1, 1]) strip(m, roof, 0, 24, 1, (_, s) => { const q = pt(roof, s, e * half(s)), g = land.onMain(q[0], q[2]), k = [{ lat: e * (half(s) + 0.01), y: 0.01 }, { lat: e * (half(s) + 0.01), y: -Math.max(0.01, roof.height(s) - (g?.y ?? roof.height(s) - 3)) }]; return e > 0 ? k : k.reverse(); }, () => ({ kind: "plate", tint: 0x5b4c42, p: 200, q: 150 }));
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
    for (let s = s0 + 6; s < b - 5; s += 9 + r() * 6) { unit(m, roof, s, r()); }
    tops(m, roof, s0, b, o, r);
  });
}
function tops(m: Mesher, roof: Route, a: number, b: number, o: Tops, r: () => number) {
  const P = (s: number, l: number, up = 0) => pt(roof, s, l, up), rust: Skin = { kind: "metal", p: 110, q: 150, tint: 0x5b4334, layer: "concrete" }, inside = (s: number) => s > a + 2 && s < b - 2, h = (s: number) => roof.near(s).heading;
  for (const s of o.tanks ?? []) if (inside(s)) {
    // Legs on both edge walls, a truss between them and the tank to one side of the middle.
    const up = 4.7, W = 6.12; for (const d of [-1.3, 1.3]) { for (const e of [-1, 1]) m.tube([P(s + d, e * W, 0.4), P(s + d, e * W, up)], 0.09, rust, 6); for (const y of [up, up - 0.55]) m.tube([P(s + d, -W, y), P(s + d, W, y)], 0.055, rust, 5); for (let l = -W, i = 0; l < W - 0.1; l += W / 6, i++) m.tube([P(s + d, l, i % 2 ? up : up - 0.55), P(s + d, l + W / 6, i % 2 ? up - 0.55 : up)], 0.03, rust, 4); }
    for (const e of [-1, 1]) for (const [x, y] of [[0.5, up - 0.6], [up - 0.6, 0.5]]) m.tube([P(s - 1.3, e * W, x), P(s + 1.3, e * W, y)], 0.022, iron, 4); for (let l = 0.4; l < 5; l += 0.55) { const q = P(s, l, up + 0.05); m.block(q[0], q[1], q[2], 0.14, 0.1, 3, h(s), { kind: "wood", tint: 0x5b4a3c, p: 14 }); } barrel(m, P(s, 2.6, up + 0.15), 1.85, 2.5); m.tube([P(s, 4.2, up + 0.3), P(s, 5.9, up + 0.2), P(s, W, up - 0.4), P(s, W, 0.4)], 0.07, rust, 6);
    for (const l of [-2.5, 5.2]) { m.tube([P(s - 1.3, l, up - 0.6), P(s - 1.3, l, up - 0.78)], 0.09, { kind: "lamp", tint: 0xffc07a, p: 90 }, 7, true); }
  }
  for (const s of o.lines ?? []) if (inside(s)) line(m, P(s, -6.25, 0.4), P(s + 0.6, 6.2, 0.4), 3.7, r);
  // Skylights lie flush, with somebody at home below.
  if (o.lights) for (let s = a + 9; s < b - 6; s += o.lights * (0.8 + r() * 0.4)) { const l = r() < 0.5 ? 4.3 : -4.3, lit = r() < 0.7, Q = (u: number, v: number, up: number) => P(s + u, l + v, up); m.quad(Q(-1.3, -0.95, 0.012), Q(-1.3, 0.95, 0.012), Q(1.3, 0.95, 0.012), Q(1.3, -0.95, 0.012), { kind: "metal", p: 150, q: 120, tint: 0x3a4a48, layer: "concrete" }); for (let i = 0; i < 3; i++) for (let k = 0; k < 2; k++) { const u = -1.2 + i * 0.82, v = -0.86 + k * 0.89; m.quad(Q(u, v, 0.018), Q(u, v + 0.83, 0.018), Q(u + 0.76, v + 0.83, 0.018), Q(u + 0.76, v, 0.018), lit && r() < 0.85 ? { kind: "lamp", tint: [0x5e3d20, 0x74502c, 0x4a3422, 0x8a6538][Math.floor(r() * 4)], p: 4 } : { kind: "metal", p: 255, q: 25, tint: 0x20282c, layer: "plaster" }); } }
  if (o.aerials) for (let s = a + 5, i = 0; s < b - 3; s += o.aerials * (0.7 + r() * 0.6), i++) { const l = i % 2 ? 6.3 : -6.3, H = 2.1 + r() * 1.3, d = r() * 3, c = P(s, l, H), x = Math.cos(d), z = Math.sin(d); m.tube([P(s, l, 0.3), c], 0.02, iron, 5); if (r() < 0.3) { const q = P(s, l, H * 0.55); m.tube([q, [q[0] + x * 0.12, q[1] + 0.05, q[2] + z * 0.12]], 0.3, { kind: "gloss", tint: 0xb9b7ae, q: 120, layer: "plaster" }, 10, true); } m.tube([[c[0] - x * 0.75, c[1] - 0.06, c[2] - z * 0.75], [c[0] + x * 0.75, c[1] - 0.06, c[2] + z * 0.75]], 0.012, iron, 4); for (let k = -3; k <= 3; k++) { const w = 0.34 - 0.03 * k, q: V = [c[0] + x * k * 0.24, c[1] - 0.05, c[2] + z * k * 0.24]; m.tube([[q[0] - z * w, q[1], q[2] + x * w], [q[0] + z * w, q[1], q[2] - x * w]], 0.007, iron, 3); } }
  if (o.stacks) for (let s = a + 14; s < b - 5; s += o.stacks * (0.8 + r() * 0.4)) { const e = r() < 0.6 ? 1 : -1, q = P(s, e * 6.35), y = h(s), tall = 1.5 + r() * 0.7; m.block(q[0], q[1], q[2], 0.6, tall, 1.5, y, { layer: "brick", tint: 0xd8c4b4, kind: "wall" }); m.block(q[0], q[1] + tall, q[2], 0.76, 0.13, 1.66, y, stone); for (const d of [-0.45, 0, 0.45]) { const c = P(s + d, e * 6.35, tall + 0.1); m.tube([c, [c[0], c[1] + 0.42, c[2]]], 0.11, { layer: "clayRoof", tint: 0xc98a68 }, 8, true); } }
}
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

/** An arched tunnel round the main road, with its two mouths and a paved square on top. `signs` are the places on the sign sheet over the way in and the way out. */
export function tunnel(land: Land, pick: Pick, t0: number, t1: number, signs: [number, number] = [25, 24]) {
  const { main } = land.course, half = 7.05, spring = 3.4, rise = 2.9, arch = (t: number) => { const a = Math.PI * t; return { lat: -Math.cos(a) * half, y: spring + Math.sin(a) * rise }; };
  for (let a = t0; a < t1; a += 38) {
    const b = Math.min(t1, a + 38), p = main.near((a + b) / 2), m = pick(p.x, p.z, (a + b) / 2);
    strip(m, main, a, b, 2, () => [{ lat: -half, y: 1.9 }, { lat: -half, y: -0.1 }], () => ({ layer: "tiles", tint: 0x3f5a57, light: 0.5 })); strip(m, main, a, b, 2, () => [{ lat: half, y: -0.1 }, { lat: half, y: 1.9 }], () => ({ layer: "tiles", tint: 0x3f5a57, light: 0.5 }));
    strip(m, main, a, b, 2, () => [{ lat: -half, y: spring }, { lat: -half, y: 1.9 }], () => ({ layer: "tiles", tint: 0xe2d9c4, light: 0.62 })); strip(m, main, a, b, 2, () => [{ lat: half, y: 1.9 }, { lat: half, y: spring }], () => ({ layer: "tiles", tint: 0xe2d9c4, light: 0.62 }));
    strip(m, main, a, b, 2, () => Array.from({ length: 13 }, (_, k) => arch(1 - k / 12)), (k) => ({ layer: "concrete", tint: 0xcfc6b4, light: 0.5 - 0.02 * Math.abs(k - 6) }));
    for (let s = Math.ceil((a - t0) / 12) * 12 + t0 + 6; s < b; s += 12) for (const e of [-1, 1]) { const A = pt(main, s - 0.9, e * 4.9, spring + 1.95), B = pt(main, s + 0.9, e * 4.9, spring + 1.95); m.tube([A, B], 0.07, { kind: "lamp", tint: 0xffc27a, p: 120 }, 6, true); m.tube([pt(main, s - 1, e * 4.98, spring + 2.03), pt(main, s + 1, e * 4.98, spring + 2.03)], 0.09, iron, 6); }
    for (const e of [-1, 1]) m.tube(Array.from({ length: Math.ceil((b - a) / 4) + 1 }, (_, k) => pt(main, Math.min(b, a + k * 4), e * 6.85, 3.1)), 0.06, { kind: "metal", p: 120, q: 140, tint: 0x8c5a3a }, 6);
    // Ribs every twelve metres, a fat pipe and cables along one side, and doors with a green light over them.
    for (let s = Math.ceil((a - t0) / 12) * 12 + t0; s < b; s += 12) { const p1 = main.near(s), foot = (e: number) => pt(main, s, e * (half - 0.02), 1.6); m.tube([pt(main, s, -half + 0.02, -0.1), foot(-1), ...Array.from({ length: 11 }, (_, k) => { const q = arch(k / 10); return pt(main, s, q.lat * 0.985, q.y - 0.03); }), foot(1), pt(main, s, half - 0.02, -0.1)], 0.2, { layer: "concrete", tint: 0xb9ad98, light: 0.42 }, 6); if ((s - t0) % 48 < 1) for (const e of [-1, 1]) { const d = pt(main, s + 6, e * (half - 0.03), 0.05), l = pt(main, s + 6, e * (half - 0.08), 2.42); m.block(d[0], d[1], d[2], 0.1, 2.2, 1.1, p1.heading, { kind: "gloss", tint: 0x8a3f2c, q: 90, layer: "plaster", light: 0.5 }); m.block(l[0], l[1], l[2], 0.12, 0.2, 0.5, p1.heading, { kind: "lamp", tint: 0x58c08a, p: 70 }); } }
    const along = (l: number, h: number): V[] => Array.from({ length: Math.ceil((b - a) / 4) + 1 }, (_, k) => pt(main, Math.min(b, a + k * 4), l, h)); m.tube(along(-6.55, 3.95), 0.17, { kind: "metal", p: 90, q: 150, tint: 0x6f7a72 }, 8); for (const h of [3.62, 3.74, 3.86]) m.tube(along(6.72, h), 0.03, iron, 4);
  }
  const deck = main.height(t0) + 8.4;
  for (const [s, dir] of [[t0, -1], [t1, 1]] as const) {
    const p = main.near(s), m = pick(p.x, p.z, s), top = 8.6, W = 17, y = main.height(s), q = (l: number, h: number): V => { const o = { x: 0, y: 0, z: 0 }; main.point(s, l, o); return [o.x, y + h, o.z]; }, wall: Skin = { layer: "darkBrick", tint: 0xd6cdbf, kind: "wall" }, Q = (a: V, b: V, c: V, d: V, k: Skin) => (dir < 0 ? m.quad(a, b, c, d, k) : m.quad(b, a, d, c, k));
    Q(q(-W, -3), q(-half, -3), q(-half, top), q(-W, top), wall); Q(q(half, -3), q(W, -3), q(W, top), q(half, top), wall); const N = 16; for (let k = 0; k < N; k++) { const a = arch(k / N), b = arch((k + 1) / N); Q(q(a.lat, a.y), q(b.lat, b.y), q(b.lat, top), q(a.lat, top), wall); const o = (v: { lat: number; y: number }, g: number): V => { const f = 1 + g / half; return add(q(v.lat * f, spring + (v.y - spring) * f), [p.fx, 0, p.fz], dir * 0.22); }; Q(o(a, 0), o(b, 0), o(b, 0.6), o(a, 0.6), stone); }
    for (const e of [-1, 1]) { const c = q(e * (half + 0.55), -1); m.block(c[0], c[1], c[2], 1.05, spring + 1, 0.75, p.heading, stone); } const c = q(0, top - 0.45); m.block(c[0], c[1], c[2], W * 2, 0.6, 0.9, p.heading, stone);
    // Where the road has fallen away, the wall goes on up to the town.
    const up = deck - y; if (up > top + 0.3) { Q(q(-W, top), q(W, top), q(W, up + 0.9), q(-W, up + 0.9), wall); Q(q(W, up), q(-W, up), q(-W, up + 0.9), q(W, up + 0.9), wall); const k = q(0, up + 0.85); m.block(k[0], k[1], k[2], W * 2 + 0.2, 0.22, 0.6, p.heading, stone); for (let l = -W + 0.6; l <= W; l += (2 * W - 1.2) / 5) { const v = q(l, top); m.block(v[0], v[1], v[2], 0.9, up - top + 0.85, 0.7, p.heading, wall); } }
    const f = dir < 0 ? new Face(q(-3.2, 0), q(3.2, 0)) : new Face(q(3.2, 0), q(-3.2, 0)); f.rect(m, 0.4, y + 6.85, 6, y + 8, 0.3, { kind: "sign", p: 80 }, signAt(signs[dir < 0 ? 0 : 1]));
  }
  // Town goes on above, on its own level.
  for (let a = t0; a < t1 - 1; a += 30) { const b = Math.min(t1, a + 30), p = main.near((a + b) / 2), m = pick(p.x, p.z, (a + b) / 2), o = (s: number, l: number): V => { const v = { x: 0, y: 0, z: 0 }; main.point(s, l, v); return [v.x, deck, v.z]; }; m.quad(o(a, -17), o(a, 17), o(b, 17), o(b, -17), { layer: "paving" }); for (const e of [-1, 1]) { const A = o(a, e * 17), B = o(b, e * 17), f = e < 0 ? new Face(B, A) : new Face(A, B); f.rect(m, 0, deck - 20, f.len, deck, 0, { layer: "darkBrick", kind: "wall", tint: 0xc9c0b4 }, [0, 1, f.len, 21]); } }
  for (let l = -17; l <= 17; l++) for (let s = t0; s < t1; s++) { const o = pt(main, s, l); land.plan.take(o[0], o[2]); }
  return { t0, t1, deck };
}

/** A steel frame over the road with a sign on both sides and a chequered line below. `out` is how far beyond the road's edge its feet stand. */
export function gate(land: Land, pick: Pick, s: number, sign: number, out: number, back = 24) {
  const { main } = land.course, p = main.near(s), m = pick(p.x, p.z, s), w = p.half + out, y = main.height(s), truss: Skin = { kind: "metal", p: 150, q: 110, tint: 0x33393d }; for (const e of [-1, 1]) { for (const k of [-0.25, 0.25]) m.tube([pt(main, s + k, e * w, -0.3), pt(main, s + k, e * w, 5.7)], 0.06, truss, 6); for (let h = 0; h < 5.6; h += 0.7) m.tube([pt(main, s - 0.25, e * w, h), pt(main, s + 0.25, e * w, h + 0.7)], 0.03, truss, 4); } const A = pt(main, s, -w), B = pt(main, s, w), f = new Face(A, B, y), g = new Face(B, A, y); f.bar(m, 0, y + 4.4, f.len, y + 5.8, -0.2, 0.2, truss); const c = f.len / 2, sw = Math.min(3.4, c - 0.3); f.rect(m, c - sw, y + 4.45, c + sw, y + 5.75, 0.22, { kind: "sign", p: 150 }, signAt(sign)); g.rect(m, c - sw, y + 4.45, c + sw, y + 5.75, 0.22, { kind: "sign", p: 150 }, signAt(back)); if (sign === 26) for (const h of [f, g]) for (let u = 0.08, k = 0; u + 0.32 < c - sw - 0.05; u += 0.32, k++) for (let j = k % 2; j < 4; j += 2) for (const x of [u, f.len - u - 0.32]) h.rect(m, x, y + 4.46 + j * 0.32, x + 0.32, y + 4.78 + j * 0.32, 0.215, { kind: "gloss", tint: 0xe9e2d2, q: 90, layer: "plaster" }); for (let u = 0.4; u < f.len; u += 1.1) f.rect(m, u, y + 4.2, u + 0.22, y + 4.38, 0.18, { kind: "lamp", tint: 0xffc07a, p: 90 }); for (let k = 0; k < 10; k++) for (let j = 0; j < 2; j++) if ((k + j) % 2) m.quad(...([[0, 0], [1, 0], [1, 1], [0, 1]].map(([a, b]) => pt(main, s + 0.5 * (j + b), mix(-p.half, p.half, (k + a) / 10), 0.015)) as [V, V, V, V]), { kind: "gloss", tint: 0xe9e2d2, q: 90, layer: "plaster" }); 
}
/** A small fishing boat on the water at height 0. */
export function boat(pick: Pick, at: V, yaw: number, len: number, tint: number, r: () => number) {
  const m = pick(at[0], at[2]), c = Math.cos(yaw), q = Math.sin(yaw), P = (x: number, y: number, z: number): V => [at[0] + c * x - q * z, y, at[2] + q * x + c * z], w = len * 0.16, n = 10, prof = (t: number) => Math.sin(Math.min(1, t * 1.35 + 0.28) * Math.PI * 0.5) * (1 - smooth(0.55, 1, t) ** 1.6), hull: Skin = { kind: "gloss", tint, q: 60, layer: "plaster" }, top = (t: number) => 0.95 + 0.55 * t ** 2;
  for (let i = 0; i < n; i++) { const a = i / n, b = (i + 1) / n, za = (0.5 - a) * len, zb = (0.5 - b) * len; for (const e of [-1, 1]) { const A = P(e * w * prof(a) * 0.7, -0.4, za), B = P(e * w * prof(b) * 0.7, -0.4, zb), C = P(e * w * prof(b), top(b), zb), D = P(e * w * prof(a), top(a), za); e > 0 ? m.quad(A, B, C, D, hull) : m.quad(B, A, D, C, hull); } m.quad(P(-w * prof(a), top(a) - 0.2, za), P(w * prof(a), top(a) - 0.2, za), P(w * prof(b), top(b) - 0.2, zb), P(-w * prof(b), top(b) - 0.2, zb), { kind: "wood", tint: 0x9a7a58, p: 12 }); } m.quad(P(-w * prof(0), -0.4, len / 2), P(w * prof(0), -0.4, len / 2), P(w * prof(0), top(0), len / 2), P(-w * prof(0), top(0), len / 2), hull);
  const cab = P(0, 0.8, len * 0.12); m.block(cab[0], 0.8, cab[2], w * 1.15, 1.7, len * 0.24, yaw, { kind: "gloss", tint: 0xe5dccb, q: 80, layer: "plaster" }); m.block(cab[0], 1.75, cab[2], w * 1.18, 0.55, len * 0.245, yaw, { kind: "glass", tint: new Tint(0.1, 0.05, r()), p: 9, q: r() < 0.5 ? 1 : 0 }); m.tube([P(0, 1, -len * 0.06), P(0, len * 0.62, -len * 0.05)], 0.055, { kind: "wood", tint: 0xa08560, p: 9 }, 6); m.tube([P(0, len * 0.6, -len * 0.05), P(0, top(0.95), -len * 0.46)], 0.012, iron, 3); m.tube([P(0, len * 0.6, -len * 0.05), P(0, 1, len * 0.48)], 0.012, iron, 3); m.tube([P(0, 1.95, -len * 0.05), P(0, 2.15, len * 0.36)], 0.05, { kind: "wood", tint: 0xa08560, p: 9 }, 5);
}

/** Which scan stands for each kind of block, and how it is turned. Parked cars are made by `Cars`. A kind that isn't here or in the course's own list is drawn by the course. */
export const THINGS: Record<string, Thing> = { bin: { name: "metal_trash_can", yaw: -Math.PI / 2, faces: true }, barrier: { name: "concrete_road_barrier" }, planter: { name: "planter_box_02" }, hydrant: { name: "fire_hydrant" }, table: { name: "outdoor_table_chair_set_01" }, crate: { name: "plastic_crate_01", scale: 1.7 }, covered: { name: "covered_car", leans: true } };
/** `faces` turns it round on the left side of the road, `leans` lays it along the slope. */
export interface Thing { name: string; scale?: number; yaw?: number; faces?: boolean; leans?: boolean }
export function things(c: Course, own: Record<string, Thing> = {}): Placed[] {
  const all = { ...THINGS, ...own }; return c.blocks.flatMap((b) => { const t = all[b.kind]; if (!t || b.kind === "car") return []; const q = c.routes[b.route], p = q.near(b.s), walk = Math.abs(b.lat) > p.half && b.route === 0 && p.walkL < 12 ? 0.13 : 0, a = pt(q, b.s, b.lat, walk), side = t.faces && b.lat < 0 ? -1 : 1; return [{ name: t.name, x: a[0], y: a[1], z: a[2], yaw: p.heading + b.turn + (t.yaw ?? 0) * side, scale: t.scale ?? 1, pitch: t.leans ? Math.atan(p.slope) : 0, id: b.soft ? b.id : undefined }]; });
}
