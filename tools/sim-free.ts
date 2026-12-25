// node tools/ts.mjs tools/sim-free.ts courses paces seeds   How long rivals take at a fixed pace, with nobody to go by: mean and spread of the five, and the speed against par. For setting LEVELS and `field`.
import { COURSES } from "../src/courses";
import { Race, STEP } from "../src/sim/race";
const [courses, paces, seeds = "3"] = process.argv.slice(2);
for (const c of courses.split(",")) for (const p of paces.split(",").map(Number)) { const t: number[] = [], form: number[] = [], falls: number[] = []; for (let seed = 1; seed <= +seeds; seed++) {
  const course = COURSES.find((q) => q.id === c)!.make(), r = new Race("juno", true, true, course, 700 + seed), open = r as unknown as { wanted: () => number; par: Float32Array }; open.wanted = () => p; r.skaters[0].finished = false; for (const k of r.skaters) k.pace = p; let n = 0, f = 0, down = 0;
  for (let i = 0; i < 260 / STEP && r.finishes.length < 5; i++) { r.step(null); for (const k of r.skaters) k.pace = p; for (const k of r.skaters) { for (const e of k.events) if (e.kind === "bail") down++; k.events.length = 0; if (r.clock > 25 && !k.finished && k.mode !== "bail" && !k.route) { n++; f += k.speed / open.par[Math.min(open.par.length - 1, Math.round(k.progress))]; } } }
  t.push(...r.finishes.map((q) => q.time)); form.push(f / n); falls.push(down / 5); }
  const m = t.reduce((a, b) => a + b, 0) / t.length; console.log(c.padEnd(7), "pace", p.toFixed(2), "time", m.toFixed(1), "spread", Math.sqrt(t.reduce((a, b) => a + (b - m) ** 2, 0) / t.length).toFixed(1), "against par", (form.reduce((a, b) => a + b, 0) / form.length).toFixed(3), "falls each", (falls.reduce((a, b) => a + b, 0) / falls.length).toFixed(2)); }
