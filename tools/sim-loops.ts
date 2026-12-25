// [COURSE=id] node tools/ts.mjs tools/sim-loops.ts [simDir] [runs=5]   Does one trick or habit beat everything? A good rider alone on the road who does only that, with a person's timing.
import type { Race } from "../src/sim/race"; import type { Input, Skater } from "../src/sim/skater"; import { rng } from "../src/sim/math";
import { build } from "./course"; import { drive, type Sim } from "./sim-run"; import { HABITS, type Kind } from "./sim-humans";
const [dir = "", runs = "5"] = process.argv.slice(2), sim = (dir && dir !== "-" ? await import(/* @vite-ignore */ `/@fs${dir}/race.ts`) : await import("../src/sim/race")) as Sim;
HABITS.plain = { ...HABITS.good, hop: 0, ramps: 0, rails: 0, forks: 0, manual: 0, spins: 0, clean: 0, shove: 0 };
const WAYS = [[0, 0], [-1, 0], [1, 0], [0, 1], [0, -1]] as const, bell = (r: () => number) => (r() + r() + r() - 1.5) * 2;
const down = (k: Skater) => { const h = Math.max(0, k.y - k.ground.y); return (k.vy + Math.sqrt(Math.max(0, k.vy ** 2 + 31 * h))) / 15.5; };
interface Way { rail?: boolean; slide?: boolean; last?: boolean;  hop?: "tap" | "crouch"; does?: (n: number) => ["flip" | "grab" | "spin" | "", number][]; manual?: boolean; max?: number; rest?: number }
/** Hops down the road: each jump begins at the touchdown of the last (tap) or after a short crouch, with what `does` says in the air. */
const over = (w: Way, seed: number) => { const r = rng(seed * 31 + 7); let n = 0, was = "ground", err = 0, start = 0, idle = 0, air = 9; const flips: [string, number, number][] = [];
  let hop = 0; return (i: Input, race: Race) => { const k = race.skaters[0], t = race.clock; if (t < 2) return; const R = k.course.routes[k.route], s = k.spots[k.route].s;
    // Swings the board round in every bend, as far as it bends.
    if (w.slide && k.mode === "ground") { const c = R.near(s + k.speed * 0.1).curve; if (Math.abs(c) > 0.012 && k.speed > 16) { i.y = -1; if (Math.abs(i.x) < 0.3) i.x = Math.sign(c) * 0.35; } return; }
    // Off the long rails at the edge and back on, with a flip each time.
    if (w.rail) { const q = k.course.rails.find((e) => e.route === k.route && e.s1 - e.s0 > 25 && s > e.s0 && s < e.s1 - 8); if (!q) return; const at = k.spots[k.route].lat; if (k.mode === "grind") { hop += 1 / 120; i.x = Math.abs(k.balance) > 0.16 ? -Math.sign(k.balance) : 0; i.jump = hop > 0.35 && hop < 0.45; if (hop > 0.45) n++; }
      else if (k.mode === "ground") { hop += 1 / 120; const p = R.near(s + 6), e = q.lat - Math.sign(q.lat) * 0.6; let d = p.heading + Math.max(-0.3, Math.min(0.3, (e - at) * 0.12)) - k.yaw; d = Math.atan2(Math.sin(d), Math.cos(d)); i.x = Math.max(-1, Math.min(1, d * 4)); i.jump = Math.abs(e - at) < 0.5 && hop % 0.6 > 0.4; }
      else { if (k.air < 0.1) hop = 0; i.x = Math.max(-0.5, Math.min(0.5, (q.lat - at) * 0.8)); if (k.air > 0.03 && k.air < 0.1) { i.flip = true; [i.x, i.y] = WAYS[(n >> 3) % 3 === 0 ? 0 : (n >> 3) % 3 === 1 ? 3 : 4]; } i.grind = k.air > 0.45 || (!k.flip && k.vy < 0); } return; }
    if (w.last && k.progress < k.course.finish - 700) return; if (w.max && k.speed > w.max && k.mode === "ground") { i.y = -1; i.x *= 0.24; i.boost = false; }
    if (k.mode === "bail" || k.mode === "grind") { was = k.mode; idle = 0; air = 9; return; }
    if (k.mode === "air" && (was !== "air" || k.air < air)) { flips.length = 0; start = t; err = bell(r) * 0.035; let at = 0.06; for (const [what, m] of w.does?.(n) ?? []) { flips.push([what, m, at + Math.abs(bell(r)) * 0.03]); at += what === "flip" ? 0.6 : 0.62; } n++; } if (was === "air" && k.mode === "ground") idle = 0; was = k.mode; air = k.air;
    if (k.mode === "ground") { idle += 1 / 120; if (w.manual) { i.grab = true; i.y = 0; i.x = Math.abs(k.balance) > 0.16 ? -Math.sign(k.balance) : 0; } }
    if (!w.hop) return; const wait = w.rest ?? 0.05; i.jump = false;
    if (w.hop === "tap") { if (k.mode === "air" && down(k) < 0.1 + err && down(k) > 0.02 + err && t - start > 0.3) i.jump = true; if (k.mode === "ground" && idle > 0.2 && idle < 0.28 + err) i.jump = true; if (k.mode === "ground" && idle > 1) idle = 0; }
    else if (k.mode === "ground") { if (idle > wait && idle < wait + 0.35 + err) { i.jump = true; i.grab = false; } if (idle > wait + 1) idle = 0; }
    if (k.mode === "air") for (const [what, m, at] of flips) { const a = t - start; const left = down(k); if (what === "flip" && a > at && a < at + 0.07 && left > 0.36) { i.flip = true; [i.x, i.y] = WAYS[m]; } if (what === "grab" && a > Math.max(0.12, at) && a < at + 0.52 && left > 0.1) { i.grab = true; [i.x, i.y] = WAYS[m]; } if (what === "spin" && a > 0.05 && left > 0.35) { i.jump = true; i.x = 1; } } }; };
