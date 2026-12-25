import { clamp, mix, smooth } from "./math";
import { type Kind, PLAIN, type Role, Route, type Spot, type ZoneStyle } from "./route";

export interface Rail { route: number; s0: number; s1: number; lat: number; h: number; kind: "guard" | "rail" | "ledge" | "bench" | "pipe" }
export interface Ramp { route: number; s: number; lat: number; half: number; len: number; h: number; kind: "wood" | "steel" }
/** Something standing in the way. `soft` ones fly off when hit. `near` pays for passing closely. A kind outside the list needs its own size. */
export interface Block { route: number; s: number; lat: number; ls: number; lw: number; h: number; kind: BlockKind; turn: number; soft: boolean; near: boolean; id: number }
export type BlockKind = "car" | "bin" | "barrier" | "planter" | "hydrant" | "table" | "crate" | "covered" | (string & {});
export interface Cross { s: number; len: number }
export interface Ground { y: number; slope: number; side: number; route: number; s: number; lat: number; kind: Kind; grip: number; found: boolean }
/** Where a side route leaves and rejoins the main one, in metres along the main one. `label` is the sign before it, `call` what is said once somebody is on it. */
export interface Fork { route: number; from: number; to: number; label: string; call: string;
  /** Which side it leaves on, -1 left or 1 right. Worked out from its shape unless given. */
  side?: -1 | 1 }
/** A stretch of a route that isn't there. Side routes drop to whatever is below them; with `drop` there is a floor that many metres down, and landing on it is a fall. The main road needs a `drop`. */
export interface Gap { route: number; from: number; to: number; drop?: number }
/** A piece of ground that differs from its zone: wet planks, a sheet of ice. Without `lat` and `half` it goes all the way across. */
export interface Patch { route: number; s0: number; s1: number; lat?: number; half?: number; kind?: Kind; grip?: number }
/** Cars on the main road between two places, on the right. `along` and `against` are speeds in metres a second. */
export interface Lanes { from: number; to: number; count: number; along?: number; against?: number; oneWay?: boolean; /** Small delivery three-wheelers instead of cars. */ small?: boolean;
  /** Both ends lie 7 m inside a crossing: cars come out of its side streets and turn off into them, and nobody waits at the kerb. */
  streets?: boolean }
/** What is heard around a place on the main road, each from 0 to 1. */
export interface Air { sea: number; tunnel: number }

/** A roof over a stretch of a route: tunnel, gallery, car park, hall. `h` is the clear height over the middle of the ground, beams and lamps included. The camera stays under it. Bridges and decks of other routes are found by themselves. */
export interface Lid { route: number; from: number; to: number; h: number }

/** The start line, metres along the main road. The same on every course. */
export const START = 14, SEA = 0;

export interface Course {
  /** routes[0] is the main road. forks[i] belongs to routes[i + 1]. */
  main: Route; routes: Route[]; forks: Fork[];
  rails: Rail[]; ramps: Ramp[]; blocks: Block[]; crosses: Cross[]; gaps: Gap[]; patches: Patch[];
  finish: number; zones: Record<string, [number, number]>; styles: Record<string, ZoneStyle>; traffic: Lanes | null; air?: (s: number) => Air;
  /** How hard the others ride here against a slow, an ordinary and a quick player, about 1. Less where they do better than people of the same pace: try it with tools/sim-field.ts. */
  field?: readonly [number, number, number];
  lids?: Lid[];
}

/** Fills in what follows from the rest: where the zones of the main road lie, and every metre's style. */
export function assemble(c: Omit<Course, "zones" | "main" | "routes" | "gaps" | "patches" | "crosses" | "traffic"> & { routes: Route[]; roles?: Record<number, Role> } & Partial<Pick<Course, "gaps" | "patches" | "crosses" | "traffic">>): Course {
  const { roles, ...rest } = c; c.routes.forEach((r, i) => { r.role = roles?.[i] ?? r.role; for (const p of r.samples) p.style = c.styles[p.zone] ?? PLAIN; });
  return { gaps: [], patches: [], crosses: [], traffic: null, ...rest, main: c.routes[0], zones: zonesOf(c.routes[0]) };
}
export function zonesOf(r: Route) { const z: Record<string, [number, number]> = {}; r.samples.forEach((p, i) => { (z[p.zone] ??= [i, i])[1] = i; }); return z; }
/** Lifts a whole route, so that a place on it is at a given height. */
export function level(r: Route, s: number, y: number) { const lift = y - r.samples[s].y; for (const p of r.samples) p.y += lift; }

