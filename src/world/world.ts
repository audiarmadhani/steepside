import { BufferAttribute, BufferGeometry, CubeCamera, DepthTexture, DoubleSide, Group, HalfFloatType, InstancedMesh, LessEqualCompare, LinearFilter, type Material, Matrix4, Mesh, MeshBasicMaterial, type MeshStandardMaterial, MeshStandardMaterial as Standard, type Object3D, OrthographicCamera, PlaneGeometry, PMREMGenerator, type Scene, type ShaderMaterial, type Texture, UnsignedIntType, Vector3, WebGLCubeRenderTarget, type WebGLRenderer, WebGLRenderTarget } from "three";
import { lit } from "../render/lit";
import { shared, SUN } from "../render/light";
import { type Course, Terrain } from "../sim/course";
import type { Route } from "../sim/route";
import { clamp, fbm, mix, noise, rng, smooth } from "../sim/math";
import { Cars, type CarSpot } from "./cars";
import { farHouse, row } from "./houses";
import { Land, mainRoad } from "./land";
import { Mesher, type Skin, type V } from "./mesher";
import { broad, greens, pine, tuft } from "./plants";
import { Props } from "./props";
import { loadSurface } from "./surface";
import { arrows, crossStreets, harbour, type Placed, rails, ramps, sideRoutes, tunnel } from "./works";

const PIECE = 110;
export class World {
  readonly group = new Group(); readonly props = new Props(); land!: Land; private chunks: { mesh: Mesh; material: MeshStandardMaterial; s: number }[] = []; private probes: Texture[] = []; readonly stats = { triangles: 0, build: 0 };
  private depth = new Map<Material, Material>(); private farMaterial!: MeshStandardMaterial; private grassy: InstancedMesh[] = [];
  constructor(readonly course: Course) {}

  async build(note: (t: string, k: number) => void) {
    note("Surfaces", 0.1); const [surface, green] = await Promise.all([loadSurface(), greens(), this.props.load(["street_lamp_01", "fire_hydrant", "metal_trash_can", "concrete_road_barrier", "covered_car", "modular_fire_escape", "utility_box_01", "outdoor_table_chair_set_01", "planter_box_02", "exterior_aircon_unit", "namaqualand_boulder_02", "fern_02", "trashbag", "plastic_crate_01", "painted_wooden_bench"])]).then(([a, b]) => [a, b] as const);
    note("Streets", 0.35); await new Promise((r) => setTimeout(r)); const t0 = performance.now(), c = this.course, { main } = c, land = (this.land = new Land(c));
    const n = Math.ceil(main.length / PIECE), near = Array.from({ length: n }, (_, i) => new Mesher(i + 1)), far = Array.from({ length: 14 }, (_, i) => new Mesher(i + 90)), sky = Array.from({ length: 1 }, () => new Mesher(777));
    const pick = (x: number, z: number, s?: number) => { const q = s ?? main.locate(x, z).s; return near[clamp(Math.floor(q / PIECE), 0, n - 1)]; }, back = (z: number) => far[clamp(Math.floor((-z + 100) / 200), 0, far.length - 1)];

    mainRoad(land, (s) => near[clamp(Math.floor(s / PIECE), 0, n - 1)]); rails(c, pick); ramps(c, pick); arrows(c, new Terrain(c).mouths, pick); sideRoutes(land, pick); const lanes = crossStreets(land, pick), under = tunnel(land, pick); harbour(land, pick); (surface.uniforms.uMarket.value as { x: number }).x = c.zones.market[0] + 14;
    this.houses(land, pick, lanes, under); this.city(land, back); for (const f of land.plan.later) f(); this.terrain(land, back, sky[0]); this.coast(land, pick);
    const lamps = this.furniture(land, pick, lanes); this.wires(pick);

    near.forEach((m, i) => { if (!m.n) return; const mat = surface.make(); this.addPiece(m, mat, i * PIECE + PIECE / 2); }); this.farMaterial = surface.make(); for (const m of [...far, ...sky]) if (m.n) this.addPiece(m, this.farMaterial, -1);
    this.props.add(lamps); this.group.add(this.props.group); this.greenery(land, green); this.depth = green.depth; this.group.add(this.sea());
    const parked: CarSpot[] = c.blocks.filter((b) => b.kind === "car").map((b) => { const r = c.routes[b.route], p = r.near(b.s), o = { x: 0, y: 0, z: 0 }; r.point(b.s, b.lat, o); return { ...o, yaw: p.heading + b.turn + (b.lat < 0 ? Math.PI : 0), pitch: Math.atan(p.slope) * (b.lat < 0 ? -1 : 1), style: b.id * 7 + 1, paint: b.id * 5 + 2, roll: 0 }; });
    for (let i = 0; i < parked.length; i += 8) this.group.add(new Cars(parked.slice(i, i + 8), false).group);
    this.stats.build = Math.round(performance.now() - t0); this.group.traverse((o) => { if (o instanceof Mesh) this.stats.triangles += ((o.geometry.index?.count ?? o.geometry.attributes.position.count) / 3) * (o instanceof InstancedMesh ? o.count : 1); });
  }
  private addPiece(m: Mesher, mat: MeshStandardMaterial, s: number) { const mesh = new Mesh(m.geometry(), mat); mesh.receiveShadow = true; mesh.matrixAutoUpdate = false; this.group.add(mesh); this.chunks.push({ mesh, material: mat, s }); }

