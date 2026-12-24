import { writeFileSync } from "node:fs";
import { buildCourse } from "../src/sim/course";
const c = buildCourse(); const xs = c.main.samples.map((p) => p.x), zs = c.main.samples.map((p) => p.z);
const x0 = Math.min(...xs) - 60, x1 = Math.max(...xs) + 60, z0 = Math.min(...zs) - 40, z1 = 40, w = x1 - x0, h = z1 - z0;
const col = { hill: "#5a8a4a", town: "#c08040", steep: "#b04030", market: "#4070b0", tunnel: "#333", pier: "#20a0a0", stairs: "#e0a000", roof: "#c040c0", canal: "#0080ff" } as Record<string, string>;
let g = ""; const X = (x: number) => z1 - 0 + 0 * x;
void X;
const pt = (x: number, z: number) => `${(z1 - z).toFixed(1)},${(x - x0).toFixed(1)}`;
c.routes.forEach((r) => { for (let i = 0; i < r.length - 1; i += 2) { const a = r.samples[i], b = r.samples[Math.min(r.length, i + 2)]; const [p, q] = [pt(a.x, a.z).split(","), pt(b.x, b.z).split(",")]; g += `<line x1="${p[0]}" y1="${p[1]}" x2="${q[0]}" y2="${q[1]}" stroke="${col[a.zone]}" stroke-width="${a.half * 2 + a.walkL + a.walkR}" stroke-opacity=".75"/>`; } });
for (let i = 0; i < c.main.length; i += 100) { const [a, b] = pt(c.main.samples[i].x, c.main.samples[i].z).split(","); g += `<text x="${a}" y="${+b - 14}" font-size="16">${i} y${c.main.samples[i].y.toFixed(0)}</text>`; }
writeFileSync(process.argv[2], `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${h} ${w}" width="${h}" height="${w}"><rect width="100%" height="100%" fill="#eee"/>${g}</svg>`);
console.log("length", c.main.length, "finish", c.finish, c.zones, c.routes.slice(1).map((r, i) => `${r.name} ${r.length} vs road ${c.forks[i].to - c.forks[i].from}`), "size", w | 0, h | 0);
for (const r of c.routes) console.log(r.name, "slope", Math.min(...r.samples.map((p) => p.slope)).toFixed(2), Math.max(...r.samples.map((p) => p.slope)).toFixed(2), "max curve", Math.max(...r.samples.map((p) => Math.abs(p.curve))).toFixed(3));
