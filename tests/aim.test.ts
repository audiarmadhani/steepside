import { expect, test } from "vitest";
import { above, aim, type Around, judge, ROUND } from "../src/game/aim";
import { wrap } from "../src/sim/math";

const round = (o: Partial<Around> = {}): Around => ({ x: 0, z: 0, chest: 1.4, road: 0, far: 4, others: [], tight: () => 0, hidden: () => false, ...o });
const from = (a: Around, angle: number) => [a.x + Math.sin(angle) * a.far, a.z - Math.cos(angle) * a.far];

test("a finish is filmed from the side the chest faces", () => {
  for (let chest = -3; chest <= 3; chest += 0.5) for (const road of [0, 1, 2, 3]) expect(Math.abs(wrap(aim(round({ chest, road })).angle - chest))).toBeLessThanOrEqual(ROUND + 1e-6);
});
test("nobody stands between the camera and the rider, wherever one other stops", () => {
  for (let k = 0; k < 24; k++) for (const d of [1.9, 2.5, 3.5]) { const a = round(), t = (k / 24) * Math.PI * 2, x = Math.sin(t) * d, z = -Math.cos(t) * d, best = aim({ ...a, others: [{ x, z, tx: x, tz: z }] }), [cx, cz] = from(a, best.angle); expect(best.cost, `at ${k}, ${d} m`).toBeLessThan(5); expect(Math.hypot(cx - x, cz - z)).toBeGreaterThan(2.3); }
});
test("a wall or a parasol on one side sends the camera to the other", () => {
  const a = round(), free = aim(a).angle, blocked = aim({ ...a, hidden: (x, z) => Math.abs(wrap(Math.atan2(x, -z) - free)) < 0.35 }); expect(Math.abs(wrap(blocked.angle - free))).toBeGreaterThan(0.3); expect(blocked.cost).toBeLessThan(5);
  const tight = aim({ ...a, tight: (x) => Math.max(0, x - 3) * 3 }); expect(a.x + Math.sin(tight.angle) * a.far).toBeLessThan(3.5);
});
test("the camera stays where it is while nothing much changes", () => {
  const a = round(), was = aim(a).angle + 0.12; expect(aim(a, was).angle).toBeCloseTo(was, 5); expect(judge(a, was)).toBeLessThan(5);
});
test("the camera is high enough for the ground to fill its share of the picture", () => {
  for (const share of [0.3, 0.38, 0.44]) { const fov = 50, flat = 4, y = above(1, flat, fov, share), down = Math.atan2(y - 1, flat), low = 0.5 + Math.tan(down) / (2 * Math.tan((fov * Math.PI) / 360)); expect(low).toBeCloseTo(share, 6); }
});
