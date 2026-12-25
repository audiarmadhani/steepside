import { profile } from "../../sim/course";
import type { Route } from "../../sim/route";
import { clamp, mix, noise, rng, smooth } from "../../sim/math";
import { lerp3, type Mesher, type Skin, type V } from "../../world/mesher";
import { pt } from "../../world/works";
import type { Site } from "../../world/world";
import { BOB, CAVE, DROP, MARKS as M, ROOF, SHEDS } from "./course";
import { BEAM, cap, DIRTY, Frame, GREY, icicles, PACKED, sheet, SNOW, WALL } from "./kit";
import type { Alps } from "./terrain";

type At = Site<Alps>;
const after = new WeakMap<object, Mesher>();
/** The piece of street at a place. Pieces are 110 m long and take their light from their middle, so what lies in the open right after the gallery gets a piece of its own. */
export const section = (site: At) => (s: number): Mesher => { const end = (Math.floor(M.out / 110) + 1) * 110; if (s < M.out || s >= end) return site.road(s); let m = after.get(site); if (!m) { const q = pt(site.course.main, (M.out + end) / 2, 0, 3.4); after.set(site, (m = site.cell(q[0], q[1], q[2], (end - M.out) / 2))); } return m; };
/** Runs over a route in pieces that belong to one mesher. */
export const pieces = (site: At, r: Route, from: number, to: number, f: (m: Mesher, a: number, b: number) => void, len = 40) => { const main = r === site.course.main; for (let a = from; a < to - 0.01;) { const b = Math.min(to, main ? Math.min(a < M.out ? M.out : 1e9, (Math.floor(a / 110) + 1) * 110) : a + len), p = r.near((a + b) / 2); f(main ? section(site)(a) : site.pick(p.x, p.z), a, b); a = b; } };

/** Snow beside the road: walls where it was ploughed out, low banks elsewhere, falling away with the land outside. */
export function flanks(site: At) {
  const { land, course: { main } } = site, { sides } = land;
  /** Walls run out before a mouth or a bridge instead of ending in a cut. */
  const tail = (s: number, side: number) => { let d = Math.min(9, s < M.larch ? Math.abs(M.bridge - 3 - s) : Math.min(s - M.larch - 3, M.lake + 6 - s)); for (let q = 0; q < d; q += 1) if (sides.space(s - q, side) < 3.6 || sides.space(s + q, side) < 3.6) d = q; return smooth(0, 9, d); };
  /** At a mouth the skirt also draws in, to a point. */
  const wide = (s: number, side: number) => { for (let q = 0; q < 7; q += 0.5) if (sides.space(s - q, side) < 3.6 || sides.space(s + q, side) < 3.6) return 0.06 + 0.94 * smooth(0, 7, q); return 1; };
  for (const side of [-1, 1]) for (let from = 0; from < M.lake + 6;) {
    if (from >= M.bridge - 3 && from < M.larch + 3) { from = M.larch + 3; continue; } const to = Math.min(from + 22, from < M.out ? M.out : from < M.bridge ? M.bridge - 3 : M.lake + 6), sheets: V[][][] = [[]];
    for (let s = from; ; s = Math.min(to, s + 1.1)) {
      const p = main.near(s), e = p.half + (side < 0 ? p.walkL : p.walkR) + 0.22, w = sides.wall(s, side) * mix(0.06, 1, tail(s, side)), open = sides.space(s, side), slim = wide(s, side), o = { x: 0, y: 0, z: 0 }, n1 = noise(s * 0.42 + side * 3, 1) - 0.5, n2 = noise(s * 0.9, 5 + side) - 0.5, n3 = noise(s * 0.17, 9 + side) - 0.5, k = smooth(0.35, 1.1, w), village = s > M.out + 26 && s < M.bridge ? 1 : 0;
      if (open < 3.6) { if (sheets[sheets.length - 1].length) sheets.push([]); if (s >= to) break; continue; } const rows = sheets[sheets.length - 1];
      // How far out, how high as a share of the wall, and height by itself where there is none.
      const shape: [number, number, number][] = [[0, 0, -0.03], [0.1 + 0.1 * n2, 0.16, 0.06], [0.26 + 0.18 * n1, 0.42, 0.12], [0.36 + 0.3 * n2, 0.68, 0.17], [0.5 + 0.34 * n1, 0.88, 0.2], [0.8 + 0.3 * n1, 1.0, 0.21], [1.35 + 0.3 * n3, 1.06 + 0.05 * n1, 0.17], [2.3, 1.05, 0.05], [3.5, 1.02, 0], [5, 0, 0], [7.2, 0, 0]];
      rows.push(shape.map(([d, a, b], i): V => { const out = Math.min(d * slim, Math.max(0.05, open - 0.5)); main.point(s, side * (e + out), o); const ground = land.height(o.x, o.z), y0 = p.y + p.tilt * side * (e + Math.min(out, 1)) + (main.height(s) - p.y), own = y0 + mix(b + n2 * 0.1 * (i > 1 ? 1 : 0) * (1 - village), w * a, k), t = i > 8 ? 1 : i < 6 ? 0 : (i - 5) / 3.4; return [o.x, i > 9 ? ground - 0.4 : mix(own, k > 0.3 ? Math.max(ground, own - 0.5) : ground + 0.04, t * (i > 8 ? 1 : 0.9)) - (out < d * slim - 0.4 ? 0.3 : 0), o.z]; })); if (s >= to) break;
    }
    const m = section(site)(from + 0.5); for (const rows of sheets) if (rows.length > 1) sheet(m, rows, (_, k) => (k < 1 ? DIRTY : k < 2 ? GREY : k < 6 ? WALL : SNOW), (_, k, p) => { const q = main.locate(p[0], p[2], (from + to) / 2); return [5000 + q.s, k < 7 ? p[1] - main.height(q.s) : 9]; }, side < 0); from = to;
  }
}

