import { Color } from "three";
import type { Course } from "../../sim/course";
import { clamp, fbm, noise, rng, smooth } from "../../sim/math";
import { strip } from "../../world/land";
import { Face } from "../../world/houses";
import { norm, type Skin, type V } from "../../world/mesher";
import { guides } from "../../world/signs";
import { CHEVRONS } from "../../world/surface";
import { arrows, gate, onRoad, pt, ramps, rails, type Marks } from "../../world/works";
import type { Scenery } from "../../world/world";
import { AT, LEG, ROOFS, STAIRS, WATER } from "./course";
import { IsleLand, terrain } from "./land";
import { lathe } from "./houses";
import { Flora } from "./plants";
import { gulls } from "./life";
import { afloat, damp, market, quay } from "./harbour";
import { UP, aqueduct, cliffRoad, parapet, ridge, rim, roofs, squares, stair, standing } from "./places";
import { bridge, type Isle, row, scatter, type Town } from "./town";
import { water } from "./water";

/** Everything beside the road, in the order in which it may take up ground. */
export const PARTS: [string, (t: Town) => void][] = [["ridge", ridge], ["aqueduct", aqueduct], ["cliff", cliffRoad], ["squares", squares], ["roofs", roofs], ["stair", stair], ["quay", quay], ["market", market], ["village", village], ["steep", steepTown], ["green", gardens], ["afloat", afloat], ["standing", standing],
  ["terrain", ({ site }) => terrain(site.land, (x, z) => site.back(z, x), () => false)], ["water", ({ site, flora }) => { site.add(water(site.land, () => -99)); site.add(flora.grow()); site.add(gulls(site.course.main)); }]];
const PAINT: Marks = { sign: "tile", paint: 0xa9822f, wear: 0.6 };
const scenery: Scenery<IsleLand> = {
  marks: PAINT,
  covers: { asphalt: { file: "isle_stadium_limestone_gravel_floor", size: 3 }, asphaltFine: { file: "isle_sandy_gravel", size: 3.4 }, paving: { file: "isle_lane", size: 3.6, dye: 0 }, cobble: { file: "isle_cobblestone_floor_08", size: 2.6, dye: 0 }, stucco: { file: "isle_wash", size: 4, dye: 1 }, plaster: { file: "isle_worn", size: 5, dye: 0 }, brick: { file: "isle_rustic_stone_wall_02", size: 1.9, dye: 0 }, darkBrick: { file: "isle_coral_stone_wall", size: 2.6, dye: 0 }, slate: { file: "isle_coast_sand_01", size: 4, dye: 0 }, rock: { file: "isle_rock_face_03", size: 13 }, forest: { file: "isle_dry_ground_rocks", size: 4 }, grass: { file: "isle_withered_grass", size: 5 } },
  props: ["wine_barrel_01", "painted_wooden_chair_02", "outdoor_table_chair_set_01", "ocean_buoy"],
  things: { pot: { name: "potted_plant_02", scale: 1 }, barrel: { name: "wine_barrel_01", scale: 1 }, fish: { name: "plastic_crate_01", scale: 2.3 } },
  shadows: [6144, 4096],
  land: (c: Course) => new IsleLand(c),
  build(site) {
    const { course: c, land, pick } = site;
    ground(site); rails(c, pick, PAINT); ramps(c, pick, PAINT); arrows(c, site.mouths, pick, PAINT); guides(land, pick, site.mouths, PAINT); gate(land, pick, c.finish, 26, 1.6); gate(land, pick, 22, 27, 0.5);
    const t: Town = { site, flora: new Flora(c) }; for (const [, f] of PARTS) f(t);
  },
};
export default scenery;

