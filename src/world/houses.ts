import { Color } from "three";
import type { Route } from "../sim/route";
import { mix, rng } from "../sim/math";
import type { Land } from "./land";
import { add, cross, type Layer, lerp3, type Mesher, norm, type Skin, sub, type V } from "./mesher";
import { signAt } from "./surface";

/** A flat, upright piece of wall: along it, up, and out towards the street. */
export class Face {
  readonly d: V; readonly n: V; readonly len: number;
  constructor(readonly a: V, b: V, readonly ground = 0) { const v: V = [b[0] - a[0], 0, b[2] - a[2]]; this.len = Math.hypot(v[0], v[2]); this.d = norm(v); this.n = cross(this.d, [0, 1, 0]); }
  p(u: number, v: number, e = 0): V { return [this.a[0] + this.d[0] * u + this.n[0] * e, v, this.a[2] + this.d[2] * u + this.n[2] * e]; }
  rect(m: Mesher, u0: number, v0: number, u1: number, v1: number, e: number, s: Skin, uv?: [number, number, number, number]) { if (u1 - u0 < 0.01 || v1 - v0 < 0.01) return; m.quad(this.p(u0, v0, e), this.p(u1, v0, e), this.p(u1, v1, e), this.p(u0, v1, e), s, uv ?? [u0, v0 - this.ground, u1, v1 - this.ground]); }
  /** A box standing out from the wall. */
  bar(m: Mesher, u0: number, v0: number, u1: number, v1: number, e0: number, e1: number, s: Skin) { m.box(this.p(u0, v0, e0), [this.d[0] * (u1 - u0), 0, this.d[2] * (u1 - u0)], [0, v1 - v0, 0], [this.n[0] * (e1 - e0), 0, this.n[2] * (e1 - e0)], s, true); }
}

/** Texture coordinates that fit whole painted windows on a wall, so none is cut off at a corner. */
const whole = (len: number, low: number, high: number): [number, number, number, number] => { const k = (Math.max(1, Math.round(high / 3.1)) * 3.1) / high; return [0, low * k, Math.max(1, Math.round(len / 2.7)) * 2.7, high * k]; };

export interface Style { wall: Layer; tint: number; trim: number; accent: number; roof: "flat" | "gable"; roofLayer: Layer; win: [number, number]; pitch: number; bays: boolean; floor: number; ornate: number }
const WALLS: [Layer, number][] = [["stucco", 0xc9a377], ["stucco", 0xb9c1b4], ["plaster", 0xb8745a], ["plaster", 0x8fa3a3], ["stucco", 0xd8cbb0], ["oldPlaster", 0xc7a98c], ["plaster", 0x6f8586], ["stucco", 0xc98d7a], ["brick", 0xe8d8c8], ["darkBrick", 0xd8d0c8], ["oldPlaster", 0xa8b09a], ["plaster", 0xd0a24f], ["brick", 0xc8b8b0], ["stucco", 0xa39c94], ["tiles", 0xa9b7b0], ["plaster", 0xdccfb8]];
const TRIMS = [0xe9e0cc, 0xe3d9c6, 0x2e3a3c, 0x5a2f26, 0x3c4f47, 0xd8cdb6], ACCENTS = [0x7c2f25, 0x24483f, 0x2a3550, 0xc9892f, 0x1f2a2e, 0x8a4a3a, 0x3d6b6b];
export function style(r: () => number, zone: string): Style {
  const [wall, tint] = WALLS[Math.floor(r() * WALLS.length)], town = zone === "town" || zone === "stairs";
  return { wall, tint, trim: TRIMS[Math.floor(r() * TRIMS.length)], accent: ACCENTS[Math.floor(r() * ACCENTS.length)], roof: r() < (town ? 0.75 : 0.3) ? "gable" : "flat", roofLayer: r() < 0.6 ? "clayRoof" : "slate", win: [0.95 + r() * 0.35, 1.55 + r() * 0.4], pitch: 2.3 + r() * 0.7, bays: r() < (zone === "steep" ? 0.62 : 0.28), floor: 3 + r() * 0.35, ornate: r() };
}

const glass = (r: () => number, w: number, h: number, shop: boolean, lit: number): Skin => ({ kind: "glass", tint: new Color(w / 10, h / 10, r()), p: Math.floor(r() * 250), q: (shop ? 2 : 0) + (r() < lit ? 1 : 0) });

