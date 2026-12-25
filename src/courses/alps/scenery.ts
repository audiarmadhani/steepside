import type { Course } from "../../sim/course";
import { mix, noise, rng, smooth } from "../../sim/math";
import { greens, type Greens } from "../../world/plants";
import { mainRoad, strip } from "../../world/land";
import type { Skin, V } from "../../world/mesher";
import { guides } from "../../world/signs";
import { signAt } from "../../world/surface";
import { arrows, gate, pt, rails, ramps, type Marks } from "../../world/works";
import type { Scenery, Site } from "../../world/world";
import { beams, blinkers, type Puff, puffs } from "./air";
import { SUN } from "../../render/light";
import { bridge, type Chalet, chalet, church, firewood, gallery, ramparts, type Smoke, stores } from "./buildings";
import { BOB, CAVE, MARKS as M, ROOF, SHEDS } from "./course";
import { BEAM, cap, CONCRETE, DIRTY, DRY, Frame, IRON, PACKED, PALE, sheet, SNOW } from "./kit";
import { bank, bobRun, flanks, heaps, iceCave, icePatches, poles, steepCut, section, sticks, topPoles, wedges, wing } from "./road";
import { Alps, loadRelief, mountains, type Relief } from "./terrain";
import { Forest, plant } from "./trees";
import { barriers, boulders, bus, cableway, fences, frozenFall, HAZARD, plough, shrine, snowmen, street, trunk, well } from "./things";

let relief: Relief, green: Greens;
/** Everything but the plants, for checks that run without a browser. */
export const bare = (r: Relief): Scenery<Alps> => { relief = r; return scenery; };
/** Fetches the mountains before anything is built on them. */
export const fetched = async (): Promise<Scenery<Alps>> => { [relief, green] = await Promise.all([loadRelief(), greens()]); return scenery; };

