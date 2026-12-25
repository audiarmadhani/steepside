// [COURSE=id] node tools/ts.mjs tools/sim-trace.ts kind seed onlyFork from to   Follows the pretend person step by step between two places on the main road.
import { drive, type Sim } from "./sim-run";
import type { Kind } from "./sim-humans";
const [kind, seed, only, from, to] = process.argv.slice(2), sim = (await import("../src/sim/race")) as Sim; let n = 0, last = -1;
drive(sim, kind as Kind, "teo", +seed, { rivals: false, only: +only, watch: (race, t) => { const k = race.skaters[0]; if (k.progress < +from || k.progress > +to) return; if (n++ % 12 && k.route === last) return; last = k.route; const f = (r: number) => `${r}:${k.spots[r].s.toFixed(1)}/${k.spots[r].lat.toFixed(1)} h${(k.y - k.course.routes[r].height(k.spots[r].s)).toFixed(1)}`; console.log(t.toFixed(2), "r" + k.route, k.mode, k.ground.kind, "v" + k.speed.toFixed(1), "prog", k.progress.toFixed(1), k.course.routes.map((_, r) => r).filter((r) => r === 0 || r === k.route || r === +only).map(f).join("  ")); } });