/** A hole in a wall with its glass, frame, sill and surround. */
function opening(m: Mesher, f: Face, u0: number, v0: number, u1: number, v1: number, st: Style, wall: Skin, g: Skin, o: { deep?: number; sash?: boolean; sill?: boolean; ring?: boolean; mull?: number }) {
  const e = -(o.deep ?? 0.17), frame: Skin = { kind: "gloss", tint: st.trim, q: 90, layer: "plaster" }, q = (a: V, b: V, c: V, d: V) => m.quad(a, b, c, d, wall);
  q(f.p(u0, v0, 0), f.p(u0, v0, e), f.p(u0, v1, e), f.p(u0, v1, 0)); q(f.p(u1, v0, e), f.p(u1, v0, 0), f.p(u1, v1, 0), f.p(u1, v1, e)); q(f.p(u0, v0, 0), f.p(u1, v0, 0), f.p(u1, v0, e), f.p(u0, v0, e)); q(f.p(u0, v1, e), f.p(u1, v1, e), f.p(u1, v1, 0), f.p(u0, v1, 0));
  f.rect(m, u0, v0, u1, v1, e, g, [0, 0, 1, 1]); const t = 0.055, z = e + 0.035;
  f.rect(m, u0, v0, u0 + t, v1, z, frame); f.rect(m, u1 - t, v0, u1, v1, z, frame); f.rect(m, u0 + t, v0, u1 - t, v0 + t, z, frame); f.rect(m, u0 + t, v1 - t, u1 - t, v1, z, frame);
  if (o.sash) f.bar(m, u0 + t, mix(v0, v1, 0.52), u1 - t, mix(v0, v1, 0.52) + 0.05, e, z + 0.02, frame);
  for (let i = 1; i <= (o.mull ?? 0); i++) { const u = mix(u0, u1, i / ((o.mull ?? 0) + 1)); f.rect(m, u - 0.022, v0, u + 0.022, v1, z, frame); }
  if (o.sill) f.bar(m, u0 - 0.1, v0 - 0.1, u1 + 0.1, v0, 0, 0.13, { layer: "concrete", tint: st.trim });
  if (o.ring) { const s: Skin = { layer: "plaster", tint: st.trim }, k = 0.13; f.rect(m, u0 - k, v0, u0, v1, 0.025, s); f.rect(m, u1, v0, u1 + k, v1, 0.025, s); f.bar(m, u0 - k - 0.05, v1, u1 + k + 0.05, v1 + 0.17, 0, 0.07, s); }
}

/** Rows of windows in a stretch of wall. */
function panel(m: Mesher, f: Face, u0: number, u1: number, rows: [number, number][], centres: number[], st: Style, wall: Skin, r: () => number, win = st.win, lit = 0.22) {
  for (const [v0, v1] of rows) {
    const h = Math.min(win[1], v1 - v0 - 0.75), a = v0 + (v1 - v0 - h) * 0.52, b = a + h; f.rect(m, u0, v0, u1, a, 0, wall); f.rect(m, u0, b, u1, v1, 0, wall); let u = u0;
    for (const c of centres) { f.rect(m, u, a, c - win[0] / 2, b, 0, wall); u = c + win[0] / 2; opening(m, f, c - win[0] / 2, a, c + win[0] / 2, b, st, wall, glass(r, win[0], h, false, lit), { sash: true, sill: true, ring: st.ornate > 0.35 }); } f.rect(m, u, a, u1, b, 0, wall);
  }
}