const PAINT: Marks = { sign: "wood", paint: 0xc4531f };
const scenery: Scenery<Alps> = {
  marks: PAINT,
  props: ["street_lamp_01", "painted_wooden_bench", "rock_07", "rock_09"], things: { barrel: { name: "wine_barrel_01" }, sledge: { name: "alp_sledge" }, snowman: { name: "alp_snowman" } }, covers: { rock: { file: "alpRock", size: 6 }, darkBrick: { file: "dryStone", size: 2.4, dye: 0 }, brick: { file: "logs", size: 1.6, dye: 0 } }, shadows: [4096, 5120],
  signs: Object.assign(Array(32), { 24: { text: "STEEPSIDE", back: "#1b2a30", ink: "#e8e2d2" }, 25: { text: "COLD SHOULDER", back: "#2b221a", ink: "#ecdcb8", font: "700 50px Georgia" }, 26: { text: "FINISH", back: "#16242c", ink: "#e9d6a6" }, 27: { text: "START", back: "#16242c", ink: "#e9d6a6" },
    28: { text: "", back: "#d8d2c6", draw: (x: CanvasRenderingContext2D) => { x.translate(256, 64); x.fillStyle = "#20262b"; x.beginPath(); x.arc(0, 0, 61, 0, 7); x.fill(); x.strokeStyle = "#d9b469"; x.fillStyle = "#d9b469"; x.lineWidth = 3; x.beginPath(); x.arc(0, 0, 57, 0, 7); x.stroke(); for (let i = 0; i < 12; i++) { x.save(); x.rotate((i / 12) * 6.2832); x.fillRect(-2, -53, 4, i % 3 ? 8 : 14); x.restore(); } for (const [a, l, w] of [[3.7, 32, 6], [0.95, 46, 4]]) { x.save(); x.rotate(a); x.fillRect(-w / 2, -l, w, l + 6); x.restore(); } } } }),
  land: (c: Course) => new Alps(c, relief),
  build(site) {
    const { course: c, land, pick, road } = site, { main, zones } = c, smoke: Smoke[] = [], air: Puff[] = [], r = rng(21), forest = new Forest();
    // The road: wet asphalt, trodden snow on both sides, cobbles in the village.
    /** Whether a side way of ice has worn through the pavement there. */ const iced = (s: number, part: number, side: number) => { for (const [k, a, b, e] of [[CAVE, c.forks[2].from - 2, c.forks[2].from + 40, 1], [CAVE, c.forks[2].to - 48, c.forks[2].to + 2, -1], [BOB, c.forks[3].from - 2, c.forks[3].from + 40, 1], [BOB, c.forks[3].to - 48, c.forks[3].to + 2, 1]]) if (e === side && s > a && s < b) { const p = main.near(s), w = c.routes[k], q = pt(main, s, e * (p.half + (e < 0 ? p.walkL : p.walkR) * (part === 2 ? 0.25 : 0.75))), l = w.locate(q[0], q[2]); if (l.s > 2.5 && l.s < w.length - 2.5 && Math.abs(l.lat) < w.near(l.s).half + 0.3) return true; } return false; };
    const town = (s: number) => s > M.out + 26 && s < M.bridge - 6; const lay = (leave: [number, number][]) => mainRoad(land, section(site), { rural: (s) => !town(s), leave, beside: (s, part, _, side) => (part > 3 || (part > 1 && iced(s, part, side)) ? null : town(s) && !(side > 0 && part > 1 && s > c.forks[2].from - 14 && s < c.forks[2].from + 46) ? (part < 2 ? { layer: "concrete", tint: 0xa7a198 } : { layer: "cobble", tint: 0xb5b0a8 }) : part < 1 ? DIRTY : PACKED) });
    // What lies in the open after the gallery is laid by itself, as it has other light than what lies inside.
    { const end = (Math.floor(M.out / 110) + 1) * 110; lay([[M.out, end], [M.bridge, M.larch], zones.lake]); lay([[0, M.out], [end, main.length]]); }
    strip(road(M.bridge), main, M.bridge, M.larch, 2, (p) => [-1, -0.5, 0, 0.5, 1].map((t) => ({ lat: t * (p.half + 0.55), y: 0 })), () => ({ kind: "wood", tint: 0x7a644c, p: 24, dry: true }), "plank");
    rails(c, pick, PAINT); ramps(c, pick, PAINT); arrows(c, site.mouths, pick, PAINT); guides(land, pick, site.mouths, { ...PAINT, apart: 1.3 }); gate(land, pick, c.finish, 26, 1.2); gate(land, pick, 22, 27, 0.9, 25);
    { const at: [number, number][] = []; for (const [a, b, e] of [[c.forks[2].to - 48, c.forks[2].to + 2, -1], [c.forks[3].from - 2, c.forks[3].to + 2, 1]]) for (let s = a; s < b; s += 0.5) for (const part of [2, 3]) if (iced(s, part, e) !== iced(s + 0.5, part, e)) { const p = main.near(s), w = e < 0 ? p.walkL : p.walkR; if (w < 1.6) at.push([s, e * (p.half + w * (part === 2 ? 0.25 : 0.75))]); } heaps(site, at); }
    HAZARD.length = 0; flanks(site); wedges(site); icePatches(site); poles(site); sticks(site); topPoles(site); trunk(site); frozenFall(site, M.hair2 + 31, 1, 12.5); steepCut(site); gallery(site); stores(site); ramparts(site, c.gaps[0].from - 40 > 0 ? shedStart(site) : 60, (m, a, b) => bank(site, m, c.routes[SHEDS], a, b, 0.6, 14, shedStart(site) + 4)); wing(site); bridge(site); bobRun(site); iceCave(site, ...ROOF);
    lake(site); village(site, smoke, r); pass(site, smoke, r); snowmen(site); street(site, (x, y, z, k) => forest.put("spruce", 0, x, y, z, k)); fences(site); barriers(site); barns(site, r); boulders(site); shrine(site, M.balcony + 58, 1); plough(site, M.larch + 96, 1); cableway(site);
    for (const m of mountains(land)) site.add(m); plant(land, forest); if (green) for (const o of forest.build(green)) site.add(o);
    for (const { at, size } of smoke) for (let i = 0; i < 7; i++) air.push({ at, size: 0.55 * size, way: [2.6 + r(), 8.5 + 3 * r(), 1.6 * r()], life: 11, phase: i / 7 + r() * 0.05, dense: 0.5, grow: 5.5 });
    // Snow the wind takes off the walls and crests, and mist in the gorge and over the lake.
    for (let s = 60; s < M.turnoff; s += 9) for (const e of [-1, 1]) { const w = land.sides.wall(s, e); if (w < 2.4 || r() < 0.4) continue; const p = main.near(s), q = pt(main, s, e * (p.half + p.walkL + 1.2), w + 0.1); air.push({ at: q, size: 0.7 + r() * 0.6, way: [5 + r() * 3, 0.2 - r(), 1.5], life: 2.4 + r() * 1.6, phase: r(), dense: 0.16, grow: 2.6, flat: 0.55 }); }
    for (let i = 0; i < 26; i++) { const s = M.bridge + (r() - 0.5) * 60, q = pt(main, s, (r() - 0.5) * 130, 0); air.push({ at: [q[0], land.height(q[0], q[2]) + 2 + r() * 3, q[2]], size: 9 + r() * 9, way: [8, 1, 3], life: 40, phase: r(), dense: 0.13, grow: 1.3, flat: 0.35 }); } for (let i = 0; i < 60; i++) { const a = r() * 6.28, d = 120 + r() * 520, p = main.samples[M.lake + 120]; air.push({ at: [p.x + 40 + Math.sin(a) * d * 0.6, 3 + r() * 3, p.z - 260 + Math.cos(a) * d], size: 34 + r() * 40, way: [16, 0.5, 6], life: 70, phase: r(), dense: 0.17, grow: 1.2, flat: 0.16 }); }
    // Fog that fills the valley below the hairpins until the sun gets there.
    for (let i = 0; i < 46; i++) { const s = M.sweep3 + r() * (M.gallery - M.sweep3), l = 95 + r() * 230, q = pt(main, s, 0), x = q[0] + l * (0.6 + 0.5 * r()), z = q[2] - 40 + r() * 80, y = land.height(x, z); if (y > q[1] - 14) continue; air.push({ at: [x, y + 6 + r() * 7, z], size: 34 + r() * 42, way: [14, 0.6, -9], life: 80, phase: r(), dense: 0.2, grow: 1.2, flat: 0.17 }); }
    site.add(puffs(air)); site.add(blinkers(HAZARD));
    // Sun that comes in low between the posts of the gallery.
    { const list: Parameters<typeof beams>[0] = [], run: V = [-SUN.x * 13, -SUN.y * 13, -SUN.z * 13]; for (let s = Math.ceil(M.portal / 6) * 6; s < M.out - 6; s += 6) { const e = main.near(s).half + main.near(s).walkR + 0.4; for (const d of [0.4, 2.2, 3.9, 5.6]) list.push({ a: pt(main, s + d, e, 5.6), b: pt(main, s + d, e, 0.6), run, k: 0.035 + 0.055 * r() }); list.push({ a: pt(main, s + 0.4, e, 5.7), b: pt(main, s + 5.6, e, 5.7), run, k: 0.07 }); }
      // Low through the lattice of the bridge, and down through the hole in the roof of the ice cave.
      for (let s = M.bridge + 2; s < M.larch - 3; s += 4.4) { const e = Math.sign(main.near(s).rx * SUN.x + main.near(s).rz * SUN.z) * (main.near(s).half + 0.7); for (const d of [0.7, 2.2, 3.6]) list.push({ a: pt(main, s + d, e, 3.7), b: pt(main, s + d, e, 1.3), run: [-SUN.x * 9, -SUN.y * 9, -SUN.z * 9], k: 0.06 + 0.06 * r() }); }
      const w = c.routes[CAVE], h = pt(w, ROOF[0] + 0.47 * (ROOF[1] - ROOF[0]), 0.6, 6.2); for (let i = 0; i < 7; i++) { const a = i * 0.9, x = Math.cos(a) * 1.2, z = Math.sin(a) * 1.2; list.push({ a: [h[0] - x, h[1], h[2] - z], b: [h[0] + x, h[1], h[2] + z], run: [-SUN.x * 1.8, -6.6, -SUN.z * 1.8], k: 0.5 }); }
      site.add(beams(list)); }
  },
};
export default scenery;
const shedStart = (site: Site<Alps>) => { const way = site.course.routes[SHEDS]; for (let s = 40; s < way.length; s++) { const p = way.near(s); if (site.course.main.locate(p.x, p.z, M.leg5 + s).s >= M.portal) return s; } return 118; };

