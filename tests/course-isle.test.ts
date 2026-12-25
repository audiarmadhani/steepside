import { expect, it } from "vitest";
import info from "../src/courses/isle";
import { flights, ROOFS, STAIRS } from "../src/courses/isle/course";
import { Flora } from "../src/courses/isle/plants";
import { Terrain } from "../src/sim/course";
import { noInput, Skater } from "../src/sim/skater";
import { check } from "./rules";

check(info);
const c = info.make(), T = new Terrain(c), stair = c.routes[STAIRS];
/** Rolls without steering, `turn` radians off the way's own direction. Says whether that ended in a fall. */
const roll = (route: number, s: number, lat: number, v: number, turn: number, on: (k: Skater) => boolean) => { const k = new Skater(T, { speed: 1, turn: 1, pop: 1, balance: 1 }, 0, new Set()), i = noInput(); k.frozen = false; k.place(s, lat, v, route); const yaw = k.yaw + turn; k.yaw = yaw; k.vx = Math.sin(yaw) * v; k.vz = -Math.cos(yaw) * v; if (!turn) k.place(s, lat, v, route); for (let t = 0; t < 1200 && on(k); t++) { if (turn && k.route === route) k.yaw = yaw; k.step(i, 1 / 120); if (k.events.some((e) => e.kind === "bail")) return `falls from ${lat} at ${v} m/s near ${k.spots[0].s.toFixed(0)}`; } return ""; };

it("has stairs that are steep where steps are drawn and level between them", () => {
  const F = flights(stair.length), slope = (a: number, b: number) => (stair.height(b) - stair.height(a)) / (b - a), all = F.map(([a, b]) => slope(a + 2, b - 2)), bad: string[] = [];
  for (const [i, [a, b]] of F.entries()) { for (let s = a + 2; s < b - 3; s++) if (Math.abs(slope(s, s + 1) - all[0]) > 0.02) bad.push(`flight ${i} at ${s.toFixed(0)}: ${slope(s, s + 1).toFixed(2)}`); const to = F[i + 1]?.[0]; if (to) { const k = slope(b + 1.5, to - 1.5); if (k < -0.06 || k > 0.01) bad.push(`landing ${i}: ${k.toFixed(2)}`); } }
  expect(all[0]).toBeLessThan(-0.15); expect(bad).toEqual([]);
});
it("keeps people on the roof after its jumps", () => {
  const bad: string[] = []; for (const g of c.gaps) if (g.route === ROOFS) for (const v of [18, 23, 28]) for (const lat of [-1, 0, 1]) { let last = 0, on = true; roll(ROOFS, g.from - 14, lat, v, 0, (k) => { on = k.mode === "air" || k.route === ROOFS; last = k.spots[ROOFS].s; return on && last < g.to + 14; }); if (!on) bad.push(`off at ${last.toFixed(0)} from ${lat} at ${v} m/s`); } expect(bad).toEqual([]);
});
it("lets everybody over its holes or down into the boat, whatever their lane", () => {
  const bad: string[] = []; for (const g of c.gaps) { const w = c.routes[g.route].near(g.from).half - 0.7; for (const v of g.route ? [12, 18, 24, 30] : [18, 24, 30]) for (const k of [-1, -0.5, 0, 0.5, 1]) { const why = roll(g.route, g.from - 14, k * w, v, 0, (q) => q.spots[g.route].s < g.to + 14); if (why) bad.push(`${c.routes[g.route].name}: ${why}`); } } expect(bad).toEqual([]);
});
it("throws nobody down who turns into a side way late and hard", () => {
  const bad: string[] = []; for (const f of c.forks) for (const from of [0, 8, 16]) for (const v of [22, 28, 33]) for (const deg of [20, 26]) for (const lat of [-3, -1, 1, 3]) { const why = roll(0, f.from + from, lat, v, ((f.side ?? 1) * deg * Math.PI) / 180, (k) => { if (k.route) k.yaw = c.routes[k.route].near(k.spots[k.route].s).heading; return k.route ? k.spots[k.route].s < 45 : k.spots[0].s < f.from + 60; }); if (why) bad.push(`${f.label}, ${deg} degrees: ${why}`); } expect(bad).toEqual([]);
});
it("hangs no flowers where heads pass", () => {
  const f = new Flora(c), sets = (f as unknown as { sets: Map<string, unknown[]> }).sets; for (const [i, r] of c.routes.entries()) for (let s = 20; s < r.length - 20; s += 23) { const o = { x: 0, y: 0, z: 0 }; r.point(s, 0, o); f.put(i % 2 ? "bloom0" : "vine", o.x, r.height(s) + 2, o.z, 0, 1, 2); } expect(sets.size).toBe(0);
});
