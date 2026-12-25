// node tools/ts.mjs tools/alps-side.ts from to step   Heights of the land beside the road above the road, from 8 to 44 m out on both sides.
import { relief } from "./alps-clear";
import { buildCourse } from "../src/courses/alps/course";
import { Alps } from "../src/courses/alps/terrain";
const c = buildCourse(), { main } = c, land = new Alps(c, relief()), [a, b, n] = process.argv.slice(2).map(Number);
for (let s = a; s <= b; s += n) console.log(s, "left", [44, 32, 24, 18, 14, 11, 8].map((l) => { const o = main.point(s, -l, { x: 0, y: 0, z: 0 }); return (land.height(o.x, o.z) - main.height(s)).toFixed(1); }).join(" "), "| right", [8, 11, 14, 18, 24, 32, 44].map((l) => { const o = main.point(s, l, { x: 0, y: 0, z: 0 }); return (land.height(o.x, o.z) - main.height(s)).toFixed(1); }).join(" "));