/** Ice on the road: a dark sheet with a white, frozen edge, so that it is seen in time. */
export function icePatches(site: At) {
  for (const q of site.course.patches) {
    if (q.kind !== "ice" || q.half === undefined) continue; const { main } = site.course, m = site.road(q.s0), mid = q.lat ?? 0, H = q.half, n = Math.ceil((q.s1 - q.s0) / 0.22), rim = (s: number, e: number) => Math.sqrt(Math.max(0, 1 - Math.abs(((s - q.s0) / (q.s1 - q.s0)) * 2 - 1) ** 2.6)) * (0.74 + 0.34 * noise(s * 0.24 + e * 7, q.s0) + 0.12 * noise(s * 0.6 + e * 5, q.s0 + 3) + 0.05 * noise(s * 2.1 + e * 9, q.s0));
    const rows = (g: number, up: number, ks: number[]) => Array.from({ length: n + 1 }, (_, i) => { const s = mix(q.s0 - g, q.s1 + g, i / n); return ks.map((k): V => { const l = mid + k * (H * rim(clamp(s, q.s0, q.s1), Math.sign(k)) + g * Math.min(1, Math.abs(k)) * Math.max(0.12, 1.7 * noise(s * 0.45 + Math.sign(k) * 3, 5) - 0.3 + 0.3 * noise(s * 1.7, 8 + Math.sign(k)))), e = main.near(s).half; return pt(main, s, clamp(l, -e - 0.6, e + 0.6), up + (Math.abs(l) > e ? 0.05 : 0)); }); });
    sheet(m, rows(0.42, 0.008, [-1, -0.6, 0, 0.6, 1]), GREY); sheet(m, rows(0, 0.014, [-1, -0.6, -0.2, 0.2, 0.6, 1]), { kind: "ice", p: 120, q: 0, tint: 0xf4f9ff });
  }
}

