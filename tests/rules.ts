// Rules every course has to keep. Each check collects what breaks it, so a failure says where to look.
import { existsSync } from "node:fs";
import { describe, expect, it } from "vitest";
import type { CourseInfo } from "../src/courses";
import { crossHeight, START, Terrain } from "../src/sim/course";
import { Race, STEP } from "../src/sim/race";
import { noInput, Skater } from "../src/sim/skater";
import { drive } from "../tools/sim-run";

const SKILL = { speed: 1, turn: 1, pop: 1, balance: 1 }, f1 = (n: number) => n.toFixed(1);
const put = (T: Terrain, route: number, s: number, lat: number, speed: number) => { const k = new Skater(T, SKILL, 0, new Set()); k.frozen = false; k.place(s, lat, speed, route); return k; };

/** One small test file per course calls this, so they run side by side. */
export const check = (info: CourseInfo) => describe(info.name, () => {
  const c = info.make(), T = new Terrain(c), { routes, main } = c;
  it("is described properly", () => {
    const bad: string[] = [], [g, s, b] = info.medals; if (!(g < s && s < b)) bad.push("medal times out of order"); if (!info.hidden && !existsSync(`public/courses/${info.id}.webp`)) bad.push("no picture: node tools/covers.mjs " + info.id); if (!info.hidden) for (const [k, n] of [["name", 18], ["line", 80], ["sort", 40]] as const) if (!info[k] || info[k].length > n) bad.push(`${k} is empty or longer than ${n} letters`);
    if (c.finish < 300 || c.finish > main.length - 40) bad.push(`the finish at ${c.finish} needs at least 40 m of road after it to brake on, there are ${main.length - c.finish}`); if (routes.length > 6) bad.push("more than five side ways"); if (c.forks.length !== routes.length - 1) bad.push("one fork for every side way");
    c.forks.forEach((f, i) => { if (f.route !== i + 1) bad.push(`fork ${i} must be route ${i + 1}`); if (!(f.from > START + 60 && f.to > f.from + 60 && f.to < c.finish - 40)) bad.push(`${f.label}: from ${f.from} to ${f.to}`); if (!f.label || !f.call) bad.push(`fork ${i} has no label or call`); }); expect(bad).toEqual([]);
  });
  it("has side ways that leave and join the road without a step", () => {
    const bad: string[] = []; for (const f of c.forks) { const r = routes[f.route]; if (r.length < 80) bad.push(`${f.label} is only ${r.length} m`); for (const s of [0, 3, r.length - 3, r.length]) { const p = r.near(s), m = main.locate(p.x, p.z, s < 9 ? f.from : f.to), q = main.near(m.s), up = p.y - main.height(m.s) - crossHeight(main, m.s, m.lat), end = s > 9, drop = end && !!r.role.lip, side = drop ? 12 : 0; if (Math.abs(m.lat) > q.half + side + p.half) bad.push(`${f.label} at ${s}: ${f1(m.lat)} m beside a road ${f1(q.half)} wide each way`); if (Math.abs(m.s - (end ? f.to - (r.length - s) : f.from + s)) > 8) bad.push(`${f.label} at ${s}: is at ${f1(m.s)} m of the road, its fork says otherwise`); if (up < -0.35 || up > (drop ? 6 : 0.35)) bad.push(`${f.label} at ${s}: ${up.toFixed(2)} m above the road`); } } expect(bad).toEqual([]);
  });
  it("keeps to slopes and bends that can be skated", () => {
    const bad: string[] = []; routes.forEach((r, i) => { r.samples.forEach((p, s) => { const at = `${r.name} at ${s}`, hole = T.gaps(i).some((g) => s > g.from - 3 && s < g.to + 3); if (!hole && (p.slope > (i ? 0.2 : 0.08) || p.slope < (i ? -0.6 : -0.3))) bad.push(`${at}: slope ${p.slope.toFixed(2)}`); if (Math.abs(p.curve) * p.half > 0.6) bad.push(`${at}: bends too tightly for its width`); if (p.half < 1.8) bad.push(`${at}: ${f1(p.half)} m each way is too narrow`); }); }); expect(bad.slice(0, 12)).toEqual([]);
  });
  it("has no roads through one another", () => {
    const bad: string[] = [], S = routes.flatMap((r, i) => r.samples.filter((_, s) => s % 3 === 0).map((p, k) => ({ p, i, s: k * 3 })));
    for (const a of S) for (const b of S) { if (a.i > b.i || (a.i === b.i && b.s < a.s + 40)) continue; const dx = a.p.x - b.p.x, dz = a.p.z - b.p.z, w = a.p.half + b.p.half; if (dx * dx + dz * dz > w * w || Math.abs(a.p.y - b.p.y) > 2.6) continue; if (a.i !== b.i) { const ends = (i: number, s: number) => i > 0 && (s < 45 || s > routes[i].length - 45); if (ends(b.i, b.s) || ends(a.i, a.s)) continue; } bad.push(`${routes[a.i].name} ${a.s} and ${routes[b.i].name} ${b.s}`); } expect(bad.slice(0, 12)).toEqual([]);
  });
  it("puts everything on its route, with room to ride", () => {
    const bad: string[] = [], on = (what: string, route: number, s0: number, s1: number, lat: number, room = 1.3) => { const r = routes[route]; if (!r) { bad.push(`${what}: no route ${route}`); return; } if (s0 < 0 || s1 > r.length) bad.push(`${what} at ${f1(s0)}: outside its route`); for (const s of [s0, (s0 + s1) / 2, s1]) { const p = r.near(s); if (lat < -(p.half + p.walkL) - room || lat > p.half + p.walkR + room) bad.push(`${what} on ${r.name} at ${f1(s)}: ${f1(lat)} m to the side is off the road`); } };
    for (const q of c.rails) { on(q.kind, q.route, q.s0, q.s1, q.lat); if (q.s1 - q.s0 < 6) bad.push(`${q.kind} at ${f1(q.s0)} is too short to grind`); } for (const q of c.ramps) on("ramp", q.route, q.s, q.s + q.len, q.lat, 0); for (const q of c.blocks) on(q.kind, q.route, q.s - q.ls, q.s + q.ls, q.lat);
    for (const q of c.blocks) { if (q.soft) continue; const at = `${q.kind} on ${routes[q.route].name} at ${f1(q.s)}`; for (const r of c.rails) if (r.route === q.route && q.s + q.ls > r.s0 && q.s - q.ls < r.s1 && Math.abs(q.lat - r.lat) < q.lw + 0.1) bad.push(`${at}: stands in a ${r.kind}`); for (const o of c.blocks) if (o !== q && o.route === q.route && o.id > q.id && Math.abs(o.s - q.s) < (o.ls + q.ls) * 0.9 && Math.abs(o.lat - q.lat) < (o.lw + q.lw) * 0.9) bad.push(`${at}: stands in another ${o.kind}`); if (!q.route && q.s < 45) bad.push(`${at}: too near the start`); }
    // Nobody can steer in the air.
    for (const q of c.blocks) { if (q.soft) continue; const at = `${q.kind} on ${routes[q.route].name} at ${f1(q.s)}`; for (const r of c.ramps) if (r.route === q.route && Math.abs(q.lat - r.lat) < q.lw + r.half * 0.5 && q.s + q.ls > r.s - 8 && q.s - q.ls < r.s + r.len + 18) bad.push(`${at}: right before or after the ramp at ${f1(r.s)}`); for (const g of c.gaps) if (g.route === q.route && q.s + q.ls > g.from - 10 && q.s - q.ls < g.to + 14 && Math.abs(q.lat) < q.lw + 1.5) bad.push(`${at}: right before or after the gap at ${f1(g.from)}`); } expect(bad).toEqual([]);
  });
  it("has gaps that can be jumped at the speed people have there", () => {
    const bad: string[] = []; for (const g of c.gaps) { if (!g.route && !g.drop) bad.push(`the gap at ${g.from} on the main road needs a drop`); for (const v of [14, 18, 24]) { const k = put(T, g.route, Math.max(2, g.from - 14), 0, v), i = noInput(); let fell = false; for (let t = 0; t < 3 / STEP; t++) { const s = k.spots[g.route].s; i.jump = k.route === g.route && s < g.from - 1.6; k.step(i, STEP); fell ||= k.mode === "bail"; if (s > g.to + 8) break; } if (fell || k.route !== g.route) bad.push(`${routes[g.route].name} at ${g.from}: at ${v} m/s it ${fell ? "ends in a fall" : "misses the other side"}`); } } expect(bad).toEqual([]);
  });
  it("puts people back on their feet somewhere safe, wherever they fall", () => {
    const bad: string[] = [], i = noInput(); routes.forEach((r, n) => { for (let s = n ? 6 : START; s < (n ? r.length - 6 : c.finish); s += n ? 11 : 27) for (const lat of [-0.6, 0.6]) { if (T.gaps(n).some((g) => s > g.from - 2 && s < g.to + 1)) continue; const p = r.near(s), k = put(T, n, s, lat * p.half, 19); k.bail(); let back = -1, again = false; for (let t = 0; t < 6 / STEP; t++) { k.step(i, STEP); for (const e of k.events) { if (e.kind === "respawn" && back < 0) back = t; else if (e.kind === "bail" && back >= 0) again = true; } k.events.length = 0; if (back >= 0 && t > back + 0.8 / STEP) break; } if (back < 0) bad.push(`${r.name} ${s}: never gets up`); else if (again) bad.push(`${r.name} ${s}: falls again at once`); } }); expect(bad).toEqual([]);
  });
  it("is finished by all rivals and by pretend people, without snags", () => {
    const race = new Race("juno", true, true, info.make(), 4); let falls = 0; for (let t = 0; t < 300 / STEP && race.finishes.length < 5; t++) { race.step(null); for (const s of race.skaters) { for (const e of s.events) if (e.kind === "bail") falls++; s.events.length = 0; } } expect(race.finishes.length).toBe(5); expect(falls).toBeLessThan(8 + c.finish / 200);
    for (const kind of ["average", "good"] as const) for (const seed of [61, 62]) { const o = drive({ Race, STEP }, kind, seed % 2 ? "teo" : "ines", seed, { course: info.make() }), at = `${kind} ${seed}`; expect(o.done, at).toBe(true); expect(o.stuck, at).toBe(0); expect(o.backwards, at).toBe(0); expect(o.sunk, at).toBe(0); expect(o.falls.length, `${at}: ${o.falls.map((f) => `${f.why} ${routes[f.route].name} ${f.s}`).join(", ")}`).toBeLessThan(5 + c.finish / 500); }
  });
});
