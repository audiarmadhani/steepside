import { beforeAll, describe, expect, it } from "vitest";
import { listed } from "../src/courses";
import { Controls } from "../src/game/controls";
import { APART, Hints, late, MOST } from "../src/game/hints";
import { apart } from "../src/game/hud";
import { Terrain } from "../src/sim/course";
import { Race } from "../src/sim/race";
import { reach } from "../tools/reach";

const pads = [{ connected: false, id: "pad", mapping: "standard", axes: [0, 0, 0, 0], buttons: Array.from({ length: 17 }, () => ({ pressed: false, value: 0 })) }], box = { className: "", innerHTML: "" };
beforeAll(() => { const g = globalThis as unknown as Record<string, unknown>; g.document = { querySelector: () => box }; g.addEventListener = () => {}; Object.defineProperty(globalThis, "navigator", { value: { getGamepads: () => pads }, configurable: true }); });

describe("the sign for a side way", () => {
  for (const c of listed) it(`is gone on ${c.name} once it is too late to turn`, () => {
    const course = c.make(), T = new Terrain(course), out: string[] = [];
    course.forks.forEach((f, i) => { for (const speed of [15, 26]) for (const lat of [-3, 0, 3]) { let last = -99; for (let d = -30; d < 40; d++) if (!late({ course, terrain: T }, i, { spots: [{ s: f.from + d, lat }], speed })) last = d; expect(last, `${f.label}: gone long before it`).toBeGreaterThan(-12); if (!reach(T, course, i, f.from + last, lat, speed)) out.push(`${f.label} at ${speed} m/s from ${lat}: still shown at ${last} m`); } });
    expect(out).toEqual([]);
  }, 60000);
});

it("measures a rival who is home by their time", () => {
  const race = new Race("juno", true, true, listed[0].make(), 1), [me, o] = race.skaters; while (race.clock < 5) race.step(null); const F = race.course.finish;
  me.progress = F - 60; me.speed = 20; me.time = 100; o.progress = F + 30; o.finished = true; race.finishes.push({ who: 1, time: 98.5 }); expect(apart(race, 1)).toBeCloseTo(4.5, 3);
});

it("gives a new player few hints, well apart, and none in the air or in a combo", () => {
  const race = new Race("juno", true, true, listed[0].make(), 3), seen: string[] = [], key = (...n: string[]) => n.join(" "), h = new Hints({ pad: false, key, input: { x: 0 }, back: false } as never, { data: { seen }, learnt: (id: string) => void seen.push(id) } as never), at: [number, number][] = []; let up = false, bad = 0; h.start(); const me = race.skaters[0];
  while (!me.finished && race.clock < 200) { race.step(null); race.step(null); for (const e of me.events) h.event(e); for (const s of race.skaters) s.events.length = 0; h.update(1 / 60, race, 0, true); const on = box.className === "on"; if (on && !up) at.push([race.clock, 0]); if (!on && up) at[at.length - 1][1] = race.clock; if (on && (me.mode !== "ground" || me.combo.count)) bad++; up = on; }
  expect(at.length).toBeGreaterThan(2); expect(at.length).toBeLessThanOrEqual(MOST); expect(bad).toBe(0); for (let i = 1; i < at.length; i++) expect(at[i][0] - at[i - 1][1]).toBeGreaterThan(APART - 0.05);
}, 60000);

it("boosts with the right shoulder button and shoves to the side somebody is on with the left", () => {
  const k = new Controls(), p = pads[0], hold = (n: number, on: boolean) => { p.buttons[n] = { pressed: on, value: +on }; return { ...k.read(1 / 60) }; }; let side = -1; k.side = () => side; p.connected = true;
  expect(hold(5, true)).toMatchObject({ boost: true, shoveL: false, shoveR: false }); expect(hold(5, false).boost).toBe(false); expect(hold(10, true).boost).toBe(true); hold(10, false);
  expect(hold(4, true)).toMatchObject({ shoveL: true, shoveR: false, boost: false }); side = 1; expect(k.read(1 / 60)).toMatchObject({ shoveL: true, shoveR: false }); hold(4, false); expect(hold(4, true)).toMatchObject({ shoveL: false, shoveR: true }); expect(k.name("boost")).toBe("RB");
});
