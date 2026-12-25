// [COURSE=id] node tools/ts.mjs tools/sim-late.ts   The last metre of the road from which each side way can still be reached, by place on the road and speed, against what the sign on screen thinks (`late` in src/game/hints.ts).
import { build } from "./course";
import { reach } from "./reach";
import { late } from "../src/game/hints";
import { Terrain } from "../src/sim/course";
const c = build(), T = new Terrain(c); let early = 0, over = 0, worst = 0, n = 0;
for (const [i, f] of c.forks.entries()) for (const v of [15, 20, 26]) { const out: string[] = []; for (const lat of [-3, 0, 3]) { let last = -99; for (let d = -12; d < 40; d += 1) if (reach(T, c, i, f.from + d, lat, v)) last = d; let sign = -99; for (let d = -12; d < 40; d += 0.5) if (!late({ course: c, terrain: T }, i, { spots: [{ s: f.from + d, lat }], speed: v })) sign = d; out.push(`lat ${lat}: ${last === -99 ? "never" : last} (sign ${sign})`); if (last > -99) { n++; if (sign > last) over++; else early += last - sign; worst = Math.max(worst, sign - last); } } console.log(f.label.padEnd(14), `side ${T.mouths[i].side}`, `${v} m/s`, out.join("  ")); }
console.log(`sign stays too long in ${over} of ${n}, worst by ${worst} m; otherwise gone ${(early / Math.max(1, n - over)).toFixed(1)} m early on average`);
