import { Color } from "three";
import { clamp, mix } from "../../sim/math";
import { add, cross, type Mesher, norm, type Skin, sub, type V } from "../../world/mesher";

export type Rand = () => number;
/** Faded paint for doors and shutters, and the few house colours that aren't white. */
export const PAINT = [0x5f86a3, 0x47708c, 0x6f9a8c, 0x5c8277, 0x9db4bd, 0xb98a4a, 0x7d6a55, 0x8a4f3f], WALLS = [0xe6e0d4, 0xeae4d9, 0xe2dbcd, 0xe8e3da, 0xdfc69a, 0xdcb59c, 0xc6d2d6, 0xe0d2b4];
export const wash = (tint = 0xe7e1d5): Skin => ({ layer: "stucco", tint, q: 2 }), worn: Skin = { layer: "plaster" }, dryStone: Skin = { layer: "brick" }, rubble: Skin = { layer: "darkBrick" }, timber: Skin = { kind: "wood", tint: 0x8c745a, p: 14 }, pole: Skin = { kind: "wood", tint: 0x9a8468, p: 9 }, dark: Skin = { layer: "stucco", tint: 0x1c1a18 }, rock: Skin = { kind: "land", layer: "grass", q: 2, tint: 0xf4e6d2 }, clay: Skin = { layer: "clayRoof", tint: 0xb9704a };
export const pick = <T>(r: Rand, a: readonly T[]): T => a[Math.floor(r() * a.length)];
export const at = (o: V, d: V, u: number, y: number, n: V, e = 0): V => [o[0] + d[0] * u + n[0] * e, y, o[2] + d[2] * u + n[2] * e];

/** Anything turned on a wheel: a line of radii and heights, drawn round an axis. */
export function lathe(m: Mesher, c: V, line: [number, number][], s: Skin | ((i: number) => Skin), sides = 16, squash = 1, yaw = 0) {
  const ns = line.map((_, i) => { const a = line[Math.max(0, i - 1)], b = line[Math.min(line.length - 1, i + 1)], l = Math.hypot(b[1] - a[1], a[0] - b[0]) || 1; return [(b[1] - a[1]) / l, (a[0] - b[0]) / l]; }); let run = 0;
  const rings = line.map(([r, y], i) => { if (i) run += Math.hypot(r - line[i - 1][0], y - line[i - 1][1]); return Array.from({ length: sides + 1 }, (_, k) => { const t = (k / sides) * Math.PI * 2, x = Math.cos(t), z = Math.sin(t) * squash, cs = Math.cos(yaw), sn = Math.sin(yaw), X = x * cs - z * sn, Z = x * sn + z * cs; return m.vertex(c[0] + X * r, c[1] + y, c[2] + Z * r, [X * ns[i][0], ns[i][1], Z * ns[i][0]], (k / sides) * 6.28 * Math.max(0.5, Math.max(...line.map((q) => q[0]))), run, typeof s === "function" ? s(Math.min(i, line.length - 2)) : s); }); });
  for (let i = 0; i < line.length - 1; i++) for (let k = 0; k < sides; k++) m.face(rings[i][k + 1], rings[i][k], rings[i + 1][k], rings[i + 1][k + 1]);
}
export const arc = (r: number, h: number, n = 7, y = 0): [number, number][] => Array.from({ length: n }, (_, i) => { const t = (i / (n - 1)) * Math.PI * 0.5; return [Math.cos(t) * r, y + Math.sin(t) * h]; });

const TONE = new Color(), BOUNCE = new Color();
/** An opening in a wall: metres along it and up from its foot. `round` gives it an arched head. */
export interface Hole { u: number; v: number; w: number; h: number; round?: boolean; kind: "door" | "window" | "niche" | "arch"; tint: number; open?: boolean }

