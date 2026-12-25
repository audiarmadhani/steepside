import { mood } from "../../render/mood";
import type { Scenery } from "../../world/world";
import type { CourseInfo } from "..";
import { buildCourse } from "./course";

const dawn = mood({
  sky: { file: "rocky_ridge_puresky_4k", turn: 0.6387, stretch: [1, 0, 1], gain: 0.8, calm: 1.1, high: 0.17, colour: [1, 0.74, 0.46], disc: 10, halo: 0.75, haze: 0.85 },
  sun: { turn: 28, height: 10.5, colour: [1, 0.74, 0.5], power: 4.8 }, fill: 1.95, people: 1.2,
  air: { colour: [0.42, 0.5, 0.66], sun: [1.25, 0.86, 0.6], high: 0.00002, low: 0.00017, far: 0.00004, depth: 90 },
  wet: 0.55, snow: { all: 0.72, road: 0.34 }, night: { lamps: 1, signs: 0.8, windows: 1.3, rooms: 1 },
  exposure: { race: 0.62, menu: 0.62, rider: 0.68, replay: 0.72 },
  grade: { colour: 0.8, contrast: 0.24, edge: 0.7, glow: 0.2, shafts: 0.05, cool: [0.93, 0.98, 1.08], warm: [1.04, 1, 0.94] },
  weather: { kind: "snow", amount: 0.12, colour: [0.9, 0.86, 0.8], wind: 0.5 },
  spray: { shade: [0.5, 0.56, 0.66], sun: [2.2, 1.6, 1.05], thick: 0.4 }, dust: { shade: [0.5, 0.56, 0.66], sun: [2.2, 1.6, 1.05], thick: 0.34 },
});

export default {
  id: "alps", name: "Cold Shoulder", line: "Over a high pass at first light, through a timber village to a frozen lake.", sort: "Mountain pass, winter dawn", version: 2, difficulty: 2, medals: [117, 141, 174], mood: dawn, make: buildCourse,
  scenery: () => import("./scenery").then((m) => m.fetched()) as Promise<Scenery>,
} satisfies CourseInfo;