/** The surface of a side way. Where it meets the main road it stops at the edge of the asphalt, torn by `torn` metres, instead of in steps. */
export function deck(site: At, m: Mesher, r: Route, a: number, b: number, step: number, ts: number[], skin: Skin, up: number, torn: number, lift = 0) {
  const { land, course: { main } } = site; let rows: V[][] = []; const done = () => { if (rows.length > 1) sheet(m, rows, skin); rows = []; };
  for (let s = a; ; s = Math.min(b, s + step)) {
    const p = r.near(s), free = (l: number) => { const v = pt(r, s, l), q = land.onMain(v[0], v[2]), rise = q ? Math.abs(v[1] + profile(r, s, l) - q.y) : 9; if (!q || rise > (torn ? 1.2 : up)) return true; /* It grows out over the asphalt from a point. */ const rag = 0.1 + 0.9 * noise(q.s * 0.33, 3) + 0.22 * noise(q.s * 1.4, 7), grow = Math.max(0, Math.min(s, r.length - s) - 2) * 0.24; return Math.abs(q.lat) > main.near(q.s).half + 0.03 - torn * Math.max(rag, grow * smooth(0.05 * up, 0.9 * up, rise) * (0.85 + 0.3 * noise(q.s * 0.22, 11)) + 0.2 * noise(q.s * 1.4, 7)); };
    let lo = -p.half, hi = p.half; const d = p.half / 48; if (!free(lo) || !free(hi)) { while (lo < p.half && !free(lo)) lo += d; hi = lo; while (hi < p.half && free(hi + d)) hi += d; }
    { const t = Math.min(s, r.length - s) / 3 + 0.03; if (t < 1) { const c = (lo + hi) / 2, w = Math.sqrt(t); lo = c + (lo - c) * w; hi = c + (hi - c) * w; } }
    if (hi - lo < 0.15) done(); else rows.push(ts.map((t): V => { const l = mix(lo, hi, (t + 1) / 2), v = pt(r, s, l, profile(r, s, l) + lift), q = torn ? land.onMain(v[0], v[2]) : null; return q && Math.abs(q.lat) < main.near(q.s).half && Math.abs(q.y - v[1]) < up ? [v[0], Math.max(v[1], q.y + 0.012), v[2]] : v; })); if (s >= b) break;
  } done();
}
/** Low heaps that lie where the trodden snow beside the road ends at a mouth. */
export function heaps(site: At, at: [s: number, lat: number][]) {
  for (const [s, lat] of at) { const { main } = site.course, L = 2.6, W = 1.25; sheet(site.road(s), Array.from({ length: 11 }, (_, i) => Array.from({ length: 9 }, (_, k) => { const z = i / 5 - 1, x = k / 4 - 1, u = Math.max(0, 1 - x * x) * Math.max(0, 1 - z * z), v = pt(main, s + z * L * (1 + 0.2 * noise(x * 2 + s, 1)), lat + x * W * (1 + 0.3 * noise(z * 2.3 + s, 4)), 0); return [v[0], v[1] - 0.4 + 0.72 * u ** 0.45 * (0.7 + 0.6 * noise(x * 1.7 + s, z * 2.1)), v[2]] as V; })), { ...SNOW, p: 16, q: 60 }); }
}
/** The wedge of snow between the road and a side way of ice, from where they part to where each has its own bank. */
export function wedges(site: At) {
  const { land, course: { main, routes, forks } } = site; for (const k of [CAVE, BOB]) for (const [from, dir] of [[0, 1], [routes[k].length, -1]] as const) {
    const w = routes[k], f = forks[k - 1], hint = dir > 0 ? f.from : f.to, e = Math.sign(main.locate(w.near(from + dir * 20).x, w.near(from + dir * 20).z, hint + dir * 20).lat), rows: V[][] = []; let end = 0;
    for (let i = 0; i < 90; i++) { const s = from + dir * i * 0.8, b = pt(w, s, -e * (w.near(s).half - 0.04), profile(w, s, w.near(s).half)), q = main.locate(b[0], b[2], hint + dir * i * 0.8), p = main.near(q.s), edge = p.half + (e < 0 ? p.walkL : p.walkR) - 0.1, gap = Math.abs(q.lat) - edge; if (gap < 0.12) continue; if (gap > 4.5 || end) end += 0.25; const a = pt(main, q.s, e * edge, 0.17), n = noise(s * 0.5, k);
      rows.push([0, 0.12, 0.3, 0.5, 0.7, 0.88, 1].map((t): V => { const x = mix(a[0], b[0], t), z = mix(a[2], b[2], t), hump = Math.sin(t * 3.1416) * Math.min(0.55, gap * 0.28) * (0.65 + 0.7 * n), y = mix(a[1], b[1] + 0.03, smooth(0, 1, t)) + hump; return [x, (t > 0 && t < 1 ? Math.max(y, Math.min(land.height(x, z) + 0.06, y + 0.8)) : y) - end * end * 0.9, z]; })); if (end >= 1) break; }
    if (rows.length > 1) sheet(site.pick(w.near(from + dir * 24).x, w.near(from + dir * 24).z), rows, SNOW, undefined, (e < 0) !== (dir < 0)); }
}
const FLAT = [-1, -0.8, -0.6, -0.4, -0.2, 0, 0.2, 0.4, 0.6, 0.8, 1];
/** The trodden snow of a side way. */
export const trodden = (site: At, m: Mesher, r: Route, a: number, b: number, skin: Skin) => deck(site, m, r, a, b, 0.75, FLAT, skin, 0.3, 0.7, 0.01);

