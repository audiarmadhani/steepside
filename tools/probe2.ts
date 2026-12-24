import { buildCourse } from "../src/sim/course";
const c = buildCourse(), r = c.routes[2]; console.log("gaps", c.gaps, "crosses", c.crosses.map((x) => x.s));
for (const s of [0, 6, 12, 18, 22, 30, 60, 90, 94, 96, 100, 110, 111, 112, 113, 116, 150, 184, 186, 200, 201, 203, 260, r.length]) { const p = r.near(s), m = c.main.locate(p.x, p.z); console.log("s2", s, "y", p.y.toFixed(1), "main s", m.s.toFixed(1), "lat", m.lat.toFixed(1), "road y", c.main.height(m.s).toFixed(1), "half", p.half.toFixed(1)); }