const TONE = new Color();
/** What wheels roll on, from wall to wall. */
function ground({ course: c, land, road }: Isle) {
  const { main } = c, cut = c.gaps.find((g) => !g.route)!, grey = (k: number, warm = 1): Color => TONE.setRGB(Math.min(1, k), Math.min(1, k * (0.5 + 0.5 * warm)), Math.min(1, k * warm)).clone();
  /** Colour and wear of the ground: ruts and dust on the ridge, stones polished by feet in the lanes, puddles at the market. */
  const skin = (s: number, l: number, half: number): Skin => { const a = Math.abs(l), n = fbm(s * 0.09, l * 0.5 + 3, 3) - 0.5, zone = s < AT.village || (s >= AT.cliff && s < AT.steep); if (zone) { const rut = Math.exp(-(((a - 0.95 - 0.2 * noise(s * 0.05, 2)) / 0.42) ** 2)), mid = Math.exp(-((a / 0.5) ** 2)) * smooth(-0.25, 0.2, n + 0.1), side = smooth(half * 0.55, half + 0.5, a); return { layer: "asphalt", tint: grey(1.02 - rut * 0.36 - mid * 0.1 - side * 0.1 + n * 0.26, 0.93 - rut * 0.09 - mid * 0.16 - side * 0.1) }; } const wall_ = smooth(half - 0.6, half + 0.9, a); return s < AT.market ? { layer: "paving", tint: grey(0.95 - wall_ * 0.13 + n * 0.22, 0.97 - wall_ * 0.05), p: Math.round(clamp(58 * Math.exp(-((a / 2.4) ** 2)) + n * 40, 0, 90)) } : { layer: "cobble", tint: grey(0.96 + n * 0.2, 0.96), p: Math.max(damp(s, l), 14) }; };
  const T = [-1.5, -1.2, -1, -0.72, -0.48, -0.24, -0.1, 0.1, 0.24, 0.48, 0.72, 1, 1.2, 1.5], lat = (s: number, k: number) => { const p = main.near(s), t = T[k], a = Math.abs(t); return Math.sign(t) * (a > 1 ? p.half + (a - 1) * 2 * ((t < 0 ? p.walkL : p.walkR) + 0.6) : a * p.half); };
  for (let s = 0; s < main.length;) { let e = Math.min(main.length, s + 2); if (s >= cut.from && s < cut.to) { s = cut.to; continue; } if (s < cut.from) e = Math.min(e, cut.from); const m = road(s), h = main.near(s).half; for (let k = 0; k < T.length - 1; k++) { const q = [[s, k], [s, k + 1], [e, k + 1], [e, k]].map(([x, i]) => { const l = lat(x, i), v = pt(main, x, l), sk = skin(x, l, main.near(x).half), one = skin(s + 0.01, (lat(s, k) + lat(s, k + 1)) / 2, h), p = main.near(x), n = norm([-p.fx * p.slope - p.rx * p.tilt, 1, -p.fz * p.slope - p.rz * p.tilt]); return m.vertex(v[0], v[1], v[2], n, v[0], v[2], { layer: one.layer === "cobble" && k > 4 && k < 8 ? "paving" : one.layer, tint: sk.tint, p: one.p }); }); m.face(q[0], q[1], q[2], q[3]); } s = e; }
  // The ridge: stones and dry earth creep in from both sides, and rows of stones lead the rain off the road.
  const to = AT.village - 4, EARTH: Skin = { layer: "grass", tint: 0xe6d9bd }, GRIT: Skin = { layer: "asphaltFine", tint: 0xd9c8a8 }; for (const e of [-1, 1]) for (let s = 0; s < to; s += 36) strip(road(s), main, s, Math.min(to, s + 36), 0.9, (p, q) => { const w = 0.35 + 1.5 * fbm(q * 0.23, e * 4 + 9, 3) ** 1.5, l = p.half + (e < 0 ? p.walkL : p.walkR) + 0.5, g = w + 0.25 + 0.5 * noise(q * 0.9, e * 7), k = [{ lat: e * (p.half - g), y: 0.008 }, { lat: e * (p.half - w), y: 0.012 }, { lat: e * (p.half - w * 0.4), y: 0.016 }, { lat: e * l, y: 0.02 }]; return e > 0 ? k : k.reverse(); }, (i) => ((e > 0 ? i : 2 - i) ? EARTH : GRIT));
  for (let s = 58, i = 0; s < to; s += 62 + 26 * noise(s, 3), i++) { const m = road(s), lean = i % 2 ? 0.16 : -0.16; for (let l = -5.2, k = 0; l < 5.2; k++) { const w = 0.42 + 0.4 * noise(k * 3.3, s), y = 0.016, g = 0.03, A = pt(main, s + l * lean, l + g, y), B = pt(main, s + (l + w) * lean, l + w - g, y), C = pt(main, s + 0.36 + (l + w) * lean + 0.06 * noise(k, s), l + w - g, y), D = pt(main, s + 0.36 + l * lean, l + g, y); m.quad(A, B, C, D, { layer: "darkBrick", tint: [0xf0e4cf, 0xd8cab2, 0xe6d8bf][k % 3] }); l += w; } }
  // A worn sill of long stones where one kind of ground ends and the next begins.
  for (const s of [AT.village, AT.cliff, AT.steep, AT.market]) strip(road(s), main, s - 0.3, s + 0.32, 0.31, (p) => { const l = p.half + 0.5, n = 9; return Array.from({ length: n + 1 }, (_, i) => ({ lat: (i / n) * l * 2 - l, y: 0.014 })); }, (i) => ({ layer: "stucco", tint: [0xcdc3b1, 0xbdb29f, 0xd3c9b8][(i * 7 + Math.round(s)) % 3], p: 40 }));
  // Side ways set out on the street's own stones and go over to their own ground after it.
  const hidden = onRoad(land), over = (x: number, y: number, z: number) => { const q = land.onMain(x, z); return !!q && y - q.y < 0.04; }; for (const i of [ROOFS, STAIRS, WATER]) { const r = c.routes[i], n = r.length, ends: [number, number][] = i === ROOFS ? [[0, UP]] : i === STAIRS ? [[0, 17]] : [[0, 8], [n - 8, n]]; for (const [a, b] of ends) { const p = r.near((a + b) / 2), s = main.locate(p.x, p.z).s; strip(road(s), r, a, b, i === WATER ? 1 : 0.5, (_, q) => [-1.12, -0.8, -0.5, -0.2, 0.1, 0.4, 0.7, 1.12].map((k) => ({ lat: k * r.near(q).half, y: 0 })), () => ({ ...skin(s, 9, 9), tint: 0xe8e4da }), "ground", i === WATER ? hidden : over); } }
  // The way up to the roofs is built up from the lane.
  const R = c.routes[ROOFS]; for (const e of [-1, 1]) strip(road(655), R, 1, UP + 0.2, 0.5, (_, s) => { const l = e * R.near(s).half * 1.12, p = pt(R, s, l), k = [{ lat: l, y: Math.min(-0.02, land.carved(p[0], p[2]) - p[1], (land.onMain(p[0], p[2])?.y ?? 1e9) - p[1]) - 0.35 }, { lat: l, y: -0.12 }, { lat: l - e * 0.05, y: 0.02 }, { lat: l - e * 0.38, y: 0.03 }]; return e > 0 ? k.reverse() : k; }, (i, s) => (s > 7 && (e > 0 ? 2 - i : i) > 0 && Math.floor(s / 1.5) % 2 ? { kind: "gloss", tint: 0xb98324, q: 140, layer: "oldPlaster" } : { layer: "stucco", tint: 0xe7e1d5 }));
}