/** Straight down between two hairpins on packed snow. Where it runs out over the road below it is shored up with logs. */
export function steepCut(site: At) {
  const r = site.course.routes[DROP], n = r.length, e = n - 1, { land } = site, logs: Skin = { layer: "brick", tint: 0xffffff }, rr = rng(4);
  pieces(site, r, 0, n, (m, a, b) => { trodden(site, m, r, a, b, PACKED); bank(site, m, r, a, b, 0.75, 14, n - 16); }, 30);
  /** How deep the shoring goes at a point of the edge: to the road, or into the snow. */
  const foot = (v: V) => { const q = land.onMain(v[0], v[2]); return q && v[1] > q.y ? q.y - 0.15 : Math.min(v[1] - 0.1, land.carved(v[0], v[2]) - 0.5); }, m = site.pick(r.near(e).x, r.near(e).z), H = r.near(e).half;
  const wall = (top: V[], flip: boolean, away: V) => { if (top.length < 2) return; let d = 0; const run = top.map((v, i) => (i ? (d += Math.hypot(v[0] - top[i - 1][0], v[2] - top[i - 1][2])) : 0)), at = (v: V, o: number, y: number): V => [v[0] + away[0] * o, v[1] + y, v[2] + away[2] * o]; sheet(m, [top.map((v) => at(v, 0, 0.02)), top.map((v): V => [v[0] + away[0] * 0.18, foot(v), v[2] + away[2] * 0.18])], logs, (_, k, p) => [p[1] / 1.5, run[k] / 1.5], flip);
    sheet(m, [[-0.55, 0], [-0.25, 0.09], [0.1, 0.13], [0.3, 0.06], [0.34, -0.1], [0.2, -0.16]].map(([o, y]) => top.map((v, i) => at(v, o, y + 0.05 * noise(run[i] * 1.3, o * 3)))), SNOW, undefined, flip); top.forEach((v, i) => { const g = at(v, 0.26, 0); if (i % 2 || v[1] - foot(v) < 0.4 || v[1] - land.carved(g[0], g[2]) < 0.6) return; m.block(g[0], foot(v), g[2], 0.2, v[1] - foot(v) - 0.05, 0.2, r.near(e).heading, BEAM); }); };
  for (const side of [-1, 1]) { const top: V[] = []; for (let s = 40; s <= e + 0.01; s += 1.2) { const v = pt(r, Math.min(s, e), side * r.near(s).half), q = land.onMain(v[0], v[2]); if (s > n - 13 && v[1] - (q ? q.y : land.carved(v[0], v[2])) > 0.8) top.push(v); else top.length = 0; } const p = r.near(e); top.push(pt(r, e, side * H)); wall(top, side > 0, [side * p.rx, 0, side * p.rz]); }
  { const p = r.near(e), top = Array.from({ length: 7 }, (_, k) => pt(r, e, mix(-H, H, k / 6))); wall(top, false, [p.fx, 0, p.fz]); icicles(m, pt(r, e + 0.36, -H, -0.1), pt(r, e + 0.36, H, -0.1), rr, 0.6, 0.14); }
}
/** Low snow banks on both sides of a side way, joining it to the land. */
export function bank(site: At, m: Mesher, r: Route, a: number, b: number, h: number, from: number, to: number, apart = 0) {
  const { land, course: { main } } = site, /** The road itself is left free. On its edge the snow lies on top. */ over = (o: { x: number; z: number }, y: number, up: number) => { const q = land.onMain(o.x, o.z); return !!q && Math.abs(q.lat) < main.near(q.s).half + 0.1 && y - q.y > -0.9 && y - q.y < up; }, high = r === site.course.routes[SHEDS] ? 9 : 6; for (const side of [-1, 1]) { let rows: V[][] = []; const done = () => { if (rows.length > 1) sheet(m, rows, SNOW, undefined, side < 0); rows = []; }; /** Close to the road the wedges lie there instead. */ const near = (s: number, side: number) => { if (!apart || (s > 60 && s < r.length - 60)) return false; const v = pt(r, s, side * r.near(s).half), q = land.onMain(v[0], v[2]), p = q && main.near(q.s); return !!q && !!p && Math.abs(q.lat) < p.half + (q.lat < 0 ? p.walkL : p.walkR) + apart; }; for (let s = a; ; s = Math.min(b, s + 1.5)) { const p = r.near(s), n1 = noise(s * 0.37 + side, 4) - 0.5, o = { x: 0, y: 0, z: 0 }; let gone = 6; for (let q = -6; q <= 6; q += 1.5) { const t = clamp(s + q, 0, r.length); r.point(t, side * (r.near(t).half + 1), o); if (Math.abs(q) < gone && over(o, r.height(t), high)) gone = Math.abs(q); } const k = smooth(from - 6, from + 6, s) * smooth(to + 6, to - 6, s) * smooth(0, 6, gone), slim = 0.04 + 0.96 * smooth(0, 5, gone); r.point(s, side * (p.half + 1), o); if (over(o, r.height(s), high) || near(s, side) || (side > 0 && high > 6 && main.locate(o.x, o.z, M.leg5 + 6 + s).s > M.portal - 31)) { done(); if (s >= b) break; continue; } /** Nor does its foot reach the asphalt. */ let room = 4.4; for (let d = 0.4; d < 4.5; d += 0.4) { r.point(s, side * (p.half + d), o); const q = land.onMain(o.x, o.z); if (q && Math.abs(q.lat) < main.near(q.s).half + 0.3 && r.height(s) - q.y > 0.25) { room = d - 0.4; break; } } const thin = Math.min(1, room / 4.4); rows.push([[0, 0], [0.25, 0.45], [0.6, 0.85], [1.1, 1], [1.8, 0.85], [2.8, 0.4], [4.4, 0]].map(([d, t], i): V => { r.point(s, side * (p.half - 0.05 + d * (0.35 + 0.65 * k) * slim * thin), o); const edge = r.height(s) + p.tilt * side * p.half, own = edge + profile(r, s, side * p.half) + h * t * k * (1 + 0.6 * n1) - (1 - k) * 0.25 * Math.min(1, d), y = i > 3 ? mix(own, land.height(o.x, o.z) - (i > 5 ? 0.4 : 0), (i - 3) / 3) : own, q = land.onMain(o.x, o.z); return [o.x, q && Math.abs(q.y - own) < 0.9 ? Math.max(y, q.y + (Math.abs(q.lat) < main.near(q.s).half ? -0.05 : 0.17)) : y, o.z]; })); if (s >= b) break; } done(); }
}

