import { assemble, type Course, fitter, level } from "../../sim/course";
import { clamp, mix, smooth } from "../../sim/math";
import { drawRoute, threadRoute } from "../../sim/route";

/** One bowl beside a hairpin road, with ice, a hole in the road and nothing else. Safe to delete together with its line in `courses/index.ts`. */
export function buildCourse(): Course {
  const main = drawRoute("road", 0, [
    { len: 120, grade: 0.1, half: 4.6, walk: 1.2, zone: "pass" }, { len: 60, turn: 150, grade: 0.07, bank: 8 }, { len: 160, grade: 0.11 }, { len: 60, turn: -150, grade: 0.07, bank: 8 },
    { len: 200, grade: 0.11 }, { len: 140, grade: 0.03, half: 9, walk: 0.4, zone: "lake" },
  ]);
  level(main, main.length, 4); const from = 425, to = 575, at = (s: number, lat: number) => main.point(s, lat, { x: 0, y: 0, z: 0 });
  const chute = threadRoute("chute", [at(from, 1.8), at(from + 22, 6), at(from + 50, 17), at((from + to) / 2, 21), at(to - 45, 17), at(to - 20, 6), at(to, 1.8)], (_, s, n) => mix(main.height(from), main.height(to), s / n) - 1.6 * smooth(12, 44, s) * smooth(n - 8, n - 40, s), (t) => mix(2.4, 3.4, smooth(0.03, 0.2, t) * smooth(0.97, 0.8, t)), "chute");
  const { rails, ramps, blocks, rail, ramp, block } = fitter(); rail("rail", 60, 92, -4.6, 0.62); rail("ledge", 250, 270, 4.7, 0.48); ramp(290, 0, 1.8, 4, 0.9); block("barrier", 215, 1.6); block("barrier", 395, -2); block("crate", 640, 3); block("rock", 350, 3, 0, 0, [0.9, 0.9, 1.1, false]);
  return assemble({
    routes: [main, chute], forks: [{ route: 1, from, to, label: "Ice run", call: "The Ice Run" }], rails, ramps, blocks, finish: main.length - 60,
    styles: { lake: { ground: "ice", grip: 0.62 }, chute: { ground: "ice", grip: 0.8, run: 18 } }, roles: { 1: { bowl: { depth: 1.5, wall: 0.55, narrow: [2.6, 3.2] } } },
    patches: [{ route: 0, s0: 80, s1: 100, lat: -1, half: 1.6, kind: "ice", grip: 0.6 }], gaps: [{ route: 0, from: 520, to: 524, drop: 5 }], traffic: null, air: (s) => ({ sea: 0, tunnel: clamp(1 - Math.abs(s - 260) / 25, 0, 1) }),
  });
}
