import { clamp, mix, rng, smooth } from "./math";
import { drawRoute, Route, threadRoute, type Spot } from "./route";

export interface Rail { route: number; s0: number; s1: number; lat: number; h: number; kind: "guard" | "rail" | "ledge" | "bench" | "pipe" }
export interface Ramp { route: number; s: number; lat: number; half: number; len: number; h: number; kind: "wood" | "steel" }
export interface Block { route: number; s: number; lat: number; ls: number; lw: number; h: number; kind: "car" | "bin" | "barrier" | "planter" | "hydrant" | "table" | "crate" | "covered"; turn: number; soft: boolean; id: number }
export interface Cross { s: number; len: number }
export interface Ground { y: number; slope: number; side: number; route: number; s: number; lat: number; kind: "road" | "walk" | "ramp" | "top" | "stairs" | "roof" | "canal" | "wood"; found: boolean }

export const START = 14, SEA = 0;
/** Lengths of the steep street's blocks and the level crossings between them. */
const BLOCK = 72, CROSSING = 15, BLOCKS = 6;

export interface Course {
  main: Route; routes: Route[];
  /** Where each side route leaves and rejoins the main one, in metres along the main one. */
  forks: { route: number; from: number; to: number; label: string }[];
  rails: Rail[]; ramps: Ramp[]; blocks: Block[]; crosses: Cross[];
  /** Stretches of the roof line that are open air. */
  gaps: { from: number; to: number }[];
  finish: number; zones: Record<string, [number, number]>;
}