function shopfront(m: Mesher, f: Face, L: number, v0: number, h: number, st: Style, r: () => number, busy: number, out = true) {
  const wood: Skin = { kind: "gloss", tint: st.accent, q: 80, layer: "plaster" }, top = v0 + h, sign = 0.62, base = 0.48, door = 1.05, left = r() < 0.5, d0 = left ? 0.3 : L - 0.3 - door, i = Math.floor(r() * 24);
  f.rect(m, 0, v0, 0.28, top, 0.02, wood); f.rect(m, L - 0.28, v0, L, top, 0.02, wood); f.bar(m, 0, top - sign, L, top, 0, 0.12, wood); const w = Math.min(L - 0.9, 3.4), c = L / 2 + (r() - 0.5) * (L - w - 0.7); f.rect(m, c - w / 2, top - sign + 0.05, c + w / 2, top - 0.05, 0.135, { kind: "sign", p: busy > 0.5 ? 70 : 18 }, signAt(i));
  // Door set back, windows on what is left.
  opening(m, f, d0, v0 + 0.02, d0 + door, top - sign, st, wood, glass(r, door, h - sign, true, 0.8), { deep: 0.55 }); f.rect(m, d0 + 0.055, v0 + 0.02, d0 + door - 0.055, v0 + 0.75, -0.5, wood); f.bar(m, d0 + 0.16, v0 + 0.95, d0 + 0.2, v0 + 1.35, -0.5, -0.44, { kind: "metal", p: 255, q: 70, tint: 0xc8a060 });
  const a = left ? d0 + door + 0.18 : 0.28, b = left ? L - 0.28 : d0 - 0.18, n = Math.max(1, Math.round((b - a) / 2.3)); f.rect(m, a - (left ? 0.18 : 0), v0, b + (left ? 0 : 0.18), v0 + base, 0.02, wood); f.rect(m, left ? d0 + door : b, v0 + base, left ? a : d0, top - sign, 0.02, wood);
  for (let k = 0; k < n; k++) { const x0 = mix(a, b, k / n), x1 = mix(a, b, (k + 1) / n); opening(m, f, x0 + 0.06, v0 + base, x1 - 0.06, top - sign, st, wood, glass(r, x1 - x0, h - sign - base, true, 0.82), { deep: 0.1 }); f.rect(m, x0, v0 + base, x0 + 0.06, top - sign, 0, wood); f.rect(m, x1 - 0.06, v0 + base, x1, top - sign, 0, wood); }
  if (r() < 0.55) { const s: Skin = { kind: "cloth", tint: st.accent, q: r() < 0.65 ? 44 : 0, p: 0 }; if (!out) return; const y = top - sign + 0.04, y1 = y - 0.62, e = 1.15, u0 = 0.15, u1 = L - 0.15; m.quad(f.p(u0, y1, e), f.p(u1, y1, e), f.p(u1, y, 0.14), f.p(u0, y, 0.14), s, [u0, 0, u1, 1.2]); m.quad(f.p(u1, y1 - 0.01, e), f.p(u0, y1 - 0.01, e), f.p(u0, y - 0.01, 0.14), f.p(u1, y - 0.01, 0.14), s, [u1, 0, u0, 1.2]); f.rect(m, u0, y1 - 0.24, u1, y1, e, { ...s, p: 120 }); for (const u of [u0, u1]) m.quad(f.p(u, y1, e), f.p(u, y1 + 0.001, 0.14), f.p(u, y, 0.14), f.p(u, y - 0.02, 0.2), s); }
  else if (r() < 0.6 && out) { const u = left ? L - 0.5 : 0.5, y = top + 0.35; f.bar(m, u - 0.02, y + 0.62, u + 0.02, y + 0.66, 0, 1, { kind: "metal", p: 200, q: 120, tint: 0x222426 }); const g = signAt(i); for (const s of [1, -1]) { const A = f.p(u, y, s > 0 ? 0.95 : 0.12), B = f.p(u, y, s > 0 ? 0.12 : 0.95), o = (p: V): V => add(p, f.d, s * 0.03); m.quad(o(A), o(B), o([B[0], y + 0.6, B[2]]), o([A[0], y + 0.6, A[2]]), { kind: "sign", p: 60 }, g); } }
}
function homeDoor(m: Mesher, f: Face, L: number, v0: number, h: number, st: Style, wall: Skin, r: () => number, garage: boolean, out = true) {
  const left = r() < 0.5, w = 1.05, d0 = left ? 0.55 : L - 0.55 - w, top = v0 + h, dh = 2.25, paint: Skin = { kind: "gloss", tint: st.accent, q: 70, layer: "plaster" }, cells: [number, number][] = [];
  const a = left ? d0 + w + 0.4 : 0.35, b = left ? L - 0.35 : d0 - 0.4; f.rect(m, 0, v0, left ? d0 : a, top, 0, wall); if (!left) f.rect(m, d0 + w, v0, L, top, 0, wall); else f.rect(m, b, v0, L, top, 0, wall);
  f.rect(m, d0, v0 + dh, d0 + w, top, 0, wall); f.rect(m, left ? d0 + w : b, v0, left ? a : d0, top, 0, wall);
  const j = (u: number, s: number) => (s > 0 ? m.quad(f.p(u, v0, 0), f.p(u, v0, -0.3), f.p(u, v0 + dh, -0.3), f.p(u, v0 + dh, 0), wall) : m.quad(f.p(u, v0, -0.3), f.p(u, v0, 0), f.p(u, v0 + dh, 0), f.p(u, v0 + dh, -0.3), wall)); j(d0, 1); j(d0 + w, -1); m.quad(f.p(d0, v0 + dh, -0.3), f.p(d0 + w, v0 + dh, -0.3), f.p(d0 + w, v0 + dh, 0), f.p(d0, v0 + dh, 0), wall);
  f.rect(m, d0, v0, d0 + w, v0 + dh, -0.3, paint); for (const [y0, y1] of [[0.2, 0.95], [1.1, 1.5]]) f.bar(m, d0 + 0.16, v0 + y0, d0 + w - 0.16, v0 + y1, -0.3, -0.27, paint); f.rect(m, d0 + 0.16, v0 + 1.62, d0 + w - 0.16, v0 + 2.1, -0.285, glass(r, 0.7, 0.45, false, 0.5), [0, 0, 1, 1]);
  f.bar(m, d0 - 0.12, v0 + dh, d0 + w + 0.12, v0 + dh + 0.16, 0, 0.32, { layer: "plaster", tint: st.trim }); for (let k = 0; k < 6 && out; k++) { const y = v0 - 0.17 * (k + 1); f.bar(m, d0 - 0.15, y - 0.6, d0 + w + 0.15, y + 0.17, 0, 0.3 + 0.26 * k, { layer: "concrete", tint: 0xc9c2b4 }); if (y < f.ground - 0.05) break; }
  f.rect(m, d0 + w / 2 - 0.09, v0 + dh + 0.3, d0 + w / 2 + 0.09, v0 + dh + 0.52, 0.12, { kind: "lamp", tint: 0xffb668, p: 60 });
  if (garage && b - a > 2.6) { const g = Math.min(2.7, b - a - 0.2), c = (a + b) / 2, y1 = v0 + 2.35, dark: Skin = { kind: "gloss", tint: st.trim, q: 110, layer: "plaster" }; f.rect(m, a, v0, c - g / 2, top, 0, wall); f.rect(m, c + g / 2, v0, b, top, 0, wall); f.rect(m, c - g / 2, y1, c + g / 2, top, 0, wall); f.rect(m, c - g / 2, v0, c + g / 2, y1, -0.16, dark); for (let k = 1; k < 5; k++) f.bar(m, c - g / 2, mix(v0, y1, k / 5) - 0.02, c + g / 2, mix(v0, y1, k / 5) + 0.02, -0.16, -0.12, dark); for (const s of [-1, 1]) f.bar(m, c + (s * g) / 2 - 0.06, v0, c + (s * g) / 2 + 0.06, y1, -0.16, 0.04, dark); }
  else { cells.push([a, b]); for (const [x, y] of cells) { const n = Math.max(1, Math.round((y - x) / st.pitch)); panel(m, f, x, y, [[v0, top]], Array.from({ length: n }, (_, k) => mix(x, y, (k + 0.5) / n)), st, wall, r, st.win, 0.4); } }
}

