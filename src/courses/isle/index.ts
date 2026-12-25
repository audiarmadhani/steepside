import { mood } from "../../render/mood";
import type { CourseInfo } from "..";
import { buildCourse } from "./course";

export default {
  id: "isle", name: "Saltstep", line: "White lanes, flat roofs and a long drop to the water.", sort: "Dry island, late morning", version: 2, difficulty: 2, medals: [96, 115, 138], make: buildCourse,
  mood: mood({
    sky: { file: "kloofendal_48d_partly_cloudy_puresky_2k", turn: 0.0947, stretch: [1, 0, 1], gain: 1.3, calm: 0.3, high: Math.sin((47 * Math.PI) / 180), colour: [1, 0.93, 0.8], disc: 30, halo: 0.12, haze: 0.5 },
    sun: { turn: -145, height: 47, colour: [1, 0.92, 0.79], power: 7.5 }, fill: 1.05,
    air: { colour: [0.56, 0.7, 0.88], sun: [1, 0.97, 0.9], high: 0.00005, low: 0.00016, far: 0.00036, depth: 160 },
    wet: 0, night: { lamps: 0, signs: 0.35, windows: 0, rooms: 0.5 }, land: { grass: [0.95, 0.88, 0.62], floor: [1.05, 0.95, 0.75], rock: [1.12, 1.02, 0.9] },
    exposure: { race: 0.62, menu: 0.62, rider: 0.7, replay: 0.68 }, grade: { colour: 0.98, contrast: 0.16, edge: 0.3, glow: 0.1, shafts: 0, cool: [0.97, 1, 1.05], warm: [1.03, 1, 0.95] },
    spray: { shade: [0.5, 0.45, 0.38], sun: [0.9, 0.8, 0.62], thick: 0.2 }, dust: { shade: [0.5, 0.45, 0.38], sun: [0.95, 0.85, 0.66], thick: 0.26 },
    sea: { deep: [0.006, 0.05, 0.115], light: [0.03, 0.2, 0.22] },
  }),
  scenery: () => import("./scenery").then((m) => m.default),
} satisfies CourseInfo;
