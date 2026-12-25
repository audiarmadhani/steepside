// One race with a pretend person in front, and everything worth knowing about it afterwards.
import type { Course } from "../src/sim/course";
import type { Level, Race } from "../src/sim/race";
import type { Input, Skater } from "../src/sim/skater";
import { wrap } from "../src/sim/math";
import { build } from "./course";
import { Human, type Kind } from "./sim-humans";

export interface Sim { Race: typeof Race; STEP: number }
export interface Fall { who: number; route: number; s: number; lat: number; why: string; speed: number; t: number; lost: number; shoved: boolean; soon: boolean }
export interface Out {
  course?: string; kind: Kind; who: string; seed: number; time: number; place: number; done: boolean; score: number; best: number; falls: Fall[]; rivalFalls: Fall[]; forks: number[]; used: number[]; grinds: number; rails: number; tries: number; got: number;
  tricks: Record<string, number>; boostSpent: number; near: number; shoves: number; shoved: number; manuals: number[]; tipped: number; snaps: string[]; stuck: number; backwards: number; sunk: number; first: number; last: number; gap: number; order: number[]; close: number; splits: number[]; times: number[]; rivalForks: number[][]; pace: number[]; combo: number; reached: number; quiet: number; rode: [number, number]; clean: number; slides: number[]; form: number;
}