  private houses(land: Land, pick: (x: number, z: number, s?: number) => Mesher, lanes: Route[], under: { t0: number; t1: number; deck: number }) {
    const c = this.course, { main, zones, crosses, forks } = c, [, stairs, roof, canal] = c.routes, zone = (s: number) => main.near(s).zone, edge = (side: number) => (s: number) => { const p = main.near(s); return p.half + (side < 0 ? p.walkL : p.walkR) + 0.3; };
    const cuts = [zones.town[0] + 6, ...crosses.flatMap((q) => [q.s, q.s + q.len]), under.t0 - 1], tall: [number, number] = [2, 4];
    for (let i = 0; i < cuts.length - 1; i++) { if (i % 2) continue; const a = cuts[i], b = cuts[i + 1]; for (const side of [-1, 1] as const) { const over = side > 0 && a > crosses[1].s && a < crosses[3].s + 20; if (over) continue; const parts = a < zones.steep[0] ? [a, zones.town[1] + 1] : b > zones.market[0] ? [a, b] : [a, b]; row(land, pick, main, side, parts[0], parts[1], edge(side), zone, 100 + i * 2 + side, { floors: tall, depth: 12, ends: true }); } }
    // Behind the roof run, taller houses look down on it.
    for (let k = 1; k <= 3; k++) row(land, pick, main, 1, crosses[k].s + crosses[k].len - 1, crosses[k].s + crosses[k].len + 73, () => 20.6, zone, 300 + k, { floors: [3, 5], depth: 12, ends: true, bare: true }); void roof;
    for (const [i, r] of lanes.entries()) for (const side of [-1, 1] as const) row(land, pick, r, side, 1, r.length, () => 7.75, () => (i % 3 ? "town" : "market"), 400 + i * 2 + side, { floors: [2, 4], depth: 11, minDepth: 5, ends: true });
    for (const side of [-1, 1] as const) { row(land, pick, stairs, side, 14, stairs.length - 14, (s) => stairs.near(s).half + 0.45, () => "stairs", 500 + side, { floors: [1, 3], depth: 10, minDepth: 3.5 }); row(land, pick, canal, side, 24, canal.length - 24, (s) => canal.near(s).half + 5.3, () => "market", 600 + side, { floors: [2, 4], depth: 11, minDepth: 4, ground: (s) => mix(main.height(forks[2].from), main.height(forks[2].to), clamp(s / canal.length, 0, 1)) }); }
    // On top of the tunnel, and around the quay.
    for (const [lat, side] of [[4, -1], [4, 1]] as const) { const r = rng(700 + side); for (let s = under.t0 + 1; s < under.t1 - 6;) { const w = 7 + r() * 4, p = main.near(s + w / 2), o = { x: 0, y: 0, z: 0 }; main.point(s + w / 2, side * (lat + 5), o); farHouse(pick(o.x, o.z, s), o.x, o.z, under.deck, 10, w - 0.3, 7 + r() * 8, p.heading, r, 0.25); s += w; } }
    const q0 = zones.pier[0]; for (const side of [-1, 1] as const) row(land, pick, main, side, q0 + 3, q0 + 46, edge(side), () => "pier", 800 + side, { floors: [1, 3], depth: 11, ends: true });
    // Second rows fill the blocks.
    for (const side of [-1, 1] as const) for (const back of [27, 42]) row(land, pick, main, side, zones.town[0] + 30, zones.tunnel[0] - 4, (s) => edge(side)(s) + back - 12, () => "town", 900 + back * side, { floors: [2, 5], depth: 11, minDepth: 7, ground: (_, x, z) => land.height(x, z) });
  }

