import { mood } from "../../render/mood";
import type { CourseInfo } from "..";
import { buildCourse } from "./course";

/** Deep blue night over wet streets, lit from below by signs and sodium lamps. */
const night = mood({
  sky: { file: "night_ward", turn: 0.5, stretch: [1, 0, 1], gain: 1, calm: 0, disc: 0, halo: 0, haze: 0.75 }, sun: { turn: 35, height: 42, colour: [0.55, 0.72, 1], power: 2 }, fill: 2.4, people: 2.1,
  air: { colour: [0.075, 0.095, 0.135], sun: [0.13, 0.11, 0.12], high: 0.0013, low: 0.0022, far: 0.0007, depth: 160 }, wet: 1, night: { lamps: 1, signs: 1, windows: 1.6, rooms: 0.8 },
  exposure: { race: 1.4, menu: 1.4, rider: 1.5, replay: 1.5 }, grade: { colour: 1, contrast: 0.26, edge: 0.6, glow: 0.3, shafts: 0, cool: [0.94, 0.99, 1.07], warm: [1.04, 1, 0.95] },
  weather: { kind: "rain", amount: 0.35, colour: [0.3, 0.34, 0.4], wind: 1.2 }, spray: { shade: [0.16, 0.17, 0.2], sun: [0.5, 0.4, 0.3], thick: 0.3 }, dust: { shade: [0.12, 0.12, 0.13], sun: [0.4, 0.33, 0.26], thick: 0.15 }, sea: { deep: [0.004, 0.008, 0.012], light: [0, 0, 0] },
});

export default {
  id: "neon", name: "Night Ward", line: "A car park, a broken flyover and steep food lanes down to the river.", sort: "Downtown at night, after rain", version: 2, difficulty: 2, medals: [103, 125, 157], mood: night, make: buildCourse, scenery: () => import("./scenery").then((m) => m.default),
} satisfies CourseInfo;
