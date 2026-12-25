// What somebody clearly meant happens, and no loop on the bare road beats riding the course.
import { describe, expect, it } from "vitest";
import { buildCourse } from "../src/courses/harbour/course";
import { Terrain } from "../src/sim/course";
import { clamp, wrap } from "../src/sim/math";
import { STEP } from "../src/sim/race";
import { type Event, type Input, noInput, Skater } from "../src/sim/skater";

const C = buildCourse(); C.blocks.length = 0; const T = new Terrain(C), SKILL = { speed: 1, turn: 1, pop: 1, balance: 1 };
type Seen = Event & { t: number };
const put = (s: number, lat: number, v: number) => { const k = new Skater(T, SKILL, 0, new Set()); k.frozen = false; k.place(s, lat, v); k.time = 5; return k; };
const steer = (k: Skater, goal: number) => { const R = C.routes[k.route], q = k.spots[k.route], p = R.near(q.s + k.speed * 0.3); return clamp(wrap(p.heading + clamp((goal - q.lat) * 0.11, -0.4, 0.4) - k.yaw) * 4, -1, 1); };
const ride = (k: Skater, seconds: number, act: (i: Input, t: number) => void) => { const i = noInput(), log: Seen[] = []; for (let n = 0; n < seconds / STEP; n++) { Object.assign(i, noInput()); if (k.mode === "ground") i.x = steer(k, -1); act(i, n * STEP); k.step(i, STEP); for (const e of k.events) log.push({ ...e, t: n * STEP }); k.events.length = 0; } return log; };
const names = (l: Seen[]) => l.map((e) => (e.kind === "trick" ? e.name : e.kind)), LET = 0.4, WAYS = [[0, 0], [-1, 0], [1, 0], [0, 1], [0, -1]] as const;
const jump = (more: (i: Input, t: number) => void = () => {}, v = 22, sec = 2.4) => ride(put(1010, -1, v), sec, (i, t) => { if (t < LET) i.jump = true; if (t > 0.25 && t < 0.8) i.x = 0; more(i, t); }), down = jump().find((e) => e.kind === "land")!.t;

describe("what was meant happens", () => {
  it("a flip held through the crouch, also when both are let go at once", () => { for (const from of [0, 0.15]) for (const to of [LET, LET + 0.1]) expect(names(jump((i, t) => { i.flip = t >= from && t < to; })), `${from} to ${to}`).toContain("Kickflip"); });
  it("a flip in the middle of a grab, and the grab counts too", () => { const l = names(jump((i, t) => { i.grab = t > LET + 0.05 && t < LET + 0.45; i.flip = t > LET + 0.4 && t < LET + 0.46; })); expect(l).toContain("Indy"); expect(l).toContain("Kickflip"); });
  it("a flip pressed at the touchdown belongs to the next jump, one started too late is still a fall", () => {
    for (const pre of [0.13, 0.06, 0.02]) { const l = names(jump((i, t) => { i.flip = t >= down - pre && t < down - pre + 0.06; i.jump ||= t >= down - 0.05 && t < down + 0.03; })); expect(l, `${pre}`).not.toContain("bail"); expect(l, `${pre}`).toContain("Kickflip"); }
    expect(names(jump((i, t) => { i.flip = t >= down - 0.17 && t < down - 0.1; }))).toContain("bail"); });
  it("a jump pressed just after a ramp's lip", () => { const r = C.ramps.find((q) => !q.route && q.s > 200)!; for (const late of [0.01, 0.07]) { const k = put(r.s - 12, r.lat, 24); let off = -1; const l = ride(k, 1.4, (i, t) => { if (off < 0 && k.mode === "air") off = t; i.x = k.mode === "ground" ? steer(k, r.lat) : 0; i.jump = off >= 0 && t >= off + late && t < off + late + 0.08; }); expect(l.find((e) => e.kind === "pop"), `${late}`).toMatchObject({ clean: true }); } });
  it("a rail is hit by whoever holds grind, however early the jump, and by a tap on the way down", () => {
    const q = C.rails.find((e) => !e.route && e.s0 > 600 && e.s1 - e.s0 < 40 && e.s1 - e.s0 > 9 && Math.abs(e.lat) < 6)!, lat = q.lat - Math.sign(q.lat) * 0.5, go = (v: number, at: number, tap = -9) => { const k = put(q.s0 - v * 0.9 - 2, lat, v); return ride(k, 2, (i) => { const o = (k.spots[0].s - q.s0) / v; if (k.mode === "ground") i.x = steer(k, lat); i.jump = o > at - 0.2 && o < at; i.grind = tap > -9 ? o > tap && o < tap + 0.08 : o > at; }).some((e) => e.kind === "grind" && e.rail === q); };
    for (const v of [17, 28, 33]) for (let at = -0.45; at < 0; at += 0.05) expect(go(v, at), `${v} m/s, ${at.toFixed(2)}`).toBe(true); expect(go(28, -0.3, 0.05)).toBe(true); });
  it("a manual begun while the combo waits saves it", () => { const l = jump((i, t) => { i.flip = t > LET + 0.05 && t < LET + 0.1; if (t > down + 0.6 && t < down + 1) { i.grab = true; i.x = 0; } }, 22, down + 1), m = names(l).indexOf("Manual"), b = names(l).indexOf("banked"); expect(m).toBeGreaterThan(0); expect(b < 0 || b > m).toBe(true); });
  it("tumbling across the line, the time stops when the body crosses", () => { const k = put(C.finish - 6, 0, 24); k.time = 100; k.bail(); const i = noInput(); let last = 0; for (let n = 0; n < 3 / STEP && !k.finished; n++) { k.step(i, STEP); expect(k.time).toBeGreaterThanOrEqual(last); last = k.time; } expect(k.finished).toBe(true); expect(k.time).toBeLessThan(100.8); });
});