  private city(land: Land, back: (z: number) => Mesher) {
    const r = rng(41); for (let z = -890; z > land.coast + 8; z -= 13.5) for (let off = -400; off < 330; off += 13) {
      if (r() < 0.12 || Math.abs(((z % 68) + 68) % 68) < 9) continue; const x = land.road(z) + off + (r() - 0.5) * 3, zz = z + (r() - 0.5) * 3, y = land.height(x, zz); if (y < 1.5 || r() < smooth(180, 400, Math.abs(off)) * 0.55 + smooth(-1000, -880, z) * 0.6) continue;
      const w = 8.5 + r() * 3, d = 8 + r() * 3, k = Math.max(w, d) / 2 + 0.3, P = (a: number, b: number): V => [x + a * k, 0, zz + b * k]; if (!land.plan.fits(P(-1, 1), P(1, 1), P(1, -1), P(-1, -1))) continue; land.plan.fill(P(-1, 1), P(1, 1), P(1, -1), P(-1, -1));
      const centre = 1 - smooth(40, 330, Math.abs(off)), high = r() < 0.05 * centre ? 22 + r() * 16 : 0, tall = high || 6 + r() * 6 + centre * 5; land.plan.raise(P(-1, 1), P(1, 1), P(1, -1), P(-1, -1), y + tall); farHouse(back(zz), x, zz, y - 0.5, w, d, tall, (noise(x * 0.004, z * 0.004) - 0.5) * 0.6 + (r() < 0.5 ? 0 : Math.PI / 2), r);
    }
  }

  private terrain(land: Land, back: (z: number) => Mesher, wide: Mesher) {
    const { zones } = this.course, skin = (town: boolean): Skin => ({ kind: "land", p: town ? 1 : 0, layer: "grass" }), grid = (m: (z: number) => Mesher, xs: (z: number) => number[], zs: number[], h: (x: number, z: number) => number, town: (x: number, z: number) => boolean, drop?: (x: number, z: number) => boolean) => {
      const rows = zs.map((z) => xs(z).map((x): V => [x, h(x, z), z])), nr = (i: number, k: number): V => { const a = rows[i][Math.max(0, k - 1)], b = rows[i][Math.min(rows[i].length - 1, k + 1)], c = rows[Math.max(0, i - 1)][k], d = rows[Math.min(rows.length - 1, i + 1)][k], dx = (b[1] - a[1]) / (b[0] - a[0]), dz = (d[1] - c[1]) / (d[2] - c[2] || 1), l = Math.hypot(dx, 1, dz); return [-dx / l, 1 / l, -dz / l]; };
      for (let i = 0; i < rows.length - 1; i++) { const M = m(zs[i]), ids = [0, 1].map((e) => rows[i + e].map((p, k) => M.vertex(...p, nr(i + e, k), p[0], p[2], skin(town(p[0], p[2]))))); for (let k = 0; k < rows[i].length - 1; k++) { if (drop?.(rows[i][k][0], rows[i][k][2])) continue; M.face(ids[0][k], ids[0][k + 1], ids[1][k + 1], ids[1][k]); } }
    };
    const R = 175, xs = (z: number) => { const c = Math.round(land.road(z) / 5) * 5; void c; return Array.from({ length: 105 }, (_, k) => -200 + k * 5 + 0); }, zs = Array.from({ length: 536 }, (_, i) => 130 - i * 5).filter((z) => z > land.coast - 14); zs.push(land.coast + 0.5, land.coast - 4); zs.sort((a, b) => b - a); void R;
    const city = (_: number, z: number) => z < -900 && z > land.coast - 6; grid(back, xs, zs, (x, z) => land.carved(x, z), city);
    const X = Array.from({ length: 130 }, (_, k) => -2600 + k * 40), Z = Array.from({ length: 110 }, (_, k) => 1500 - k * 40).filter((z) => z > land.coast - 60);
    const outer = (x: number, z: number) => { const off = x - land.road(z), h = land.height(x, z); return h + smooth(380, 1900, -off) * (210 + 170 * fbm(x * 0.0016, z * 0.0016 + 9)) * smooth(land.coast, land.coast + 500, z) - 2 - (off > 300 ? smooth(300, 700, off) * 40 : 0) + (z > 60 ? fbm(x * 0.004, z * 0.004) * smooth(60, 900, z) * 160 : 0); };
    grid(() => wide, () => X, Z, outer, () => false, (x, z) => x >= -200 && x + 40 <= 320 && z <= 130 && z - 40 > land.coast); void zones;
    // Far shore, a bridge and a town over the water.
    const r = rng(5); for (const [dist, high, seed] of [[2300, 150, 3], [3300, 330, 8]] as const) { let prev: [V, V] | null = null; for (let a = -78; a <= 82; a += 1.6) { const t = (a * Math.PI) / 180, k = fbm(a * 0.09 + seed * 7, seed, 5), gap = smooth(4, 14, Math.abs(a - 13)), h = -5 + high * Math.max(0, k * 1.7 - 0.35) * mix(0.12, 1, gap), x = Math.sin(t) * dist + 60, z = land.coast + 300 - Math.cos(t) * dist, cur: [V, V] = [[x, -10, z], [x, h, z]]; if (prev) wide.quad(prev[0], cur[0], cur[1], prev[1], { kind: "land", layer: "forest" }); if (dist < 3000 && gap > 0.2) for (let q = 0; q < 3; q++) if (r() < 0.75) farHouse(wide, x + (r() - 0.5) * 60, z + 12 + r() * 40, 1, 22 + r() * 18, 14, 14 + r() ** 3 * 90, -t, r); prev = cur; } }
    const at = (u: number): V => [-900 + u * 1150, 0, land.coast - 1150 - u * 260], red: Skin = { kind: "gloss", tint: 0x6b2f28, q: 120, layer: "plaster" }, cable = (u: number) => { const k = u < 0.28 ? (0.28 - u) / 0.28 : u > 0.72 ? (u - 0.72) / 0.28 : -1; return k >= 0 ? mix(128, 36, Math.sqrt(k)) : 40 + 88 * ((u - 0.5) / 0.22) ** 2; }; for (const u of [0.28, 0.72]) { const p = at(u); for (const s of [-9, 9]) wide.block(p[0] + s * 0.2, -10, p[2] + s, 5, 142, 5, 0, red); for (const h of [32, 66, 98, 124]) wide.block(p[0], h, p[2], 4, 6, 22, 0, red); } for (let i = 0; i < 60; i++) { const a = at(i / 60), b = at((i + 1) / 60); wide.quad([a[0], 30, a[2]], [b[0], 30, b[2]], [b[0], 35, b[2]], [a[0], 35, a[2]], red); wide.tube([[a[0], cable(i / 60), a[2]], [b[0], cable((i + 1) / 60), b[2]]], 0.9, red, 4); if (i % 2) wide.tube([[a[0], 34, a[2]], [a[0], cable(i / 60), a[2]]], 0.35, red, 3); }
  }

