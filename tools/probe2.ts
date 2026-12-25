// [COURSE=id] node tools/ts.mjs tools/probe2.ts route [step]   How a side way lies against the main road all along.
import { build } from "./course";
const c = build(), n = +(process.argv[2] ?? 1), r = c.routes[n]; console.log(r.name, "gaps", c.gaps.filter((g) => g.route === n), "crosses", c.crosses.map((x) => x.s));
for (let s = 0; s <= r.length; s += +(process.argv[3] ?? 10)) { const p = r.near(s), m = c.main.locate(p.x, p.z); console.log("s", s, "y", p.y.toFixed(1), "slope", p.slope.toFixed(2), "half", p.half.toFixed(1), "| main s", m.s.toFixed(1), "lat", m.lat.toFixed(1), "road y", c.main.height(m.s).toFixed(1), "above it", (p.y - c.main.height(m.s)).toFixed(1)); }
