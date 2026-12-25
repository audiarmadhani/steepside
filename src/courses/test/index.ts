import { mood } from "../../render/mood";
import type { CourseInfo } from "..";
import { buildCourse } from "./course";

/** Overcast snow, to try a look that is nothing like Harbour Hill. */
const snow = mood({
  sky: { file: "industrial_sunset_puresky_1k", turn: 0.25, stretch: [0.5, 2, 30], disc: 0, halo: 0.1, gain: 0.6, haze: 0.8 }, sun: { turn: -60, height: 30, colour: [0.9, 0.85, 0.95], power: 2.6 },
  air: { colour: [0.5, 0.55, 0.66], sun: [0.6, 0.6, 0.66], low: 0.0026 }, wet: 0.25, snow: { all: 0.9, road: 0.45 }, night: { windows: 2.4, lamps: 1.5 }, weather: { kind: "snow", amount: 1, colour: [0.8, 0.84, 0.92], wind: 2 },
  spray: { shade: [0.6, 0.64, 0.72], sun: [0.9, 0.88, 0.9], thick: 0.4 }, grade: { shafts: 0, cool: [0.94, 0.99, 1.05], warm: [1.01, 1, 0.98] },
});

export default {
  id: "test", name: "Test Slope", line: "A short piece of everything.", sort: "Snow, cloud", version: 1, difficulty: 1, medals: [40, 45, 55], mood: snow, make: buildCourse, scenery: () => import("./scenery").then((m) => m.default), hidden: true,
} satisfies CourseInfo;