describe("no loop beats the course", () => {
  /** Full jumps with a flip and a grab in each, or tap after tap with one of them, along the road from the start to 1500 m. */
  const loop = (tap: boolean, most = 99) => { const k = put(60, 0, 20); let n = 0, air = 9, idle = 0, was = "ground", start = 0, long = 0, open = -1; const i = noInput();
    for (let t = 0; k.progress < 1500 && t < 200; t += STEP) { Object.assign(i, noInput()); const left = (k.vy + Math.sqrt(Math.max(0, k.vy ** 2 + 31 * Math.max(0, k.y - k.ground.y)))) / 15.5;
      if (k.mode === "air") { if (was !== "air" || k.air < air) { n++; start = t; } const a = t - start, m = WAYS[n % 5], q = WAYS[(n + 2) % 5]; if (tap) { if (n % 2 && a > 0.06 && a < 0.12) { i.flip = true; [i.x, i.y] = m; } else if (!(n % 2) && a > 0.12 && a < 0.55) { i.grab = true; [i.x, i.y] = q; } i.jump = left < 0.1 && left > 0.02 && a > 0.3; } else { if (a > 0.06 && a < 0.12) { i.flip = true; [i.x, i.y] = m; } if (a > 0.65 && left > 0.1) { i.grab = true; [i.x, i.y] = q; } } }
      else if (k.mode === "ground") { idle = was === "ground" ? idle + STEP : 0; i.x = steer(k, 0); if (k.speed > most) i.y = -1; i.jump = idle < (tap ? 0.08 : 0.35); if (idle > 0.8) idle = 0; } was = k.mode; air = k.air;
      k.step(i, STEP); for (const e of k.events) { if (e.kind === "trick" && open < 0) open = t; if (e.kind === "banked" || e.kind === "lost") { long = Math.max(long, t - open); open = -1; } } k.events.length = 0; }
    return { score: k.score, long, best: k.best }; };
  it("jump after jump on the bare road ends its combo and wears off", () => { for (const tap of [false, true]) { const r = loop(tap); expect(r.long, `${tap}`).toBeLessThan(9); expect(r.best).toBeLessThan(4500); expect(r.score).toBeLessThan(10000); } });
  it("going slowly to fit more in gains nothing", () => { expect(loop(false, 14).score).toBeLessThan(loop(false).score * 1.05); });
  it("the first jumps still pay in full", () => { const p = (l: Seen[]) => (l.find((e) => e.kind === "trick") as { points: number }).points; expect(p(jump((i, t) => { i.flip = t > LET + 0.05 && t < LET + 0.1; }, 24))).toBeGreaterThan(95); });
  it("a slide round a sharp bend is no slower than steering, and fills the bar", () => {
    let from = 1090; while (Math.abs(C.main.near(from).curve) < 0.02) from++; let to = from; while (Math.abs(C.main.near(to).curve) > 0.012) to++;
    const go = (slide: boolean) => { const k = put(from - 5, 0, 26); k.boost = 0.1; let t = 0, got = 0; const i = noInput(); while (k.progress < to + 130 && t < 20) { Object.assign(i, noInput()); const at = k.spots[0], p = C.main.near(at.s), side = Math.sign(p.curve); i.x = steer(k, 0); if (slide && Math.abs(p.curve) > 0.012 && at.s < to && wrap(k.yaw - p.heading) * side < 0.12 && at.lat * side < 2.2) { i.y = -1; i.x = side * 0.3; } else { i.y = Math.abs(i.x) < 0.4 ? 1 : 0; i.boost = at.s > to; } k.step(i, STEP); if (at.s < to) got = k.boost; t += STEP; } return { t, got }; };
    const a = go(false), b = go(true); expect(b.got).toBeGreaterThan(a.got + 0.3); expect(b.t).toBeLessThan(a.t + 0.1); });
});
