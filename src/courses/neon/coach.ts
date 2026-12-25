import type { Route } from "../../sim/route";
import { rng } from "../../sim/math";
import { Face } from "../../world/houses";
import { type Mesher, type Skin, sub, type V } from "../../world/mesher";
import { CAST, sign, wideAt } from "./glow";
import { figure, grey, type Kit, lamp, pt, WARM } from "./kit";

/** What an end looks like: lamps that shine ahead, red ones behind, or a door to the next car. */
type End = "head" | "tail" | "next";
export interface Coach { /** Half its length and width, metres. */ L: number; w: number; body: number; band: number; seat: number; /** The end up the hill and the one down the hill. */ ends: [End, End]; /** The side its doors stand open on, and which windows are doors. */ side: 1 | -1; door: (i: number, n: number) => boolean; /** The board over the windscreen. */ board: number; dry?: boolean; seed: number }
/** A tram or a train car you can look into and through: walls with a thickness, open windows, seats, poles, people and a driver. Rigid, its floor 0.42 m up. */
export function coach(k: Kit, m: Mesher, g: Mesher, R: Route, s: number, lat: number, up: number, o: Coach) {
  const c = pt(R, s, lat, up), q = R.near(s), r = rng(o.seed), { L, w } = o, P = (d: number, l: number, h: number): V => [c[0] + q.fx * d + q.rx * l, c[1] + q.slope * d + h, c[2] + q.fz * d + q.rz * l], dry = o.dry, box = (u0: number, u1: number, l0: number, l1: number, h0: number, h1: number, t: Skin) => { const a = P(u0, Math.min(l0, l1), h0); m.box(a, sub(P(u1, Math.min(l0, l1), h0), a), [0, h1 - h0, 0], sub(P(u0, Math.max(l0, l1), h0), a), t, true); };
  const gloss = (tint: number, light = 0, inside = false): Skin => ({ kind: "gloss", p: 255, tint, q: 70, layer: "plaster", light, dry: dry || inside }), body = gloss(o.body), band = gloss(o.band), roof = gloss(0x4c5452), black = gloss(0x10161a), panel = gloss(0xb8ab90, 0.75, true), seat: Skin = { kind: "cloth", tint: o.seat, q: 0, p: 40, light: 0.7, dry: true }, steel: Skin = { ...grey, light: 0.6, dry: true };
  const nose = o.ends.map((e) => (e === "next" ? 0 : 1.2)), a = -L + nose[0], b = L - nose[1], n = Math.round((b - a) / 1.6), du = (b - a) / n;
  for (const e of [-1, 1] as const) { const x0 = e * (w - 0.07), x1 = e * w, open = (i: number) => i >= 0 && i < n && e === o.side && o.door(i, n);
    for (let i = 0; i < n; i++) { const u = a + i * du; if (open(i)) box(u, u + du, x0, x1, 0.35, 0.42, steel); else { box(u, u + du, x0, x1, 0.35, 1.1, body); box(u, u + du, x0, x1, 1.1, 1.3, band); if (!(open(i - 1) && i % 2)) { box(u + 0.05, u + du - 0.05, e * (w - 0.55), e * (w - 0.1), 0.42, 0.88, seat); box(u + 0.05, u + du - 0.05, e * (w - 0.2), e * (w - 0.1), 0.88, 1.36, seat); } } }
    for (let i = 0; i <= n; i++) { const u = a + i * du, d = open(i) || open(i - 1); box(u - 0.055, u + 0.055, x0, x1, d ? 0.42 : 1.3, 2.42, band); if (d) m.tube([P(u, e * (w - 0.5), 0.42), P(u, e * (w - 0.5), 2.58)], 0.022, steel, 6); }
    box(a, b, x0, x1, 2.42, 2.66, band); m.tube([P(a + 0.3, e * 0.55, 2.2), P(b - 0.3, e * 0.55, 2.2)], 0.018, steel, 5); m.tube([P(a + 0.2, e * 0.4, 2.55), P(b - 0.2, e * 0.4, 2.55)], 0.045, lamp(0xffe2b8, 90), 6); }
  const over = [[w, 2.66], [w * 0.8, 3], [-w * 0.8, 3], [-w, 2.66]] as const; for (let j = 0; j < 3; j++) { const [[l0, h0], [l1, h1]] = [over[j], over[j + 1]]; m.quad(P(a, l0, h0), P(b, l0, h0), P(b, l1, h1), P(a, l1, h1), roof); }
  m.quad(P(a, w - 0.05, 2.6), P(a, 0.05 - w, 2.6), P(b, 0.05 - w, 2.6), P(b, w - 0.05, 2.6), panel); box(a, b, 0.07 - w, w - 0.07, 0.34, 0.42, { layer: "tiles", tint: 0x6a6f6a, light: 0.6, dry: true }); box(a + 0.4, b - 0.4, -w * 0.82, w * 0.82, 0.06, 0.34, black);
  for (let i = 0; i < 4; i++) { const u = a + (0.12 + 0.24 * i + r() * 0.1) * (b - a), l = (r() - 0.5) * 0.7; figure(m, new Face(P(u, l - 0.5, 0), P(u, l + 0.5, 0)), 0.5, P(u, l, 0.42)[1], 0, r); }
  for (const e of [-1, 1] as const) { const kind = o.ends[e < 0 ? 0 : 1], face = (l0: number, l1: number, h0: number, h1: number, t: Skin, d = L, M = m, uv?: [number, number, number, number]) => { const [i, j] = e > 0 ? [l1, l0] : [l0, l1]; M.quad(P(e * d, i, h0), P(e * d, j, h0), P(e * d, j, h1), P(e * d, i, h1), t, uv); };
    if (kind === "next") { face(-w, w, 0.35, 2.66, body); face(-0.5, 0.5, 0.45, 2.4, black, L + 0.01); continue; }
    // The front narrows; its windscreen is open too, with the driver's place and a wall behind.
    const W = w * 0.8, z = L - 1.2, ring = (d: number, k0: number) => [[-w, 0.35], [-w, 1.1], [-w, 1.3], [-w, 2.42], [-w, 2.66], [-w * 0.8, 3], [w * 0.8, 3], [w, 2.66], [w, 2.42], [w, 1.3], [w, 1.1], [w, 0.35]].map(([l, h]) => P(e * d, l * k0, h)), rings = [ring(z, 1), ring(L - 0.5, 0.96), ring(L, 0.8)], look = [body, band, black, band, roof, roof, roof, band, black, band, body];
    for (let i = 0; i < 2; i++) for (let j = 0; j < 11; j++) { const [A, B] = e > 0 ? [rings[i], rings[i + 1]] : [rings[i + 1], rings[i]]; m.quad(B[j], A[j], A[j + 1], B[j + 1], look[j]); m.quad(A[j], B[j], B[j + 1], A[j + 1], { ...black, dry: true }); }
    face(-W, W, 0.35, 1.1, body); face(-W, W, 1.1, 1.3, band); for (const x of [-1, 1]) face(Math.min(x * W, x * 0.86), Math.max(x * W, x * 0.86), 1.3, 2.3, band); face(-W, W, 2.3, 2.66, band); { const [i, j] = e > 0 ? [1, -1] : [-1, 1]; m.quad(P(e * L, i * W, 2.66), P(e * L, j * W, 2.66), P(e * L, j * W * 0.8, 3), P(e * L, i * W * 0.8, 3), roof); }
    box(Math.min(e * z, e * (z - 0.06)), Math.max(e * z, e * (z - 0.06)), 0.07 - w, w - 0.07, 0.42, 2.6, { ...panel, light: 0.45 }); box(Math.min(e * z, e * (L - 0.05)), Math.max(e * z, e * (L - 0.05)), -W, W, 0.35, 0.42, black); box(Math.min(e * (L - 0.5), e * (L - 0.06)), Math.max(e * (L - 0.5), e * (L - 0.06)), -W + 0.05, W - 0.05, 0.42, 1.24, { ...black, light: 0.2 });
    m.tube([P(e * (z + 0.12), -0.5, 2.5), P(e * (z + 0.12), 0.5, 2.5)], 0.035, lamp(WARM, 70), 5, true); face(-0.05, 0.05, 1.3, 2.3, band); if (kind === "head") { const d = e * (z + 0.4); figure(m, new Face(P(d, -0.95, 0), P(d, 0.05, 0)), 0.5, P(d, -0.45, 0.42)[1], 0, r); }
    face(-0.64, 0.64, 2.32, 2.64, sign(120), L + 0.02, g, wideAt(o.board)); for (const l of [-0.68, 0.68]) { const h = P(e * (L + 0.02), l, 0.8); m.block(h[0], h[1], h[2], 0.26, 0.2, 0.1, q.heading, lamp(kind === "head" ? 0xffeccc : 0xff3a22, kind === "head" ? 150 : 90)); k.halo(P(e * (L + 0.5), l, 0.9), kind === "head" ? 1.8 : 1.1, kind === "head" ? [1, 0.88, 0.66] : [1.2, 0.2, 0.12], 0.18); } if (kind === "tail") k.light(P(e * (L + 1.4), 0, 0.8), 4, [1.2, 0.22, 0.12], 0.6); }
  for (let i = -1; i < 2; i++) for (const e of [-1, 1]) k.light(P(i * L * 0.66, e * (w + 1.1), 1.9), 4.2, CAST[2], 0.5);
  return P;
}
