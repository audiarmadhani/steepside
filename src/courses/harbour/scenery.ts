import { Color as Tint } from "three";
import { type Course, profile } from "../../sim/course";
import { clamp, fbm, mix, noise, rng, smooth } from "../../sim/math";
import type { Route } from "../../sim/route";
import { birds } from "../../world/birds";
import { Face, farHouse, row, type Yard } from "../../world/houses";
import { ground, Land, mainRoad, strip } from "../../world/land";
import { lerp3, norm, type Skin, sub, type V } from "../../world/mesher";
import { broad, bush, pine } from "../../world/plants";
import { sea } from "../../world/sea";
import { signAt } from "../../world/surface";
import { arrows, type Banks, boat, channel, crossStreets, gate, iron, pt, type Placed, rails, ramps, roofs, steps, tunnel } from "../../world/works";
import { guides } from "../../world/signs";
import type { Scenery, Site } from "../../world/world";
import { CANAL, ROOF, STAIRS } from "./course";

/** A long hill that falls towards the sea, with a harbour wall across its foot. */
class HarbourLand extends Land {
  private trend: Float32Array; private middle: Float32Array;
  /** Where the harbour wall stands. */
  readonly coast: number;
  constructor(course: Course) {
    const { main, zones } = course, end = zones.pier[0] + 60; super(course, { box: [-520, -2760, 1120, 2960], loose: (r, s) => r === ROOF || (!r && s > end), below: (r) => (r === CANAL ? 0.9 : 0.4) });
    this.coast = main.samples[zones.pier[0] + 52].z;
    // The hill's own fall towards the sea, and where the road runs across it, for every metre of the way.
    const n = this.plan.h + 400, sum = new Float32Array(n), mid = new Float32Array(n), c = new Float32Array(n);
    for (const p of main.samples) { const k = clamp(Math.round(-p.z), 0, n - 1); sum[k] += p.y; mid[k] += p.x; c[k]++; }
    let y = main.samples[0].y, x = 0; for (let k = 0; k < n; k++) { if (c[k]) { y = sum[k] / c[k]; x = mid[k] / c[k]; } sum[k] = y; mid[k] = x; }
    const blur = (a: Float32Array, r: number) => { const o = new Float32Array(n); let s = 0; for (let k = -r; k <= r; k++) s += a[clamp(k, 0, n - 1)]; for (let k = 0; k < n; k++) { o[k] = s / (2 * r + 1); s += a[clamp(k + r + 1, 0, n - 1)] - a[clamp(k - r, 0, n - 1)]; } return o; };
    this.trend = blur(blur(sum, 24), 24); this.middle = blur(blur(mid, 60), 60);
  }
  road(z: number) { return this.middle[clamp(Math.round(-z), 0, this.middle.length - 1)]; }

  override height(x: number, z: number): number {
    const { main, zones } = this.course, end = zones.pier[0] + 40, base = (zz: number) => (zz > 0 ? this.trend[0] + 90 * (1 - Math.exp(-zz / 260)) : this.trend[clamp(Math.round(-zz), 0, this.trend.length - 1)]);
    let w = 0, h = 0, near = 1e9; for (let i = 0; i <= end; i += 5) { const p = main.samples[i], d = (p.x - x) ** 2 + (p.z - z) ** 2; if (d < near) near = d; if (d > 40000) continue; const k = 1 / (d + 6) ** 2; w += k; h += k * (p.y - base(p.z)); }
    const d = Math.sqrt(near), off = x - this.road(z), rural = smooth(-1050, -850, z), side = off < 0 ? smooth(70, 420, -off) * 95 : -smooth(90, 430, off) * 130;
    let y = base(z) + (w ? (h / w) * Math.exp(-Math.max(0, d - 12) / 90) : 0) + side * mix(0.55, 1, rural) + (fbm(x * 0.011 + 5, z * 0.011) - mix(0.5, 0.66, rural)) * smooth(9, 80, d) * mix(8, 44, rural) + (fbm(x * 0.06, z * 0.06, 3) - 0.5) * smooth(8, 30, d) * mix(0.6, 5, rural);
    // The hill to the right comes down to the water in a slope with room for bushes and trees, not in one cut.
    y = mix(y, Math.min(y, 1.9 + Math.max(0, z - this.coast - 6) * (0.34 + 0.2 * fbm(x * 0.02, z * 0.02 + 3))), smooth(14, 60, d) * smooth(10, 60, -off));
    // The shore: a harbour wall ahead and a rocky coast to the right.
    y = Math.max(y, z < this.coast + 130 && off < 200 ? 1.9 : -40); return z < this.coast ? mix(y, -9, smooth(0, 5, this.coast - z)) : y;
  }
}