/** The lake: black ice in all directions, a paler track that was cleared for the race. */
function lake(site: Site<Alps>) {
  const { course: { main, finish }, land, road } = site, y = main.samples[main.length].y, C = main.samples[main.length], n = main.length, r = rng(14), black: Skin = { kind: "ice", p: 8, q: 0 }, worn: Skin = { kind: "ice", p: 96, q: 0 };
  for (let x = -640; x < 640; x += 32) for (let z = -1150; z < 420; z += 32) { const a = C.x + 40 + x, b = C.z - 330 + z + 200; let wet = false; for (const [i, k] of [[0, 0], [32, 0], [0, 32], [32, 32], [16, 16]]) if (land.height(a + i, b + k) < 2.02) wet = true; if (!wet) continue; const q = main.locate(a + 16, b + 16, n - 60), near = Math.abs(q.lat) < 170 && b > C.z - 60, m = near ? road(Math.min(n - 1, Math.max(M.lake, q.s))) : site.back(b, a); m.quad([a, y - 0.012, b + 32], [a + 32, y - 0.012, b + 32], [a + 32, y - 0.012, b], [a, y - 0.012, b], black); }
  for (let a = M.lake; a < n; a += 55) { const b = Math.min(n, a + 55); strip(road(a), main, a, b, 2.5, (p) => [-1, -0.75, -0.4, 0, 0.4, 0.75, 1].map((t) => ({ lat: t * (p.half + 1.4), y: 0.006 })), () => worn);
    for (const e of [-1, 1]) { const rows: V[][] = []; for (let s = a; ; s = Math.min(b, s + 1.6)) { const w = main.near(s).half + 1.1, k = smooth(M.lake + 2, M.lake + 14, s) * (0.55 + 0.7 * noise(s * 0.2, e * 5)), j = noise(s * 0.6, e * 3 + 9) - 0.5; rows.push([[0, 0], [0.25, 0.28], [0.7, 0.5], [1.3, 0.42], [2.2, 0.16], [3.6, 0]].map(([d, h]) => pt(main, s, e * (w + d * (1 + 0.3 * j)), h * k * (1 + 0.5 * j) - (d === 0 || d > 3 ? 0.02 : 0)))); if (s >= b) break; } sheet(road(a), rows, SNOW, undefined, e < 0); } }
  // Drifts further out, long and low the way the wind lay.
  for (let i = 0; i < 90; i++) { const s = M.lake + 20 + r() * 420, l = (r() < 0.5 ? -1 : 1) * (18 + r() ** 1.4 * 150), c = pt(main, Math.min(s, n), l), over = Math.max(0, s - n), x = c[0] + C.fx * over, z = c[2] + C.fz * over, L = 5 + r() * 16, W = 0.8 + r() * 2.4, h = 0.05 + r() * 0.14; if (land.height(x, z) > 1.99) continue; const rows: V[][] = Array.from({ length: 9 }, (_, k) => { const t = k / 8, wide = Math.sin(t * 3.14) ** 0.7 * W * (0.7 + 0.5 * noise(i + k * 0.5, 3)); return [-1, -0.6, 0, 0.6, 1].map((u): V => [x + (t - 0.5) * L * 0.9 + u * wide * 0.44, y - 0.01 + h * (1 - u * u) * Math.sin(t * 3.14), z - (t - 0.5) * L * 0.44 + u * wide * 0.9]); }); sheet(site.pick(x, z, Math.min(n - 1, s)), rows, { ...SNOW, p: 0 }, undefined, false); }
  // Small spruces show the way across, as people do it on frozen lakes.
  for (let s = M.lake + 10; s < finish - 12; s += 19) for (const e of [-1, 1]) { const q = pt(main, s, e * (main.near(s).half + 2.1), 0.1), m = road(s); m.tube([q, [q[0], q[1] + 1.7, q[2]]], 0.025, BEAM, 5); m.quad([q[0], q[1] + 1.35, q[2]], [q[0] + 0.55, q[1] + 1.46, q[2] - 0.1], [q[0] + 0.55, q[1] + 1.56, q[2] - 0.1], [q[0], q[1] + 1.68, q[2]], { kind: "cloth", tint: 0xb5512b, p: 160, q: 0 }); m.quad([q[0] + 0.55, q[1] + 1.46, q[2] - 0.1], [q[0], q[1] + 1.35, q[2]], [q[0], q[1] + 1.68, q[2]], [q[0] + 0.55, q[1] + 1.56, q[2] - 0.1], { kind: "cloth", tint: 0xb5512b, p: 160, q: 0 }); }
  // A boat house with a jetty frozen in.
  for (const [s, l, turn] of [[M.lake + 34, -34, 0.5], [M.lake + 96, 44, -0.7]] as const) { const c = pt(main, s, l), g = land.height(c[0], c[2]), h = main.near(s).heading, m = road(s); chalet(m, site.road(s).trim, [c[0], Math.max(y + 0.5, g), c[2]], h + (l < 0 ? 1.57 : -1.57) + turn, { w: 5.2, d: 7.5, floors: 1, low: true, pitch: 0.8, balcony: false, chimney: false, all: { kind: "wood", tint: 0x4c3a2c, p: 20 }, lit: 0 }, r); const f = new Frame(m, [c[0], y, c[2]], h + (l < 0 ? 1.57 : -1.57) + turn); f.box(-1, 0.3, 4, 1, 0.42, 12, PALE); cap(m, f.p(-1, 0.42, 12), f.p(1, 0.42, 12), f.p(1, 0.42, 4), f.p(-1, 0.42, 4), 0.2, 4); for (const z of [5, 8, 11.6]) for (const x of [-0.95, 0.95]) f.tube([[x, -1, z], [x, 0.9, z]], 0.09, BEAM, 6, true); }
}

