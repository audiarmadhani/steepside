import type { Course, Terrain } from "../src/sim/course";
import { noInput, Skater } from "../src/sim/skater";

const SKILL = { speed: 1, turn: 1, pop: 1, balance: 1 };
/** Does somebody who makes up their mind here, `s` metres down the main road, still get onto side way `i`? They steer over to that side and then along it. */
export function reach(T: Terrain, c: Course, i: number, s: number, lat: number, v: number): boolean {
  const f = c.forks[i], R = c.routes[f.route], side = T.mouths[i].side, k = new Skater(T, SKILL, 0, new Set()), u = noInput(); k.frozen = false; k.place(s, lat, v, 0); k.safe = 9;
  for (let t = 0; t < 4 * 120; t++) {
    const q = R.locate(k.x, k.z, Math.max(0, k.spots[f.route].s)), turn = R.near(q.s + v * 0.35).heading - k.yaw, d = Math.atan2(Math.sin(turn), Math.cos(turn)) - q.lat * 0.14;
    u.x = k.route === f.route ? Math.max(-1, Math.min(1, d * 3)) : k.spots[0].s < f.from - 14 ? 0 : d * side > 0.1 ? side : 0; k.step(u, 1 / 120);
    if (k.events.some((e) => e.kind === "bail")) return false; if (k.events.some((e) => e.kind === "fork" && e.route === f.route)) return true; k.events.length = 0;
  } return false;
}