  private coast(land: Land, pick: (x: number, z: number, s?: number) => Mesher) {
    const { main, zones } = this.course, z = land.coast + 1, w0 = land.road(z) - 330, w1 = land.road(z) + 190, m = pick(0, 0, zones.pier[0] + 60); for (let x = w0; x < w1; x += 20) { m.quad([x, -8, z - 0.5], [x + 20, -8, z - 0.5], [x + 20, 2.35, z], [x, 2.35, z], { kind: "wall", layer: "darkBrick", tint: 0xb9b0a4 }); m.quad([x, 2.3, z + 14], [x + 20, 2.3, z + 14], [x + 20, 2.35, z], [x, 2.35, z], { layer: "cobble" }); if (Math.abs(x + 10 - main.near(zones.pier[0] + 55).x) > 16) for (const q of [0, 10]) m.tube([[x + q, 2.3, z + 0.7], [x + q, 2.95, z + 0.7]], 0.17, { kind: "metal", p: 120, q: 120, tint: 0x26292b }, 8, true); }
  }

  /** Lamps, bins, benches, rocks: everything that comes from a scan. */
  private furniture(land: Land, pick: (x: number, z: number, s?: number) => Mesher, lanes: Route[]): Placed[] {
    const c = this.course, { main, zones } = c, out: Placed[] = [], r = rng(61), at = (q: Route, s: number, lat: number, up = 0) => { const o = { x: 0, y: 0, z: 0 }; q.point(s, lat, o); o.y = q.height(s) + up; return o; };
    const names: Record<string, string> = { bin: "metal_trash_can", barrier: "concrete_road_barrier", planter: "planter_box_02", hydrant: "fire_hydrant", table: "outdoor_table_chair_set_01", crate: "plastic_crate_01", covered: "covered_car" };
    for (const b of c.blocks) { if (b.kind === "car") continue; const q = c.routes[b.route], p = q.near(b.s), walk = Math.abs(b.lat) > p.half && b.route === 0 && p.walkL < 12 ? 0.13 : 0; out.push({ name: names[b.kind], ...at(q, b.s, b.lat, walk), yaw: p.heading + b.turn + (b.kind === "bin" && b.lat < 0 ? Math.PI / 2 : b.kind === "bin" ? -Math.PI / 2 : 0), scale: b.kind === "crate" ? 1.7 : 1, pitch: b.kind === "covered" ? Math.atan(p.slope) : 0, id: b.soft ? b.id : undefined }); }
    const lamp = (q: Route, s: number, lat: number, up: number) => { const o = at(q, s, lat, up), m = pick(o.x, o.z, q === main ? s : undefined); out.push({ name: "street_lamp_01", ...o, yaw: q.near(s).heading, scale: 1.12 }); void m; };
    for (let s = zones.town[0] + 12, i = 0; s < zones.tunnel[0] - 8; s += 27, i++) { const p = main.near(s), side = i % 2 ? 1 : -1, w = side < 0 ? p.walkL : p.walkR; if (w > 5) continue; const o = at(main, s, side * (p.half + w - 0.15)); if (c.routes.some((q, k) => k && k !== 2 && Math.abs(q.locate(o.x, o.z).lat) < q.near(q.locate(o.x, o.z).s).half + 0.4 && q.locate(o.x, o.z).s > 0 && q.locate(o.x, o.z).s < q.length)) continue; lamp(main, s, side * (p.half + w - 0.15), 0.13); }
    for (let s = zones.pier[0] + 70, i = 0; s < main.length; s += 24, i++) { const p = main.near(s); lamp(main, s, (i % 2 ? 1 : -1) * (p.half + p.walkL - 0.25), 0); }
    for (const q of lanes) for (let s = 14; s < q.length - 6; s += 26) lamp(q, s, s % 52 < 26 ? 6.9 : -6.9, 0.13); const canal = c.routes[3]; for (let s = 34; s < canal.length - 34; s += 25) { const o = at(canal, s, canal.near(s).half + 1.1), g = mix(main.height(c.forks[2].from), main.height(c.forks[2].to), s / canal.length); if (!land.onMain(o.x, o.z)) out.push({ name: "street_lamp_01", x: o.x, y: g, z: o.z, yaw: 0, scale: 1.1 }); }
    const stair = c.routes[1]; for (let s = 22; s < stair.length - 16; s += 21) out.push({ name: "street_lamp_01", ...at(stair, s, (s % 42 < 21 ? 1 : -1) * (stair.near(s).half + 0.15), 0.6), yaw: stair.near(s).heading, scale: 0.8 });
    for (let s = zones.town[0] + 26; s < zones.tunnel[0] - 14; s += 11 + r() * 14) { const p = main.near(s), side = r() < 0.5 ? -1 : 1, w = side < 0 ? p.walkL : p.walkR; if (w > 5) continue; const k = r(), o = at(main, s, side * (p.half + w - 0.1), 0.13), clear = !c.rails.some((q) => q.route === 0 && s > q.s0 - 3 && s < q.s1 + 3 && Math.sign(q.lat) === side); if (!clear) continue; out.push(k < 0.35 ? { name: "trashbag", ...o, yaw: r() * 6, scale: 0.9 } : k < 0.65 ? { name: "utility_box_01", ...o, yaw: p.heading + (side * -Math.PI) / 2 } : { name: "planter_box_02", ...o, yaw: p.heading + Math.PI / 2 }); }
    // Rock beside the hill road, on the uphill side. Only whole boulders: the scanned cliffs are thin sheets with cut edges, which show here.
    const rock = (s: number, lat: number, scale: number, turn: number) => { const h = main.near(s).heading + turn, o = at(main, s, lat); o.y = Math.min(...[[0, 0], [1, 0], [-1, 0], [0, 0.5], [0, -0.5]].map(([u, v]) => land.carved(o.x + (Math.cos(h) * u - Math.sin(h) * v) * scale, o.z + (Math.sin(h) * u + Math.cos(h) * v) * scale))) - 0.05 * scale; out.push({ name: "namaqualand_boulder_02", ...o, yaw: h, scale }); };
    for (let s = 20; s < zones.hill[1] - 10;) { const p = main.near(s), up = Math.abs(p.heading) < 0.12 ? (r() < 0.5 ? -1 : 1) : p.heading > 0 ? 1 : -1, k = r(), big = k < 0.3, off = r(), jit = (r() - 0.5) * 0.5, size = r(), edge = p.half + p.walkL, side = up * (Math.PI / 2) + (k * 97 % 1 < 0.5 ? Math.PI : 0); if (big) { const z = 3.1 + size * 1.5; rock(s, up * (edge + 4.6 + off * 2), z, side + jit * 0.5); rock(s + z * 0.7, up * (edge + 6.6 + off * 2), z * 1.15, side + Math.PI + jit); rock(s - z * 0.9, up * (edge + 3.9 + off * 1.5), z * 0.45, side + jit); } else rock(s, up * (edge + 3 + off * 2), 1.1 + size * 1.2, side + jit); s += big ? 21 : 8 + r() * 7; }
    for (let i = 0; i < 90; i++) { const s = 15 + r() * (zones.hill[1] - 30), p = main.near(s), side = r() < 0.5 ? -1 : 1, o = at(main, s, side * (p.half + p.walkL + 1.6 + r() * 3)); o.y = land.carved(o.x, o.z); out.push({ name: r() < 0.7 ? "fern_02" : "namaqualand_boulder_02", ...o, yaw: r() * 6.28, scale: 0.5 + r() * 0.6 }); }
    return out;
  }

