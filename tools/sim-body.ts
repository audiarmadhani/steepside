// How far the drawn body really slides, so that the simulation can put people back where it stopped.
import { Quaternion, Vector3 } from "three";
import { Fall } from "../src/game/fall";
import { buildCourse } from "../src/courses/harbour/course";
import { Terrain } from "../src/sim/course";
import { Skater } from "../src/sim/skater";
// Rough standing joints in the order Fall expects: hips, chest, head, shoulders, elbows, hands, hip joints, knees, feet. Forward is -z.
const J = [[0, 0.9, 0], [0, 1.25, 0], [0, 1.55, 0], [-0.18, 1.35, 0], [0.18, 1.35, 0], [-0.4, 1.2, 0], [0.4, 1.2, 0], [-0.6, 1.1, 0], [0.6, 1.1, 0], [-0.1, 0.85, 0], [0.1, 0.85, 0], [-0.12, 0.5, -0.1], [0.12, 0.5, 0.1], [-0.12, 0.12, -0.2], [0.12, 0.12, 0.2]];
for (const v of [4, 8, 12, 16, 20, 24, 28, 32]) for (const vy of [1.5, 2.5, 5]) { let row = ""; for (const at of [0.25, 0.5, 0.75, 1, 1.25]) { let sum = 0; for (let seed = 0; seed < 5; seed++) {
  const k = new Skater(new Terrain(buildCourse()), { speed: 1, turn: 1, pop: 1, balance: 1 }, 0, new Set()); k.place(2620, 0, v); const p = k.course.main.near(2620), f = new Fall(J.map(([x, y, z]) => new Vector3(k.x + p.rx * x - p.fx * z, k.y + y, k.z + p.rz * x - p.fz * z)), k.terrain, k, p.fx * v, vy, p.fz * v, new Vector3(k.x, k.y, k.z), new Quaternion(), seed);
  for (let t = 0; t < at * 120; t++) f.update(1 / 120); sum += k.course.main.locate(f.at[0].x, f.at[0].z, 2620 + v * at * 0.8).s - 2620; } row += ` ${at}s ${(sum / 5).toFixed(1)}`; } console.log("launch", v, "up", vy, row); }
