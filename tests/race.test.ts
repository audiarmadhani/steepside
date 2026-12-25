import { describe, expect, it } from "vitest";
import { buildCourse } from "../src/courses/harbour/course";
import { Terrain } from "../src/sim/course";
import { Race, STEP } from "../src/sim/race";
import { noInput, Skater } from "../src/sim/skater";

const run = (seed: number, seconds = 260) => {
  const race = new Race("juno", true, true, buildCourse(), seed), bails: string[] = [], log = new Map<string, number>(); let top = 0, air = 0;
  for (let t = 0; t < seconds / STEP && race.finishes.length < 5; t++) {
    race.step(null);
    race.skaters.forEach((s, i) => { top = Math.max(top, s.speed); air = Math.max(air, s.air); for (const e of s.events) { const k = e.kind === "trick" ? `trick:${e.name}` : e.kind === "fork" ? `fork:${e.route}` : e.kind; log.set(k, (log.get(k) ?? 0) + 1); if (e.kind === "bail") bails.push(`${i}@${s.route}:${s.spots[s.route].s.toFixed(0)}/${s.spots[s.route].lat.toFixed(1)}`); } s.events.length = 0; expect(Number.isFinite(s.x + s.y + s.z + s.speed)).toBe(true); });
  }
  return { race, bails, log, top, air };
};
describe("a whole race", () => {
  it("is finished by everybody, at a downhill pace, without endless falls", () => {
    for (const seed of [1, 2, 3]) {
      const { race, bails, log, top, air } = run(seed);
      console.log(seed, "times", race.finishes.map((f) => `${race.people[f.who].id} ${f.time.toFixed(1)}`).join(" "), "| top", top.toFixed(1), "air", air.toFixed(2), "| bails", bails.length, bails.join(" "), "\n ", [...log].sort((a, b) => b[1] - a[1]).map(([k, v]) => `${k} ${v}`).join(", "), "| score", race.skaters.map((s) => s.score).join(" "));
      expect(race.finishes.length).toBe(5); expect(race.finishes[0].time).toBeGreaterThan(95); expect(race.finishes[4].time).toBeLessThan(210); expect(bails.length).toBeLessThan(20); expect(top).toBeLessThan(38);
    }
  });
});
describe("skating", () => {
  const solo = (s: number, lat: number, speed: number, route = 0) => { const k = new Skater(new Terrain(buildCourse()), { speed: 1, turn: 1, pop: 1, balance: 1 }, 0, new Set()); k.frozen = false; k.place(s, lat, speed, route); return k; };
  it("ollies about a metre high and lands again", () => {
    const k = solo(400, 0, 15), i = noInput(); let high = 0; i.jump = true; for (let t = 0; t < 40; t++) k.step(i, STEP); i.jump = false;
    for (let t = 0; t < 200; t++) { k.step(i, STEP); if (k.mode === "air") high = Math.max(high, k.y - k.course.main.height(k.spots[0].s)); }
    console.log("ollie", high.toFixed(2), k.mode); expect(high).toBeGreaterThan(0.8); expect(high).toBeLessThan(2.6); expect(k.mode).toBe("ground");
  });
  it("rolls down the hill hands off without hitting anything hard", () => {
    const k = solo(14, 0, 0), i = noInput(); let t = 0; for (; t < 60 / STEP && k.spots[0].s < 800; t++) k.step(i, STEP); console.log("hands off to 800 m", (t * STEP).toFixed(1), "s", k.events.filter((e) => e.kind === "bail").length, "bails"); expect(k.spots[0].s).toBeGreaterThan(790); expect(k.events.filter((e) => e.kind === "bail").length).toBeLessThan(3);
  });
  it("jumps from roof to roof", () => {
    const k = solo(30, 0, 21, 2), i = noInput(); const seen: string[] = []; for (let t = 0; t < 16 / STEP; t++) { const g = k.course.gaps.find((g) => k.route === 2 && k.spots[2].s > g.from - 7 && k.spots[2].s < g.from - 0.7); i.jump = !!g; k.step(i, STEP); const w = `${k.route}${k.mode}`; if (seen[seen.length - 1] !== w) seen.push(w); }
    console.log("roofs", seen.join(" "), "bails", k.events.filter((e) => e.kind === "bail").length); expect(k.events.filter((e) => e.kind === "bail").length).toBe(0);
  });
});