  /** Strings of lamps over the market and wires over the old streets. */
  private wires(pick: (x: number, z: number, s?: number) => Mesher) {
    const { main, zones } = this.course, r = rng(17), P = (s: number, lat: number, up: number): V => { const o = { x: 0, y: 0, z: 0 }; main.point(s, lat, o); return [o.x, main.height(s) + up, o.z]; }, sag = (a: V, b: V, d: number, n: number): V[] => Array.from({ length: n + 1 }, (_, i) => { const t = i / n; return [mix(a[0], b[0], t), mix(a[1], b[1], t) - d * 4 * t * (1 - t), mix(a[2], b[2], t)]; }), dark: Skin = { kind: "metal", p: 0, q: 200, tint: 0x15161a };
    for (let s = zones.market[0] + 14; s < zones.tunnel[0] - 8; s += 13) { const p = main.near(s), w = p.half + p.walkL + 0.2, m = pick(p.x, p.z, s), line = sag(P(s, -w, 6.2 + r() * 0.8), P(s + (r() - 0.5) * 9, w, 6.2 + r() * 0.8), 1.1, 14); m.tube(line, 0.012, dark, 3); line.forEach((q, i) => { if (i && i < 14) { m.block(q[0], q[1] - 0.17, q[2], 0.1, 0.14, 0.1, 0.6, { kind: "lamp", tint: 0xffb45e, p: 130 }); } }); }
    for (let s = zones.town[0] + 20; s < zones.steep[1]; s += 19 + r() * 9) { const p = main.near(s), w = p.half + 2.6, m = pick(p.x, p.z, s); if (p.walkL > 5) continue; m.tube(sag(P(s, -w, 7.5 + r()), P(s + (r() - 0.5) * 14, w, 7.5 + r()), 0.6, 8), 0.013, dark, 3); if (r() < 0.35) { const a = P(s + 3, -w, 6.6), b = P(s + 4, w, 6.9), l = sag(a, b, 0.7, 12); m.tube(l, 0.01, dark, 3); for (let i = 1; i < 12; i++) { const q = l[i], h = 0.32, k = [0xb5562f, 0xe4d9c4, 0x27434f, 0xc9892f][i % 4]; m.quad([q[0] - 0.13, q[1] - h, q[2]], [q[0] + 0.13, q[1] - h, q[2]], [q[0] + 0.16, q[1], q[2]], [q[0] - 0.16, q[1], q[2]], { kind: "cloth", tint: k, p: 160 }); m.quad([q[0] + 0.13, q[1] - h, q[2] - 0.004], [q[0] - 0.13, q[1] - h, q[2] - 0.004], [q[0] - 0.16, q[1], q[2] - 0.004], [q[0] + 0.16, q[1], q[2] - 0.004], { kind: "cloth", tint: k, p: 160 }); } } }
  }