export function buildCourse(): Course {
  const steep = Array.from({ length: BLOCKS }, () => [{ len: CROSSING, grade: 0.012, half: 5.4, walk: 2.6, zone: "steep" as const }, { len: BLOCK, grade: 0.165 }]).flat();
  const main = drawRoute("road", 0, [
    { len: 90, grade: 0.09, half: 5, walk: 1.2, zone: "hill" }, { len: 115, turn: 62, grade: 0.1 }, { len: 95, grade: 0.11 }, { len: 125, turn: -118, grade: 0.085 },
    { len: 150, grade: 0.11 }, { len: 115, turn: 105, grade: 0.09 }, { len: 90, grade: 0.1 }, { len: 100, turn: -49, grade: 0.09 },
    { len: 90, grade: 0.07, half: 4.4, walk: 2.4, zone: "town" }, { len: 48, turn: 70, grade: 0.07 }, { len: 80, grade: 0.09 }, { len: 60, turn: -98, grade: 0.07 },
    { len: 90, grade: 0.09 }, { len: 50, turn: 63, grade: 0.07 }, { len: 55, grade: 0.07 }, { len: 50, turn: -35, grade: 0.05 },
    ...steep,
    { len: 80, grade: 0.06, half: 6, walk: 3, zone: "market" }, { len: 62, turn: -80, grade: 0.05 }, { len: 165, grade: 0.045 }, { len: 62, turn: 80, grade: 0.045 }, { len: 90, grade: 0.05 },
    { len: 150, grade: 0.05, half: 5.6, walk: 1.4, zone: "tunnel" }, { len: 60, turn: 42, grade: 0.035, half: 6.5, walk: 3, zone: "pier" }, { len: 60, turn: -42, grade: 0.02 }, { len: 330, grade: 0.004 },
  ]);
  // Sea level is fixed, so everything is lifted until the pier stands just above it.
  const lift = 3.2 - main.samples[main.length].y;
  for (const p of main.samples) p.y += lift;

  const zones: Course["zones"] = {};
  main.samples.forEach((p, i) => { (zones[p.zone] ??= [i, i])[1] = i; });
  const steep0 = zones.steep[0], crosses: Cross[] = Array.from({ length: BLOCKS }, (_, i) => ({ s: steep0 + i * (BLOCK + CROSSING), len: CROSSING }));
  const at = (s: number, lat: number) => { const p = { x: 0, y: 0, z: 0 }; return main.point(s, lat, p); };

  // Crossings are open to both sides. After the last roof the right side is a square that narrows back into the street.
  const ROOF_FROM = 1, ROOFS = 3, landing = crosses[ROOF_FROM + ROOFS].s;
  for (const c of crosses) for (let i = c.s; i < c.s + c.len; i++) { main.samples[i].walkL = 15; main.samples[i].walkR = 15; }
  for (let i = landing; i < landing + CROSSING + BLOCK; i++) main.samples[i].walkR = mix(15, 2.6, smooth(landing + 24, landing + CROSSING + BLOCK - 6, i));

  const town0 = zones.town[0];
  const stairsFrom = town0 + 84, stairsTo = town0 + 382;
  const a = at(stairsFrom, -2.2), a2 = at(stairsFrom + 20, -5), b = at(stairsTo, -1.5), b0 = at(stairsTo - 14, -5.5);
  const lerp = (p: typeof a, q: typeof a, t: number, dx = 0) => ({ x: mix(p.x, q.x, t) + dx, z: mix(p.z, q.z, t) });
  const stairs = threadRoute("stairs", [a, a2, lerp(a2, b0, 0.34, -7), lerp(a2, b0, 0.68, -8), b0, b],
    (_, s, n) => {
      const y0 = main.height(stairsFrom), y1 = main.height(stairsTo), u = smooth(0, 1, clamp((s - 16) / (n - 34), 0, 1));
      return mix(y0 - 0.075 * Math.min(s, 16), y1 + 0.07 * Math.min(n - s, 18), u);
    }, (t) => mix(2.4, 3.4, smooth(0, 0.2, t) * smooth(1, 0.85, t)), "stairs");

  const c0 = crosses[ROOF_FROM], gaps: Course["gaps"] = [];
  const LANE = 14.1, LIP = 2.5, roofPoints = [at(c0.s - 6, 3.4), at(c0.s + 4, 7.5), at(c0.s + 14, 13), ...Array.from({ length: 9 }, (_, i) => at(mix(c0.s + 24, landing, i / 8), LANE))];
  /** Swinging out to the roofs takes this much longer than staying on the street; after that both run side by side. */
  const SWING = 8.2;
  const roof = threadRoute("roof", roofPoints, (_, s) => {
    const m = Math.max(-6, s - SWING), k = Math.floor(m / (BLOCK + CROSSING)), into = m - k * (BLOCK + CROSSING);
    const top = (n: number, d: number) => main.height(crosses[ROOF_FROM + Math.max(0, n)].s + CROSSING) + (n === 0 ? 1.9 : 1.4) - Math.max(0, d) * 0.105;
    if (m < CROSSING) return mix(main.height(c0.s + Math.min(m, 4)), top(0, 0), smooth(2, CROSSING, m));
    // Each roof reaches a little way out over the crossing, to meet the jump.
    return into < CROSSING - LIP ? top(k - 1, BLOCK) : top(k, into - CROSSING);
  }, (t) => mix(2.6, 6, smooth(0.02, 0.075, t)), "roof");
  for (let i = 1; i < ROOFS; i++) { const from = crosses[ROOF_FROM + i].s - c0.s + SWING; gaps.push({ from, to: from + CROSSING - LIP + 0.4 }); }

  const mk = zones.market[0], canalFrom = mk + 26, canalTo = zones.market[1] - 40;
  const p0 = at(canalFrom, -2), p1 = at(canalFrom + 24, -7), q0 = at(canalTo - 26, -8), q1 = at(canalTo, -2);
  const canal = threadRoute("canal", [p0, p1, lerp(p1, q0, 0.33, 9), lerp(p1, q0, 0.68, -9), q0, q1], (_, s, n) => {
    const line = mix(main.height(canalFrom), main.height(canalTo), s / n);
    return line - 4.2 * smooth(10, 42, s) * smooth(n - 8, n - 44, s);
  }, (t) => mix(2.8, 5.6, smooth(0.02, 0.14, t) * smooth(0.98, 0.86, t)), "canal");

  const routes = [main, stairs, roof, canal];
  const forks = [{ route: 1, from: stairsFrom, to: stairsTo, label: "Stairs" }, { route: 2, from: c0.s - 6, to: landing, label: "Rooftops" }, { route: 3, from: canalFrom, to: canalTo, label: "Canal" }];

  const rails: Rail[] = [], ramps: Ramp[] = [], blocks: Block[] = [], r = rng(7);
  const rail = (kind: Rail["kind"], s0: number, s1: number, lat: number, h: number, route = 0) => rails.push({ route, s0, s1, lat, h, kind });
  const ramp = (s: number, lat: number, half = 1.5, len = 3.4, h = 0.85, route = 0, kind: Ramp["kind"] = "wood") => ramps.push({ route, s, lat, half, len, h, kind });
  let id = 0;
  const block = (kind: Block["kind"], s: number, lat: number, turn = 0, route = 0) => {
    const [ls, lw, h, soft] = { car: [2.05, 0.9, 1.35, false], covered: [2.2, 0.95, 1.4, false], bin: [0.45, 0.9, 0.95, true], barrier: [0.32, 0.78, 0.83, false], planter: [0.24, 0.65, 0.75, false], hydrant: [0.3, 0.3, 0.8, false], table: [0.6, 0.8, 0.85, true], crate: [0.35, 0.35, 0.5, true] }[kind] as [number, number, number, boolean];
    const c = Math.abs(Math.cos(turn)), q = Math.abs(Math.sin(turn));
    blocks.push({ route, s, lat, ls: ls * c + lw * q, lw: lw * c + ls * q, h, kind, turn, soft, id: id++ });
  };

  // Guardrail along the whole valley side of the hill road, broken where the road swings the other way.
  const hill = zones.hill;
  let from = -1, side = 0;
  for (let i = 30; i <= hill[1] - 14; i++) {
    const p = main.samples[i], open = Math.abs(p.heading) < 0.12 ? side || 1 : p.heading > 0 ? -1 : 1;
    if (open !== side || i === hill[1] - 14) { if (from >= 0 && i - from > 20) rail("guard", from, i - 5, side * (p.half + 0.95), 0.72); from = i + 5; side = open; }
  }
  ramp(150, 2); ramp(330, -2); ramp(505, 1.8); ramp(690, -1.6); ramp(790, 1.4);
  for (const [s, lat] of [[214, 1.8], [447, -2.4], [612, 2.2], [742, -2.2]] as const) block("barrier", s, lat, 0);

  for (const s of [town0 + 20, town0 + 150, town0 + 245, town0 + 385]) { rail("ledge", s, s + 16, 5.5, 0.48); }
  rail("rail", town0 + 52, town0 + 78, -5.3, 0.62); rail("rail", town0 + 262, town0 + 292, -5.4, 0.62); rail("rail", town0 + 400, town0 + 432, -5.4, 0.62);
  for (const s of [town0 + 108, town0 + 205, town0 + 330, town0 + 455]) block("table", s, 5.8 * (r() < 0.5 ? 1 : -1));
  block("bin", town0 + 60, 6); block("hydrant", town0 + 140, -5.6); block("crate", town0 + 232, -5.6); block("crate", town0 + 234, -5.9); block("planter", town0 + 320, 5.6);
  for (const s of [town0 + 33, town0 + 172, town0 + 178, town0 + 300]) block(r() < 0.3 ? "covered" : "car", s, -3.35);

  for (const f of [0.14, 0.42, 0.7]) rail("rail", stairs.length * f, stairs.length * f + 26, f === 0.42 ? 1.5 : -1.5, 0.66, 1);

  crosses.forEach((c, i) => {
    // The crossing's far edge is the lip that throws you off when you're fast.
    if (i !== ROOF_FROM) ramp(c.s + c.len - 5, i % 2 ? -2.4 : 2.4, 1.5, 4, 0.7);
    const b0 = c.s + c.len;
    rail(i % 2 ? "ledge" : "rail", b0 + 14, b0 + 40, -6.4, i % 2 ? 0.48 : 0.62);
    rail(i % 2 ? "rail" : "ledge", b0 + 34, b0 + 58, 6.4, i % 2 ? 0.62 : 0.48);
    for (let k = 0; k < 6; k++) if (r() < 0.62) block(r() < 0.12 ? "covered" : "car", b0 + 12 + k * 10, 4.35);
    if (r() < 0.7) block("car", b0 + 48, -4.35);
    if (r() < 0.6) block("bin", b0 + 62, -7.2); if (r() < 0.6) block("hydrant", b0 + 8, 6.2);
  });
  for (let i = 0; i < ROOFS; i++) { const s0 = i * (BLOCK + CROSSING) + CROSSING + SWING; rail("pipe", s0 + 14, s0 + 52, i % 2 ? 2.2 : -2.2, 0.5, 2); ramp(s0 + 63, i % 2 ? -1 : 1, 1.8, 4, 0.7, 2, "steel"); }

  for (const s of [mk + 150, mk + 200, mk + 250]) { rail("bench", s, s + 13, 7.6, 0.5); rail("ledge", s + 22, s + 40, -7.4, 0.48); }
  for (const s of [mk + 60, mk + 168, mk + 215, mk + 330, mk + 420]) block("table", s, (r() < 0.5 ? -1 : 1) * 8);
  for (const s of [mk + 176, mk + 190, mk + 232, mk + 262]) block(r() < 0.2 ? "covered" : "car", s, 5);
  ramp(mk + 185, -2); ramp(mk + 350, 2, 1.6, 3.6, 0.9);
  rail("pipe", canal.length * 0.2, canal.length * 0.2 + 34, 0, 0.55, 3); rail("pipe", canal.length * 0.55, canal.length * 0.55 + 40, 0, 0.55, 3);
  ramp(canal.length * 0.47, 0, 1.7, 3.6, 0.9, 3, "steel");

  const [t0, t1] = zones.tunnel;
  rail("rail", t0 + 16, t0 + 52, -6.3, 0.62); rail("rail", t0 + 84, t0 + 124, 6.3, 0.62);
  for (const [s, lat] of [[t0 + 40, 2.6], [t0 + 70, -2.6], [t0 + 108, 2.2]] as const) block("barrier", s, lat);
  ramp(t1 - 20, 0, 1.8, 4, 0.9, 0, "steel");
  const pier = zones.pier[0] + 118, finish = main.length - 95;
  rail("ledge", pier + 20, pier + 62, -7.6, 0.5); rail("ledge", pier + 90, pier + 140, 7.6, 0.5); rail("pipe", pier + 74, pier + 104, 0, 0.55);
  ramp(pier + 58, 1.8, 1.8, 4, 0.95); ramp(pier + 128, -2, 1.8, 4, 0.95);
  for (const [s, lat] of [[pier + 30, 3.4], [pier + 86, -4.2], [pier + 88, -4.8], [pier + 150, 4]] as const) block("crate", s, lat);
  return { main, routes, forks, rails, ramps, blocks, crosses, gaps, finish, zones };
}