const T: Record<string, Way> = {
  "just riding": {}, "manual whenever possible": { manual: true },
  "tap hops, always Kickflip": { hop: "tap", does: () => [["flip", 0]] }, "tap hops, five flips in turn": { hop: "tap", does: (n) => [["flip", n % 5]] }, "tap hops, five grabs in turn": { hop: "tap", does: (n) => [["grab", n % 5]] }, "tap hops, flips and grabs in turn": { hop: "tap", does: (n) => [[n % 2 ? "flip" : "grab", (n >> 1) % 5]] },
  "full jumps, flip and grab in each": { hop: "crouch", does: (n) => [["flip", n % 5], ["grab", (n + 2) % 5]] }, "full jumps, flip and grab, manual between": { hop: "crouch", rest: 0.4, manual: true, does: (n) => [["flip", n % 5], ["grab", (n + 2) % 5]] }, "full jumps, two flips": { hop: "crouch", does: (n) => [["flip", n % 5], ["flip", (n + 2) % 5]] }, "full jumps, always spinning": { hop: "crouch", does: () => [["spin", 0]] }, "full jumps, empty": { hop: "crouch" },
  "the same flip and grab, a second's rest": { hop: "crouch", rest: 1, does: (n) => [["flip", n % 5], ["grab", (n + 2) % 5]] },
  "off the long rails and back on, with flips": { rail: true }, "a slide in every sharp bend": { slide: true }, "flip and grab only in the last 700 m, at 14 m/s": { hop: "crouch", max: 14, last: true, does: (n) => [["flip", n % 5], ["grab", (n + 2) % 5]] },
  "flips and grabs in turn at 14 m/s": { hop: "tap", max: 14, does: (n) => [[n % 2 ? "flip" : "grab", (n >> 1) % 5]] }, "full jumps, flip and grab, at 14 m/s": { hop: "crouch", max: 14, does: (n) => [["flip", n % 5], ["grab", (n + 2) % 5]] },
};
export const LOOPS = { T, over };
/** The people from the sweeps, alone as well, to compare with. */
const PEOPLE: Kind[] = ["average", "good", "showoff"];
const mean = (a: number[]) => a.reduce((x, y) => x + y, 0) / a.length, only = process.env.ONLY;
for (const [name, w] of [...PEOPLE.map((k) => [k, null] as const), ...Object.entries(T)]) { if (only && !name.includes(only)) continue; const O = Array.from({ length: +runs }, (_, i) => drive(sim, w ? ("plain" as Kind) : (name as Kind), ["juno", "teo", "marlow", "ines", "dov"][i % 5], 700 + i, { course: build(), rivals: false, only: w ? 0 : undefined, limit: 400, ...(w ? { sandbag: over(w, i) } : {}) })); const time = mean(O.map((o) => o.time));
  console.log(name.padEnd(44), `score ${mean(O.map((o) => o.score)).toFixed(0).padStart(6)}  a second ${(mean(O.map((o) => o.score)) / time).toFixed(0).padStart(4)}  best combo ${mean(O.map((o) => o.combo)).toFixed(0).padStart(6)}  time ${time.toFixed(1)}  falls ${mean(O.map((o) => o.falls.length)).toFixed(1)}  boost used ${mean(O.map((o) => o.boostSpent)).toFixed(1)}  tricks ${mean(O.map((o) => Object.values(o.tricks).reduce((a, b) => a + b, 0))).toFixed(0)}`); }