export function drive(sim: Sim, kind: Kind, who: string, seed: number, o: { course?: Course; rivals?: boolean; only?: number; limit?: number; level?: Level; sandbag?: (input: Input, race: Race) => void; watch?: (race: Race, t: number) => void } = {}): Out {
  const race = new sim.Race(who, o.rivals ?? true, false, o.course ?? build(), seed, o.level ?? 1), dt = sim.STEP, me = race.skaters[0], human = new Human(me, race, kind, seed, o.only), R = race.course.routes, SIDE = R.slice(1).map((_, i) => i + 1), MARKS = Array.from({ length: Math.ceil(race.course.finish / 100) }, (_, i) => i * 100), none = () => R.map(() => 0);
  const out: Out = { kind, who, seed, time: 0, place: 0, done: false, score: 0, best: 0, falls: [], rivalFalls: [], forks: [], used: [], grinds: 0, rails: 0, tries: 0, got: 0, tricks: {}, boostSpent: 0, near: 0, shoves: 0, shoved: 0, manuals: [], tipped: 0, snaps: [], stuck: 0, backwards: 0, sunk: 0, first: 0, last: 0, gap: 0, order: [], close: 0, splits: [], times: [], rivalForks: [], pace: [], combo: 0, reached: 0, quiet: 0, rode: [0, 0], clean: 0, slides: [], form: 0 };
  // Who called for the fall says more than where it was.
  const why = race.skaters.map(() => ""), shovedAt = race.skaters.map(() => -9), back = race.skaters.map(() => -9), open: (Fall & { p0: number; k: Skater })[] = [];
  race.skaters.forEach((k, i) => { const w = k as unknown as Record<string, (...a: unknown[]) => unknown>; for (const f of ["fence", "bump", "land", "hit"]) { const old = w[f]; if (!old) continue; w[f] = function (...a: unknown[]) { const was = why[i]; why[i] = f; if (f === "hit") { shovedAt[i] = race.clock; } try { return old.apply(k, a); } finally { why[i] = was; } }; }
    const bail = k.bail; k.bail = (push = 0, ...more: unknown[]) => { const was = k.mode, at = { ...k.spots[k.route] }, route = k.route, speed = k.speed, p0 = k.progress; (bail as (...a: unknown[]) => void).call(k, push, ...more); if (was !== "bail" && k.mode === "bail") { const f: Fall = { who: i, route, s: Math.round(at.s), lat: +at.lat.toFixed(1), why: why[i] || "car", speed: +speed.toFixed(1), t: +race.clock.toFixed(1), lost: 0, shoved: race.clock - shovedAt[i] < 1.2, soon: race.clock - back[i] < 3 }; (i ? out.rivalFalls : out.falls).push(f); open.push(Object.assign(f, { p0, k })); } }; });
  const P = race.skaters.map((k) => ({ x: k.x, y: k.y, z: k.z, yaw: k.yaw, prog: k.progress || 14, best: 0, bestT: 0, wrong: 0, bail: false })), rails = new Set<object>(); let formSum = 0, formN = 0, railAt: { s0: number; s1: number } | null = null, manT = 0, wasMan = false, gapSum = 0, gapN = 0, closeT = 0, quietT = 0, wasBoost = me.boost; const route = none(), theirs = race.skaters.map(none), limit = (o.limit ?? 300) / dt;
  for (let t = 0; t < limit && !me.finished; t++) {
    if (race.clock > 25) { formSum += race.meter?.form ?? 0; formN++; } const input = human.think(dt); o.sandbag?.(input, race); race.step(input); const now = race.clock; o.watch?.(race, now);
    race.skaters.forEach((k, i) => {
      if (!i && me.rail) railAt = me.rail; const q = P[i], d = Math.hypot(k.x - q.x, k.z - q.z), v = Math.max(k.speed, Math.hypot(k.vx, k.vz)); let respawn = false;
      for (const e of k.events) { if (e.kind === "respawn") { respawn = true; back[i] = now; }
        if (i) continue; if (e.kind === "trick") out.tricks[e.name] = (out.tricks[e.name] ?? 0) + 1; else if (e.kind === "grind") { out.grinds++; rails.add(e.rail); } else if (e.kind === "offRail" && railAt && railAt.s1 - railAt.s0 < 60) { out.rode[("fell" in e ? e.fell : Math.abs(me.balance) >= 1) ? 1 : 0]++; } else if (e.kind === "clean") out.clean++; else if (e.kind === "slide" && !e.on) out.slides.push(+e.seconds.toFixed(2)); else if (e.kind === "near") out.near++; else if (e.kind === "shove" && e.hit) out.shoves++; else if (e.kind === "fork" && e.route && !out.forks.includes(e.route)) out.forks.push(e.route); }
      if (!i) for (const e of k.events) if (e.kind === "banked") out.combo = Math.max(out.combo, e.points);
      k.events.length = 0;
      if (now > 0 && !respawn && k.mode !== "bail" && !q.bail) { const turn = Math.abs(wrap(k.yaw - q.yaw)); if (d > v * dt + 0.22) out.snaps.push(`${i} move ${d.toFixed(2)} r${k.route} s${k.spots[k.route].s.toFixed(0)} lat${k.spots[k.route].lat.toFixed(1)} ${k.mode}`); else if (turn > 0.2) out.snaps.push(`${i} turn ${turn.toFixed(2)} r${k.route} s${k.spots[k.route].s.toFixed(0)} lat${k.spots[k.route].lat.toFixed(1)} ${k.mode}`); else if (Math.abs(k.y - q.y) > Math.abs(k.vy) * dt + 0.28 && Math.abs(k.y - q.y) > 0.4) out.snaps.push(`${i} rise ${(k.y - q.y).toFixed(2)} r${k.route} s${k.spots[k.route].s.toFixed(0)} lat${k.spots[k.route].lat.toFixed(1)} ${k.mode}`); if (now > 0.5 && Math.abs(k.progress - q.prog) > 4) out.snaps.push(`${i} progress ${(k.progress - q.prog).toFixed(1)} r${k.route} s${k.spots[k.route].s.toFixed(0)}`); }
      if (now > 0 && !k.finished) { if (k.progress > q.best + 2) { q.best = k.progress; q.bestT = now; } else if (now - q.bestT > 5) { out.stuck++; q.bestT = now; } if (k.mode === "ground" && Math.abs(wrap(k.yaw - race.course.routes[k.route].near(k.spots[k.route].s).heading)) > 1.6) { q.wrong += dt; if (q.wrong > 1 && q.wrong - dt <= 1) out.backwards++; } else q.wrong = 0;
        if (k.y < race.course.routes[k.route].height(k.spots[k.route].s) - 1.5 && !race.terrain.pit(k.route, k.spots[k.route].s)) out.sunk++; }
      if (i) theirs[i][k.route] += dt;
      Object.assign(q, { x: k.x, y: k.y, z: k.z, yaw: k.yaw, prog: k.progress, bail: k.mode === "bail" });
    });
    for (let n = open.length - 1; n >= 0; n--) { const f = open[n], gone = now - f.t; if ((f.k.mode !== "bail" && gone > 0.5 && f.k.speed > f.speed * 0.9) || gone > 9 || f.k.finished) { f.lost = +(gone - (f.k.progress - f.p0) / Math.max(12, f.speed)).toFixed(2); open.splice(n, 1); } }
    if (now > 0) { while (out.splits.length < MARKS.length && me.progress >= MARKS[out.splits.length]) out.splits.push(+now.toFixed(2)); if (me.boosting) out.boostSpent += Math.max(0, wasBoost - me.boost); wasBoost = me.boost; if (me.route) route[me.route] += dt;
      if (me.manual) { manT += dt; if (Math.abs(me.balance) >= 0.999) out.tipped++; } else if (wasMan) { if (manT > 0.3) out.manuals.push(+manT.toFixed(2)); manT = 0; } wasMan = me.manual;
      if (now > 8 && race.skaters.length > 1) { const g = race.skaters.slice(1).map((k) => Math.abs(k.progress - me.progress)); gapSum += Math.min(...g); gapN++; if (Math.min(...g) < 25) closeT++; else quietT++; }
    }
  }
  for (const f of open) { delete (f as Partial<typeof f>).k; } for (const f of [...out.falls, ...out.rivalFalls]) { delete (f as unknown as { k?: unknown }).k; delete (f as unknown as { p0?: unknown }).p0; }
  out.done = me.finished; out.time = me.time; out.reached = me.progress; out.place = race.order.indexOf(0) + 1; out.score = me.score; out.best = me.best; out.used = SIDE.filter((w) => route[w] > (R[w].length / 24) * 0.5); out.rails = rails.size; out.tries = human.tries.length; out.got = human.tries.filter((q) => q.got).length; out.order = race.skaters.map((k) => Math.round(k.progress - me.progress)); out.gap = gapN ? gapSum / gapN : 0; out.close = gapN ? closeT / gapN : 0; out.first = Math.max(0, ...out.order.slice(1)); out.last = Math.min(0, ...out.order.slice(1)); void quietT; out.rivalForks = theirs.slice(1).map((u) => SIDE.filter((w) => u[w] > (R[w].length / 24) * 0.5)); out.form = formSum / Math.max(1, formN); out.pace = race.skaters.map((k) => k.progress / Math.max(1, k.time));
  return out;
}