/** Half length, half width, height, and whether it gives way. */
export const SIZES: Record<string, [number, number, number, boolean]> = { car: [2.05, 0.9, 1.35, false], covered: [2.2, 0.95, 1.4, false], bin: [0.45, 0.9, 0.95, true], barrier: [0.32, 0.78, 0.83, false], planter: [0.24, 0.65, 0.75, false], hydrant: [0.3, 0.3, 0.8, false], table: [0.6, 0.8, 0.85, true], crate: [0.35, 0.35, 0.5, true] };
/** Short ways to put things on a course. */
export function fitter() {
  const rails: Rail[] = [], ramps: Ramp[] = [], blocks: Block[] = []; let id = 0;
  return { rails, ramps, blocks,
    rail: (kind: Rail["kind"], s0: number, s1: number, lat: number, h: number, route = 0) => { rails.push({ route, s0, s1, lat, h, kind }); },
    ramp: (s: number, lat: number, half = 1.5, len = 3.4, h = 0.85, route = 0, kind: Ramp["kind"] = "wood") => { ramps.push({ route, s, lat, half, len, h, kind }); },
    block: (kind: BlockKind, s: number, lat: number, turn = 0, route = 0, size = SIZES[kind]) => { const [ls, lw, h, soft] = size, c = Math.abs(Math.cos(turn)), q = Math.abs(Math.sin(turn)); blocks.push({ route, s, lat, ls: ls * c + lw * q, lw: lw * c + ls * q, h, kind, turn, soft, near: kind === "car" || kind === "barrier" || kind === "covered", id: id++ }); } };
}

/** Kerbs, stair edges and the canal's curved walls: height above the route's line, before any banking. */
export function profile(route: Route, s: number, lat: number): number {
  const p = route.near(s), a = Math.abs(lat), b = route.role.bowl;
  if (b) { const wall = clamp((a - p.half * (1 - b.wall)) / (p.half * b.wall), 0, 1); return b.depth * (1 - Math.sqrt(Math.max(0, 1 - wall * wall))) * (b.narrow ? smooth(b.narrow[0], b.narrow[1], p.half) : 1); }
  const walk = lat < 0 ? p.walkL : p.walkR;
  return walk > 0.05 && walk < 12 ? (p.style.kerb ?? 0.13) * smooth(p.half - 0.12, p.half + 0.12, a) : 0;
}
/** The same with the lean of a banked bend. */
export function crossHeight(route: Route, s: number, lat: number): number { const t = route.near(s).tilt; return profile(route, s, lat) + (t ? t * lat : 0); }

export class Terrain {
  private rampsOf: Ramp[][]; private blocksOf: Block[][]; private patchesOf: Patch[][]; private gapsOf: Gap[][]; private alongOf: number[][]; private cells: Block[][][]; readonly mouths: { from: number; to: number; side: number }[];
  constructor(readonly course: Course) {
    const of = <T extends { route: number }>(a: T[]) => course.routes.map((_, i) => a.filter((q) => q.route === i));
    this.rampsOf = of(course.ramps); this.blocksOf = of(course.blocks); this.patchesOf = of(course.patches); this.gapsOf = of(course.gaps);
    // What stands within a few metres of every sixteen, because this is asked for every rider at every step.
    this.cells = course.routes.map((q, i) => Array.from({ length: Math.ceil((q.length + 1) / 16) + 1 }, (_, k) => this.blocksOf[i].filter((b) => b.s + b.ls > k * 16 - 6 && b.s - b.ls < k * 16 + 22)));
    this.mouths = course.forks.map((f) => { const p = course.routes[f.route].near(34); return { from: f.from - 12, to: f.from + 24, side: f.side ?? Math.sign(course.main.locate(p.x, p.z, f.from + 26).lat) }; });
    // At both ends of a side way it is the nearest place on the road, in between an even share of the rest. Without the ends, stepping across the mouth would skip metres.
    this.alongOf = course.routes.map((r, i) => {
      if (!i) return []; const f = course.forks[i - 1], n = r.length, all = r.role.beside, near = r.samples.map((p, s) => (all || s <= 34 || s >= n - 34 ? clamp(course.main.locate(p.x, p.z, all || s <= 34 ? f.from + s : f.to - (n - s)).s, f.from, f.to) : 0));
      if (!all) for (let s = 35; s < n - 34; s++) near[s] = mix(near[34], near[n - 34], (s - 34) / (n - 68)); for (let s = 1; s <= n; s++) near[s] = Math.max(near[s], near[s - 1]); return near;
    });
  }
  /** Which side a side way leaves on, when its mouth is here: -1 left, 1 right, 0 none. */
  mouth(s: number) { for (const m of this.mouths) if (s > m.from && s < m.to) return m.side; return 0; }
  /** Metres along the main road for a place on a side way. */
  along(route: number, s: number) { const a = this.alongOf[route], k = clamp(s, 0, a.length - 1), i = Math.min(a.length - 2, Math.floor(k)); return mix(a[i], a[i + 1], k - i); }
  blocks(route: number) { return this.blocksOf[route]; }
  /** The blocks close to a place. */
  beside(route: number, s: number) { const c = this.cells[route]; return c[clamp(s >> 4, 0, c.length - 1)]; }
  ramps(route: number) { return this.rampsOf[route]; }
  gaps(route: number) { return this.gapsOf[route]; }