const v1 = (h: Hole) => h.v + h.h;
/** One straight wall between two points, seen from the front with `a` on the left, with deep openings whose edges are worn soft. */
export function wall(m: Mesher, r: Rand, a: V, b: V, y0: number, y1: number, skin: Skin, holes: Hole[], deep = 0.3, fine = true) {
  const d = norm(sub([b[0], 0, b[2]], [a[0], 0, a[2]])), n = cross(d, [0, 1, 0]), len = Math.hypot(b[0] - a[0], b[2] - a[2]), P = (u: number, y: number, e = 0) => at(a, d, u, y, n, e), us = [0, len], vs = [y0, y1];
  // An opening needs a whole wall round it, or its frame would hang in the air.
  holes = holes.filter((h) => h.u > 0.05 && h.u + h.w < len - 0.05 && h.v + h.h < y1 - 0.12 && (h.kind === "door" || h.kind === "arch" ? h.v + h.h > y0 + 1 : h.v > y0 + 0.12));
  // Far off, openings are only painted on.
  if (!fine) { m.quad(P(0, y0), P(len, y0), P(len, y1), P(0, y1), skin); for (const h of holes) { const t = v1(h), q = (u0: number, u1: number, s: Skin, e: number) => m.quad(P(u0, h.v, e), P(u1, h.v, e), P(u1, t, e), P(u0, t, e), s), p: Skin = { kind: "gloss", tint: h.tint, q: 150, layer: "oldPlaster" }, reveal: Skin = { ...skin, tint: new Color(skin.tint ?? 0xe7e1d5).multiplyScalar(1.14) }, pane: Skin = { layer: "stucco", tint: 0x4a5560 }; if (h.kind === "door") q(h.u, h.u + h.w, p, 0.03); else { q(h.u - 0.09, h.u + h.w + 0.09, reveal, 0.02); q(h.u, h.u + h.w, h.open === false ? p : pane, 0.035); if (h.open) { q(h.u - h.w * 0.45, h.u, p, 0.05); q(h.u + h.w, h.u + h.w * 1.45, p, 0.05); } } } return; }
  for (const h of holes) { us.push(h.u, h.u + h.w); vs.push(h.v, h.v + h.h); } const uniq = (x: number[], lo: number, hi: number) => [...new Set(x.map((v) => clamp(v, lo, hi)))].sort((p, q) => p - q), U = uniq(us, 0, len), W = uniq(vs, y0, y1);
  // Low down, warm light comes back from the paving.
  const base = new Color(skin.tint ?? 0xffffff), near = (y: number): Skin => { const k = clamp(1 - (y - y0 - 0.6) / 3, 0, 1); return skin.q === 2 ? { ...skin, tint: TONE.copy(base).multiply(BOUNCE.setRGB(1 + 0.05 * k, 1 - 0.015 * k, 1 - 0.13 * k)).clone() } : skin; };
  // Strips from top to bottom wherever no opening is in the way, so walls stay cheap.
  for (let i = 0; i < U.length - 1; i++) { const mid = (U[i] + U[i + 1]) / 2; let from = y0; const put = (to: number) => { if (to - from < 0.01 || U[i + 1] - U[i] < 0.01) return; const o = a[0] * d[0] + a[2] * d[2], v = (u: number, y: number) => m.vertex(...P(u, y), n, o + u, y, near(y)), cut = Math.min(to, y0 + 3.6); if (from < cut) { m.face(v(U[i], from), v(U[i + 1], from), v(U[i + 1], cut), v(U[i], cut)); from = cut; } if (to - from > 0.01) m.face(v(U[i], from), v(U[i + 1], from), v(U[i + 1], to), v(U[i], to)); }; for (const h of holes.filter((q) => mid > q.u && mid < q.u + q.w).sort((p, q) => p.v - q.v)) { put(Math.max(y0, h.v)); from = Math.max(from, h.v + h.h); } put(y1); } void W;
  const soft = (e: V): V => norm(add(n, e, 1));
  for (const h of holes) {
    const { u, v, w } = h, t = v + h.h, D = h.kind === "niche" ? 0.22 : deep, rise = h.round ? Math.min(w / 2, h.h * 0.5) : 0, spring = t - rise, N = fine ? 8 : 5, head: [number, number][] = h.round ? Array.from({ length: N + 1 }, (_, i) => { const k = Math.PI * (1 - i / N); return [u + w / 2 + (Math.cos(k) * w) / 2, spring + Math.sin(k) * rise]; }) : [[u, t], [u + w, t]];
    // The way round the opening, from its left foot up and over to the right one.
    const rim: [number, number][] = [[u, v], ...(h.round ? head : [[u, t], [u + w, t]] as [number, number][]), [u + w, v]], back = (p: [number, number], e: number) => P(p[0], p[1], e);
    if (h.round) for (let i = 0; i < N; i++) { const p = head[i], q = head[i + 1]; m.quad(P(p[0], p[1]), P(q[0], q[1]), P(q[0], t), P(p[0], t), skin, [p[0], p[1], q[0], t]); }
    for (let i = 0; i < rim.length - 1; i++) { const p = rim[i], q = rim[i + 1], e = norm(sub(back(q, 0), back(p, 0))), inn = cross(e, n), k = (x: V, y: V, z: V, o: V) => { const S0 = soft(inn), A = m.vertex(...x, S0, 0, x[1], skin), B = m.vertex(...y, S0, 1, y[1], skin), C = m.vertex(...z, inn, 1, z[1] + 0.3, skin), E = m.vertex(...o, inn, 0, o[1] + 0.3, skin); m.face(A, E, C, B); }; k(back(p, 0), back(q, 0), back(q, -D), back(p, -D)); }
    if (v > y0 + 0.3) m.quad(P(u, v), P(u + w, v), P(u + w, v, -D), P(u, v, -D), skin);
    const fill = (s: Skin, e: number, u0 = u, u1 = u + w, v0 = v, v1 = t) => m.quad(P(u0, v0, e), P(u1, v0, e), P(u1, v1, e), P(u0, v1, e), s, [u0 - u, v0 - v, u1 - u, v1 - v]), paint: Skin = { kind: "gloss", tint: h.tint, q: 150, layer: "oldPlaster" }, board: Skin = { kind: "wood", tint: h.tint, p: 11 };
    if (h.kind === "niche") { fill({ ...skin, tint: 0xd9d2c4 }, -D); continue; } if (h.kind === "arch") { fill(dark, -D); continue; }
    if (h.kind === "door") { fill(board, -D * 0.8); if (fine) { const box = (u0: number, v0: number, u1: number, v1: number, e = 0.05) => m.trim.box(P(u0, v0, -D * 0.8), [d[0] * (u1 - u0), 0, d[2] * (u1 - u0)], [0, v1 - v0, 0], [n[0] * e, 0, n[2] * e], paint, true); box(u, v, u + 0.09, t); box(u + w - 0.09, v, u + w, t); box(u + 0.09, spring - 0.1, u + w - 0.09, spring); box(u + 0.09, v, u + w - 0.09, v + 0.3, 0.03); box(u + w / 2 - 0.02, v, u + w / 2 + 0.02, t, 0.03); } continue; }
    // A window: glass with a cross of bars, shutters that are shut, or shutters folded back on the wall.
    if (h.open === false) { fill(board, -D * 0.35); if (fine) for (const k of [0.2, 0.8]) m.trim.box(P(u + 0.03, v + h.h * k - 0.05, -D * 0.35), [d[0] * (w - 0.06), 0, d[2] * (w - 0.06)], [0, 0.1, 0], [n[0] * 0.03, 0, n[2] * 0.03], paint, true); continue; }
    fill(fine ? { kind: "glass", tint: new Color(w / 10, h.h / 10, r()), p: Math.floor(r() * 250), q: 0 } : dark, -D * 0.85, u, u + w, v, t); if (!fine) { fill(paint, -D * 0.5, u + w / 2 - 0.05, u + w / 2 + 0.05); }
    if (fine) { const bar = (u0: number, v0: number, u1: number, v1: number) => m.trim.box(P(u0, v0, -D * 0.85), [d[0] * (u1 - u0), 0, d[2] * (u1 - u0)], [0, v1 - v0, 0], [n[0] * 0.05, 0, n[2] * 0.05], paint, true); bar(u, v, u + 0.06, t); bar(u + w - 0.06, v, u + w, t); bar(u, t - 0.06, u + w, t); bar(u, v, u + w, v + 0.06); bar(u + w / 2 - 0.03, v, u + w / 2 + 0.03, t); bar(u, v + h.h * 0.6, u + w, v + h.h * 0.6 + 0.04); }
    if (h.open) for (const e of [-1, 1]) { const u0 = e < 0 ? u - w / 2 - 0.03 : u + w + 0.03, z = 0.05 + r() * 0.03; m.box(P(u0, v - 0.02, 0.015), [d[0] * (w / 2), 0, d[2] * (w / 2)], [0, h.h + 0.02, 0], [n[0] * z, 0, n[2] * z], board, true); }
    // Rain runs off the ends of the sill and leaves its mark.
    if (fine && skin.q === 2 && v - y0 > 1.3) for (const e of [-1, 1]) if (r() < 0.6) { const c = e < 0 ? u - 0.04 : u + w + 0.04, L = 0.35 + r() * 0.6, x = (o: number, y: number, k: number) => m.vertex(...P(c + o, y, 0.006), n, c + o, y, { ...skin, tint: base.clone().multiplyScalar(k) }); m.face(x(-0.03, v - 0.09 - L, 1), x(0.03, v - 0.09 - L, 1), x(0.07, v - 0.09, 0.8), x(-0.07, v - 0.09, 0.8)); }
    if (fine) m.trim.box(P(u - 0.08, v - 0.09, -0.02), [d[0] * (w + 0.16), 0, d[2] * (w + 0.16)], [0, 0.09, 0], [n[0] * 0.13, 0, n[2] * 0.13], skin, true);
  }
}

