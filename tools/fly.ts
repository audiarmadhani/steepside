import { type Course, type Ramp, Terrain } from "../src/sim/course";
import { STEP } from "../src/sim/race";
import { noInput, Skater } from "../src/sim/skater";
const T = new WeakMap<Course, Terrain>();
/** Over a ramp without steering: where the rider comes down, how high they were, and how long after the landing they fall, if they do. */
export function fly(c: Course, p: Ramp, v: number, pop: boolean, off = 0) {
  if (!T.has(c)) T.set(c, new Terrain(c)); const k = new Skater(T.get(c)!, { speed: 1, turn: 1, pop: 1, balance: 1 }, 0, new Set()); k.frozen = false; k.place(p.s - 7, p.lat + off, v, p.route);
  let up = false, landed = -1, high = 0; const o = { s: 0, lat: 0, route: p.route, high: 0, end: "", fell: undefined as number | undefined };
  for (let t = 0; t < 4.5 / STEP; t++) { const i = noInput(), q = k.spots[k.route]; if (pop && !up) i.jump = q.s < p.s + p.len * 0.72; k.step(i, STEP); const at = k.spots[k.route];
    if (k.mode === "air" && landed < 0 && at.s > p.s + 1) { up = true; high = Math.max(high, k.y - c.routes[k.route].height(at.s)); } else if (up && landed < 0 && k.mode !== "air") { landed = t; Object.assign(o, { s: at.s, lat: at.lat, route: k.route, high }); }
    if (k.mode === "bail") { o.fell = landed < 0 ? 0 : (t - landed) * STEP; o.end = `r${k.route}:${at.s.toFixed(0)}/${at.lat.toFixed(1)}`; break; } }
  return o;
}