const scenery: Scenery<HarbourLand> = {
  props: ["street_lamp_01", "namaqualand_boulder_02", "fern_02", "trashbag", "utility_box_01", "planter_box_02"],
  land: (c) => new HarbourLand(c),
  build(site) {
    const { course: c, land, pick, road } = site, { zones, main } = c;
    // Lamplight from windows and strings of bulbs: strongest in the market, and again in the tunnel.
    const glow = (s: number) => 0.55 * smooth(zones.market[0] - 6, zones.market[0] + 26, s) * (1 - smooth(zones.tunnel[0] - 16, zones.tunnel[0] + 6, s)) + 0.4 * smooth(zones.tunnel[0] - 16, zones.tunnel[0] + 10, s) * (1 - smooth(zones.tunnel[1] - 14, zones.tunnel[1], s));
    mainRoad(land, road, { glow, rural: (s) => s < zones.hill[1] - 6, leave: [[zones.pier[0] + 60, main.length]], beside: (s, part, wide) => (part > 1 && part < 4 && wide <= 5 && s > zones.market[0] && s < zones.tunnel[0] ? { layer: "cobble", light: glow(s) } : undefined) });
    pier(site); rails(c, pick); ramps(c, pick); arrows(c, site.mouths, pick); guides(land, pick, site.mouths); steps(land, pick, c.routes[STAIRS]); channel(land, pick, c.routes[CANAL], c.forks[CANAL - 1], BANKS); roofs(land, pick, c.routes[ROOF], { tanks: [142], lines: [40, 63, 218, 236], lights: 19, aerials: 13, stacks: 24 }); const lanes = crossStreets(land, pick), under = tunnel(land, pick, zones.tunnel[0] + 4, zones.tunnel[1] - 2); site.roofed(under.t0, under.t1); quay(site); gate(land, pick, c.finish, 26, 1.6); gate(land, pick, 22, 27, 0.5); site.bulbs(zones.market[0] + 14);
    houses(site, lanes, under); city(site); site.settle(); terrain(site); coast(site); site.put(...furniture(site, lanes)); wires(site); greenery(site); site.add(sea(0, land.coast - 2400)); pigeons(site);
  },
};
export default scenery;

/** Places to remember along the canal. */
const BANKS: Banks = {
  murals: [{ from: 52, to: 68, side: -1 }, { from: 246, to: 262, side: 1, part: [1, 0] }], falls: [[44, 1], [86, 1], [122, -1], [238, -1], [276, 1]], ladders: [[58, 1], [108, 1], [240, 1], [270, -1]], lines: [76, 84, 130, 250],
  pipes: [116, 284], planks: [50, 112, 240], ivy: [[67, 1], [78, -1], [91, -1], [103, 1], [131, 1], [134, -1], [264, -1], [268, 1], [288, -1]], lamps: 14, joints: 6,
};

/** The planks of the pier. */
function pier({ course: { main, zones }, road }: Site) {
  for (let a = zones.pier[0] + 60; a < main.length;) { const b = Math.min(main.length, (Math.floor(a / 110) + 1) * 110), m = road(a);
  strip(m, main, a, b, 4, (p) => [-1, -0.5, 0, 0.5, 1].map((t) => ({ lat: t * (p.half + p.walkL + 0.3), y: 0 })), () => ({ kind: "wood", tint: 0x8d7a66, p: 24 }), "plank");
  for (const side of [-1, 1]) strip(m, main, a, b, 4, (p) => { const l = p.half + p.walkL + 0.3; const q = [{ lat: side * l, y: 0 }, { lat: side * l, y: -0.7 }]; return side < 0 ? q.reverse() : q; }, () => ({ kind: "wood", tint: 0x5d5046, p: 30 })); a = b; }
}

/** Posts, sheds and boats. */
function quay({ course: { main, zones }, land, pick }: Site) {
  const from = zones.pier[0] + 60, r = rng(33), wood: Skin = { kind: "wood", tint: 0x54483e, p: 24 };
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
}