/** Two lines of white houses with the lane between them, and more on the slope behind. */
function village(t: Town) {
  const { course: c, land } = t.site, { main } = c, a = AT.village - 26, b = AT.cliff - 6, wide = (s: number, side: number) => { const p = main.near(s); return (side < 0 ? p.walkL : p.walkR) > 11; };
  for (const [s, long, seed] of [[AT.village + 14, 5, 1], [LEG[9] + 52, 4, 2], [LEG[10] + 42, 5, 3], [LEG[11] + 40, 4, 4]] as const) bridge(t, s, long, { seed, room: seed % 2 === 1, pier: seed === 4 ? 0.55 : 1.6 });
  for (const side of [-1, 1] as const) row(t, main, side, a, b, { seed: 40 + side, high: [1, 2], skip: (s, e) => wide(s, e) || (e < 0 && s > AT.village + 16 && s < AT.village + 66) }); // Nothing hides the way up to the roofs.
  rim(t, a, b, ROOFS); parapet(t, c.routes[ROOFS], 5, UP + 6, (s) => -c.routes[ROOFS].near(s).half - 0.3, 0.42);
  scatter(t, 51, (x, z) => { const q = main.locate(x, z), d = land.away(x, z); return q.s > a - 20 && q.s < b + 10 && d < 78 ? 0.86 : 0; }, [-220, 150, -720, -360]);
}
/** The town that climbs down to the harbour, round the street and the long stair. */
function steepTown(t: Town) {
  const { course: c, land } = t.site, { main } = c; for (const side of [-1, 1] as const) { row(t, main, side, AT.steep - 4, AT.market + 60, { seed: 70 + side, high: [1, 3], shops: 0.25, skip: (s, e) => e < 0 && s < AT.steep + 38 }); }
  // Where road and stair part: a round white post, and chevrons that face whoever comes down.
  { const s = AT.steep + 61.4, p = main.near(s), m = t.site.road(s), white: Skin = { layer: "stucco", tint: 0xece6da, q: 2 }, o = pt(main, s, -p.half - p.walkL - 0.42, -0.3); lathe(m, o, [[0.46, 0], [0.44, 1.45], [0.5, 1.5], [0.5, 1.62], [0.42, 1.7], [0.22, 1.82], [0, 1.86]], white, 20); lathe(m, o, [[0.455, 0.8], [0.452, 1.2]], { kind: "gloss", tint: 0xa9822f, q: 110, layer: "oldPlaster" }, 20);
    const h = main.near(AT.steep + 44).heading, W = 4.6, k = pt(main, AT.steep + 71, -main.near(AT.steep + 71).half - main.near(AT.steep + 71).walkL - 1.9), A: V = [k[0] - Math.cos(h) * W / 2, 0, k[2] - Math.sin(h) * W / 2], B: V = [k[0] + Math.cos(h) * W / 2, 0, k[2] + Math.sin(h) * W / 2], f = new Face(A, B, k[1]), [a, b, c_, d] = CHEVRONS; f.bar(m, -0.08, k[1] + 2.92, W + 0.08, k[1] + 4.26, -0.12, -0.01, { kind: "gloss", tint: 0x24485f, q: 70, layer: "plaster" }); f.rect(m, 0, k[1] + 3, W, k[1] + 4.18, 0.01, { kind: "sign", p: 60 }, [a, b, c_, d]); for (const u of [0.7, W - 0.7]) f.bar(m, u - 0.07, k[1] - 3, u + 0.07, k[1] + 4.2, -0.26, -0.12, { kind: "wood", tint: 0xe0d8c8, p: 7 }); } row(t, main, 1, AT.market + 60, AT.quay + 24, { seed: 80, high: [1, 3], shops: 0.6 });
  rim(t, AT.steep - 4, AT.market - 30, STAIRS);
  scatter(t, 91, (x, z) => { const q = main.locate(x, z), d = land.away(x, z); return q.s > AT.steep - 30 && q.s < AT.quay + 40 && d < 120 && (q.lat > 0 || q.s < AT.market) ? 0.9 - d * 0.003 : 0; }, [-1130, -480, -920, -420]);
}
/** Whatever ground the houses leave free: olives, scrub and agaves. */
function gardens(t: Town) {
  const { site, flora } = t, { land } = site, { main } = site.course, r = rng(19); for (let i = 0; i < 1500; i++) { const s = AT.village - 20 + r() * (AT.mole - AT.village), side = r() < 0.5 ? -1 : 1, q = main.near(s), p = pt(main, s, side * (q.half + (side < 0 ? q.walkL : q.walkR) + 1.5 + r() ** 1.4 * 60)), y = land.carved(p[0], p[2]), k = r(); if (y < 3 || (side < 0 && s > AT.market + 10) || !land.plan.free(p[0], p[2]) || land.plan.topAt(p[0], p[2]) > y) continue; const big = 1.7, fits = land.plan.fits([p[0] - big, 0, p[2] - big], [p[0] + big, 0, p[2] - big], [p[0] + big, 0, p[2] + big], [p[0] - big, 0, p[2] + big]); if (k < 0.3 && fits) { flora.put((["olive0", "olive1", "olive2"] as const)[i % 3], p[0], y - 0.1, p[2], r() * 6, 0.65 + r() * 0.45); land.plan.fill([p[0] - big, 0, p[2] - big], [p[0] + big, 0, p[2] - big], [p[0] + big, 0, p[2] + big], [p[0] - big, 0, p[2] + big]); } else if (k < 0.36 && fits) flora.put("cypress", p[0], y - 0.1, p[2], r() * 6, 0.7 + r() * 0.5); else if (k < 0.5) flora.put("agave", p[0], y, p[2], r() * 6, 0.8 + r() * 0.6); else flora.put(k < 0.75 ? "scrub0" : "scrub1", p[0], y - 0.05, p[2], r() * 6, 0.8 + r() * 1.1); }
}
