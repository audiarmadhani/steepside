import { type Block, type Course, crossHeight, type Ground, type Terrain } from "../sim/course";
import { clamp } from "../sim/math";
import type { Skater } from "../sim/skater";

type Things = Pick<Skater, "cars" | "gone">;

/** Room kept between the lens and a wall, a floor and a roof. */
export const WALL = 0.8, FLOOR = 0.42, ROOF = 0.3;
/** How thick a bridge is, with its beams. */
const DECK = 1.1, LANES = [-0.9, -0.45, 0, 0.45, 0.9], L = LANES.length;
const NONE: Block[] = [], known = new WeakMap<Course, Float32Array[]>();
/** The lowest roof over every metre of every route, in five lanes side by side: given ones, and other routes passing overhead. Where a side way leaves or comes back there is no bridge yet. */
function roofs(c: Course): Float32Array[] {
  let out = known.get(c); if (out) return out; const cells = new Map<number, [number, number][]>(), key = (x: number, z: number) => Math.floor(x / 8) * 65536 + Math.floor(z / 8); out = c.routes.map((r) => new Float32Array((r.length + 1) * L).fill(1e9));
  c.routes.forEach((r, i) => r.samples.forEach((p, s) => { if (c.gaps.some((g) => g.route === i && !g.drop && s > g.from && s < g.to)) return; const k = key(p.x, p.z), l = cells.get(k); if (l) l.push([i, s]); else cells.set(k, [[i, s]]); }));
  c.routes.forEach((r, i) => r.samples.forEach((p, s) => {
    for (let n = 0; n < L; n++) { const lat = LANES[n] * p.half, x = p.x + p.rx * lat, z = p.z + p.rz * lat; for (let a = -1; a < 2; a++) for (let b = -1; b < 2; b++) for (const [j, t] of cells.get(key(x + a * 8, z + b * 8)) ?? []) { const o = c.routes[j].samples[t]; if (o.y < p.y + 2.2 || (i === j && Math.abs(s - t) < 30) || (i !== j && ((i && (s < 45 || s > r.length - 45)) || (j && (t < 45 || t > c.routes[j].length - 45))))) continue; const dx = x - o.x, dz = z - o.z, side = dx * o.rx + dz * o.rz; if (Math.abs(dx * o.fx + dz * o.fz) < 1.2 && side > -(o.half + o.walkL) - 0.5 && side < o.half + o.walkR + 0.5) out![i][s * L + n] = Math.min(out![i][s * L + n], o.y - DECK); } }
  }));
  for (const l of c.lids ?? []) for (let s = Math.max(0, Math.round(l.from)); s <= Math.min(c.routes[l.route].length, l.to); s++) for (let n = 0; n < L; n++) out[l.route][s * L + n] = Math.min(out[l.route][s * L + n], c.routes[l.route].height(s) + l.h);
  known.set(c, out); return out;
}