/** Rows of points round a rounded plot, for everything that has soft corners. `p` runs anticlockwise seen from above starting front left; `R` is the corner's radius. */
function outline(p: V[], R: number, n: number, out: number): { x: number; z: number; n: V; u: number }[] {
  const o: { x: number; z: number; n: V; u: number }[] = []; let run = 0;
  for (let i = 0; i < p.length; i++) { const a = p[(i + p.length - 1) % p.length], b = p[i], c = p[(i + 1) % p.length], d0 = norm(sub([b[0], 0, b[2]], [a[0], 0, a[2]])), d1 = norm(sub([c[0], 0, c[2]], [b[0], 0, b[2]])), n0 = cross(d0, [0, 1, 0]), n1 = cross(d1, [0, 1, 0]), cen: V = [b[0] - d0[0] * R - n0[0] * R, 0, b[2] - d0[2] * R - n0[2] * R];
    // Good enough for corners that are nearly square.
    for (let k = 0; k <= n; k++) { const t = k / n, q = norm([mix(n0[0], n1[0], t), 0, mix(n0[2], n1[2], t)]), x = cen[0] + q[0] * (R + out), z = cen[2] + q[2] * (R + out); if (o.length) run += Math.hypot(x - o[o.length - 1].x, z - o[o.length - 1].z); o.push({ x, z, n: q, u: run }); } }
  return o;
}
/** A sheet drawn round an outline through rows of [height, how far out]. */
export function skirt(m: Mesher, p: V[], R: number, n: number, rows: [number, number][], s: Skin, straight = true) {
  const rings = rows.map(([y, out], i) => { const a = rows[Math.max(0, i - 1)], b = rows[Math.min(rows.length - 1, i + 1)], l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1, nx = (b[0] - a[0]) / l, ny = (a[1] - b[1]) / l, L = outline(p, R, n, out); L.push({ ...L[0], u: L[L.length - 1].u + Math.hypot(L[0].x - L[L.length - 1].x, L[0].z - L[L.length - 1].z) }); return L.map((q) => m.vertex(q.x, y, q.z, [q.n[0] * nx, ny, q.n[2] * nx], q.u, y + out, s)); });
  for (let i = 0; i < rings.length - 1; i++) for (let k = 0; k < rings[i].length - 1; k++) if (straight || k % (n + 1) !== n) m.face(rings[i][k], rings[i][k + 1], rings[i + 1][k + 1], rings[i + 1][k]);
}
/** A flat lid inside an outline. */
export function lid(m: Mesher, p: V[], y: number, s: Skin, inset = 0.3) { const c = p.reduce((a, q) => add(a, q, 1 / p.length), [0, 0, 0] as V), k = p.map((q): V => { const v = norm(sub(c, q)); return [q[0] + v[0] * inset * 1.4, y, q[2] + v[2] * inset * 1.4]; }); m.quad(k[0], k[1], k[2], k[3], s); }