/** Houses on both sides of the street, the square with its church and well. */
function village(site: Site<Alps>, smoke: Smoke[], r: () => number) {
  const { course: c, course: { main }, land, road } = site, woods = [0x5d4029, 0x4b3526, 0x6f5136, 0x57402f, 0x7a6249], shut = [0x3d5a45, 0x7c3227, 0x47596a, 0x8a6a35, 0x5a4a3c];
  const put = (s: number, side: number, back: number, w: number, d: number, floors: number, more: Partial<Chalet> = {}, turn = 0) => { const p = main.near(s), lat = side * (p.half + p.walkL + back + d / 2), c = pt(main, s, lat), yaw = p.heading + (side > 0 ? -Math.PI / 2 : Math.PI / 2) + turn, f = new Frame(road(s), c, yaw), at = [[-w / 2, d / 2], [w / 2, d / 2], [w / 2, -d / 2], [-w / 2, -d / 2]].map(([x, z]) => f.p(x, 0, z)); if (!land.plan.fits(at[0], at[1], at[2], at[3])) return; land.plan.fill(at[0], at[1], at[2], at[3]); const front = f.p(0, 0, d / 2), g = land.height(front[0], front[2]), y = Math.min(g + 0.15, main.height(s) + (back > 12 ? 40 : 1.2)), low = Math.min(...at.map((q) => land.height(q[0], q[2]))); if (y - low > 5.5) return;
    chalet(road(s), site.road(s).trim, [c[0], y, c[2]], yaw, { w, d, floors, wood: woods[Math.floor(r() * 5)], shutter: shut[Math.floor(r() * 5)], sink: Math.max(1, y - low + 0.6), lit: 0.5, ...more }, r, smoke); const l = f.p(0.9, 2.4, d / 2 + 0.6); site.light(l[0], y + 2.4, l[2], 5.5, [0.95, 0.5, 0.2]);
    if (r() < 0.7) { const e = r() < 0.5 ? -1 : 1, q = new Frame(road(s), [c[0], y, c[2]], yaw), z0 = -d * 0.35, z1 = d * 0.3, a = q.p(e * (w / 2 + 0.55), 0, z0), b = q.p(e * (w / 2 + 0.55), 0, z1); firewood(site.road(s).trim, a, b, 1.35 + r() * 0.5, 0.7, r, false); } };
  // Right side, from the end of the gallery; left side, from where the shed tops come down.
  let s = M.out + 34; while (s < M.square - 8) { const w = 7.5 + r() * 2.5; put(s + w / 2, 1, 2.4 + r() * 1.6, w, 9 + r() * 2.5, r() < 0.55 ? 2 : 3); s += w + 3.6 + r() * 3; } for (s = M.village + 44; s < M.square - 6;) { const w = 7.5 + r() * 2.5; put(s + w / 2, -1, 2 + r() * 1.6, w, 9 + r() * 2, r() < 0.5 ? 2 : 3); s += w + 3.4 + r() * 2.4; }
  // Round the square.
  put(M.square + 8, 1, 7, 10, 11, 3); put(M.square + 27, 1, 9, 9, 10, 2); put(M.square + 46, 1, 8, 11, 11, 3); put(M.square + 64, 1, 5, 8, 9, 2);
  { const q = pt(main, M.square + 36, -(main.near(M.square + 36).half + 19)), h = main.near(M.square + 36).heading + Math.PI / 2, y = Math.min(land.height(q[0], q[2]) + 0.1, main.height(M.square + 36) + 0.8), f = new Frame(road(M.square), [q[0], 0, q[2]], h), at = [[-6, 4], [6, 4], [6, -18], [-6, -18]].map(([x, z]) => f.p(x, 0, z)); land.plan.fill(at[0], at[1], at[2], at[3]); church(road(M.square + 36), [q[0], y, q[2]], h, rng(2)); const l = f.p(1.4, 0, 4); site.light(l[0], y + 3, l[2], 6, [1, 0.55, 0.22]); } put(M.square + 10, -1, 6, 9, 10, 2); put(M.square + 64, -1, 5, 9, 10, 3);
  for (s = M.square + 82; s < M.edge - 14;) { const w = 7 + r() * 2.6; for (const e of [-1, 1]) if (r() < 0.86) put(s + w / 2 + r() * 2, e, 1.8 + r() * 2.2, w, 8.5 + r() * 2.5, r() < 0.65 ? 2 : 3); s += w + 5 + r() * 3; }
  // A second row up the slope, and barns in the fields.
  for (s = M.out + 50; s < M.edge; s += 13 + r() * 7) for (const e of [-1, 1]) if (r() < 0.75) put(s, e, 19 + r() * 9, 7 + r() * 2.5, 8 + r() * 2, r() < 0.7 ? 2 : 1, r() < 0.3 ? { low: true, chimney: false, lit: 0, balcony: false } : {}, (r() - 0.5) * 0.7);
  well(site, M.square + 24, 1); { const b = c.blocks.find((q) => q.kind === "bus")!; bus(site, b.s, b.lat); }
  for (const [k, e] of [[M.village + 8, 1], [M.village + 40, -1], [M.square - 14, 1], [M.square + 16, -1], [M.square + 58, 1], [M.square + 96, -1], [M.square + 128, 1], [M.square + 160, -1], [M.square + 196, -1]] as const) { const p = main.near(k), q = pt(main, k, e * (p.half + p.walkL + 0.1), 0.05); site.put({ name: "street_lamp_01", x: q[0], y: q[1], z: q[2], yaw: p.heading }); site.light(q[0], q[1] + 4, q[2], 9, [1.1, 0.58, 0.22]); }
}

