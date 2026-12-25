import type { Course } from "../../sim/course";
import { clamp, fbm, mix, noise, smooth } from "../../sim/math";
import { Land } from "../../world/land";
import type { Mesher, Skin, V } from "../../world/mesher";
import { AT, ROOFS, STAIRS, WATER } from "./course";

/** How the island falls away beside the road: metres to the side and metres up or down, on the bay's side and on the open sea's. */
type Fall = [number, number][];
const SHAPE: [number, Fall, Fall][] = (() => {
  const { village, cliff, steep, market, quay, mole, end } = AT, bay: Fall = [[7, 0], [30, -7], [80, -34], [150, -100], [230, -200], [420, -290]], slope: Fall = [[7, 0], [40, -4], [120, -30], [240, -92], [330, -190], [420, -260]];
  const town: Fall = [[6, 0], [34, -7], [60, -22], [100, -90], [150, -170]], hill: Fall = [[6, 0], [30, 5], [70, 9], [150, 0], [300, -70], [420, -190]], wall: Fall = [[5, 0], [9, -5], [16, -20], [36, -58], [64, -104], [100, -150]], rock: Fall = [[7, 0], [13, 3], [20, 13], [27, 23], [42, 29], [110, 24], [260, -30], [420, -150]];
  const low: Fall = [[6, 0], [96, -3], [112, -22], [150, -70]], up: Fall = [[6, 0], [40, 15], [90, 36], [170, 40], [320, -30], [420, -140]], shore: Fall = [[9, 0], [12, 0], [13, -9], [40, -18], [90, -44], [150, -90]], back: Fall = [[9, 0], [30, 7], [80, 26], [150, 22], [260, -30]], head: Fall = [[8, 0], [22, 3.5], [44, 5], [70, -7], [120, -40], [160, -90]], out: Fall = [[-1, -7], [4, -7], [10, -8.5], [16, -11], [36, -22], [80, -60], [150, -90]];
  return [[0, bay, slope], [village - 70, bay, slope], [village + 30, town, hill], [cliff - 60, town, hill], [cliff + 30, wall, rock], [steep - 30, wall, rock], [steep + 40, low, up], [market - 60, low, up], [market + 40, shore, back], [quay - 10, shore, back], [quay + 60, shore, head], [mole + 10, out, out], [end, out, out]];
})();
const along = (f: Fall, d: number) => { if (d <= f[0][0]) return 0; for (let i = 1; i < f.length; i++) if (d < f[i][0]) return mix(f[i - 1][1], f[i][1], (d - f[i - 1][0]) / (f[i][0] - f[i - 1][0])); const [a, b] = f.slice(-2); return b[1] + ((d - b[0]) * (b[1] - a[1])) / (b[0] - a[0]); };