export interface Plot { a: V; b: V; c: V; d: V; ga: number; gb: number }
/** One house on its plot. Front from a to b as seen from the street, back corners c behind b and d behind a. */
export function house(m: Mesher, p: Plot, floors: number, zone: string, r: () => number, open: { left?: boolean; right?: boolean; bare?: boolean; land?: Land } = {}, st = style(r, zone)): number {
  const hi = Math.max(p.ga, p.gb), lo = Math.min(p.ga, p.gb), f = new Face(p.a, p.b, (hi + lo) / 2), L = f.len; if (L < 3) return hi;
  const shop = zone === "market" ? r() < 0.9 : zone === "steep" ? r() < 0.42 : zone === "town" ? r() < 0.4 : zone === "pier" ? r() < 0.5 : r() < 0.12, v0 = hi + (shop ? 0.06 : 0.25 + r() * 0.5), gf = shop ? 3.5 : 3.05, top = v0 + gf + floors * st.floor, glow = zone === "market" ? 0.34 : 0, wall: Skin = { layer: st.wall, tint: st.tint, kind: "wall", light: glow }, foot: Skin = { layer: "darkBrick", tint: 0xbdb2a8, kind: "wall" }, plain: Skin = { layer: "plaster", tint: st.trim };
  const deep = lo - 3.5; f.rect(m, 0, deep, L, v0, 0.03, foot, [0, deep - lo, L, v0 - lo]); m.quad(f.p(0, v0, 0.03), f.p(L, v0, 0.03), f.p(L, v0, 0), f.p(0, v0, 0), foot);
  if (shop) shopfront(m, f, L, v0, gf, st, r, zone === "market" ? 1 : 0.4, !open.bare); else homeDoor(m, f, L, v0, gf, st, wall, r, zone === "steep" && r() < 0.6, !open.bare);
  const rows: [number, number][] = Array.from({ length: floors }, (_, i) => [v0 + gf + i * st.floor, v0 + gf + (i + 1) * st.floor]);
  const n = Math.max(1, Math.floor((L - 0.6) / st.pitch)), centres = Array.from({ length: n }, (_, k) => ((k + 0.5) / n) * L);
  if (floors > 0) {
    if (st.bays && n > 1) {
      // Bays stand out over the pavement on every other column.
      const columns = centres.filter((_, k) => (n < 3 ? k === (r() < 0.5 ? 0 : 1) || n === 1 : k % 2 === 0)), W = 1.16, D = 0.72, flat = centres.filter((c) => !columns.includes(c)); panel(m, f, 0, L, rows, flat, st, wall, r);
      const low = rows[0][0] - 0.1, high = rows[floors - 1][1] - 0.12; for (const c of columns) {
        const P: V[] = [f.p(c - W, 0, 0), f.p(c - W * 0.56, 0, D), f.p(c + W * 0.56, 0, D), f.p(c + W, 0, 0)], tr: V[] = [f.p(c - W - 0.1, 0, 0), f.p(c - W * 0.6, 0, D + 0.12), f.p(c + W * 0.6, 0, D + 0.12), f.p(c + W + 0.1, 0, 0)];
        for (let k = 0; k < 3; k++) { const g = new Face(P[k], P[k + 1], f.ground); panel(m, g, 0, g.len, rows.map(([y0, y1], i) => [i ? y0 : low, i === floors - 1 ? high : y1]), [g.len / 2], st, wall, r, [k === 1 ? 0.92 : 0.5, st.win[1]]); const band = new Face(tr[k], tr[k + 1], f.ground); for (const y of [low - 0.14, high]) band.rect(m, 0, y, band.len, y + 0.2, 0, plain); for (let i = 1; i < floors; i++) g.bar(m, 0, rows[i][0] - 0.09, g.len, rows[i][0] + 0.06, 0, 0.05, plain); }
        const lid = (y: number, up: boolean) => { const q = tr.map((t): V => [t[0], y, t[2]]); if (up) m.quad(q[0], q[1], q[2], q[3], { layer: "slate" }); else m.quad(q[3], q[2], q[1], q[0], plain); }; lid(low - 0.14, false); lid(high + 0.2, true);
      }
    } else panel(m, f, 0, L, rows, centres, st, wall, r);
  }
  f.bar(m, 0, v0 + gf - 0.1, L, v0 + gf + 0.1, 0, 0.13, plain);
  const eaves = st.roof === "gable" ? 0.12 : 0.3; f.bar(m, -0.05, top - 0.42, L + 0.05, top - 0.12, 0, 0.2, plain); f.bar(m, -0.08, top - 0.12, L + 0.08, top + 0.1, -0.3, eaves + 0.22, plain); if (st.ornate > 0.45) for (let u = 0.3; u < L - 0.1; u += 0.62) f.bar(m, u, top - 0.4, u + 0.16, top - 0.12, 0.2, 0.36, plain);
  // The other sides. Exposed ones get windows too.
  const side = (x: V, y: V, seen: boolean) => { const g = new Face(x, y, lo); if (seen) { const k = Math.max(1, Math.floor(g.len / (st.pitch + 0.5))); g.rect(m, 0, deep, g.len, v0, 0.02, foot, [0, deep - lo, g.len, v0 - lo]); panel(m, g, 0, g.len, [[v0, v0 + gf], ...rows], Array.from({ length: k }, (_, i) => ((i + 0.5) / k) * g.len), st, wall, r); g.bar(m, 0, top - 0.42, g.len, top - 0.12, 0, 0.2, plain); } else if (open.land) { const { plan } = open.land; plan.later.push(() => party(m, g, deep, lo, top, st, glow, (x, z) => plan.topAt(x, z))); } };
  side(p.b, p.c, !!open.right); side(p.d, p.a, !!open.left); const back = new Face(p.c, p.d, lo); back.rect(m, 0, deep, back.len, top, 0, { kind: "far", layer: st.wall, tint: st.tint, p: Math.floor(r() * 250) }, whole(back.len, deep - lo, top - lo));
  roof(m, p, top, st, r, lo);
  if (floors > 1 && r() < 0.3) { const u = 0.35 + (r() < 0.5 ? 0 : L - 0.7); f.bar(m, u - 0.05, v0, u + 0.05, top - 0.4, 0.02, 0.12, { kind: "metal", p: 60, q: 150, tint: st.trim }); }
  return top;
}
/** A side wall next to other houses. Whatever shows of it has a few small windows, a brick foot, a drainpipe, or an old painted advertisement. */
function party(m: Mesher, g: Face, deep: number, lo: number, top: number, st: Style, light: number, height: (x: number, z: number) => number) {
  const r = rng(Math.abs(Math.round(g.a[0] * 13 + g.a[2] * 7)) + 1), wants = g.len > 7 && top - lo > 9 && r() < 0.4;
  // An advertisement goes only where the whole of it can be seen over whatever stands next door.
  let sign: [number, number, number] | null = null; for (const w of [8.5, 7, 5.6, 4.4]) for (const at of [0.5, 0.35, 0.65]) { const h = w * 0.3, c = g.len * at, y = top - 1.2 - h; if (!wants || sign || c - w / 2 < 0.8 || c + w / 2 > g.len - 0.8) continue; let clear = true; for (let u = c - w / 2 - 0.4; u <= c + w / 2 + 0.4; u += 0.5) for (const e of [0.7, 1.6, 3]) { const p = g.p(u, 0, e); if (height(p[0], p[2]) > y - 0.4) clear = false; } if (clear) sign = [c, w, y]; }
  const seed = Math.floor(r() * 250); g.rect(m, 0, deep, g.len, top, 0, { kind: "far", layer: st.wall, tint: st.tint, p: seed, q: sign ? 2 : 1, light }, whole(g.len, deep - lo, top - lo));
  g.rect(m, 0, deep, g.len, lo + 0.7, 0.03, { layer: "darkBrick", tint: 0xbdb2a8, kind: "wall" }, [0, deep - lo, g.len, 0.7]); g.rect(m, 0, top - 0.3, g.len, top, 0.05, { layer: "plaster", tint: st.trim });
  if (sign) { const [c, w, y] = sign; g.rect(m, c - w / 2, y, c + w / 2, y + w * 0.3, 0.015, { kind: "mural", layer: st.wall, tint: st.tint, p: seed }, signAt(Math.floor(r() * 24))); }
  if (r() < 0.6) { const u = r() < 0.5 ? 0.5 : g.len - 0.5; g.bar(m, u - 0.05, lo, u + 0.05, top - 0.3, 0.03, 0.13, { kind: "metal", p: 60, q: 150, tint: st.trim }); }
}
function roof(m: Mesher, p: Plot, top: number, st: Style, r: () => number, lo: number) {
  const at = (q: V, y: number): V => [q[0], y, q[2]], A = at(p.a, top), B = at(p.b, top), Cc = at(p.c, top), D = at(p.d, top), tile: Skin = { layer: st.roofLayer, tint: 0xffffff };
  if (st.roof === "gable") {
    const deep = Math.hypot(...sub(D, A)), rise = deep * 0.3, out = 0.4, back = norm(sub(D, A)), M0 = lerp3(A, D, 0.5), M1 = lerp3(B, Cc, 0.5), r0: V = [M0[0], top + rise, M0[2]], r1: V = [M1[0], top + rise, M1[2]], drop = (out / (deep / 2)) * rise, L = Math.hypot(...sub(B, A)), sl = Math.hypot(deep / 2 + out, rise);
    const e = (q: V, k: number): V => [q[0] + back[0] * k, top - drop + 0.1, q[2] + back[2] * k]; m.quad(e(A, -out), e(B, -out), r1, r0, tile, [0, 0, L, sl]); m.quad(e(Cc, out), e(D, out), r0, r1, tile, [0, 0, L, sl]);
    const w: Skin = { layer: st.wall, tint: st.tint, kind: "wall" }; m.peak(B, Cc, r1, w, 0, top - lo); m.peak(D, A, r0, w, 0, top - lo); m.tube([r0, r1], 0.12, { layer: st.roofLayer }, 5);
    const c = lerp3(r0, r1, 0.15 + r() * 0.7); m.block(c[0], top + rise - 0.7, c[2], 0.7, 1.7, 0.5, Math.atan2(p.b[2] - p.a[2], p.b[0] - p.a[0]), { layer: "brick" }, { layer: "concrete" });
  } else {
    m.quad(A, B, Cc, D, { layer: "asphaltFine", tint: 0xffffff, q: 1 }); const f = new Face(p.a, p.b), s: Skin = { layer: st.wall, tint: st.tint }; for (const [x, y] of [[p.b, p.c], [p.c, p.d], [p.d, p.a]] as const) { const g = new Face(x, y); g.bar(m, 0, top, g.len, top + 0.45, -0.22, 0, s); } f.bar(m, 0, top + 0.1, f.len, top + 0.45, -0.22, 0, s);
    const c = lerp3(lerp3(A, B, 0.25 + r() * 0.5), lerp3(D, Cc, 0.25 + r() * 0.5), 0.35 + r() * 0.3), yaw = Math.atan2(f.d[2], f.d[0]); if (r() < 0.55) m.block(c[0], top, c[2], 2.3, 2.3, 2.6, yaw, s, { layer: "concrete" }); else if (r() < 0.35) tank(m, c); else for (let k = 0; k < 3; k++) { const x = c[0] + (r() - 0.5) * 3, z = c[2] + (r() - 0.5) * 3; m.block(x, top, z, 0.82, 0.72, 0.62, yaw, { kind: "metal", p: 120, q: 130, tint: 0x8d9290 }); m.block(x, top + 0.72, z, 0.98, 0.07, 0.78, yaw, { kind: "metal", p: 120, q: 130, tint: 0xa8aaa8 }); }
  }
}
function tank(m: Mesher, c: V) { const w: Skin = { kind: "wood", tint: 0x6d5646, p: 14 }, k = 12, R = 1.15; for (const [x, z] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) m.tube([[c[0] + x * 0.75, c[1], c[2] + z * 0.75], [c[0] + x * 0.75, c[1] + 2, c[2] + z * 0.75]], 0.06, { kind: "metal", p: 120, q: 170, tint: 0x4a4440 }); for (let i = 0; i < k; i++) { const a = (i / k) * 6.283, b = ((i + 1) / k) * 6.283, q = (t: number, y: number): V => [c[0] + Math.cos(t) * R, c[1] + y, c[2] + Math.sin(t) * R]; m.quad(q(b, 2), q(a, 2), q(a, 4), q(b, 4), w, [i * 0.6, 0, i * 0.6 + 0.6, 2]); const t: V = [c[0], c[1] + 4.9, c[2]]; m.quad(q(b, 4), q(a, 4), t, t, { layer: "slate" }); } }

