import type { Course } from "../../sim/course";
import { clamp, smooth } from "../../sim/math";
import { Land } from "../../world/land";
import { METRO, STATION } from "./course";

/** The river: a point on its near bank, the way it runs, and the way across. */
export const BANK = { x: 490, z: -1827, tx: -0.927, tz: -0.375, nx: 0.375, nz: -0.927, wide: 120 };
/** Metres out over the water, from the near bank. */
export const over = (x: number, z: number) => (x - BANK.x) * BANK.nx + (z - BANK.z) * BANK.nz;
/** A place on the river: so far along it and so far across. */
export const river = (along: number, across: number): [number, number] => [BANK.x + BANK.tx * along + BANK.nx * across, BANK.z + BANK.tz * along + BANK.nz * across];
/** How high the car park and the flyover stand over the streets. */
export const lift = (s: number) => 30 * smooth(985, 800, s);

const STEP = 10;
/** Streets falling from the flyover to the river, with a second bank behind it. */
export class WardLand extends Land {
  private grid: Float32Array; private gw: number; private gh: number;
  constructor(course: Course) {
    super(course, { box: [-450, -2420, 1500, 2860], loose: (r, s) => (r === 0 && s < 955) || (r === METRO && s > STATION(course.routes[METRO].length)[1] + 2 && s < STATION(course.routes[METRO].length)[2] - 3), below: (r) => (r === METRO ? 0.6 : 0.4) }); const { main } = course, posts: [number, number, number][] = [];
    for (let s = 0; s <= main.length; s += 12) { const p = main.near(s); posts.push([p.x, p.z, s < 412 ? 196 : p.y - lift(s) - 0.4]); }
    this.gw = Math.ceil(this.plan.w / STEP) + 2; this.gh = Math.ceil(this.plan.h / STEP) + 2; this.grid = new Float32Array(this.gw * this.gh);
    for (let k = 0; k < this.gh; k++) for (let i = 0; i < this.gw; i++) { const x = this.plan.x0 + i * STEP, z = this.plan.z0 + k * STEP; let w = 0, h = 0; for (const [a, b, y] of posts) { const d = (a - x) ** 2 + (b - z) ** 2 + 90, q = 1 / (d * d); w += q; h += q * y; } this.grid[k * this.gw + i] = h / w; }
  }
  override height(x: number, z: number): number {
    const u = clamp((x - this.plan.x0) / STEP, 0, this.gw - 1.01), v = clamp((z - this.plan.z0) / STEP, 0, this.gh - 1.01), i = Math.floor(u), k = Math.floor(v), a = u - i, b = v - k, g = this.grid, n = k * this.gw + i, y = (g[n] * (1 - a) + g[n + 1] * a) * (1 - b) + (g[n + this.gw] * (1 - a) + g[n + this.gw + 1] * a) * b, w = over(x, z);
    return w <= 0 ? Math.max(y, 1.6) : w < BANK.wide ? -6 : 2.6 + smooth(20, 500, w - BANK.wide) * 26;
  }
}
