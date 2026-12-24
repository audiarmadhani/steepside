import { describe, expect, it } from "vitest";
import * as sim from "../src/sim/race";
import { buildCourse, Terrain } from "../src/sim/course";
import { noInput, Skater, type Input } from "../src/sim/skater";
import { drive, type Out, type Sim } from "../tools/sim-run";
import { ABUSE, type Kind } from "../tools/sim-humans";

const S = sim as unknown as Sim, WHO = ["juno", "teo", "marlow", "ines", "dov"], mean = (a: number[]) => a.reduce((x, y) => x + y, 0) / a.length;
const runs = (kind: Kind, n: number) => Array.from({ length: n }, (_, i) => drive(S, kind, WHO[i % 5], 9000 + i));
const solo = (s: number, lat: number, speed: number, route = 0) => { const k = new Skater(new Terrain(buildCourse()), { speed: 1, turn: 1, pop: 1, balance: 1 }, 0, new Set()); k.frozen = false; k.place(s, lat, speed, route); return k; };
const go = (k: Skater, seconds: number, act: (i: Input, t: number) => void = () => {}) => { const i = noInput(); for (let t = 0; t < seconds / sim.STEP; t++) { Object.assign(i, noInput()); act(i, t * sim.STEP); k.step(i, sim.STEP); } return k.events.map((e) => e.kind); };

const sane = (all: Out[]) => { for (const o of all) { const at = `${o.kind} ${o.who} ${o.seed}`; expect(o.done, at).toBe(true); expect(o.stuck, at).toBe(0); expect(o.backwards, at).toBe(0); expect(o.sunk, at).toBe(0); }
  // Lips and bridge ends may still lift somebody by up to a metre now and then. Anything regular is a fault.
  expect(all.reduce((n, o) => n + o.snaps.length, 0) / all.length, all.flatMap((o) => o.snaps).slice(0, 8).join("; ")).toBeLessThan(1.2); };

describe("pretend people", () => {
  const got = {} as Record<"beginner" | "average" | "good", Out[]>;
  for (const kind of ["beginner", "average", "good"] as const) it(`${kind}: gets down without snags, and falls are few and cheap`, () => {
    const all = (got[kind] = runs(kind, 10)), falls = all.flatMap((o) => o.falls); sane(all);
    expect(mean(all.map((o) => o.falls.length))).toBeLessThan({ beginner: 4.5, average: 3.5, good: 2.8 }[kind]); expect(mean(falls.map((f) => f.lost))).toBeLessThan(3); expect(falls.filter((f) => f.soon).length / all.length).toBeLessThan(0.3);
  });
  it("places follow skill, with rivals in sight for everybody", () => {
    const place = (k: keyof typeof got) => mean(got[k].map((o) => o.place)); expect(place("good")).toBeLessThan(2.1); expect(place("average")).toBeGreaterThan(place("good")); expect(place("beginner")).toBeGreaterThan(place("average")); expect(place("average")).toBeLessThan(3.9);
    for (const k of ["beginner", "average"] as const) { expect(mean(got[k].map((o) => o.close)), k).toBeGreaterThan(0.45); expect(Math.max(...got[k].map((o) => o.first)), k).toBeLessThan(130); }
  });
  it("hands off or leaning on one button never gets anybody stuck", () => { for (const [i, k] of (["handsoff", ...ABUSE] as Kind[]).entries()) { const o = drive(S, k, WHO[i % 5], 40 + i, { limit: 200 }); expect(o.done || o.reached > 1500, `${k} got to ${o.reached.toFixed(0)}`).toBe(true); expect(o.stuck, k).toBeLessThan(3); expect(o.sunk, k).toBe(0); if (k === "grabhop") expect(o.score, k).toBeLessThan(18000); } });
});

