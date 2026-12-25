// [COURSE=id] node tools/ts.mjs tools/probe.ts   Odd jumps in speed and falls far out in one race, and one ride over every gap.
import { Terrain } from "../src/sim/course";
import { build } from "./course";
import { noInput, Skater } from "../src/sim/skater";
import { Race, STEP } from "../src/sim/race";
const race = new Race("juno", true, true, build(), 1); let shown = 0;
const st = (s: Skater) => `r${s.route} ${s.mode} s${s.spots[s.route].s.toFixed(1)} lat${s.spots[s.route].lat.toFixed(2)} v${s.speed.toFixed(1)} vxz${Math.hypot(s.vx, s.vz).toFixed(1)} vy${s.vy.toFixed(1)} yaw${(s.yaw * 57).toFixed(0)} head${(s.course.routes[s.route].near(s.spots[s.route].s).heading * 57).toFixed(0)} y${(s.y - s.course.routes[s.route].height(s.spots[s.route].s)).toFixed(2)} ${s.ground.kind} stag${s.stagger.toFixed(1)}`;
const hist = race.skaters.map(() => [] as string[]);
for (let t = 0; t < 140 / STEP; t++) { const v = race.skaters.map((s) => Math.hypot(s.vx, s.vz)); race.step(null);
  race.skaters.forEach((s, i) => { if (t % 4 === 0) { hist[i].push(st(s)); if (hist[i].length > 9) hist[i].shift(); } const w = Math.hypot(s.vx, s.vz); const bad = w - v[i] > 4 && w > 25, b = s.events.some((e) => e.kind === "bail") && Math.abs(s.spots[s.route].lat) > 6; if ((bad || b) && shown < 7) { shown++; console.log(bad ? "JUMP" : "BAIL", i, s.events.map((e) => e.kind).join()); hist[i].forEach((h) => console.log("   ", h)); console.log("  >>", st(s)); } s.events.length = 0; }); }
for (const g of build().gaps) { const k = new Skater(new Terrain(build()), { speed: 1, turn: 1, pop: 1, balance: 1 }, 0, new Set()), i = noInput(), n = g.route; k.frozen = false; k.place(Math.max(2, g.from - 40), 0, 20, n); console.log("gap", g); for (let t = 0; t < 4 / STEP; t++) { i.jump = k.route === n && k.spots[n].s > g.from - 8 && k.spots[n].s < g.from - 0.7; k.step(i, STEP); if (k.mode === "air" && t % 12 === 0) console.log("  ", st(k)); for (const e of k.events) console.log("    ", e.kind); k.events.length = 0; } }
