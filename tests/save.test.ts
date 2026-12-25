import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { listed } from "../src/courses";
import { BOARDS, goals, howOf, idOf, KITS, LIMITS, medals, nearest, newly, real } from "../src/game/goals";
import { merge, parse, type Run, Save } from "../src/game/save";

const box = new Map<string, string>(); let full = false;
const store = { getItem: (k: string) => box.get(k) ?? null, setItem: (k: string, v: string) => { if (full) throw new Error("full"); box.set(k, v); }, removeItem: (k: string) => void box.delete(k) };
const home = listed[0], put = (o: unknown) => box.set("steepside", JSON.stringify(o)), run = (o: Partial<Run> = {}, score = 0): Run => ({ place: 5, racing: true, time: 170, falls: 4, grinds: 0, ways: [], bestCombo: 0, skater: { score, course: { forks: [1, 2, 3] } } as unknown as Run["skater"], ...o });
/** A second course, for as long as `f` runs. */
const also = <T>(id: string, f: () => T) => { listed.push({ ...home, id, name: `The ${id}`, medals: [100, 110, 130] }); try { return f(); } finally { listed.pop(); } };
beforeEach(() => { box.clear(); full = false; (globalThis as Record<string, unknown>).localStorage = store; }); afterEach(() => { delete (globalThis as Record<string, unknown>).localStorage; });

describe("saved games", () => {
  it("brings a save from the first version along, and its ghost", () => {
    const old = { v: 1, course: home.version, best: 131.4, score: 4120, wins: 2, runs: 9, ways: [1], who: "teo", board: "signal", kit: "own", got: ["board:signal"], settings: { sound: 0.5, music: 0, sharp: "low", blur: true, shake: false } }; put(old); box.set("steepside-ghost", "x");
    const s = new Save(), t = s.at(home); expect([t.best, t.wins, t.runs, t.place, t.ways]).toEqual([131.4, 2, 9, 1, [1]]); expect([s.data.who, s.data.board, s.data.runs]).toEqual(["teo", "signal", 9]); expect(s.data.settings).toEqual({ sound: 0.5, music: 0, sharp: "low", blur: null, shake: false }); expect(box.get("steepside-ghost-harbour")).toBe("x"); expect(JSON.parse(box.get("steepside-old")!)).toEqual(old);
  });
  it("survives nonsense, and puts what it can't read aside", () => {
    for (const raw of ["{", "null", "7", "[]", '{"v":9,"who":"x"}']) { box.clear(); box.set("steepside", raw); const s = new Save(); expect(s.data.who).toBe("juno"); expect(box.get("steepside-old")).toBe(raw); }
    const d = parse(JSON.stringify({ v: 2, who: "nobody", board: 4, rivals: 7, runs: -3, got: "x", settings: { sound: 9, music: "a", sharp: "z", blur: 1 }, courses: { harbour: { version: home.version, best: "1", place: -1, ways: [1, 1, "2"], runs: null } } }))!;
    expect([d.who, d.board, d.rivals, d.runs, d.got]).toEqual(["juno", "own", 1, 0, []]); expect(d.settings).toEqual({ sound: 0.8, music: 0.55, sharp: "auto", blur: null, shake: null }); expect(d.courses.harbour).toMatchObject({ best: null, place: null, ways: [1], runs: 0 });
  });
  it("loses nothing when two windows are open", () => {
    const a = new Save(), b = new Save(); a.finish(home, run({ time: 140, place: 1 }, 900)); b.finish(home, run({ time: 150, place: 3, ways: [2] }, 2500)); b.data.settings.music = 0; b.write(); a.data.settings.sound = 0.2; a.write();
    const t = new Save(); expect(t.at(home)).toMatchObject({ best: 140, wins: 1, runs: 2, score: 2500, place: 1, ways: [2] }); expect(t.data.settings).toMatchObject({ sound: 0.2, music: 0 }); expect(t.data.got).toEqual(expect.arrayContaining(["board:slate", "board:fern", "board:signal"])); expect(t.data.runs).toBe(2);
  });
  it("writing twice adds nothing", () => { const a = new Save(); a.finish(home, run()); const d = structuredClone(a.data); expect(merge(a.data, d, d)).toEqual(d); a.write(); a.write(); expect(new Save().data.runs).toBe(1); });
  it("goes on without room, and says so", () => { full = true; const s = new Save(); expect(s.kept).toBe(false); expect(s.finish(home, run()).items.map(idOf)).toContain("board:slate"); expect(s.keepGhost(home, { who: "juno", time: 1, hz: 20, frames: new Float32Array(3), along: new Float32Array(1) })).toBe(false); full = false; s.write(); expect(s.kept).toBe(true); });
  it("forgets the time on a changed layout, not the rest", () => { put({ v: 2, courses: { harbour: { version: home.version - 1, best: 90, ways: [1], wins: 3, runs: 4, score: 10 } } }); expect(new Save().at(home)).toMatchObject({ best: null, ways: [], wins: 3, runs: 4, score: 10 }); });
});

