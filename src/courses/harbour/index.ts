import { mood } from "../../render/mood";
import type { CourseInfo } from "..";
import { buildCourse } from "./course";

export default {
  id: "harbour", name: "Harbour Hill", line: "Pine woods, an old town on a steep street and a tunnel to the pier.", sort: "Old town, evening after rain",
  version: 2, difficulty: 1, medals: [114, 142, 174], mood: mood({ air: { back: 0.5 } }), make: buildCourse, scenery: () => import("./scenery").then((m) => m.default),
} satisfies CourseInfo;