  private greenery(land: Land, g: Awaited<ReturnType<typeof greens>>) {
    const { main, zones } = this.course, roof = this.course.routes[2], r = rng(77), kinds = [pine(1, true), pine(2, true), pine(3, true)], thin = [pine(4, false), pine(5, false)], round = [broad(6), broad(7)], sets = new Map<string, { plant: (typeof kinds)[number]; m: Matrix4[] }>(), put = (plant: (typeof kinds)[number], id: string, x: number, y: number, z: number, k: number) => { const key = `${id}|${Math.floor(z / 120)}|${Math.floor(x / 260)}`, e = sets.get(key) ?? sets.set(key, { plant, m: [] }).get(key)!; e.m.push(new Matrix4().makeRotationY(r() * 6.28).scale(new Vector3(k, k * (0.9 + r() * 0.25), k)).setPosition(x, y, z)); };
    const valleyAt = (s: number) => (main.near(s).heading > 0 ? -1 : 1);
    for (let i = 0; i < 4200; i++) {
      const s = r() * (zones.hill[1] + 60), p = main.near(s), side = r() < 0.5 ? -1 : 1, valley = p.heading > 0 ? -1 : 1, d = 9 + r() ** 1.5 * 170, x = p.x + p.rx * side * d + (r() - 0.5) * 8, z = p.z + p.rz * side * d + (r() - 0.5) * 8; if (z > 110 || !land.plan.free(x, z)) continue; const q = main.locate(x, z), away = Math.abs(q.lat); if (away < 9.5) continue;
      if (noise(x * 0.03, z * 0.03) < 0.34 + (side === valley ? 0.26 * smooth(70, 12, away) : 0)) continue; const y = land.carved(x, z), k = 0.75 + r() * 0.75; if (away < 110 && Math.sign(q.lat) === valleyAt(q.s) && y + 10 * k > main.height(q.s) + 1.5 && r() < (away < 16 ? 0.8 : 0.93)) continue; away < 42 ? put(kinds[i % 3], `n${i % 3}`, x, y - 0.2, z, k) : put(thin[i % 2], `f${i % 2}`, x, y - 0.3, z, k * 1.15);
    }
    for (let i = 0; i < 2600; i++) { const x = -1100 + r() * 1700, z = 420 - r() * 1350, off = x - land.road(z); if (Math.abs(off) < 165 && z < 110) continue; if (noise(x * 0.012, z * 0.012) < 0.36) continue; const y = land.height(x, z) + smooth(380, 1900, -off) * 210 - 2; if (y < 3) continue; put(thin[i % 2], `f${i % 2}`, x, y, z, 1.1 + r() * 0.7); }
    for (let i = 0; i < 900; i++) { const s = r() * zones.hill[1], p = main.near(s), side = r() < 0.5 ? -1 : 1, d = 8 + r() ** 1.6 * 60, x = p.x + p.rx * side * d, z = p.z + p.rz * side * d; if (!land.plan.free(x, z) || noise(x * 0.09 + 3, z * 0.09) < 0.5 || Math.abs(main.locate(x, z).lat) < 8) continue; const k = 0.2 + r() * 0.24; put(round[i % 2], `s${i % 2}`, x, land.carved(x, z) - 3.9 * k, z, k); }
    // Trees in the squares, along the quay and in gaps between houses.
    for (let i = 0; i < 1500; i++) { const z = -880 - r() * (Math.abs(land.coast) - 890), x = land.road(z) + (r() - 0.5) * 420; let ok = true; for (const [a, b] of [[0, 0], [1.8, 0], [-1.8, 0], [0, 1.8], [0, -1.8]]) if (!land.plan.free(x + a, z + b)) ok = false; if (!ok || land.height(x, z) < 2) continue; const up = roof.locate(x, z); if (up.s > 0 && up.s < roof.length && Math.abs(up.lat) < 9.4) { r(); r(); r(); continue; } put(round[i % 2], `b${i % 2}`, x, land.carved(x, z), z, 0.9 + r() * 0.7); }
    for (const [key, { plant, m }] of sets) for (const [geo, mat] of [[plant.leaf, plant.kind === "pine" ? g.pine : g.broad], [plant.wood, plant.kind === "pine" ? g.pineBark : g.bark]] as const) { const q = new InstancedMesh(geo, mat, m.length); m.forEach((t, i) => q.setMatrixAt(i, t)); q.receiveShadow = false; q.computeBoundingSphere(); this.group.add(q); void key; }
    // Long grass along the verge.
    const blades = [tuft(1), tuft(2)], list = new Map<number, Matrix4[]>(); for (let i = 0; i < 15000; i++) { const s = 2 + r() * (zones.hill[1] - 4), p = main.near(s), side = r() < 0.5 ? -1 : 1, d = p.half + p.walkL + 0.5 + r() ** 2 * 8, x = p.x + p.rx * side * d, z = p.z + p.rz * side * d; if (noise(x * 0.35, z * 0.35) < 0.38) continue; const y = land.carved(x, z) - 0.03, k = Math.floor(s / 55); (list.get(k) ?? list.set(k, []).get(k)!).push(new Matrix4().makeRotationY(r() * 6.28).scale(new Vector3().setScalar(0.8 + r() * 0.8)).setPosition(x, y, z)); }
    for (const [k, m] of list) { const q = new InstancedMesh(blades[k % 2], g.grass, m.length); m.forEach((t, i) => q.setMatrixAt(i, t)); q.computeBoundingSphere(); q.userData.s = k * 55 + 27; this.grassy.push(q); this.group.add(q); }
  }