export interface Mass { p: V[]; y0: number; y1: number; skin: Skin; /** Openings in each of the four walls, front first. */ holes?: Hole[][]; parapet?: number; R?: number; roof?: Skin; fine?: boolean; deep?: number }
/** One whitewashed block: soft corners, a rounded parapet and a flat roof behind it. */
export function mass(m: Mesher, r: Rand, { p, y0, y1, skin, holes = [], parapet = 0.45, R = 0.35, roof = skin, fine = true, deep }: Mass) {
  const n = fine ? 3 : 1, side = (i: number): [V, V] => { const a = p[i], b = p[(i + 1) % 4], d = norm(sub([b[0], 0, b[2]], [a[0], 0, a[2]])); return [add(a, d, R), add(b, d, -R)]; }, top = y1 - 0.16;
  for (let i = 0; i < 4; i++) { const [a, b] = side(i); wall(m, r, a, b, y0, top, skin, (holes[i] ?? []).map((h) => ({ ...h, u: h.u - R })), deep, fine); }
  // Corners reach from the ground to where the parapet starts to turn over.
  const L = outline(p, R, n, 0); for (let i = 0; i < 4; i++) for (let k = 0; k < n; k++) { const a = L[i * (n + 1) + k], b = L[i * (n + 1) + k + 1]; m.face(m.vertex(a.x, y0, a.z, a.n, a.u, y0, skin), m.vertex(b.x, y0, b.z, b.n, b.u, y0, skin), m.vertex(b.x, top, b.z, b.n, b.u, top, skin), m.vertex(a.x, top, a.z, a.n, a.u, top, skin)); }
  const w = 0.3; skirt(m, p, R, n, fine ? [[top, 0], [y1 - 0.05, -0.03], [y1, -0.11], [y1 - 0.01, -0.21], [y1 - 0.08, -w], [y1 - parapet, -w - 0.02]] : [[top, 0], [y1, -0.08], [y1, -0.24], [y1 - parapet, -w]], skin); lid(m, p, y1 - parapet, roof, w);
}
/** The stone foot of a house on a slope: from the ground up to the floor, in one or two steps, a little wider than the house. The front stays flush with the wall. */
export function plinth(m: Mesher, r: Rand, p: V[], g: number, y: number, fine = true) {
  const d = norm(sub([p[1][0], 0, p[1][2]], [p[0][0], 0, p[0][2]])), n = cross(d, [0, 1, 0]), out = (k: number) => [add(p[0], d, -k), add(p[1], d, k), add(add(p[2], d, k), n, -k), add(add(p[3], d, -k), n, -k)], skin: Skin = r() < 0.6 ? dryStone : rubble; if (y - g < 0.4) return;
  mass(m, r, { p: out(0.16), y0: g - 0.5, y1: y, skin, parapet: 0.02, R: 0.12, fine: false }); if (fine && y - g > 2.6) mass(m, r, { p: out(0.62).map((v, i) => (i < 2 ? add(v, n, -0.5) : v)), y0: g - 0.5, y1: mix(g, y, 0.45), skin, parapet: 0.02, R: 0.12, fine: false });
}
/** A plot of ground from its front edge: left to right seen from the front, and how deep it goes. */
export const plot = (a: V, b: V, deep: number): V[] => { const d = norm(sub([b[0], 0, b[2]], [a[0], 0, a[2]])), n = cross(d, [0, 1, 0]); return [a, b, add(b, n, -deep), add(a, n, -deep)]; };
/** A smaller plot inside another, by shares of its width and depth. */
export const inside = (p: V[], u0: number, u1: number, v0: number, v1: number): V[] => { const q = (u: number, v: number): V => { const f = [0, 1, 2].map((k) => mix(p[0][k], p[1][k], u)), b = [0, 1, 2].map((k) => mix(p[3][k], p[2][k], u)); return [mix(f[0], b[0], v), 0, mix(f[2], b[2], v)]; }; return [q(u0, v0), q(u1, v0), q(u1, v1), q(u0, v1)]; };
export const mid = (p: V[], y: number): V => [(p[0][0] + p[2][0]) / 2, y, (p[0][2] + p[2][2]) / 2];