const HOLLOW = [-1, -0.96, -0.9, -0.82, -0.72, -0.58, -0.4, -0.2, 0, 0.2, 0.4, 0.58, 0.72, 0.82, 0.9, 0.96, 1];
/** Across a hollow channel, from edge to edge. */
const across = (r: Route, s: number) => { const p = r.near(s); return HOLLOW.map((t) => pt(r, s, t * p.half, profile(r, s, t * p.half))); };
/** A channel of ice with a hollow cross-section. Where it lies on the main road the road is drawn instead. */
export function hollow(site: At, r: Route, from: number, to: number, skin: Skin, step = 1.2) {
  pieces(site, r, from, to, (m, a, b) => deck(site, m, r, a, b, step, HOLLOW, skin, 0.8, 0), 30);
}
/** The old bobsleigh run: worn ice between banks shored up with timber. */
export function bobRun(site: At) {
  const r = site.course.routes[BOB], n = r.length, rr = rng(12), { land } = site; hollow(site, r, 0, n, { kind: "ice", p: 185, q: 14, tint: 0xf4faff });
  pieces(site, r, 0, n, (m, a, b) => { bank(site, m, r, a, b, 0.42, 14, n - 14, 3.2);
    // On the outside of its bends the bank is boarded and higher.
    for (const side of [-1, 1]) { const rows: V[][] = []; const done = () => { if (rows.length > 1) for (const back of [false, true]) sheet(m, rows, { kind: "wood", tint: 0x7d6650, p: 18 }, (_, k, v) => [k * 0.45, v[0] + v[2]], side < 0 !== back); rows.length = 0; }; for (let s = a; s <= b; s += 1.5) { const p = r.near(s); let clear = 5; for (let q = -5; q <= 5; q++) { const t = clamp(s + q, 0, n), v = pt(r, t, side * (r.near(t).half + 0.5)); if (land.onMain(v[0], v[2])) clear = Math.min(clear, Math.abs(q)); } const out = clear < 1 ? 0 : (-Math.sign(p.curve) === side ? smooth(0.012, 0.03, Math.abs(p.curve)) : 0) * mix(0.35, 1, smooth(1, 5, clear)); if (out > 0.3) { const e = side * (p.half + 0.02), h = 0.95 * out; rows.push([[0, -0.1], [0.05, h * 0.35], [0.03, h * 0.7], [-0.06, h]].map(([d, y]) => pt(r, s, e + side * d, y))); if (Math.round(s / 1.5) % 2 === 0) { const x = pt(r, s, e + side * 0.12, -0.6), y = pt(r, s, e + side * 0.1, h + 0.12); m.tube([x, y], 0.06, { kind: "wood", tint: 0x5b4634, p: 12 }, 5, true); } } else done(); } done(); }
  }, 30); void rr;
}
/** The stream in the gorge: frozen, green and blue, under a roof of ice for a while. */
export function iceCave(site: At, from: number, to: number) {
  const r = site.course.routes[CAVE], n = r.length, rr = rng(31), blue = (q: number, p = 120): Skin => ({ kind: "ice", p, q, tint: 0xe6f6ff });
  hollow(site, r, 0, from, blue(20, 110)); hollow(site, r, to, n, blue(20, 110)); pieces(site, r, 0, from - 1, (m, a, b) => bank(site, m, r, a, b, 0.5, 14, n, 3.2), 30); pieces(site, r, to + 1, n, (m, a, b) => bank(site, m, r, a, b, 0.5, 0, n - 14, 3.2), 30);
  const hole = site.course.gaps.find((g) => g.route === CAVE), parts = 3, len = (to - from) / parts, K = 26, /** One place where the roof has fallen in. */ well = pt(r, from + 0.47 * (to - from), 0.6, 0), open = (v: V) => Math.hypot(v[0] - well[0], v[2] - well[2]) < 2.05 && v[1] > well[1] + 3, ice = blue(190, 60), bed: Skin = { ...blue(80, 90), tint: 0xb4cfdf }, lip = blue(60, 120), arch = (s: number, k: number, out: number): V => { const t = k / K, ang = Math.PI * t, p = r.near(s), ends = Math.max(smooth(from + 5, from, s), smooth(to - 5, to, s)), H = 4.5 + 1.5 * noise(s * 0.07, 2) + ends * 0.6 + out * 0.8, W = p.half + 0.35 + 0.8 * noise(s * 0.09, 6) + out, sc = out ? 0.5 * noise(s * 0.3, k * 0.4) : 0.55 * Math.abs(noise(k * 0.55 + s * 0.12, s * 0.23) - 0.5) + 0.28 * Math.sin(k * 1.3 + s * 0.5 + 2 * noise(s * 0.2, k * 0.2)) * Math.sin(ang); return pt(r, s, k === 0 && !out ? -p.half : k === K && !out ? p.half : -Math.cos(ang) * (W + sc), (k === 0 || k === K) && !out ? profile(r, s, p.half) - 0.05 : Math.sin(ang) ** 0.8 * (H + sc) + 0.35); };
  for (let j = 0; j < parts; j++) {
    const a = from + j * len, b = a + len, c = pt(r, (a + b) / 2, 0, 1.8), m = site.cell(c[0], c[1], c[2], len / 2 + 3), rows: V[][] = [], floor: V[][][] = [[]]; for (const s of [...new Set([...Array.from({ length: Math.ceil(b - a) }, (_, i) => a + i), b, ...(hole ? [hole.from, hole.to].filter((q) => q > a && q < b) : [])])].sort((x, y) => x - y)) { if (hole && s >= hole.to && s < hole.to + 0.01) floor.push([]); if (!hole || s <= hole.from || s >= hole.to) floor[floor.length - 1].push(across(r, s)); rows.push(Array.from({ length: K + 1 }, (_, k) => arch(s, k, 0))); } for (const q of floor) if (q.length > 1) sheet(m, q, bed); sheet(m, rows, ice, undefined, true, open);
    if (hole && hole.from > a && hole.from < b) crevasse(m, r, hole.from, hole.to);
    for (let i = 0; i < 9; i++) { const s = a + rr() * len, k0 = 8 + Math.floor(rr() * 7); for (let k = k0; k < k0 + 4; k++) icicles(m, arch(s, k, 0), arch(s + 0.3 * (k - k0), k + 1, 0), rr, 1.5, 0.15); } site.light(c[0], c[1] + 2.5, c[2], 13, [0.07, 0.24, 0.34]); }
  // From outside it is a long hump of snow, bare and blue here and there, that ends on the ground on both sides.
  const shell = (s: number) => { const row = Array.from({ length: K + 1 }, (_, k) => arch(s, k, 1.7)), foot = (e: number): V => { const v = pt(r, s, e * (r.near(s).half + 5.5 + 1.5 * noise(s * 0.1, e)), 0); return [v[0], site.land.carved(v[0], v[2]) - 0.5, v[2]]; }; return [foot(-1), ...row, foot(1)]; };
  pieces(site, r, from, to, (m, a, b) => { const rows: V[][] = []; for (let s = a; ; s = Math.min(b, s + 2)) { rows.push(shell(s)); if (s >= b) break; } sheet(m, rows, SNOW, undefined, false, (v) => Math.hypot(v[0] - well[0], v[2] - well[2]) < 2.3 && v[1] > well[1] + 3); }, 40); for (let k = 0; k < 5; k++) site.light(well[0], well[1] + 1.6, well[2], 5 + k, [0.5, 0.56, 0.62]);
  // The hole has a thick, thawed rim, over the edges of both.
  { const at = (i: number, R: number, out: number, dy: number): V => { const g = (i / 28) * 6.2832, k = R * (1 + (R < 2 ? 0.22 : 0.08) * (noise(Math.cos(g) * 1.6 + 4, Math.sin(g) * 1.6 + 4) - 0.5)), x = well[0] + Math.cos(g) * k, z = well[2] + Math.sin(g) * k, q = r.locate(x, z, from + 0.47 * (to - from)), W = r.near(q.s).half + 0.75 + out; return [x, arch(q.s, (K * Math.acos(clamp(-q.lat / W, -0.95, 0.95))) / Math.PI, out)[1] + dy, z]; };
    const m = site.pick(well[0], well[2]), rows = ([[3.1, 0, 0.05], [2.7, 0, -0.16], [2, 0, -0.2], [1.5, 0, 0], [1.32, 0, 0.6], [1.4, 1.7, -0.25], [1.75, 1.7, 0.22], [2.6, 1.7, 0.24], [3.4, 1.7, -0.15]] as const).map(([R, o, dy]) => Array.from({ length: 29 }, (_, i) => at(i % 28, R, o, dy))); sheet(m, rows, (j) => (j < 5 ? ice : SNOW)); for (let i = 0; i < 28; i += 1) if (i % 7 < 4) icicles(m, rows[2][i], rows[2][i + 1], rr, 1.1, 0.14); }
  // Its two mouths: thick lips of ice under the edge of that snow.
  for (const [s, dir] of [[from, -1], [to, 1]] as const) { const p = r.near(s), m = site.pick(p.x, p.z), inner = Array.from({ length: K + 1 }, (_, k) => arch(s, k, 0)), outer = shell(s).slice(1, -1), out = (v: V, d: number): V => [v[0] + p.fx * dir * d, v[1], v[2] + p.fz * dir * d], rows = [inner, inner.map((v, k) => out(lerp3(v, outer[k], 0.3), 0.55 + 0.3 * noise(k * 0.8, s))), inner.map((v, k) => out(lerp3(v, outer[k], 0.72), 0.6 + 0.3 * noise(k * 0.8, s))), outer]; sheet(m, rows, (j) => (j < 1 ? lip : j < 2 ? WALL : SNOW), undefined, dir > 0); for (let k = 6; k < K - 6; k++) icicles(m, out(inner[k], 0.25), out(inner[k + 1], 0.25), rr, 1.7, 0.13); }
}

