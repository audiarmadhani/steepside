// [COURSE=id] [LEVEL=0|1|2] node tools/ts.mjs tools/sim-sweep.ts out.jsonl kinds seedFrom seedTo [simDir] [norivals]
import { appendFileSync, writeFileSync } from "node:fs";
import { drive, type Sim } from "./sim-run";
import type { Kind } from "./sim-humans";
const [file, kinds, from, to, dir = "", solo = ""] = process.argv.slice(2);
const sim = (dir ? await import(/* @vite-ignore */ `/@fs${dir}/race.ts`) : await import("../src/sim/race")) as Sim; writeFileSync(file, "");
for (const kind of kinds.split(",") as Kind[]) for (const who of ["juno", "teo", "marlow", "ines", "dov"]) for (let seed = +from; seed <= +to; seed++) appendFileSync(file, JSON.stringify(drive(sim, kind, who, seed, { rivals: !solo, level: +(process.env.LEVEL ?? 1) as 0 | 1 | 2 })) + "\n");
