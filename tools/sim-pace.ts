// [COURSE=id] [LEVEL=1] node tools/ts.mjs tools/sim-pace.ts kind seed [every=5]   One race as a table: how the player is taken to ride, and for each rival the lead in metres, pace and speed.
import * as sim from "../src/sim/race";
import { build } from "./course";
import type { Kind } from "./sim-humans";
import { drive, type Sim } from "./sim-run";
const [kind, seed, every = "5"] = process.argv.slice(2); let next = 0;
const o = drive(sim as unknown as Sim, kind as Kind, ["juno", "teo", "marlow", "ines", "dov"][+seed % 5], +seed, { course: build(), level: +(process.env.LEVEL ?? 1) as sim.Level, watch: (r, t) => { if (t < next) return; if (!next) console.log("time   at form place speed |", r.people.slice(1).map((p) => p.id.padEnd(20)).join("")); next += +every; const me = r.skaters[0]; console.log(t.toFixed(0).padStart(4), me.progress.toFixed(0).padStart(5), r.meter.form.toFixed(2), r.order.indexOf(0) + 1, me.speed.toFixed(0).padStart(4), me.mode.padEnd(6), "|", r.skaters.slice(1).map((k) => `${(k.progress - me.progress).toFixed(0).padStart(5)} ${k.pace.toFixed(2)} ${k.speed.toFixed(0)}${k.mode === "bail" ? "!" : k.boosting ? "+" : k.mode === "air" ? "^" : k.mode === "grind" ? "_" : " "}${k.route || " "}`.padEnd(20)).join("")); } });
console.log("place", o.place, "time", o.time.toFixed(1), "falls", o.falls.length);