/** A crack right across the floor of the ice: two broken walls that lean towards each other and go down into the blue. */
function crevasse(m: Mesher, r: Route, a: number, b: number) {
  const wall = (s: number, dir: number) => [0, 0.5, 1.3, 2.6, 4.6].map((d, j) => across(r, s).map((v, k): V => { const p = r.near(s), o = dir * ((j ? 0.25 : 0) + d * 0.42 + (j ? 0.5 * (noise(k * 0.7 + s, j * 1.3) - 0.5) : 0)); return [v[0] + p.fx * o, v[1] - d, v[2] + p.fz * o]; }));
  for (const [s, dir] of [[a, 1], [b, -1]] as const) sheet(m, wall(s, dir), (j) => ({ kind: "ice", p: 60, q: j < 2 ? 255 : 200 - j * 40, tint: j < 3 ? 0xd8f0ff : 0x7fb4d8 }), undefined, dir < 0);
  for (const e of [-1, 1]) sheet(m, [0, 0.5, 1.3, 2.6, 4.6].map((d, j) => [0, 0.25, 0.5, 0.75, 1].map((t, i): V => { const s = mix(a - 0.4, b + 0.4, t), w = r.near(s).half; return pt(r, s, e * (w - 0.02 + (j ? 0.3 * noise(i * 1.7, j + e) - 0.1 * j : 0)), profile(r, s, w) - d); })), (j) => ({ kind: "ice", p: 60, q: j < 2 ? 220 : 160 - j * 35, tint: j < 3 ? 0xc4e2f4 : 0x7fb4d8 }), undefined, e < 0);
  sheet(m, [a - 0.5, (a + b) / 2, b + 0.5].map((s) => across(r, s).map((_, k, all): V => { const v = lerp3(all[0], all[all.length - 1], (k / (all.length - 1)) * 1.2 - 0.1); return [v[0], v[1] - 4.6 + 0.6 * noise(k * 0.8, s), v[2]]; })), { kind: "ice", p: 20, q: 120, tint: 0x3d6f92 });
}
/** The wall that holds up the shed tops beside the road before the roof of the gallery begins, with snow and icicles over its edge. */
export function wing(site: At) {
  const { land, course: { main } } = site, { shelf } = land.sides, m = site.road(M.portal - 1), top: V[] = [], foot: V[] = [], lip: V[][] = []; let run = 0; const u: number[] = [];
  for (let s = M.portal - 32; s <= M.portal + 0.01; s += 1) { const p = main.near(s), q = shelf[Math.round(Math.min(s, M.portal - 1))]; if (!q) continue; const e = p.half + p.walkL, d = Math.max(q.a - 0.1, 0.35), k = smooth(M.portal - 33, M.portal - 18, s), y = q.up * k + 0.12 * k, t = pt(main, s, -(e + d), y); if (top.length) run += Math.hypot(t[0] - top[top.length - 1][0], t[2] - top[top.length - 1][2]); u.push(run); top.push(t); foot.push(pt(main, s, -(e + d) + 0.25, -0.5)); lip.push([[0.36, -0.2], [0.42, 0.05], [0.2, 0.24], [-0.3, 0.26], [-1.3, 0.1], [-2.6, -0.3]].map(([o, h]) => pt(main, s, -(e + d) + o, y + h * (0.8 + 0.4 * noise(s * 0.5, o))))); }
  sheet(m, foot.map((v, i) => [top[i], v]), { layer: "darkBrick", tint: 0xffffff, kind: "wall" }, (i, k) => [u[i], k ? 0 : top[i][1] - foot[i][1]]); sheet(m, lip, (_, k) => (k > 2 ? SNOW : WALL), undefined, true); const r = rng(41); for (let i = 14; i < top.length - 1; i += 2) icicles(m, lip[i][0], lip[Math.min(i + 2, lip.length - 1)][0], r, 1.3, 0.15);
}

