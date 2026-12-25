import { expect, test } from "vitest";
import { Pace, SHARP } from "../src/game/pace";

/** A machine that needs `script` ms and, for every pixel drawn at level 3, `chip` ms, in front of a screen that shows a new picture every `beat` ms. */
function run(p: Pace, seconds: number, chip: (t: number) => number, beat = 1000 / 60, script = 4) {
  const seen: { t: number; level: number }[] = []; let ms = 0, late = 0, n = 0, seed = 5; const luck = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  for (let t = 0; t < seconds; ) { const need = Math.max(script, chip(t) * SHARP[p.level][0] ** 2) * (0.96 + 0.08 * luck()); ms = Math.ceil(need / beat) * beat; t += ms / 1000; n++; if (ms > beat * 1.5) late++; if (p.step(ms)) seen.push({ t, level: p.level }); }
  return { seen, late: late / n, ms };
}
const make = (dots = 2) => new Pace(() => dots);

test("a machine with room to spare goes to the sharpest picture and stays there", () => { const p = make(), r = run(p, 120, () => 6); expect(p.level).toBe(6); expect(r.seen.length).toBe(3); expect(r.late).toBe(0); });
test("never draws more than the screen has", () => { const p = make(1); run(p, 60, () => 2); expect(SHARP[p.level][0]).toBe(1); });
test("a machine that can just hold 60 isn't pushed back and forth", () => { const p = make(), r = run(p, 600, () => 15); expect(p.level).toBe(3); expect(r.seen.length).toBeLessThan(16); expect(run(p, 600, () => 15).seen.length).toBeLessThan(8); });
test("a short burden costs sharpness for a while, not for good", () => { const p = make(), was = run(p, 60, () => 10) && p.level; run(p, 6, () => 40); expect(p.level).toBeLessThan(was); run(p, 90, () => 10); expect(p.level).toBe(was); });
test("ten frozen pictures tell the player once, and it recovers", () => { const p = make(); let told = 0; p.onSlow = () => told++; for (let i = 0; i < 40; i++) p.step(200); expect(p.level).toBe(0); run(p, 120, () => 10); expect(p.level).toBeGreaterThan(2); for (let i = 0; i < 40; i++) p.step(200); expect(told).toBe(1); });
test("a machine that slowly gets hot steps down and keeps the pace", () => { const p = make(), r = run(p, 600, (t) => 11 + 11 * Math.min(1, t / 300)); expect(r.late).toBeLessThan(0.05); expect(p.level).toBe(1); expect(r.seen.length).toBeLessThan(20); });
test("a screen with 30 or 50 pictures a second isn't mistaken for a slow machine", () => { for (const hz of [30, 50]) { const p = make(), r = run(p, 60, () => 8, 1000 / hz); expect(p.level).toBe(3); expect(r.seen.length).toBeLessThan(6); } });
test("a slow script doesn't cost sharpness", () => { const p = make(); run(p, 60, () => 6, 1000 / 60, 25); expect(p.level).toBe(3); });
test("after a while of only 30 a second to save power it goes on as before", () => { const p = make(); run(p, 30, () => 8, 1000 / 30); run(p, 90, () => 8); expect(p.level).toBeGreaterThan(3); });
test("a screen of 120 keeps its 120", () => { const p = make(), r = run(p, 300, () => 7, 1000 / 120); expect(r.late).toBeLessThan(0.05); expect(p.level).toBe(3); });
test("hiccups don't count", () => { const p = make(); for (let i = 0; i < 6000; i++) if (p.step(i % 100 ? 1000 / 60 : 90)) expect(p.level).toBeGreaterThan(3); });
test("a busy machine whose pictures come late and unevenly whatever is drawn, and later still after a change of size, is left alone", () => {
  for (const mix of [[1, 1, 1, 2], [1, 2], [1, 2, 2, 3], [2, 3, 4, 5]]) for (const hit of [0, 110]) { const p = make(); let seed = 11, seen = 0, t = 0, ms = 0; while (t < 300000) { seed = (seed * 16807) % 2147483647; ms = ms < 0 ? hit : (1000 / 60) * mix[seed % mix.length]; t += ms; if (p.step(ms)) { seen++; if (hit) ms = -1; } } expect(seen).toBeLessThan(9); expect(p.level).toBe(3); }
});