  private sea(): Mesh {
    const g = new PlaneGeometry(9000, 6500).rotateX(-Math.PI / 2).translate(0, 0, this.land.coast - 2400), m = new Mesh(g, lit(new Standard({ color: 0x0b1a1f, roughness: 0.12 }), { key: "sea", mirror: true, head: "float s2(vec2 p) { vec3 q = fract(vec3(p.xyx) * 0.1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); } float sn(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(s2(i), s2(i + vec2(1, 0)), f.x), mix(s2(i + vec2(0, 1)), s2(i + vec2(1, 1)), f.x), f.y); }",
      surface: `vec2 w = gWorld.xz; float d = length(vViewPosition); vec2 t = vec2(0.0); float k = 0.045, a = 0.32; for (int i = 0; i < 6; i++) { vec2 q = mat2(0.8, 0.6, -0.6, 0.8) * w; w = q; vec2 u = q * k + uTime * vec2(0.13, 0.31) * (1.0 + float(i) * 0.35); float n = sn(u), e = 0.09; float fade = exp(-d * k * 0.028); t += vec2(sn(u + vec2(e, 0.0)) - n, sn(u + vec2(0.0, e)) - n) / e * a * fade; k *= 2.17; a *= 0.72; } gTilt = vec3(t.x, 0.0, t.y) * 0.34; gRough = mix(0.07, 0.3, smoothstep(60.0, 1600.0, d)); gMirror = 1.0; diffuseColor.rgb = vec3(0.012, 0.035, 0.04) + vec3(0.02, 0.05, 0.045) * smoothstep(0.1, 0.5, length(t));` })); m.receiveShadow = true; m.userData.sea = true; m.frustumCulled = false; return m;
  }

