// node tools/ts.mjs tools/sim-field.ts out.jsonl courses levels kinds seedFrom seedTo [simDir]   Races as races: places, gaps on the way down, passes, how the last 400 m go, what each rival does. Every seed is one race, riders take turns. sim-close.ts sums it up.
import { appendFileSync, existsSync, readFileSync } from "node:fs";
import { COURSES } from "../src/courses";
import type { Level, Race } from "../src/sim/race";
import { drive, type Sim } from "./sim-run";
import type { Kind } from "./sim-humans";

export interface Deed { id: string; tricks: number; grinds: number; pops: number; forks: number[]; boost: number; manuals: number; shoves: number; shoved: number; scrapes: number; falls: { r: number; s: number; lat: number; why: string; v: number; t: number }[]; pace: number; low: number; high: number; swing: number; top: number; air: number }
export interface Row { c: string; l: Level; k: Kind; who: string; seed: number; place: number; time: number; falls: number; done: boolean; form: number; stuck: number; snaps: number;
  /** Place and rivals' leads in metres (as in `ids`) at every tenth of the way, and at 400 and 200 m before the end. */
  ranks: number[]; leads: number[][]; r400: number; r200: number; ids: string[];
  /** Passes that changed the player's place, those in the last 400 m, and those among rivals. Closer than 2 m doesn't count yet. */
  passes: number; late: number; among: number; changes: number; lead400: boolean;
  /** Shares of the time from 15 s on: somebody within 25 m, 10 m, three others within 6 m of each other, right in front of the player, right behind, two in one place. */
  near25: number; near10: number; lump: number; front: number; back: number; inside: number;
  /** Seconds to the next one at the end, for a winner the lead. */
  margin: number; deeds: Deed[]; /** Speed against par and share of time by how far ahead they are, in steps of 40 m from -200. */ bands: [number, number, number][] }
const [file, courses, levels, kinds, from, to, dir = ""] = process.argv.slice(2), WHO = ["juno", "teo", "marlow", "ines", "dov"];
const sim = (dir ? await import(/* @vite-ignore */ `/@fs${dir}/race.ts`) : await import("../src/sim/race")) as Sim;
const had = new Set(existsSync(file) ? readFileSync(file, "utf8").split("\n").filter(Boolean).map((l) => { const o = JSON.parse(l); return `${o.c} ${o.l} ${o.k} ${o.seed}`; }) : []);

