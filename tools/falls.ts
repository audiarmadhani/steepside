// [COURSE=id] node tools/ts.mjs tools/falls.ts [kinds] [n]   Alone on the hill, on the road and on each side way: how long, and where and why people fall.
import { build } from "./course";
import { drive } from "./sim-run";
import * as sim from "../src/sim/race";
const [kinds = "average,good", n = "8"] = process.argv.slice(2), who = ["juno", "teo", "marlow", "ines", "dov"], c = build();
for (const kind of kinds.split(",")) for (let only = 0; only < c.routes.length; only++) { const O = Array.from({ length: +n }, (_, i) => drive(sim, kind as "good", who[i % 5], 500 + i, { rivals: false, only })), f = c.forks[only - 1], part = (o: (typeof O)[0]) => { const at = (s: number) => o.splits[Math.max(0, Math.min(o.splits.length - 1, Math.round(s / 100)))]; return f ? (at(f.to + 40) - at(f.from - 20)).toFixed(0) : o.time.toFixed(0); };
  console.log(kind, c.routes[only].name, "used", O.filter((o) => !only || o.used.includes(only)).length, "time", O.map((o) => o.time.toFixed(0)).join(" "), only ? "part " + O.map(part).join(" ") : ""); console.log("   ", O.flatMap((o) => o.falls).filter((q) => !f || q.route === only || (q.route === 0 && q.s > f.from - 20 && q.s < f.to + 40)).sort((a, b) => a.route - b.route || a.s - b.s).map((q) => `${q.route}:${q.s}/${q.lat} ${q.why}@${q.speed}`).join("  ")); }
