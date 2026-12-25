// Rivals behave like people: they see what is in the way, answer a shove, and can't be fooled by dawdling.
import { describe, expect, it } from "vitest";
import { buildCourse } from "../src/courses/harbour/course";
import { SIZES, Terrain } from "../src/sim/course";
import { PEOPLE, Race, STEP } from "../src/sim/race";
import { Rival } from "../src/sim/rival";
import { noInput, Skater } from "../src/sim/skater";
import { Traffic } from "../src/sim/traffic";

const C = buildCourse(), CALM = { ...PEOPLE[1].nature, slip: 0, tricks: 0, daring: 0, forks: 0, manual: 0 };
describe("what is in the way", () => {
  it("they change lanes round a parked car, not through it", () => {
    const [ls, lw, h] = SIZES.car, bare = { ...C, traffic: null, rails: [], ramps: [] }, falls: string[] = [];
    for (const v of [12, 18, 24, 30]) for (const from of [-3, 0, 3]) for (const to of [-3, 0, 3]) { const T = new Terrain({ ...bare, blocks: [{ route: 0, s: 420, lat: 0, ls, lw, h, kind: "car", turn: 0, soft: false, near: true, id: 0 }] }), k = new Skater(T, PEOPLE[1].skill, 0, new Set()), b = new Rival(k, CALM, 3), open = b as unknown as { lane: number; laneT: number }, cars = new Traffic(bare); k.frozen = false; k.place(370, from, v);
      while (k.progress < 440 && k.time < 9) { open.lane = to; open.laneT = 9; k.step(b.think([k], cars, null, STEP), STEP); } if (k.events.some((e) => e.kind === "bail" || e.kind === "scrape")) falls.push(`${v} m/s ${from} to ${to}`); expect(k.progress).toBeGreaterThan(439); }
    expect(falls).toEqual([]);
  });
});
describe("a shove", () => {
  const after = (temper: number) => { let back = 0, away = 0; for (let seed = 1; seed <= 8; seed++) { const race = new Race("juno", true, false, { ...C, traffic: null, rails: [], ramps: [], blocks: [] }, seed), [a, b] = race.skaters, i = noInput(); race.rivals.forEach((q) => { if (q) (q as { nature: unknown }).nature = { ...CALM, temper }; }); while (race.clock < 3.2) race.step(i); a.place(400, 0, 14); b.place(400, 1, 14); race.skaters.slice(2).forEach((k, n) => k.place(200 - n * 12, 0, 5)); for (const k of race.skaters) k.events.length = 0;
    for (let t = 0; t < 4 / STEP; t++) { i.shoveR = t < 6; race.step(i); if (t === 6) { expect(b.stagger).toBeGreaterThan(0.5); a.events.length = 0; } if (t > 6 && a.events.some((e) => e.kind === "shoved")) { back++; break; } } if (Math.abs(b.spots[0].lat - a.spots[0].lat) > 1.6 || Math.abs(b.progress - a.progress) > 3) away++; } return { back, away }; };
  it("is paid back by the hot-tempered and avoided by the others", () => { const hot = after(1), meek = after(0); console.log("shoved back", hot.back, "of 8; the meek", meek.back, "shoved back and", meek.away, "got away"); expect(hot.back).toBeGreaterThan(3); expect(meek.back).toBe(0); expect(meek.away).toBeGreaterThan(5); });
});
describe("the pace of the others", () => {
  /** Rivals' mean pace over the race for a player who is seen to ride like this. */
  const paces = (form: (t: number) => number) => { const race = new Race("juno", true, false, C, 4), i = noInput(), out: number[] = []; let jump = 0, was = race.skaters.map((k) => k.pace), n = 0; const me = race.meter; me.read = () => { me.form = form(race.clock); }; while (race.clock < 100) { race.step(i); race.skaters.forEach((k) => { k.events.length = 0; }); if (++n % 120 === 0) { race.skaters.forEach((k, j) => { if (j) jump = Math.max(jump, Math.abs(k.pace - was[j])); }); was = race.skaters.map((k) => k.pace); out.push(race.skaters.slice(1).reduce((a, k) => a + k.pace, 0) / 4); } } return { out, jump }; };
  it("changes slowly, and dawdling first leaves them more for later", () => { const even = paces(() => 1.15), late = paces((t) => (t < 55 ? 0.9 : 1.15)); expect(even.jump).toBeLessThan(0.032); expect(late.jump).toBeLessThan(0.062); expect(late.out[40]).toBeLessThan(even.out[40]); expect(late.out[92]).toBeGreaterThan(even.out[92]); });
});
