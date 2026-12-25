// Which course a tool looks at: COURSE=id, or Harbour Hill.
import { COURSES } from "../src/courses";
const id = process.env.COURSE ?? "harbour";
export const info = COURSES.find((c) => c.id === id)!; if (!info) throw new Error(`no course called ${id}; there are ${COURSES.map((c) => c.id).join(", ")}`);
export const build = info.make;