/** Tall striped poles that show the plough where the road is, prints of animals beside them. */
export function poles(site: At) {
  const { land, course: { main } } = site, { sides } = land, r = rng(17);
  for (let s = 30; s < M.lake - 10; s += 24) { if (s > M.out + 20 && s < M.larch + 20) continue; for (const side of [-1, 1]) { if (sides.space(s, side) < 5) continue; const p = main.near(s), w = sides.wall(s, side), d = p.half + p.walkL + 0.9 + (w > 0.5 ? 0.35 : 0), a = pt(main, s, side * d, Math.max(-0.2, w - 0.6)), h = 2.2 + 0.2 * r(), lean = (r() - 0.5) * 0.12, m = site.road(s); for (let k = 0; k < 6; k++) { const y0 = (k / 6) * h, y1 = ((k + 1) / 6) * h; m.tube([[a[0] + lean * y0, a[1] + y0, a[2]], [a[0] + lean * y1, a[1] + y1, a[2]]], 0.026, { kind: "gloss", tint: k % 2 ? 0x1c1d1f : 0xb8542a, q: 110, layer: "plaster" }, 5, k === 5); } } }
  // One more where each side way parts from the road.
  site.course.forks.forEach((f, i) => { const w = site.course.routes[i + 1], q0 = w.near(20), e = Math.sign(main.locate(q0.x, q0.z, f.from + 20).lat); for (let s = f.from + 2; s < f.from + 60; s += 0.5) { const p = main.near(s), a = pt(main, s, e * (p.half + 1.1), 0), q = w.locate(a[0], a[2], s - f.from); if (Math.abs(q.lat) < w.near(q.s).half + 0.9 || Math.abs(w.height(q.s) - a[1]) > 3) continue; const m = site.road(s), y = land.height(a[0], a[2]) - 0.2; for (let k = 0; k < 7; k++) m.tube([[a[0], y + k * 0.36, a[2]], [a[0], y + (k + 1) * 0.36, a[2]]], 0.045, { kind: "gloss", tint: k % 2 ? 0x1c1d1f : 0xc25a2c, q: 110, layer: "plaster" }, 6, k === 6); break; } });
  // A hare and a fox have been out early.
  for (const [s0, lat0, dir, gap] of [[540, -14, 0.4, 0.9], [1190, 13, -0.7, 0.55], [2200, -10, 0.3, 0.9], [2560, 11, -0.35, 0.6], [2840, 13, -0.2, 0.9], [2900, -12, 0.25, 0.55]] as const) { let q = pt(main, s0, lat0), h = main.near(s0).heading + dir; for (let i = 0; i < 90; i++) { h += (r() - 0.5) * 0.16; q = [q[0] + Math.sin(h) * gap, 0, q[2] - Math.cos(h) * gap]; const y = Math.max(2.2, land.height(q[0], q[2])); if (!land.plan.free(q[0], q[2])) continue; const f = new Frame(site.pick(q[0], q[2], s0), [q[0], y + 0.025, q[2]], h); for (const [x, z, k] of gap > 0.7 ? [[-0.07, 0.18, 1.5], [0.07, 0.18, 1.5], [0, -0.05, 1], [0.02, -0.22, 1]] : [[i % 2 ? 0.05 : -0.05, 0, 1]]) f.quad([x - 0.03, 0, z - 0.045 * k], [x + 0.03, 0, z - 0.045 * k], [x + 0.03, 0, z + 0.045 * k], [x - 0.03, 0, z + 0.045 * k], { layer: "plaster", tint: 0x5f6f84, dry: true }); } } void cap;
}