/** Is there a rail on this side of the main road here, or within `by` metres? */
const beside = (c: Course, s: number, side: number, by: number) => c.rails.some((q) => !q.route && q.kind !== "guard" && s > q.s0 - by && s < q.s1 + by && Math.sign(q.lat) === side);
/** The two leafy trees of the town. */
let leafy: ReturnType<typeof broad>[] | null = null; const trees = () => (leafy ??= [broad(6), broad(7), bush(8)]);
function houses({ course: c, land, pick, grove, mouths }: Site<HarbourLand>, lanes: Route[], under: { t0: number; t1: number; deck: number }) {
  const { main, zones, crosses, forks } = c, [, stairs, , canal] = c.routes, zone = (s: number) => main.near(s).zone, edge = (side: number) => (s: number) => { const p = main.near(s); return p.half + (side < 0 ? p.walkL : p.walkR) + 0.3; };
  const cuts = [zones.town[0] + 6, ...crosses.flatMap((q) => [q.s, q.s + q.len]), under.t0 - 1], tall: [number, number] = [2, 4];
  const quay = (s: number) => mix(main.height(forks[2].from), main.height(forks[2].to), clamp(s / canal.length, 0, 1));
  // Corner houses stand back before a side way, so that you can look into it.
  const back = (side: number) => (s: number) => Math.max(beside(c, s, side, 5) ? 0.5 : 0, ...forks.map((f, i) => (mouths[i].side === side && f.route !== ROOF ? 6 * smooth(f.from - 38, f.from - 20, s) * (1 - smooth(f.from + 26, f.from + 34, s)) : 0)));
  const garden: Yard = { plant: (x, y, z, k) => { const round = trees(), i = Math.floor(Math.abs(x * 7 + z)) % 2; k < 0.5 ? grove.put(round[2], "s", x, y, z, k * 1.9) : grove.put(round[i], `b${i}`, x, y, z, k); } };
  for (let i = 0; i < cuts.length - 1; i++) { if (i % 2) continue; const a = cuts[i], b = cuts[i + 1]; for (const side of [-1, 1] as const) { const over = side > 0 && a > crosses[1].s && a < crosses[3].s + 20; if (over) continue; const parts = a < zones.steep[0] ? [a, zones.town[1] + 1] : b > zones.market[0] ? [a, b] : [a, b]; row(land, pick, main, side, parts[0], parts[1], edge(side), zone, 100 + i * 2 + side, { floors: tall, depth: 12, ends: true, back: back(side), yard: garden }); } }
  // Behind the roof run, taller houses look down on it.
  for (let k = 1; k <= 3; k++) row(land, pick, main, 1, crosses[k].s + crosses[k].len - 1, crosses[k].s + crosses[k].len + 73, () => 20.6, zone, 300 + k, { floors: [3, 5], depth: 12, ends: true, bare: true });
  for (const [i, r] of lanes.entries()) for (const side of [-1, 1] as const) row(land, pick, r, side, 1, r.length, () => 7.75, () => (i % 3 ? "town" : "market"), 400 + i * 2 + side, { floors: [2, 4], depth: 11, minDepth: 5, ends: true, yard: garden });
  for (const side of [-1, 1] as const) { row(land, pick, stairs, side, 14, stairs.length - 14, (s) => stairs.near(s).half + 0.45, () => "stairs", 500 + side, { floors: [1, 3], depth: 10, minDepth: 3.5, yard: { ...garden, front: false } }); row(land, pick, canal, side, 24, canal.length - 24, (s) => canal.near(s).half + 5.3, () => "market", 600 + side, { floors: [2, 4], depth: 11, minDepth: 4, ground: quay, yard: { ...garden, y: quay } }); }
  // On top of the tunnel, and around the quay.
  for (const [lat, side] of [[4, -1], [4, 1]] as const) { const r = rng(700 + side); for (let s = under.t0 + 1; s < under.t1 - 6;) { const w = 7 + r() * 4, p = main.near(s + w / 2), o = { x: 0, y: 0, z: 0 }; main.point(s + w / 2, side * (lat + 5), o); farHouse(pick(o.x, o.z, s), o.x, o.z, under.deck, 10, w - 0.3, 7 + r() * 8, p.heading, r, 0.25); s += w; } }
  const q0 = zones.pier[0]; for (const side of [-1, 1] as const) row(land, pick, main, side, q0 + 3, q0 + 46, edge(side), () => "pier", 800 + side, { floors: [1, 3], depth: 11, ends: true, yard: garden });
  // Second rows fill the blocks.
  for (const side of [-1, 1] as const) for (const back of [27, 42]) row(land, pick, main, side, zones.town[0] + 30, zones.tunnel[0] - 4, (s) => edge(side)(s) + back - 12, () => "town", 900 + back * side, { floors: [2, 5], depth: 11, minDepth: 7, ground: (_, x, z) => land.height(x, z) });
}