/** Rows of houses along any route, as deep as there is room for. */
export function row(land: Land, pick: (x: number, z: number, s: number) => Mesher, r: Route, side: 1 | -1, from: number, to: number, lat: (s: number) => number, zone: (s: number) => string, seed: number, o: { floors: [number, number]; depth?: number; ground?: (s: number, x: number, z: number) => number; ends?: boolean; bare?: boolean; minDepth?: number; sink?: number }) {
  const rand = rng(seed); let s = from, first = true;
  while (s < to - 4) {
    const z = zone(s); let w = z === "market" ? 6.5 + rand() * 4.5 : z === "steep" ? 6.8 + rand() * 3 : 6.5 + rand() * 5; if (to - s - w < 5) w = to - s; const e = Math.min(to, s + w), pt = (q: number, l: number): V => { const v = { x: 0, y: 0, z: 0 }; r.point(q, side * l, v); return [v.x, v.y, v.z]; };
    const l0 = lat(s + 0.05), l1 = lat(e - 0.05), near = side > 0 ? pt(e, l1) : pt(s, l0), far = side > 0 ? pt(s, l0) : pt(e, l1); let depth = (o.depth ?? 12) * (0.85 + rand() * 0.3), done = false;
    for (; depth >= (o.minDepth ?? 4.5); depth -= 1.2) {
      const a = near, b = far, c = side > 0 ? pt(s, l0 + depth) : pt(e, l1 + depth), d = side > 0 ? pt(e, l1 + depth) : pt(s, l0 + depth), back = (q: V, k: V): V => lerp3(q, k, 0.06);
      if (!land.plan.fits(back(a, c), back(b, d), back(c, a), back(d, b))) continue;
      land.plan.fill(a, b, c, d); const g = (q: V, t: number) => o.ground?.(t, q[0], q[2]) ?? q[1], ga = g(a, side > 0 ? e : s) - (o.sink ?? 0), gb = g(b, side > 0 ? s : e) - (o.sink ?? 0), mid = lerp3(a, c, 0.5), n = Math.round(mix(o.floors[0], o.floors[1], rand()));
      const top = house(pick(mid[0], mid[2], s), { a, b, c, d, ga, gb }, n, z, rand, { left: o.ends && (side > 0 ? e >= to - 0.1 : first), right: o.ends && (side > 0 ? first : e >= to - 0.1), bare: o.bare, land }); land.plan.raise(a, b, c, d, top); done = true; break;
    }
    void done; first = false; s = e;
  }
}