/** The saddle: a stone hut, a flag, a bench, a sign. */
function pass(site: Site<Alps>, smoke: Smoke[], r: () => number) {
  const { course: { main }, land, road } = site, m = road(0), p = main.near(12), h = p.heading, at = (s: number, l: number): V => { const q = pt(main, s, l); return [q[0], land.height(q[0], q[2]), q[2]]; };
  const hut = at(13, -13.5); chalet(m, site.road(0).trim, [hut[0], main.height(13) + 0.1, hut[2]], h + Math.PI / 2, { w: 8, d: 11, floors: 1, low: true, pitch: 0.75, balcony: false, all: { ...DRY, kind: "wall" }, shutter: 0x7c3227, lit: 0.9, snow: 0.6, sink: 3 }, r, smoke); const f = new Frame(m, [hut[0], main.height(13) + 0.1, hut[2]], h + Math.PI / 2); f.box(-3.6, 0, 6.3, -1.2, 0.5, 6.8, PALE); f.quad([1.7, 2.45, 5.53], [-1.7, 2.45, 5.53], [-1.7, 3.3, 5.53], [1.7, 3.3, 5.53], { kind: "sign", p: 14 }, signAt(25)); const l = f.p(1.2, 2.2, 6.4); site.light(l[0], l[1], l[2], 7, [1.1, 0.58, 0.22]);
  for (let s = 0; s <= 26; s++) for (let q = -20; q < -7; q += 1) { const o = pt(main, s, q); land.plan.take(o[0], o[2]); }
  const pole = at(4, -9.2); m.tube([pole, [pole[0], pole[1] + 8, pole[2]]], 0.05, IRON, 6, true); m.quad([pole[0] + 0.05, pole[1] + 6.4, pole[2]], [pole[0] + 2.1, pole[1] + 6.3, pole[2] + 0.4], [pole[0] + 2.1, pole[1] + 7.6, pole[2] + 0.4], [pole[0] + 0.05, pole[1] + 7.8, pole[2]], { kind: "cloth", tint: 0x9c3b2a, p: 220, q: 45 }); m.quad([pole[0] + 2.1, pole[1] + 6.3, pole[2] + 0.4], [pole[0] + 0.05, pole[1] + 6.4, pole[2]], [pole[0] + 0.05, pole[1] + 7.8, pole[2]], [pole[0] + 2.1, pole[1] + 7.6, pole[2] + 0.4], { kind: "cloth", tint: 0x9c3b2a, p: 220, q: 45 });
  const post = at(34, 8.4), g = new Frame(m, [post[0], main.height(34), post[2]], h); void g; void CONCRETE; void CAVE; void mix;
}
/** Hay barns and a hut or two on the slopes between the bends, where the ground is level enough. */
function barns(site: Site<Alps>, r: () => number) {
  const { land, course: { main } } = site; for (const [s, side, w, d, home] of [[700, 1, 5, 6.5, 0], [790, -1, 6.5, 8, 1], [880, -1, 4.6, 6, 0], [1010, 1, 5, 7, 0], [1100, 1, 7, 8.5, 1], [1190, -1, 5, 6.5, 0], [1310, 1, 5, 6, 0], [1400, 1, 6, 8, 0], [2240, 1, 5.5, 7, 0], [2390, -1, 7, 9, 1], [2500, 1, 5, 6.5, 0], [2650, -1, 6.5, 8, 1]] as const) {
    let best = 1e9, f: Frame | null = null; for (let l = 17; l < 52; l += 2.5) for (const u of [-10, 0, 10]) { const q = pt(main, s + u, side * l), h = main.near(s + u).heading + (side > 0 ? -Math.PI / 2 : Math.PI / 2) + 0.4 * Math.sin(s), g = new Frame(site.back(q[2], q[0]), q, h), at = [[-w / 2 - 1, d / 2 + 1], [w / 2 + 1, d / 2 + 1], [w / 2 + 1, -d / 2 - 1], [-w / 2 - 1, -d / 2 - 1]].map(([x, z]) => g.p(x, 0, z)), y = at.map((v) => land.height(v[0], v[2])), k = Math.max(...y) - Math.min(...y) + l * 0.05; if (k < best && Math.max(...y) - Math.min(...y) < 3.4 && at.every((v) => land.distance(v[0], v[2]) > 5) && land.plan.fits(at[0], at[1], at[2], at[3])) { best = k; f = g; } }
    if (!f) continue; const at = [[-w / 2 - 1, d / 2 + 1], [w / 2 + 1, d / 2 + 1], [w / 2 + 1, -d / 2 - 1], [-w / 2 - 1, -d / 2 - 1]].map(([x, z]) => f!.p(x, 0, z)), y = Math.max(...at.map((v) => land.height(v[0], v[2]))) - 0.7; land.plan.fill(at[0], at[1], at[2], at[3]);
    chalet(f.m, site.road(s).trim, [f.at[0], y, f.at[2]], f.yaw, { w, d, floors: 1, low: true, pitch: 0.8, balcony: false, chimney: false, sink: 4, lit: home ? 0.8 : 0, all: { kind: "wood", tint: [0x4c3a2c, 0x5a4634, 0x43362c][s % 3], p: 22 }, snow: 0.6 }, r); }
}