  contains(route: number, { s, lat }: Spot, slack = 0): boolean {
    const r = this.course.routes[route]; if (s < 0 || s > r.length) return false;
    const p = r.near(s);
    if (lat < -(p.half + p.walkL) - slack || lat > p.half + p.walkR + slack) return false;
    return !this.gapsOf[route].some((g) => !g.drop && s > g.from && s < g.to);
  }

  /** The surface at a place on one route: road, kerb, ramps and the tops of things. `y` is where the board is, so it isn't put on top of what it is next to. */
  surface(route: number, spot: Spot, y: number, out: Ground, removed?: ReadonlySet<number>): Ground {
    const R = this.course.routes[route], { s, lat } = spot, p = R.near(s);
    out.route = route; out.s = s; out.lat = lat; out.found = true; out.side = 0;
    out.y = R.height(s) + crossHeight(R, s, lat);
    out.slope = p.slope;
    out.kind = p.style.ground === "road" && Math.abs(lat) > p.half ? "walk" : p.style.ground; out.grip = p.style.grip ?? 1;
    for (const q of this.patchesOf[route]) if (s > q.s0 && s < q.s1 && (q.half === undefined || Math.abs(lat - (q.lat ?? 0)) < q.half)) { out.kind = q.kind ?? out.kind; out.grip = q.grip ?? out.grip; }
    if (R.role.bowl || p.tilt) out.side = (crossHeight(R, s, lat + 0.15) - crossHeight(R, s, lat - 0.15)) / 0.3;
    for (const g of this.gapsOf[route]) if (g.drop && s > g.from && s < g.to) { out.y -= g.drop; return out; }
    for (const r of this.rampsOf[route]) {
      const u = s - r.s; if (u < 0 || u > r.len || Math.abs(lat - r.lat) > r.half) continue;
      const h = (u / r.len) ** 1.35 * r.h, top = R.deck(s, lat) + h;
      if (top <= y + 0.25 && top > out.y) { out.y = top; out.slope = p.slope + (r.h / r.len) * 1.35 * (u / r.len) ** 0.35; out.kind = "ramp"; out.grip = 1; }
    }
    for (const b of this.beside(route, s)) {
      if (Math.abs(s - b.s) > b.ls || Math.abs(lat - b.lat) > b.lw || removed?.has(b.id)) continue;
      const top = R.deck(b.s, b.lat) + b.h; if (top <= y + 0.3 && top > out.y) { out.y = top; out.slope = p.slope; out.kind = "top"; out.grip = 1; }
    }
    return out;
  }
  /** How well wheels hold at a place, without looking at what stands there. */
  grip(route: number, s: number, lat: number) { let g = this.course.routes[route].near(s).style.grip ?? 1; for (const q of this.patchesOf[route]) if (q.grip !== undefined && s > q.s0 && s < q.s1 && (q.half === undefined || Math.abs(lat - (q.lat ?? 0)) < q.half)) g = q.grip; return g; }
  /** Is this over the floor of a gap, where only a fall can end. */
  pit(route: number, s: number) { return this.gapsOf[route].some((g) => g.drop && s > g.from && s < g.to); }
}
