/** Red, green and blue as light, not as a screen colour: 1 is white paper in full light, more is brighter. */
export type RGB = readonly [number, number, number];

/** Everything about the light, the air and the weather of a course. Start from `EVENING` and change what differs: `mood({ sun: { height: 40 } })`. */
export interface Mood {
  sky: {
    /** A file in public/sky, without .hdr. The 4k one shows; with a second name that one is used for quick looks. */
    file: string;
    /** Where the photo's own sun stands, as a share of its width, 0 to 1. The photo is turned so that it meets `sun.turn`. */
    turn: number;
    /** The lowest part of the photo is stretched upwards: how much of its height is kept at the horizon, and between which heights in degrees this fades out. [1, 0, 1] leaves it alone. */
    stretch: readonly [number, number, number];
    /** Brightness, and how strongly the brightest clouds are held back. */
    gain: number; calm: number;
    /** The drawn sun: how high it stands (0.125 is just over the horizon), its colour, the strength of its disc and of the glow round it. */
    high: number; colour: RGB; disc: number; halo: number;
    /** How much haze hides the horizon. */
    haze: number;
  };
  /** Which way the light comes from, in degrees: 0 is straight ahead down the first metres of the course, 90 from the right. */
  sun: { turn: number; height: number; colour: RGB; power: number };
  /** Light from all around, as a share of what the sky gives. */
  fill: number;
  air: { colour: RGB; sun: RGB; /** Thickness per metre high up and down low, how it grows far away, and over how many metres of height it thins out. */ high: number; low: number; far: number; depth: number; /** How much darker the haze is on the side away from the sun, 0 to 1: far hills under a dark sky must not glow. */ back?: number };
  /** 0 is dry, 0.4 damp, 1 standing water. */
  wet: number;
  /** Snow lying on everything that faces up, and on roads and pavements, 0 to 1. Skins marked `dry` stay clear. */
  snow: { all: number; road: number };
  /** Lamps, signs, how many windows are lit and how bright the rooms are: 1 is the evening of Harbour Hill. */
  night: { lamps: number; signs: number; windows: number; rooms: number };
  /** How much more light from all around people and moving cars get than the street, so that they stand out at night. 1 unless given. */
  people?: number;
  /** Tints of open ground: grass, fallen needles, rock. */
  land: { grass: RGB; floor: RGB; rock: RGB };
  exposure: { race: number; menu: number; rider: number; replay: number };
  grade: { colour: number; contrast: number; edge: number; glow: number; shafts: number; cool: RGB; warm: RGB };
  /** Falling through the air. `amount` 1 is a proper shower. */
  weather: { kind: "rain" | "snow"; amount: number; colour: RGB; wind: number } | null;
  /** What wheels throw up: its colour in the shade and against the sun, and how thick it is. */
  spray: { shade: RGB; sun: RGB; thick: number }; dust: { shade: RGB; sun: RGB; thick: number };
  /** Deep water and the light in its waves. */
  sea: { deep: RGB; light: RGB };
}

/** Harbour Hill: a low sun after rain. */
export const EVENING: Mood = {
  sky: { file: "belfast_sunset_puresky_4k", turn: 0.1045, stretch: [0.26, 3, 46], gain: 0.8, calm: 0.32, high: 0.125, colour: [1, 0.62, 0.3], disc: 26, halo: 0.35, haze: 0.55 },
  sun: { turn: 13, height: 14.5, colour: [1, 0.69, 0.42], power: 8.2 }, fill: 1,
  air: { colour: [0.62, 0.6, 0.68], sun: [1.75, 0.98, 0.48], high: 0.00016, low: 0.00105, far: 0.00042, depth: 95 },
  wet: 1, snow: { all: 0, road: 0 }, night: { lamps: 1, signs: 1, windows: 1, rooms: 1 },
  land: { grass: [0.17, 0.27, 0.075], floor: [0.5, 0.52, 0.4], rock: [0.95, 0.9, 0.85] },
  exposure: { race: 0.8, menu: 0.8, rider: 0.86, replay: 1.02 },
  grade: { colour: 0.96, contrast: 0.22, edge: 0.72, glow: 0.2, shafts: 0.05, cool: [0.93, 0.98, 1.09], warm: [1.05, 1, 0.93] },
  weather: null,
  spray: { shade: [0.42, 0.42, 0.48], sun: [2.6, 1.7, 0.95], thick: 0.34 }, dust: { shade: [0.38, 0.35, 0.34], sun: [1.7, 1.15, 0.72], thick: 0.2 },
  sea: { deep: [0.012, 0.035, 0.04], light: [0.02, 0.05, 0.045] },
};
type Some<T> = { [K in keyof T]?: T[K] extends readonly unknown[] ? T[K] : T[K] extends object ? Some<T[K]> : T[K] };
/** A mood that differs from the evening of Harbour Hill only where it says so. */
export function mood(x: Omit<Some<Mood>, "weather"> & { weather?: Mood["weather"] }, from: Mood = EVENING): Mood {
  const o = { ...from } as Record<string, unknown>; for (const [k, v] of Object.entries(x)) { const was = o[k]; o[k] = v && typeof v === "object" && !Array.isArray(v) && was && typeof was === "object" ? { ...was, ...v } : v; } return o as unknown as Mood;
}