function city({ land, back }: Site<HarbourLand>) {
  const r = rng(41); for (let z = -890; z > land.coast + 8; z -= 13.5) for (let off = -400; off < 330; off += 13) {
    if (r() < 0.12 || Math.abs(((z % 68) + 68) % 68) < 9) continue; const x = land.road(z) + off + (r() - 0.5) * 3, zz = z + (r() - 0.5) * 3, y = land.height(x, zz); if (y < 1.5 || r() < smooth(180, 400, Math.abs(off)) * 0.55 + smooth(-1000, -880, z) * 0.6) continue;
    const w = 8.5 + r() * 3, d = 8 + r() * 3, k = Math.max(w, d) / 2 + 0.3, P = (a: number, b: number): V => [x + a * k, 0, zz + b * k]; if (!land.plan.fits(P(-1, 1), P(1, 1), P(1, -1), P(-1, -1))) continue; land.plan.fill(P(-1, 1), P(1, 1), P(1, -1), P(-1, -1));
    const centre = 1 - smooth(40, 330, Math.abs(off)), high = r() < 0.05 * centre ? 22 + r() * 16 : 0, tall = high || 6 + r() * 6 + centre * 5; land.plan.raise(P(-1, 1), P(1, 1), P(1, -1), P(-1, -1), y + tall); farHouse(back(zz), x, zz, y - 0.5, w, d, tall, (noise(x * 0.004, z * 0.004) - 0.5) * 0.6 + (r() < 0.5 ? 0 : Math.PI / 2), r);
  }
}

function terrain({ land, back, wide }: Site<HarbourLand>) {
  const xs = Array.from({ length: 105 }, (_, k) => -200 + k * 5), zs = Array.from({ length: 536 }, (_, i) => 130 - i * 5).filter((z) => z > land.coast - 14); zs.push(land.coast + 0.5, land.coast - 4); zs.sort((a, b) => b - a);
  const city = (_: number, z: number) => z < -900 && z > land.coast - 6; ground(back, xs, zs, (x, z) => land.carved(x, z), city);
  const X = Array.from({ length: 130 }, (_, k) => -2600 + k * 40), Z = Array.from({ length: 110 }, (_, k) => 1500 - k * 40).filter((z) => z > land.coast - 60);
  const outer = (x: number, z: number) => { const off = x - land.road(z), h = land.height(x, z); return h + smooth(380, 1900, -off) * (210 + 170 * fbm(x * 0.0016, z * 0.0016 + 9)) * smooth(land.coast, land.coast + 500, z) - 2 - (off > 300 ? smooth(300, 700, off) * 40 : 0) + (z > 60 ? fbm(x * 0.004, z * 0.004) * smooth(60, 900, z) * 160 : 0); };
  ground(() => wide, X, Z, outer, () => false, (x, z) => x >= -200 && x + 40 <= 320 && z <= 130 && z - 40 > land.coast, (x, z) => ({ kind: "land", p: 0, layer: x - land.road(z) < -430 - 260 * noise(x * 0.004, z * 0.004) ? "forest" : "grass" }));
  // Far shore, a bridge and a town over the water.
  const r = rng(5); for (const [dist, high, seed] of [[2300, 150, 3], [3300, 330, 8]] as const) { let prev: [V, V] | null = null; for (let a = -78; a <= 82; a += 1.6) { const t = (a * Math.PI) / 180, k = fbm(a * 0.09 + seed * 7, seed, 5), gap = smooth(4, 14, Math.abs(a - 13)), h = -5 + high * Math.max(0, k * 1.7 - 0.35) * mix(0.12, 1, gap), x = Math.sin(t) * dist + 60, z = land.coast + 300 - Math.cos(t) * dist, cur: [V, V] = [[x, -10, z], [x, h, z]]; if (prev) wide.quad(prev[0], cur[0], cur[1], prev[1], { kind: "land", layer: "forest" }); if (dist < 3000 && gap > 0.2) for (let q = 0; q < 3; q++) if (r() < 0.75) farHouse(wide, x + (r() - 0.5) * 60, z + 12 + r() * 40, 1, 22 + r() * 18, 14, 14 + r() ** 3 * 90, -t, r); prev = cur; } }
  const at = (u: number): V => [-900 + u * 1150, 0, land.coast - 1150 - u * 260], red: Skin = { kind: "gloss", tint: 0x6b2f28, q: 120, layer: "plaster" }, cable = (u: number) => { const k = u < 0.28 ? (0.28 - u) / 0.28 : u > 0.72 ? (u - 0.72) / 0.28 : -1; return k >= 0 ? mix(128, 36, Math.sqrt(k)) : 40 + 88 * ((u - 0.5) / 0.22) ** 2; }; for (const u of [0.28, 0.72]) { const p = at(u); for (const s of [-9, 9]) wide.block(p[0] + s * 0.2, -10, p[2] + s, 5, 142, 5, 0, red); for (const h of [32, 66, 98, 124]) wide.block(p[0], h, p[2], 4, 6, 22, 0, red); } for (let i = 0; i < 60; i++) { const a = at(i / 60), b = at((i + 1) / 60); wide.quad([a[0], 30, a[2]], [b[0], 30, b[2]], [b[0], 35, b[2]], [a[0], 35, a[2]], red); wide.tube([[a[0], cable(i / 60), a[2]], [b[0], cable((i + 1) / 60), b[2]]], 0.9, red, 4); if (i % 2) wide.tube([[a[0], 34, a[2]], [a[0], cable(i / 60), a[2]]], 0.35, red, 3); }
}