function race(c: string, l: Level, k: Kind, seed: number): Row {
  const course = COURSES.find((q) => q.id === c)!.make(), F = course.finish, who = WHO[seed % 5], n = 4; let R!: Race;
  const row: Row = { c, l, k, who, seed, place: 0, time: 0, falls: 0, done: false, form: 0, stuck: 0, snaps: 0, ranks: [], leads: [], r400: 0, r200: 0, ids: [], passes: 0, late: 0, among: 0, changes: 0, lead400: false, near25: 0, near10: 0, lump: 0, front: 0, back: 0, inside: 0, margin: 0, deeds: [], bands: Array.from({ length: 11 }, () => [0, 0, 0]) };
  let ahead: boolean[][] = [], first = -1, at400 = -1, T = 0, N = 0; const was: number[][] = [], man: boolean[] = [];
  const o = drive(sim, k, who, seed, { level: l, course, watch: (r, t) => {
    R = r; const S = r.skaters, me = S[0], par = (r as unknown as { par: Float32Array }).par; if (!row.ids.length) { row.ids = r.people.slice(1).map((p) => p.id); row.deeds = row.ids.map((id) => ({ id, tricks: 0, grinds: 0, pops: 0, forks: [], boost: 0, manuals: 0, shoves: 0, shoved: 0, scrapes: 0, falls: [], pace: 0, low: 9, high: 0, swing: 0, top: 0, air: 0 })); ahead = S.map(() => S.map(() => false)); S.forEach(() => was.push([])); }
    N++; const dt = sim.STEP;
    for (let i = 1; i < S.length; i++) { const q = S[i], d = row.deeds[i - 1]; for (const e of q.events) { if (e.kind === "trick" && e.name !== "Near Miss") d.tricks++; else if (e.kind === "grind") d.grinds++; else if (e.kind === "pop") d.pops++; else if (e.kind === "shove" && e.hit) d.shoves++; else if (e.kind === "shoved") d.shoved++; else if (e.kind === "scrape") d.scrapes++; else if (e.kind === "fork" && !d.forks.includes(e.route)) d.forks.push(e.route); }
      if (q.manual && !man[i]) d.manuals++; man[i] = q.manual; if (q.boosting) d.boost += dt; if (q.mode === "air") d.air += dt; if (q.finished || t < 6) continue; d.pace += q.pace * dt; d.low = Math.min(d.low, q.pace); d.high = Math.max(d.high, q.pace); d.top = Math.max(d.top, q.speed);
      const lead = q.progress - me.progress, b = Math.max(0, Math.min(10, Math.floor((lead + 220) / 40))); if (q.mode !== "bail" && par && !q.route) { row.bands[b][0] += dt; row.bands[b][1] += (q.speed / par[Math.max(0, Math.min(par.length - 1, Math.round(q.progress)))]) * dt; row.bands[b][2] += q.pace * dt; }
      if (N % 120 === 0) { was[i].push(q.pace); if (was[i].length > 5) d.swing = Math.max(d.swing, Math.abs(q.pace - was[i][was[i].length - 6])); } }
    if (t < 3 || me.finished) return;
    for (let i = 0; i < S.length; i++) for (let j = i + 1; j < S.length; j++) { const d = S[i].progress - S[j].progress; if (d > 2 && !ahead[i][j]) { ahead[i][j] = true; ahead[j][i] = false; if (t > 6) i ? row.among++ : (row.passes++, me.progress > F - 400 && row.late++); } else if (d < -2 && !ahead[j][i]) { ahead[j][i] = true; ahead[i][j] = false; if (t > 6) i ? row.among++ : (row.passes++, me.progress > F - 400 && row.late++); } }
    if (r.order[0] !== first) { if (first >= 0 && t > 6) row.changes++; first = r.order[0]; }
    const rank = r.order.indexOf(0) + 1; while (row.ranks.length < 9 && me.progress > (F * (row.ranks.length + 1)) / 10) { row.ranks.push(rank); row.leads.push(S.slice(1).map((q) => Math.round(q.progress - me.progress))); } if (!row.r400 && me.progress > F - 400) { row.r400 = rank; at400 = r.order[0]; } if (!row.r200 && me.progress > F - 200) row.r200 = rank;
    if (t < 15 || N % 12) return; T++; const g = S.slice(1).map((q) => Math.abs(q.progress - me.progress)); if (Math.min(...g) < 25) row.near25++; if (Math.min(...g) < 10) row.near10++;
    const O = S.slice(1); let lump = false, inside = false, front = false, back = false; for (const a of S) { if (S.filter((b) => b !== a && Math.hypot(a.x - b.x, a.z - b.z) < 6).length >= 3) lump = true; for (const b of S) if (a !== b && a.mode !== "bail" && b.mode !== "bail" && Math.hypot(a.x - b.x, a.z - b.z) < 0.5 && Math.abs(a.y - b.y) < 1) inside = true; }
    if (me.mode !== "bail") { const fx = Math.sin(me.yaw), fz = -Math.cos(me.yaw); for (const q of O) { const x = q.x - me.x, z = q.z - me.z, a = x * fx + z * fz, b = Math.abs(x * -fz + z * fx); if (Math.abs(q.y - me.y) > 2.5) continue; if (a > 0.3 && a < 3 && b < 0.6) front = true; if (a < -0.3 && a > -4.5 && b < 0.6) back = true; } } if (lump) row.lump++; if (inside) row.inside++; if (front) row.front++; if (back) row.back++;
  } });
  row.place = o.place; row.time = +o.time.toFixed(2); row.falls = o.falls.length; row.done = o.done; row.form = +o.form.toFixed(3); row.stuck = o.stuck; row.snaps = o.snaps.length; row.lead400 = R.order[0] === at400;
  for (const x of ["near25", "near10", "lump", "front", "back", "inside"] as const) row[x] = +(row[x] / Math.max(1, T)).toFixed(4);
  for (const f of o.rivalFalls) row.deeds[f.who - 1].falls.push({ r: f.route, s: f.s, lat: f.lat, why: f.why + (f.shoved ? "+shoved" : ""), v: f.speed, t: f.t });
  R.skaters.slice(1).forEach((q, i) => { const d = row.deeds[i]; d.pace = d.pace / Math.max(1, Math.min(q.time, R.clock) - 6); for (const x of ["pace", "low", "high", "swing", "top", "boost", "air"] as const) d[x] = +d[x].toFixed(3); });
  const me = R.skaters[0], T0 = me.time, end = (i: number) => (R.skaters[i].finished ? R.skaters[i].time : T0 + (F - R.skaters[i].progress) / Math.max(14, R.skaters[i].speed)); const times = R.skaters.slice(1).map((_, i) => end(i + 1)); row.margin = +(o.place === 1 ? Math.min(...times) - T0 : T0 - Math.min(...times)).toFixed(2); row.bands = row.bands.map(([a, b, d]) => [+a.toFixed(1), +(b / Math.max(a, 1e-6)).toFixed(3), +(d / Math.max(a, 1e-6)).toFixed(3)]); return row;
}
for (let seed = +from; seed <= +to; seed++) for (const c of courses.split(",")) for (const l of levels.split(",").map(Number) as Level[]) for (const k of kinds.split(",") as Kind[]) if (!had.has(`${c} ${l} ${k} ${seed}`)) appendFileSync(file, JSON.stringify(race(c, l, k, seed)) + "\n");