/** Poles along both edges of the shed tops, and a pair of flags twelve metres before every hole. */
export function topPoles(site: At) {
  const w = site.course.routes[SHEDS], r = rng(29), gaps = site.course.gaps.filter((g) => g.route === SHEDS), red: Skin = { kind: "cloth", tint: 0xb8542a, p: 170, q: 0 }, put = (s: number, e: number, flag: boolean) => {
    const v = pt(w, s, e * (w.near(s).half + 0.35)), q = site.land.onMain(v[0], v[2]); if (q && Math.abs(q.y - v[1]) < 2) return; const m = site.pick(v[0], v[2]), h = flag ? 2.1 : 1.5 + 0.2 * r(), lean = (r() - 0.5) * 0.12, n = flag ? 1 : 5; for (let k = 0; k < n; k++) m.tube([[v[0] + lean * (k / n) * h, v[1] - (k ? 0 : 0.4) + (k / n) * h, v[2]], [v[0] + lean * ((k + 1) / n) * h, v[1] + ((k + 1) / n) * h, v[2]]], flag ? 0.03 : 0.028, flag ? { kind: "wood", tint: 0xa98f5e, p: 9 } : { kind: "gloss", tint: k % 2 ? 0x1c1d1f : 0xb8542a, q: 110, layer: "plaster" }, 5, k === n - 1);
    if (flag) { const p = w.near(s), P = (o: number, y: number): V => [v[0] + lean * h + p.rx * o * e, v[1] + y, v[2] + p.rz * o * e], c = [P(0, h - 0.62), P(0.78, h - 0.5), P(0.8, h - 0.06), P(0, h - 0.02)] as const; m.quad(c[0], c[1], c[2], c[3], red); m.quad(c[1], c[0], c[3], c[2], red); } };
  for (const e of [-1, 1]) { for (let s = 26; s < w.length - 12; s += 15) if (!gaps.some((g) => s > g.from - 15 && s < g.to + 2)) put(s, e, false); for (const g of gaps) put(g.from - 12, e, true); }
}

/** Bamboo sticks with a scrap of cloth along the side ways, and nets where they bend hard. */
export function sticks(site: At) {
  const r = rng(23), red: Skin = { kind: "cloth", tint: 0xb8542a, p: 170, q: 0 }; site.course.routes.forEach((w, ri) => { if (!ri || ri === SHEDS) return; for (let s = 22; s < w.length - 14; s += 13) { if (ri === CAVE && s > ROOF[0] - 10 && s < ROOF[1] + 10) continue; for (const e of [-1, 1]) { const p = w.near(s), l = e * (p.half + 0.62), a = pt(w, s, l, profile(w, s, p.half) - 0.3), q = site.land.onMain(a[0], a[2]); if (q && Math.abs(q.y - a[1]) < 1.2) continue; const m = site.pick(a[0], a[2]), h = 1.75 + 0.3 * r(), x = (r() - 0.5) * 0.25, top: V = [a[0] + x, a[1] + h, a[2]], d = 0.4 + 0.15 * r(); m.tube([a, top], 0.018, { kind: "wood", tint: 0xa98f5e, p: 9 }, 4); const f0: V = [top[0], top[1] - 0.3, top[2]], f1: V = [top[0] + d, top[1] - 0.24 - 0.1 * r(), top[2] + 0.12], f2: V = [f1[0], f1[1] + 0.22, f1[2]]; m.quad(f0, f1, f2, top, red); m.quad(f1, f0, top, f2, red); } } });
}