function coast({ course: { main, zones }, land, pick }: Site<HarbourLand>) {
  const z = land.coast + 1, w0 = land.road(z) - 330, w1 = land.road(z) + 190, m = pick(0, 0, zones.pier[0] + 60); for (let x = w0; x < w1; x += 20) { m.quad([x, -8, z - 0.5], [x + 20, -8, z - 0.5], [x + 20, 2.35, z], [x, 2.35, z], { kind: "wall", layer: "darkBrick", tint: 0xb9b0a4 }); m.quad([x, 2.3, z + 14], [x + 20, 2.3, z + 14], [x + 20, 2.35, z], [x, 2.35, z], { layer: "cobble" }); if (Math.abs(x + 10 - main.near(zones.pier[0] + 55).x) > 16) for (const q of [0, 10]) m.tube([[x + q, 2.3, z + 0.7], [x + q, 2.95, z + 0.7]], 0.17, { kind: "metal", p: 120, q: 120, tint: 0x26292b }, 8, true); }
}

/** Flocks where people ride past: on the roofs, by the canal, on the stairs, in the streets and along the pier. */
function pigeons(site: Site) {
  const { course: c } = site, r = rng(83), flocks: V[][] = []; for (const [k, s, lat, n] of [[2, 34, 3, 9], [2, 66, -3.5, 7], [2, 122, -2.5, 10], [2, 152, 3.5, 7], [2, 214, 3, 9], [2, 246, -4, 7], [1, 72, 1.8, 6], [1, 128, -1.8, 7], [3, 62, 3, 6], [3, 256, -3, 7], [0, 926, 6, 6], [0, 1105, -6, 7], [0, 1290, 6, 6], [0, 1990, 7.5, 8], [0, 2240, 7.4, 7], [0, 2640, -8, 9], [0, 2830, 8, 9]] as const) flocks.push(Array.from({ length: n }, () => { const q = c.routes[k], a = s + (r() - 0.5) * 5, l = lat + (r() - 0.5) * (k ? 2.4 : 1.6); return pt(q, a, l, profile(q, a, l) + 0.01); }));
  site.add(birds(flocks));
}