/** Houses seen from afar: right outline and windows, no detail. */
export function farHouse(m: Mesher, x: number, z: number, y: number, w: number, d: number, h: number, yaw: number, r: () => number, foot = 5) {
  const [wall, tint] = WALLS[Math.floor(r() * WALLS.length)], c = Math.cos(yaw), q = Math.sin(yaw), P = (a: number, b: number): V => [x + (c * a * w) / 2 - (q * b * d) / 2, y, z + (q * a * w) / 2 + (c * b * d) / 2], a = P(-1, 1), b = P(1, 1), cc = P(1, -1), dd = P(-1, -1), s: Skin = { kind: "far", layer: wall, tint, p: Math.floor(r() * 250) };
  for (const [i, j] of [[a, b], [b, cc], [cc, dd], [dd, a]] as const) { const f = new Face(i, j); f.rect(m, 0, y - foot, f.len, y + h, 0, s, whole(f.len, -foot, h)); }
  const T = (v: V, k = 0): V => [v[0], y + h + k, v[2]]; if (r() < 0.6) { const rise = d * 0.28, r0 = T(lerp3(a, dd, 0.5), rise), r1 = T(lerp3(b, cc, 0.5), rise), t: Skin = { layer: r() < 0.65 ? "clayRoof" : "slate" }, sl = Math.hypot(d / 2, rise), up = (v: V, o: V): V => { const k = norm(sub(v, o)); return [v[0] + k[0] * 0.4, y + h - 0.2, v[2] + k[2] * 0.4]; }; m.quad(up(a, dd), up(b, cc), r1, r0, t, [0, 0, w, sl]); m.quad(up(cc, b), up(dd, a), r0, r1, t, [0, 0, w, sl]); const w0: Skin = { ...s, q: 2 }; m.peak(T(b), T(cc), r1, w0, 0, h); m.peak(T(dd), T(a), r0, w0, 0, h); }
  else { m.quad(T(a), T(b), T(cc), T(dd), { layer: "asphaltFine", tint: 0xffffff, q: 1 }); if (r() < 0.5) m.block(x, y + h, z, 2.4, 2.2, 2.6, yaw, { layer: wall, tint }, { layer: "concrete" }); }
}