export interface Landing { x: number; y: number; z: number; /** Seconds until then. */ t: number; /** How far below the board the ground is now. */ high: number }
/** What a camera can run into on a course. Distances are along a route, as everywhere. */
export class Room {
  private roof: Float32Array[]; private things: Block[][][]; private g = { y: 0 } as Ground;
  constructor(readonly terrain: Terrain) { this.roof = roofs(terrain.course); this.things = terrain.course.routes.map((r, i) => { const l: Block[][] = Array.from({ length: Math.ceil((r.length + 1) / 8) }, () => []); for (const b of terrain.blocks(i)) for (let k = Math.max(0, Math.floor((b.s - b.ls - 0.5) / 8)); k <= Math.min(l.length - 1, Math.floor((b.s + b.ls + 0.5) / 8)); k++) l[k].push(b); return l; }); }
  private by(route: number, s: number): readonly Block[] { return this.things[route][Math.floor(s / 8)] ?? NONE; }
  /** How far a place is from fitting between the edges of a route: 0 inside, otherwise the way back. Side ways open up into the road at their ends. */
  aside(route: number, s: number, lat: number, slack = 0): number {
    const r = this.terrain.course.routes[route], p = r.near(s), more = slack - WALL + (route ? 5 * clamp(1 - Math.min(s, r.length - s) / 10, 0, 1) : 0); return clamp(lat, -(p.half + p.walkL + more), p.half + p.walkR + more) - lat;
  }
  floor(route: number, s: number, lat: number): number { const r = this.terrain.course.routes[route], p = r.near(s); return r.height(s) + crossHeight(r, s, clamp(lat, -(p.half + p.walkL), p.half + p.walkR)); }
  /** Has somebody at this height fallen into a hole in the road? */
  fallen(s: Skater): boolean { const q = s.spots[s.route], y = this.terrain.course.routes[s.route].height(q.s); return s.y < y - 0.9 && this.terrain.gaps(s.route).some((g) => g.drop && q.s > g.from - 1 && q.s < g.to + 1); }
  ceil(route: number, s: number, lat: number): number { const a = this.roof[route], i = clamp(Math.round(s), 0, a.length / L - 1), u = clamp(lat / this.terrain.course.routes[route].samples[i].half, -0.9, 0.9); let y = 1e9; for (let n = 0; n < L; n++) if (Math.abs(LANES[n] - u) < 0.36) y = Math.min(y, a[i * L + n]); return y; }
  /** Tops of what stands or drives here, `t` seconds from now, or -1e9. Tall things can only be passed: then `tall` says on which side of their middle. */
  top(me: Things, route: number, s: number, lat: number, t: number): number {
    const r = this.terrain.course.routes[route]; let y = -1e9; for (const b of this.by(route, s)) if (Math.abs(s - b.s) < b.ls + 0.5 && Math.abs(lat - b.lat) < b.lw + 0.4 && b.h < 2 && !me.gone.has(b.id)) y = Math.max(y, r.deck(b.s, b.lat) + b.h);
    if (!route) for (const c of me.cars) if (Math.abs(s - c.s - c.speed * t) < 2.7 && Math.abs(lat - c.lat) < 1.3) y = Math.max(y, r.height(s) + 1.45); return y;
  }
  /** The way out from inside something too tall to look over, on the side where the rider passed it. */
  round(me: Things, route: number, s: number, lat: number, mine: number): number {
    for (const b of this.by(route, s)) if (b.h >= 2 && Math.abs(s - b.s) < b.ls + 0.5 && Math.abs(lat - b.lat) < b.lw + 0.45 && !me.gone.has(b.id)) return b.lat + (mine < b.lat ? -1 : 1) * (b.lw + 0.45) - lat; return 0;
  }
  /** Is there a wall, ground, a roof or a thing at this place? `y0` is the height of whoever is watched, `along` where they are. */
  solid(me: Things, routes: readonly number[], x: number, y: number, z: number, hint: (route: number) => number, t = 0): boolean {
    let inside = false, roof = 0; for (const i of routes) { const r = this.terrain.course.routes[i], q = r.locate(x, z, hint(i)); if (q.s < -1 || q.s > r.length + 1 || Math.abs(this.aside(i, q.s, q.lat, WALL + 0.05)) > 0) continue; const f = this.floor(i, q.s, q.lat); if (y < f - 1) continue; inside = true; if (y < f || (y > (roof = this.ceil(i, q.s, q.lat)) && y < roof + DECK - 0.1 && f < roof) || (y < this.top(me, i, q.s, q.lat, t) - 0.1 && y > f)) return true; if (this.round(me, i, q.s, q.lat, q.lat)) return true; } return !inside;
  }
  /** Where a jump will end if nothing changes. Null while it is still far from certain or there is nothing below. */
  landing(s: Skater): Landing | null {
    if (s.mode !== "air") return null; const T = this.terrain, R = T.course.routes, at = { s: s.spots[s.route].s, lat: 0 }; let vx = s.vx, vz = s.vz, x = s.x, y = s.y, z = s.z, vy = s.vy, high = 0, was = s.y; const list = s.route ? [s.route, 0] : [0, ...T.course.forks.filter((f) => R[f.route].role.lip && s.progress > f.from && s.progress < f.to).map((f) => f.route)], hints = list.map((i) => (s.spots[i] ?? at).s);
    const D = 0.08; for (let t = 0; t < 2.6; t += D) {
      let best = -1e9; list.forEach((i, n) => { const q = R[i].locate(x, z, hints[n]); hints[n] = q.s; if (T.contains(i, q)) { const h = T.surface(i, q, was, this.g, s.gone).y; if (h < was + (R[i].role.lip ? 1 : 0.4) && h > best) best = h; } }); if (!t) high = best > -1e8 ? y - best : 9; if (best > -1e8 && y <= best && vy < 0) { const back = Math.min(D, (best - y) / -vy); return { x: x - vx * back, y: best, z: z - vz * back, t: Math.max(0, t - back), high }; }
      // The bend of the road carries jumpers along.
      const p = R[list[0]].near(hints[0]), c = p.curve * Math.hypot(vx, vz) * 0.9 * D, cs = Math.cos(c), sn = Math.sin(c), ox = vx; vx = vx * cs - vz * sn; vz = ox * sn + vz * cs; x += vx * D; z += vz * D; was = y; y += vy * D; vy -= 15.5 * D * (vy > 0 ? 0.92 : 1.05);
    } return null;
  }
}