/** Lamps, bins, benches, rocks: everything that comes from a scan. */
function furniture({ course: c, land }: Site<HarbourLand>, lanes: Route[]): Placed[] {
  const { main, zones } = c, out: Placed[] = [], r = rng(61), at = (q: Route, s: number, lat: number, up = 0) => { const o = { x: 0, y: 0, z: 0 }; q.point(s, lat, o); o.y = q.height(s) + up; return o; };
  const lamp = (q: Route, s: number, lat: number, up: number) => { out.push({ name: "street_lamp_01", ...at(q, s, lat, up), yaw: q.near(s).heading, scale: 1.12 }); };
  for (let s = zones.town[0] + 12, i = 0; s < zones.tunnel[0] - 8; s += 27, i++) { const p = main.near(s), side = (i % 2 ? 1 : -1) * (beside(c, s, i % 2 ? 1 : -1, 3) ? -1 : 1), w = side < 0 ? p.walkL : p.walkR; if (w > 5 || beside(c, s, side, 3)) continue; const o = at(main, s, side * (p.half + w - 0.15)); if (c.routes.some((q, k) => k && k !== 2 && Math.abs(q.locate(o.x, o.z).lat) < q.near(q.locate(o.x, o.z).s).half + 0.4 && q.locate(o.x, o.z).s > 0 && q.locate(o.x, o.z).s < q.length)) continue; lamp(main, s, side * (p.half + w - 0.15), 0.13); }
  for (let s = zones.pier[0] + 70, i = 0; s < main.length; s += 24, i++) { const p = main.near(s); lamp(main, s, (i % 2 ? 1 : -1) * (p.half + p.walkL - 0.25), 0); }
  for (const q of lanes) for (let s = 14; s < q.length - 6; s += 26) lamp(q, s, s % 52 < 26 ? 6.9 : -6.9, 0.13); const canal = c.routes[3]; for (let s = 34; s < canal.length - 34; s += 25) { const o = at(canal, s, canal.near(s).half + 1.1), g = mix(main.height(c.forks[2].from), main.height(c.forks[2].to), s / canal.length); if (!land.onMain(o.x, o.z)) out.push({ name: "street_lamp_01", x: o.x, y: g, z: o.z, yaw: 0, scale: 1.1 }); }
  const stair = c.routes[1]; for (let s = 22; s < stair.length - 16; s += 21) out.push({ name: "street_lamp_01", ...at(stair, s, (s % 42 < 21 ? 1 : -1) * (stair.near(s).half + 0.15), 0.6), yaw: stair.near(s).heading, scale: 0.8 });
  for (let s = zones.town[0] + 26; s < zones.tunnel[0] - 14; s += 11 + r() * 14) { const p = main.near(s), side = r() < 0.5 ? -1 : 1, w = side < 0 ? p.walkL : p.walkR; if (w > 5) continue; const k = r(), o = at(main, s, side * (p.half + w - 0.1), 0.13), clear = !land.onSide(o.x, o.z) && !c.rails.some((q) => q.route === 0 && s > q.s0 - 3 && s < q.s1 + 3 && Math.sign(q.lat) === side); if (!clear) continue; out.push(k < 0.35 ? { name: "trashbag", ...o, yaw: r() * 6, scale: 0.9 } : k < 0.65 ? { name: "utility_box_01", ...o, yaw: p.heading + (side * -Math.PI) / 2 } : { name: "planter_box_02", ...o, yaw: p.heading + Math.PI / 2 }); }
  // Rock beside the hill road, on the uphill side. Only whole boulders: the scanned cliffs are thin sheets with cut edges, which show here.
  // No two alike: each copy is stretched, tipped and sunk into the ground by its own amount.
  const q = rng(67), odd = (k: number) => { const up = 0.62 + q() * 0.62, sink = k * (0.04 + q() * 0.2); return { stretch: [0.78 + q() * 0.6, up, 0.8 + q() * 0.42] as [number, number, number], pitch: (q() - 0.5) * 0.55, tilt: (q() - 0.5) * 0.5, sink }; };
  const rock = (s: number, lat: number, scale: number, turn: number) => { const h = main.near(s).heading + turn, o = at(main, s, lat); o.y = Math.min(...[[0, 0], [1, 0], [-1, 0], [0, 0.5], [0, -0.5]].map(([u, v]) => land.carved(o.x + (Math.cos(h) * u - Math.sin(h) * v) * scale, o.z + (Math.sin(h) * u + Math.cos(h) * v) * scale))) - 0.05 * scale; const z = odd(scale); out.push({ name: "namaqualand_boulder_02", ...o, y: o.y - z.sink, stretch: z.stretch, pitch: z.pitch, tilt: z.tilt, yaw: h + (q() - 0.5) * 0.7, scale }); };
  for (let s = 20; s < zones.hill[1] - 10;) { const p = main.near(s), up = Math.abs(p.heading) < 0.12 ? (r() < 0.5 ? -1 : 1) : p.heading > 0 ? 1 : -1, k = r(), big = k < 0.3, off = r(), jit = (r() - 0.5) * 0.5, size = r(), edge = p.half + p.walkL, side = up * (Math.PI / 2) + (k * 97 % 1 < 0.5 ? Math.PI : 0); if (big) { const z = 3.1 + size * 1.5; rock(s, up * (edge + 4.6 + off * 2), z, side + jit * 0.5); rock(s + z * 0.7, up * (edge + 6.6 + off * 2), z * 1.15, side + Math.PI + jit); rock(s - z * 0.9, up * (edge + 3.9 + off * 1.5), z * 0.45, side + jit); } else rock(s, up * (edge + 3 + off * 2), 1.1 + size * 1.2, side + jit); s += big ? 21 : 8 + r() * 7; }
  for (let i = 0; i < 90; i++) { const s = 15 + r() * (zones.hill[1] - 30), p = main.near(s), side = r() < 0.5 ? -1 : 1, o = at(main, s, side * (p.half + p.walkL + 1.6 + r() * 3)); o.y = land.carved(o.x, o.z); const name = r() < 0.7 ? "fern_02" : "namaqualand_boulder_02", yaw = r() * 6.28, scale = 0.5 + r() * 0.6, z = odd(scale); out.push(name === "fern_02" ? { name, ...o, yaw, scale } : { name, ...o, y: o.y - z.sink, stretch: z.stretch, pitch: z.pitch, tilt: z.tilt, yaw, scale }); }
  return out;
}