/** Kerbs, stair edges and the canal's curved walls: height above the route's line. */
export function crossHeight(route: Route, s: number, lat: number): number {
  const p = route.near(s), a = Math.abs(lat);
  if (p.zone === "canal") { const wall = clamp((a - p.half * 0.55) / (p.half * 0.45), 0, 1); return 2.1 * (1 - Math.sqrt(Math.max(0, 1 - wall * wall))) * smooth(3.4, 5.2, p.half); }
  const walk = lat < 0 ? p.walkL : p.walkR;
  return walk > 0.05 && p.zone !== "stairs" && walk < 12 ? 0.13 * smooth(p.half - 0.12, p.half + 0.12, a) : 0;
}

export class Terrain {
  private rampsOf: Ramp[][]; private blocksOf: Block[][]; private alongOf: number[][]; readonly mouths: { from: number; to: number; side: number }[];
  constructor(readonly course: Course) {
    this.rampsOf = course.routes.map((_, i) => course.ramps.filter((r) => r.route === i));
    this.blocksOf = course.routes.map((_, i) => course.blocks.filter((b) => b.route === i));
    this.mouths = course.forks.map((f) => { const p = course.routes[f.route].near(34); return { from: f.from - 12, to: f.from + 24, side: Math.sign(course.main.locate(p.x, p.z, f.from + 26).lat) }; });
    // At both ends of a side way it is the nearest place on the road, in between an even share of the rest. Without the ends, stepping across the mouth would skip metres.
    this.alongOf = course.routes.map((r, i) => {
      if (!i) return []; const f = course.forks[i - 1], n = r.length, near = r.samples.map((p, s) => (i === 2 || s <= 34 || s >= n - 34 ? clamp(course.main.locate(p.x, p.z, i === 2 || s <= 34 ? f.from + s : f.to - (n - s)).s, f.from, f.to) : 0));
      if (i !== 2) for (let s = 35; s < n - 34; s++) near[s] = mix(near[34], near[n - 34], (s - 34) / (n - 68)); for (let s = 1; s <= n; s++) near[s] = Math.max(near[s], near[s - 1]); return near;
    });
  }
  /** Which side a side way leaves on, when its mouth is here: -1 left, 1 right, 0 none. */
  mouth(s: number) { for (const m of this.mouths) if (s > m.from && s < m.to) return m.side; return 0; }
  /** Metres along the main road for a place on a side way. */
  along(route: number, s: number) { const a = this.alongOf[route], k = clamp(s, 0, a.length - 1), i = Math.min(a.length - 2, Math.floor(k)); return mix(a[i], a[i + 1], k - i); }
  blocks(route: number) { return this.blocksOf[route]; }