const STEP = 4;
/** An island round the drowned mouth of a volcano. All heights are worked out once, on a grid. */
export class IsleLand extends Land {
  readonly grid: Float32Array; readonly gw: number; readonly gh: number; /** Metres to the nearest route, on the same grid. */ readonly near: Float32Array;
  constructor(course: Course) {
    super(course, { box: [-1330, -1130, 1870, 1500], loose: (r, s) => r === ROOFS || (r === WATER && s > 130 && s < course.routes[WATER].length - 22) || (!r && s > AT.mole + 6) });
    // The alley that the long stair jumps over is a sunken way with houses on both sides.
    for (const g of course.gaps) if (g.route === STAIRS && g.drop) { const S = course.routes[STAIRS], y = S.height(g.from) - g.drop - 0.35, o = { x: 0, y: 0, z: 0 }; for (let s = g.from; s <= g.to; s += 0.5) for (let l = -11; l <= 11; l += 0.5) { S.point(s, l, o); this.lower(o.x, o.z, y); this.plan.take(o.x, o.z); } }
    const { plan } = this, w = (this.gw = Math.ceil(plan.w / STEP) + 1), h = (this.gh = Math.ceil(plan.h / STEP) + 1); this.grid = new Float32Array(w * h); this.near = new Float32Array(w * h);
    const posts: { x: number; y: number; z: number; rx: number; rz: number; fx: number; fz: number; s: number }[] = []; const { main } = course, stairs = course.routes[STAIRS]; for (let s = 0; s <= main.length; s += 8) posts.push({ ...main.samples[s], s }); const n = posts.length; for (let s = 24; s < stairs.length - 20; s += 10) posts.push({ ...stairs.samples[s], s: -1 });
    // Far from every route each second place is enough.
    for (const odd of [false, true]) for (let k = 0; k < h; k++) for (let i = 0; i < w; i++) {
      if ((i % 2 || k % 2) !== (odd ? 1 : 0)) continue; if (odd && i < w - 1 && k < h - 1) { const a = (k & ~1) * w + (i & ~1), b = a + (i % 2 ? 2 : 0), c = a + (k % 2 ? 2 * w : 0), e = c + (i % 2 ? 2 : 0); if (this.near[a] > 90 && this.near[b] > 90 && this.near[c] > 90 && this.near[e] > 90) { const m = (g: Float32Array) => (g[a] + g[b] + g[c] + g[e]) / 4; this.grid[k * w + i] = m(this.grid); this.near[k * w + i] = m(this.near); continue; } }
      const x = plan.x0 + i * STEP, z = plan.z0 + k * STEP; let W = 0, Y = 0, best = 1e12, any = 1e12, at = posts[0]; for (let q = 0; q < posts.length; q++) { const p = posts[q], dx = p.x - x, dz = p.z - z, d = dx * dx + dz * dz, u = 1 / (d + 30) ** 2; W += u; Y += u * p.y; if (d < any) any = d; if (q < n && d < best) { best = d; at = p; } }
      const d = Math.sqrt(best), lat = (x - at.x) * at.rx + (z - at.z) * at.rz, fwd = (x - at.x) * at.fx + (z - at.z) * at.fz, beyond = at.s === 0 ? smooth(0, 60, -fwd) : 0; let j = 1; while (j < SHAPE.length - 1 && at.s > SHAPE[j][0]) j++; const [s0, l0, r0] = SHAPE[j - 1], [s1, l1, r1] = SHAPE[j], t = clamp((at.s - s0) / (s1 - s0), 0, 1);
      const side = smooth(-0.25, 0.25, lat / Math.max(d, 6)), wob = 1 + 0.34 * (fbm(x * 0.013 + 3, z * 0.013) - 0.5), D = d * mix(1, wob, smooth(8, 40, d)), L = mix(along(l0, D), along(l1, D), t), R = mix(along(r0, D), along(r1, D), t); let y = mix(Y / W, at.y, smooth(90, 220, d)) + mix(L, R, side) - beyond * Math.max(0, d - 12) * 0.75;
      const steep = Math.abs(along(l1, D + 6) - along(l1, D - 6)) / 12 * (1 - side) + side * 0.3, rough = smooth(9, 45, Math.sqrt(any)); y += (fbm(x * 0.021 + 5, z * 0.021) - 0.5) * 17 * rough + (Math.abs(fbm(x * 0.05, z * 0.05 + 9, 3) - 0.5) * -22 + 3) * rough * clamp(steep, 0, 1); y += (Math.abs(fbm(x * 0.105 + 3, z * 0.105, 2) - 0.5) * -13 + 2.2) * rough * clamp(steep * 1.6, 0, 1);
      // Under water the ground flattens out.
      if (y < 0) y = Math.max(-26 + 3 * noise(x * 0.02, z * 0.02), y * 0.42); this.grid[k * w + i] = y; this.near[k * w + i] = Math.sqrt(any);
    }
  }
  private read(a: Float32Array, x: number, z: number) { const { gw, gh, plan } = this, u = clamp((x - plan.x0) / STEP, 0, gw - 1.001), v = clamp((z - plan.z0) / STEP, 0, gh - 1.001), i = Math.floor(u), k = Math.floor(v), p = u - i, q = v - k, n = k * gw + i; return mix(mix(a[n], a[n + 1], p), mix(a[n + gw], a[n + gw + 1], p), q); }
  override height(x: number, z: number) { return this.read(this.grid, x, z); }
  /** How far it is to a route. */
  away(x: number, z: number) { return this.read(this.near, x, z); }
  /** Lowest and highest ground inside a plot. */
  span(...c: V[]): [number, number] { let a = 1e9, b = -1e9; for (const p of c) { const y = this.carved(p[0], p[2]); a = Math.min(a, y); b = Math.max(b, y); } return [a, b]; }
}

/** The ground in squares of 40 m: fine near the routes, coarse further off. Every square hangs down at its edges, the coarser the further, so no light shows between them on a cliff. */
export function terrain(land: IsleLand, mesher: (x: number, z: number) => Mesher, hole: (x: number, z: number) => boolean) {
  const { plan } = land, T = 40, h = (x: number, z: number, near: boolean) => (near ? land.carved(x, z) : land.height(x, z));
  for (let z = plan.z0; z + T <= plan.z0 + plan.h; z += T) for (let x = plan.x0; x + T <= plan.x0 + plan.w; x += T) {
    const d = Math.min(land.away(x, z), land.away(x + T, z), land.away(x, z + T), land.away(x + T, z + T), land.away(x + T / 2, z + T / 2)), n = d < 45 ? 16 : d < 110 ? 8 : 4, near = d < 110, k = T / n, skirt = [3, 30, 60][n > 8 ? 0 : n > 4 ? 1 : 2]; let top = -1e9; for (let a = 0; a <= 4; a++) for (let b = 0; b <= 4; b++) top = Math.max(top, land.height(x + a * 10, z + b * 10)); if (top < -0.6) continue;
    const m = mesher(x + T / 2, z + T / 2), ids: number[][] = [], wild: Skin = { kind: "land", layer: "grass", q: 1 }, set: Skin = { ...wild, p: 1 }, at = land.course.main.locate(x + T / 2, z + T / 2).s, town = d < 40 && at > AT.village - 24 && (at < AT.cliff || at > AT.steep) && at < AT.mole;
    for (let i = -1; i <= n + 1; i++) { const row: number[] = []; for (let j = -1; j <= n + 1; j++) { const a = clamp(j, 0, n), b = clamp(i, 0, n), px = x + a * k, pz = z + b * k, y = h(px, pz, near) - (a !== j || b !== i ? skirt : 0), gx = (h(px + 2, pz, near) - h(px - 2, pz, near)) / 4, gz = (h(px, pz + 2, near) - h(px, pz - 2, near)) / 4, l = Math.hypot(gx, 1, gz); row.push(m.vertex(px, y, pz, [-gx / l, 1 / l, -gz / l], px, pz, town && land.away(px, pz) < (at > AT.market ? 9 : 15) ? set : wild)); } ids.push(row); }
    for (let i = 0; i < n + 2; i++) for (let j = 0; j < n + 2; j++) { if (n > 4 && hole(x + (j - 0.5) * k, z + (i - 0.5) * k)) continue; m.face(ids[i + 1][j], ids[i + 1][j + 1], ids[i][j + 1], ids[i][j]); }
  }
}
