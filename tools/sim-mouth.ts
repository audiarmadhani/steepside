// How side routes lie next to the road at both ends: where, how far to the side and how much higher.
import { buildCourse } from "../src/sim/course";
const c = buildCourse(); console.log("forks", c.forks, "finish", c.finish, "zones", c.zones, "lengths", c.routes.map((r) => r.length));
for (const f of c.forks) { const r = c.routes[f.route]; for (const s of [0, 5, 10, 15, 20, 25, 30, 40, 50, ...[50, 40, 30, 25, 20, 15, 10, 5, 0].map((d) => r.length - d)]) { const p = r.near(s), m = c.main.locate(p.x, p.z), q = c.main.near(m.s); console.log(f.label, "s", s, "half", p.half.toFixed(1), "main", m.s.toFixed(1), "lat", m.lat.toFixed(1), "of", q.half.toFixed(1) + "+" + (m.lat < 0 ? q.walkL : q.walkR).toFixed(1), "above road", (p.y - c.main.height(m.s)).toFixed(2)); } }