  contains(route: number, { s, lat }: Spot, slack = 0): boolean {
    const r = this.course.routes[route]; if (s < 0 || s > r.length) return false;
    const p = r.near(s);
    if (lat < -(p.half + p.walkL) - slack || lat > p.half + p.walkR + slack) return false;
    return route !== 2 || !this.course.gaps.some((g) => s > g.from && s < g.to);
  }

  /** The surface at a place on one route: road, kerb, ramps and the tops of things. `y` is where the board is, so it isn't put on top of what it is next to. */
  surface(route: number, spot: Spot, y: number, out: Ground, removed?: ReadonlySet<number>): Ground {
    const R = this.course.routes[route], { s, lat } = spot, p = R.near(s);
    out.route = route; out.s = s; out.lat = lat; out.found = true; out.side = 0;
    out.y = R.height(s) + crossHeight(R, s, lat);
    out.slope = p.slope;
    out.kind = p.zone === "stairs" ? "stairs" : p.zone === "roof" ? "roof" : p.zone === "canal" ? "canal" : p.zone === "pier" && s > this.course.zones.pier[0] + 60 ? "wood" : Math.abs(lat) > p.half ? "walk" : "road";
    if (p.zone === "canal") out.side = (crossHeight(R, s, lat + 0.15) - crossHeight(R, s, lat - 0.15)) / 0.3;
    for (const r of this.rampsOf[route]) {
      const u = s - r.s; if (u < 0 || u > r.len || Math.abs(lat - r.lat) > r.half) continue;
      const h = (u / r.len) ** 1.35 * r.h, top = R.height(s) + h;
      if (top <= y + 0.45 && top > out.y) { out.y = top; out.slope = p.slope + (r.h / r.len) * 1.35 * (u / r.len) ** 0.35; out.kind = "ramp"; }
    }
    for (const b of this.blocksOf[route]) {
      if (Math.abs(s - b.s) > b.ls || Math.abs(lat - b.lat) > b.lw || removed?.has(b.id)) continue;
      const top = R.height(b.s) + b.h; if (top <= y + 0.3 && top > out.y) { out.y = top; out.slope = p.slope; out.kind = "top"; }
    }
    return out;
  }
}