describe("fair and forgiving", () => {
  it("rolling off the end of the roofs is a drop, not a jump in height", () => { const k = solo(262, 0, 15, 2); let worst = 0, y = k.y; const i = noInput(); for (let t = 0; t < 240; t++) { k.step(i, sim.STEP); worst = Math.max(worst, y - k.y); y = k.y; } expect(k.route).toBe(0); expect(worst).toBeLessThan(0.16); expect(k.events.some((e) => e.kind === "bail")).toBe(false); });
  it("a slow jump over a roof gap still arrives", () => { for (const v of [13, 16, 20]) { const g = buildCourse().gaps[0], k = solo(g.from - 9, 0, v, 2), seen = go(k, 2, (i) => { const s = k.spots[2].s; i.jump = k.route === 2 && s < g.from - 2; }); expect(seen, `at ${v} m/s`).not.toContain("bail"); expect(k.route, `at ${v} m/s`).toBe(2); } });
  it("clipping the corner of a parked car costs speed, hitting it square is a fall", () => { const b = buildCourse().blocks.find((q) => q.route === 0 && q.kind === "car" && Math.abs(q.lat) > 4)!, side = -Math.sign(b.lat); expect(go(solo(b.s - 6, b.lat + side * (b.lw + 0.05), 20), 0.5)).not.toContain("bail"); expect(go(solo(b.s - 6, b.lat, 20), 0.5)).toContain("bail"); });
  it("a manual that tips over needs a new press", () => { const k = solo(1000, 0, 20); let starts = 0, was = false; const i = noInput(); i.grab = true; for (let t = 0; t < 12 / sim.STEP; t++) { i.x = 0.6; k.step(i, sim.STEP); if (k.manual && !was) starts++; was = k.manual; if (k.mode !== "ground") break; } expect(starts).toBe(1); });
  it("holding jump and steering at touchdown doesn't throw you off", () => { const k = solo(420, 0, 20), seen = go(k, 2, (i, t) => { i.jump = t < 0.35 || (t > 0.8 && k.mode === "air"); i.x = t > 0.5 && k.mode === "air" ? 0.8 : 0; }); expect(seen).toContain("land"); expect(seen).not.toContain("bail"); });
  it("a side way counts once somebody is really on it", () => { const c = buildCourse(), k = solo(c.forks[0].from - 5, -1, 20); expect(go(k, 2.5)).not.toContain("fork"); const e = solo(c.forks[0].to - 27, -3, 18); expect(go(e, 2.5)).not.toContain("fork"); const r = solo(20, 0, 18, 1); expect(go(r, 3).filter((e) => e === "fork").length).toBe(1); });
  it("a fall ends in front of a van, not under it, and people get up where they lie", () => {
    const b = buildCourse().blocks.find((q) => q.route === 0 && q.h > 1 && Math.abs(q.lat) > 4)!, k = solo(b.s - 9, b.lat, 24), i = noInput(); let s = 0, lat = 0, falls = 0, up = false;
    for (let t = 0; t < 4 / sim.STEP && !up; t++) { k.step(i, sim.STEP); if (k.mode === "bail") { falls = 1; ({ s, lat } = k.spots[0]); expect(s).toBeLessThan(b.s - b.ls); } up = k.events.some((e) => e.kind === "respawn"); }
    expect(falls).toBe(1); expect(up).toBe(true); expect(Math.abs(k.spots[0].s - s)).toBeLessThan(1); expect(Math.abs(k.spots[0].lat - lat)).toBeLessThan(3);
    const free = solo(2620, 0, 24); free.bail(); for (let t = 0; t < 1.3 / sim.STEP; t++) free.step(i, sim.STEP); expect(free.spots[0].s).toBeGreaterThan(2620 + 11); expect(Math.abs(free.spots[0].lat)).toBeLessThan(2);
  });
  it("nobody kicks along at speed, and rivals don't jump out of the start", () => { const race = new sim.Race("teo", true, false, buildCourse(), 3), i = noInput(), fast = solo(20, 0, 14, 2); for (let t = 0; t < 3 / sim.STEP; t++) { fast.step(i, sim.STEP); expect(fast.push).toBe(0); } while (race.clock < 3) { race.step(i); for (const s of race.skaters) { expect(s.mode).not.toBe("air"); s.events.length = 0; } } });
  it("rivals are never slowed below a rider's own easy pace, nor pushed past their best", () => { const race = new sim.Race("juno", true, false, buildCourse(), 5), i = noInput(); for (let t = 0; t < 60 / sim.STEP; t++) { race.step(i); for (const s of race.skaters.slice(1)) { expect(s.pace).toBeGreaterThan(0.6); expect(s.pace).toBeLessThanOrEqual(1); s.events.length = 0; } } });
});