/** Strings of lamps over the market and wires over the old streets. */
function wires({ course: { main, zones }, pick }: Site) {
  const r = rng(17), P = (s: number, lat: number, up: number): V => { const o = { x: 0, y: 0, z: 0 }; main.point(s, lat, o); return [o.x, main.height(s) + up, o.z]; }, sag = (a: V, b: V, d: number, n: number): V[] => Array.from({ length: n + 1 }, (_, i) => { const t = i / n; return [mix(a[0], b[0], t), mix(a[1], b[1], t) - d * 4 * t * (1 - t), mix(a[2], b[2], t)]; }), dark: Skin = { kind: "metal", p: 0, q: 200, tint: 0x15161a };
  for (let s = zones.market[0] + 14; s < zones.tunnel[0] - 8; s += 13) { const p = main.near(s), w = p.half + p.walkL + 0.2, m = pick(p.x, p.z, s), line = sag(P(s, -w, 6.2 + r() * 0.8), P(s + (r() - 0.5) * 9, w, 6.2 + r() * 0.8), 1.1, 14); m.tube(line, 0.012, dark, 3); line.forEach((q, i) => { if (i && i < 14) { m.block(q[0], q[1] - 0.17, q[2], 0.1, 0.14, 0.1, 0.6, { kind: "lamp", tint: 0xffb45e, p: 130 }); } }); }
  for (let s = zones.town[0] + 20; s < zones.steep[1]; s += 19 + r() * 9) { const p = main.near(s), w = p.half + 2.6, m = pick(p.x, p.z, s); if (p.walkL > 5) continue; m.tube(sag(P(s, -w, 7.5 + r()), P(s + (r() - 0.5) * 14, w, 7.5 + r()), 0.6, 8), 0.013, dark, 3); if (r() < 0.35) { const a = P(s + 3, -w, 6.6), b = P(s + 4, w, 6.9), l = sag(a, b, 0.7, 12); m.tube(l, 0.01, dark, 3); for (let i = 1; i < 12; i++) { const q = l[i], h = 0.32, k = [0xb5562f, 0xe4d9c4, 0x27434f, 0xc9892f][i % 4]; m.quad([q[0] - 0.13, q[1] - h, q[2]], [q[0] + 0.13, q[1] - h, q[2]], [q[0] + 0.16, q[1], q[2]], [q[0] - 0.16, q[1], q[2]], { kind: "cloth", tint: k, p: 160 }); m.quad([q[0] + 0.13, q[1] - h, q[2] - 0.004], [q[0] - 0.13, q[1] - h, q[2] - 0.004], [q[0] - 0.16, q[1], q[2] - 0.004], [q[0] + 0.16, q[1], q[2] - 0.004], { kind: "cloth", tint: k, p: 160 }); } } }
}

