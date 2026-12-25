// node tools/ts.mjs tools/golden.ts [out.json]   Fingerprints of the harbour course and of three whole races on it.
import { createHash } from "node:crypto";
import { writeFileSync } from "node:fs";
import { Race } from "../src/sim/race";
const { buildCourse: build } = await import("../src/courses/harbour/course");
const h = (v: unknown) => createHash("sha256").update(JSON.stringify(v)).digest("hex").slice(0, 16), c = build(), pick = (o: any, ks: string) => ks.split(" ").map((k) => o[k]);
const out: Record<string, unknown> = { samples: c.routes.map((r: any) => h(r.samples.map((p: any) => pick(p, "x y z fx fz rx rz heading slope curve half walkL walkR")))), zones: h(c.routes.map((r: any) => r.samples.map((p: any) => p.zone))), rails: h(c.rails.map((o: any) => pick(o, "route s0 s1 lat h kind"))), ramps: h(c.ramps.map((o: any) => pick(o, "route s lat half len h kind"))), blocks: h(c.blocks.map((o: any) => pick(o, "route s lat ls lw h kind turn soft id"))), gaps: h(c.gaps.map((o: any) => pick(o, "from to"))), forks: h(c.forks.map((o: any) => pick(o, "route from to label"))), crosses: h(c.crosses.map((o: any) => pick(o, "s len"))), finish: c.finish };
for (const seed of [1, 2, 3]) {
  const race = new Race("juno", true, true, build(), seed), trace: number[] = []; const ev: unknown[] = [];
  for (let t = 0; t < 260 * 120 && race.finishes.length < 5; t++) { race.step(null); race.skaters.forEach((s, i) => { for (const e of s.events) ev.push([t, i, e.kind, (e as any).name, (e as any).points, (e as any).route]); s.events.length = 0; if (t % 30 === 0) trace.push(s.x, s.y, s.z, s.yaw, s.speed, s.boost, s.score); }); if (t % 30 === 0) for (const k of race.traffic.cars) trace.push(k.x, k.y, k.z); }
  out[`race${seed}`] = { trace: h(trace), events: h(ev), n: trace.length, times: race.finishes.map((f) => [race.people[f.who].id, f.time]) };
}
console.log(JSON.stringify(out, null, 1)); if (process.argv[2]) writeFileSync(process.argv[2], JSON.stringify(out));