/** A chimney with a rounded cap, open at the sides. */
export function chimney(m: Mesher, c: V, h: number, yaw: number, s: Skin) { const k = 0.34, C = Math.cos(yaw), S = Math.sin(yaw), P = (x: number, z: number, y: number): V => [c[0] + C * x - S * z, c[1] + y, c[2] + S * x + C * z], q = (w: number) => [P(-w, w, 0), P(w, w, 0), P(w, -w, 0), P(-w, -w, 0)]; skirt(m, q(k), 0.1, 2, [[c[1] - 0.6, 0.06], [c[1] + h, 0], [c[1] + h + 0.05, 0.09], [c[1] + h + 0.14, 0.09], [c[1] + h + 0.16, 0]], s); lid(m, q(k), c[1] + h + 0.16, s, 0); for (const [x, z] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) m.block(...P(x * 0.2, z * 0.2, h + 0.14), 0.12, 0.3, 0.12, yaw, s); lathe(m, [c[0], c[1] + h + 0.42, c[2]], [[0.42, 0], [0.42, 0.06], ...arc(0.38, 0.26, 5, 0.07)], s, 10); }
/** A dome on a low drum with small windows round it. */
export function dome(m: Mesher, c: V, R: number, s: Skin, cap: Skin, tall = 1) { const D = R * 0.5 * tall; lathe(m, c, [[R * 1.04, -1], [R * 1.04, D * 0.86], [R * 1.12, D * 0.9], [R * 1.12, D], [R, D + 0.04]], s, 28); lathe(m, [c[0], c[1] + D, c[2]], arc(R, R * 0.92, 11), cap, 28); lathe(m, [c[0], c[1] + D + R * 0.9, c[2]], [[R * 0.16, 0], [R * 0.13, 0.25], [0.09, 0.34], [0.05, 0.9]], s, 10); for (let i = 0; i < 8; i++) { const t = (i / 8) * 6.283 + 0.2, x = Math.cos(t), z = Math.sin(t); m.block(c[0] + x * R * 1.03, c[1] + D * 0.22, c[2] + z * R * 1.03, 0.07, D * 0.5, 0.3 + R * 0.06, t, dark); } }
/** Whitewashed steps up a wall, solid underneath, from the ground to a landing. */
export function stairs(m: Mesher, a: V, d: V, n: V, y0: number, y1: number, wide: number, s: Skin) { const k = Math.max(3, Math.round((y1 - y0) / 0.21)), run = 0.29, h = (y1 - y0) / k; for (let i = 0; i < k; i++) { const o = at(a, d, i * run, y0 - 0.6, n); m.box(o, [d[0] * run, 0, d[2] * run], [0, 0.6 + h * (i + 1), 0], [n[0] * wide, 0, n[2] * wide], s); } const o = at(a, d, k * run, y0 - 0.6, n); m.box(o, [d[0] * 1.3, 0, d[2] * 1.3], [0, y1 - y0 + 0.6, 0], [n[0] * wide, 0, n[2] * wide], s); return k * run + 1.3; }
/** A soft wedge that props up a wall. */
export function buttress(m: Mesher, o: V, d: V, n: V, h: number, w: number, out: number, s: Skin) { const rows = 6, P = (i: number, u: number): V => { const t = i / rows; return at(o, d, u, o[1] - 0.4 + (h + 0.4) * t, n, out * (1 - t) ** 1.6 + 0.02); }; for (let i = 0; i < rows; i++) { m.quad(P(i, 0), P(i, w), P(i + 1, w), P(i + 1, 0), s); for (const e of [0, w]) { const f = P(i, e), g = P(i + 1, e), b0: V = at(o, d, e, f[1], n), b1: V = at(o, d, e, g[1], n); e ? m.quad(f, b0, b1, g, s) : m.quad(b0, f, g, b1, s); } } }