function greenery({ course: { main, zones, routes }, land, grove }: Site<HarbourLand>) {
  const roof = routes[ROOF], r = grove.r, kinds = [pine(1, true), pine(2, true), pine(3, true)], thin = [pine(4, false), pine(5, false)], round = trees();
  const valleyAt = (s: number) => (main.near(s).heading > 0 ? -1 : 1);
  for (let i = 0; i < 4200; i++) {
    const s = r() * (zones.hill[1] + 60), p = main.near(s), side = r() < 0.5 ? -1 : 1, valley = p.heading > 0 ? -1 : 1, d = 9 + r() ** 1.5 * 170, x = p.x + p.rx * side * d + (r() - 0.5) * 8, z = p.z + p.rz * side * d + (r() - 0.5) * 8; if (z > 110 || !land.plan.free(x, z)) continue; const q = main.locate(x, z), away = Math.abs(q.lat); if (away < 9.5) continue;
    if (noise(x * 0.03, z * 0.03) < 0.34 + (side === valley ? 0.26 * smooth(70, 12, away) : 0)) continue; const y = land.carved(x, z), k = 0.75 + r() * 0.75; if (away < 110 && Math.sign(q.lat) === valleyAt(q.s) && y + 10 * k > main.height(q.s) + 1.5 && r() < (away < 16 ? 0.8 : 0.93)) continue; away < 42 ? grove.put(kinds[i % 3], `n${i % 3}`, x, y - 0.2, z, k) : grove.put(thin[i % 2], `f${i % 2}`, x, y - 0.3, z, k * 1.15);
  }
  for (let i = 0; i < 2600; i++) { const x = -1100 + r() * 1700, z = 420 - r() * 1350, off = x - land.road(z); if (Math.abs(off) < 165 && z < 110) continue; if (noise(x * 0.012, z * 0.012) < 0.36) continue; const y = land.height(x, z) + smooth(380, 1900, -off) * 210 - 2; if (y < 3) continue; grove.put(thin[i % 2], `f${i % 2}`, x, y, z, 1.1 + r() * 0.7); }
  for (let i = 0; i < 900; i++) { const s = r() * zones.hill[1], p = main.near(s), side = r() < 0.5 ? -1 : 1, d = 8 + r() ** 1.6 * 60, x = p.x + p.rx * side * d, z = p.z + p.rz * side * d; if (!land.plan.free(x, z) || noise(x * 0.09 + 3, z * 0.09) < 0.5 || Math.abs(main.locate(x, z).lat) < 8) continue; const k = 0.2 + r() * 0.24; grove.put(round[2], "s", x, land.carved(x, z), z, k * 1.9); }
  // Trees in the squares, along the quay and in gaps between houses.
  for (let i = 0; i < 1500; i++) { const z = -880 - r() * (Math.abs(land.coast) - 890), x = land.road(z) + (r() - 0.5) * 420; let ok = !land.plan.kept(x, z); for (const [a, b] of [[0, 0], [1.8, 0], [-1.8, 0], [0, 1.8], [0, -1.8]]) if (!land.plan.free(x + a, z + b)) ok = false; if (!ok || land.height(x, z) < 2) continue; const up = roof.locate(x, z); if (up.s > 0 && up.s < roof.length && Math.abs(up.lat) < 9.4) { r(); r(); r(); continue; } grove.put(round[i % 2], `b${i % 2}`, x, land.carved(x, z), z, 0.9 + r() * 0.7); }
  // Long grass along the verge.
  for (let i = 0; i < 15000; i++) { const s = 2 + r() * (zones.hill[1] - 4), p = main.near(s), side = r() < 0.5 ? -1 : 1, d = p.half + p.walkL + 0.5 + r() ** 2 * 8, x = p.x + p.rx * side * d, z = p.z + p.rz * side * d; if (noise(x * 0.35, z * 0.35) < 0.38) continue; grove.tuft(x, land.carved(x, z) - 0.03, z, s); }
}
