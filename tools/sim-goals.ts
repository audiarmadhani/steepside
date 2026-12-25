// node tools/ts.mjs tools/sim-goals.ts [runs=16] [players=1] [simDir]   What pretend people of four kinds earn in their first runs, two on each course in turn. The limits stand in src/game/goals.ts.
import { listed } from "../src/courses";
import { goals, idOf } from "../src/game/goals";
import { Save } from "../src/game/save";
import type { Skater } from "../src/sim/skater";
import { drive, type Sim } from "./sim-run";

const [runs = "16", players = "1", dir = ""] = process.argv.slice(2), sim = (dir ? await import(/* @vite-ignore */ `/@fs${dir}/race.ts`) : await import("../src/sim/race")) as Sim, WHO = ["juno", "teo", "marlow", "ines", "dov"], MEDALS = ["", "Bronze", "Silver", "Gold"];
for (const kind of ["beginner", "average", "good", "showoff"] as const) for (let p = 0; p < +players; p++) {
  const s = new Save(); let line = "", empty = 0; for (let i = 0; i < +runs; i++) { const c = listed[(i >> 1) % listed.length], course = c.make(), o = drive(sim, kind, WHO[(p + i) % 5], 4000 + p * 100 + i, { course }), r = s.finish(c, { place: o.place, racing: true, time: o.time, falls: o.falls.length, grinds: o.rails, ways: o.forks, bestCombo: o.combo, skater: { score: o.score, course } as unknown as Skater }), won = [r.medal ? MEDALS[r.medal] : "", ...r.items.map((q) => q.name)].filter(Boolean); if (!won.length) empty++; line += `\n  ${String(i + 1).padStart(2)}  ${c.id.padEnd(7)} ${o.time.toFixed(0)} s, place ${o.place}, ${o.score} points, combo ${o.combo}, ${o.rails} rails, ${o.falls.length} falls  ->  ${won.join(", ") || "-"}`; }
  console.log(`${kind} ${p + 1}, ${empty} of ${runs} runs without anything new${line}\n  left: ${goals().filter((i) => !s.data.got.includes(idOf(i))).map((i) => i.name).join(", ")}`);
}