describe("medals", () => {
  const save = (more: object) => put({ v: 2, courses: { harbour: { version: home.version, runs: 3, ...more } } });
  it("follow from the time in older saves", () => { save({ best: home.medals[1] - 0.1 }); const s = new Save(); expect(s.medal(home)).toBe(2); expect(medals(s.data)).toBe(2); });
  it("stay when the layout or the limit changes, and nobody earns one twice", () => { save({ version: home.version - 1, best: 1, medal: 3 }); const s = new Save(); expect(s.at(home)).toMatchObject({ best: null, medal: 3 }); expect(s.finish(home, run({ time: home.medals[0] - 1 })).medal).toBe(0); save({ best: home.medals[2] + 9, medal: 1 }); expect(new Save().medal(home)).toBe(1); expect(new Save().finish(home, run({ time: home.medals[1] })).medal).toBe(2); });
  it("the better one counts when two windows are open", () => { const a = new Save(), b = new Save(); a.finish(home, run({ time: home.medals[0] })); b.finish(home, run({ time: home.medals[2] })); expect(new Save().medal(home)).toBe(3); });
  it("a tie is no new best, and keeps the ghost", () => { const s = new Save(); s.finish(home, run({ time: 120 })); const r = s.finish(home, run({ time: 120 })); expect(r.best).toBe(false); expect(s.at(home).beaten).toBe(0); });
});

describe("goals", () => {
  it("only names courses there are", () => { const ids = () => goals().map(idOf), has = (id: string) => listed.some((c) => c.id === id); for (const i of [...BOARDS, ...KITS]) if (i.course && !has(i.course)) expect(ids()).not.toContain(idOf(i)); for (const id of ["neon", "alps", "isle"]) if (!has(id)) also(id, () => { expect(goals().some((i) => i.course === id && howOf(i).includes(`The ${id}`))).toBe(true); }); expect(real(KITS)[0].id).toBe("own"); });
  it("gives a beginner something in each of the first runs", () => { const s = new Save(); const got = [run(), run({ time: 160 }), run({ time: 158, place: 3 })].map((r) => s.finish(home, r).items.length); expect(Math.min(...got)).toBeGreaterThan(0); });
  it("every one can be reached, and none is there from the start", () => {
    const s = new Save(); expect(newly(s.data)).toEqual([]); s.data.rivals = 2; const best = (): Run => run({ place: 1, time: 60, falls: 0, grinds: LIMITS.manyRails, ways: [1, 2, 3], bestCombo: 1e5 }, 1e6); for (let i = 0; i < LIMITS.manyRuns; i++) for (const c of listed) s.finish(c, { ...best(), time: 60 - i }); expect(goals().map(idOf).filter((i) => !s.data.got.includes(i))).toEqual([]); expect(nearest(s.data, home)).toBeNull();
  });
  it("points at what is closest to done", () => { const s = new Save(); s.finish(home, run({ time: home.medals[2] + 0.4, falls: 6 })); expect(nearest(s.data, home)?.name).toBe("Bronze"); expect(nearest(s.data, home)!.part).toBeLessThan(1); });
  it("hands out each thing and each medal once", () => { const s = new Save(), a = s.finish(home, run({ time: home.medals[2] - 1 })), b = s.finish(home, run({ time: home.medals[2] - 0.5 })); expect(a.medal).toBe(1); expect(b.medal).toBe(0); expect(b.items.map(idOf)).not.toContain("board:slate"); });
});