  /** The city's own shadows, drawn once from the sun into one big picture. */
  bakeSun(renderer: WebGLRenderer, scene: Scene, width = 4096, height = 5120) {
    const { main, zones } = this.course, right = new Vector3().crossVectors(new Vector3(0, 1, 0), SUN).normalize(), up = new Vector3().crossVectors(SUN, right), box = { a0: 1e9, a1: -1e9, b0: 1e9, b1: -1e9, d0: 1e9, d1: -1e9 }; for (const r of this.course.routes) for (let i = 0; i <= r.length; i += 10) { const p = r.samples[i], v = new Vector3(p.x, p.y, p.z), a = v.dot(right), b = v.dot(up), d = v.dot(SUN); box.a0 = Math.min(box.a0, a - 45); box.a1 = Math.max(box.a1, a + 45); box.b0 = Math.min(box.b0, b - 14); box.b1 = Math.max(box.b1, b + 24); box.d0 = Math.min(box.d0, d); box.d1 = Math.max(box.d1, d); } void main; void zones;
    const far = 900, cam = new OrthographicCamera(-(box.a1 - box.a0) / 2, (box.a1 - box.a0) / 2, (box.b1 - box.b0) / 2, -(box.b1 - box.b0) / 2, 1, box.d1 - box.d0 + far * 2), mid = right.clone().multiplyScalar((box.a0 + box.a1) / 2).addScaledVector(up, (box.b0 + box.b1) / 2).addScaledVector(SUN, box.d1 + far); cam.position.copy(mid); cam.up.copy(up); cam.lookAt(mid.clone().sub(SUN)); cam.updateMatrixWorld();
    const depth = new DepthTexture(width, height, UnsignedIntType); depth.compareFunction = LessEqualCompare; depth.minFilter = depth.magFilter = LinearFilter; const target = new WebGLRenderTarget(width, height, { depthTexture: depth, generateMipmaps: false }); const plain = new MeshBasicMaterial({ colorWrite: false, side: DoubleSide }), kept: [Mesh, Material | Material[]][] = [], hidden: Object3D[] = [];
    scene.traverse((o) => { if (!(o instanceof Mesh) || !o.visible) return; if (o.userData.sea || o.userData.moving || o.userData.sky || this.grassy.includes(o as InstancedMesh)) { hidden.push(o); o.visible = false; return; } kept.push([o, o.material]); o.material = this.depth.get(o.material as Material) ?? plain; });
    const fog = scene.fog; scene.fog = null; const on = renderer.shadowMap.enabled; renderer.shadowMap.enabled = false; renderer.setRenderTarget(target); renderer.clear(); renderer.render(scene, cam); renderer.setRenderTarget(null); renderer.shadowMap.enabled = on; scene.fog = fog; for (const [o, m] of kept) o.material = m; for (const o of hidden) o.visible = true;
    shared.uSunMap.value = depth; (shared.uSunMatrix.value as Matrix4).set(0.5, 0, 0, 0.5, 0, 0.5, 0, 0.5, 0, 0, 0.5, 0.5, 0, 0, 0, 1).multiply(cam.projectionMatrix).multiply(cam.matrixWorldInverse); shared.uSunOn.value = 1; return { metres: [(box.a1 - box.a0) / width, (box.b1 - box.b0) / height] };
  }

  /** What the street looks like from its middle, for reflections and for light in the shade. */
  bakeProbes(renderer: WebGLRenderer, scene: Scene, sky: Texture) {
    const { main } = this.course, make = new PMREMGenerator(renderer), cube = new WebGLCubeRenderTarget(128, { type: HalfFloatType }), cam = new CubeCamera(0.3, 4500, cube); scene.environment = sky; shared.uPastSteps.value = 0; const domes: Mesh[] = []; scene.traverse((o) => { if (o.userData.sky) domes.push(o as Mesh); }); const disc = (v: number) => { for (const d of domes) (d.material as ShaderMaterial).uniforms.uDisc.value = v; }; disc(0.1);
    for (const c of this.chunks) { if (c.s < 0) continue; const p = main.near(c.s); cam.position.set(p.x, p.y + 3.4, p.z); cam.update(renderer, scene); const t = make.fromCubemap(cube.texture).texture; this.probes[Math.floor(c.s / PIECE)] = t; }
    for (const c of this.chunks) if (c.s >= 0) c.material.envMap = this.probes[Math.floor(c.s / PIECE)]; this.farMaterial.envMap = sky; cube.dispose(); disc(1);
  }
  probe(s: number): Texture { return this.probes[clamp(Math.floor(s / PIECE), 0, this.probes.length - 1)]; }
  /** Grass is only worth drawing close by. */
  tend(s: number) { for (const g of this.grassy) g.visible = Math.abs((g.userData.s as number) - s) < 130; }
}
void BufferAttribute; void BufferGeometry; void smooth;
