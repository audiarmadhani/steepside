export type Chord = [root: number, notes: number[]];
type Bars = [string, string];
/** Everything that makes one course sound different from the next. Patterns have sixteen steps to a bar and come for riding, for the quiet part, and for flat out: x a full hit, g a ghost, o the octave above. */
export interface Song {
  bpm: number; swing: number; seed: number;
  /** Semitones from D minor to the minor key that shares its notes. The cues in the game move with it, so none of them clashes. */
  shift: number;
  chords: Chord[]; turn: Chord[];
  /** Notes for the tunes: every one of them sits well on every chord. */
  scale: number[];
  kick: Bars[]; snare: [plain: string, fill: string, quiet: string, hard: string]; hat: string[]; bass: Bars[]; keys: string[];
  drums: "kit" | "machine" | "drive" | "hands"; low: "saw" | "growl" | "bounce" | "string"; comp: "piano" | "stab" | "bells" | "strum"; lead: "square" | "glide" | "bell" | "string";
  /** Evens out how loud the songs are. */
  gain: number;
}
/** An old town after rain: D minor, B flat, F, C, with the odd ninth to keep them warm. */
const harbour: Song = {
  bpm: 116, swing: 0.13, seed: 4, shift: 0, gain: 1, drums: "kit", low: "saw", comp: "piano", lead: "square",
  chords: [[38, [53, 57, 60, 64]], [34, [53, 57, 62, 65]], [41, [52, 57, 60, 67]], [36, [52, 55, 62, 67]]], turn: [[31, [53, 58, 62, 65]], [33, [52, 55, 60, 64]], [38, [53, 57, 60, 64]], [36, [52, 55, 60, 64]]], scale: [69, 72, 74, 77, 79, 81, 84, 86],
  kick: [["x..x..x...x..x..", "x..x..x...x.xx.."], ["x.....x...x.....", "x.....x..x....x."], ["x...x...x...x...", "x...x...x...x.x."]], snare: ["....x..g.g..x...", "....x..g.g..x.gx", "....x.......x..g", "....x..g.g..x..g"], hat: ["xxoxxxoxxxoxxxox", "x.o.x.o.x.o.x.o.", "xxoxxxoxxxoxxxox"],
  bass: [["x..o..x...x.o.x.", "x..x..o.x...x.ox"], ["x.....x.....o...", "x.....x...x..o.."], ["x.x.o.x.x.x.o.xo", "x.x.o.x.x.o.x.ox"]], keys: ["x.....x...x.....", "x..x......x..x..", "..x...x...x..x.."],
};
/** A wet city at night: slow and heavy, F minor over a growling bass, claps far behind the beat. */
const neon: Song = {
  bpm: 88, swing: 0.04, seed: 21, shift: 3, gain: 1.15, drums: "machine", low: "growl", comp: "stab", lead: "glide",
  chords: [[29, [53, 56, 60, 63]], [29, [53, 56, 58, 63]], [37, [53, 56, 60, 65]], [39, [55, 58, 63, 65]]], turn: [[34, [53, 56, 61, 65]], [34, [53, 56, 61, 65]], [36, [55, 58, 60, 63]], [37, [53, 56, 60, 65]]], scale: [65, 68, 70, 72, 75, 77, 80, 82],
  kick: [["x.....x...x.....", "x..x......x...x."], ["x.........x.....", "x.........x....."], ["x...x..x..x.x...", "x...x..x..x.x.x."]], snare: ["........x.......", "........x.....gx", "........x.......", "....x.......x..."], hat: ["x.x.x.xxx.x.x.x.", "x...x...x...x...", "x.xxx.xxx.xxxxxx"],
  bass: [["x..x....x..o..x.", "x..x....x.x..o.x"], ["x.......x.......", "x.......x...x..."], ["x.xx..x.x.xo..x.", "x.xx..x.x.xo.xxo"]], keys: ["......x.....x...", "...x......x.....", "x..............."],
};
/** Snow and thin air: fast and bright, G major on the beat, bells running over it. */
const alps: Song = {
  bpm: 134, swing: 0, seed: 11, shift: 2, gain: 1.2, drums: "drive", low: "bounce", comp: "bells", lead: "bell",
  chords: [[43, [55, 59, 62, 67]], [38, [54, 57, 62, 69]], [40, [55, 59, 64, 67]], [36, [55, 60, 64, 67]]], turn: [[45, [57, 60, 64, 69]], [36, [55, 60, 64, 67]], [40, [55, 59, 64, 71]], [38, [57, 62, 66, 69]]], scale: [67, 69, 71, 74, 76, 79, 81, 83],
  kick: [["x...x...x...x...", "x...x...x...x..x"], ["x.......x.......", "x.......x......."], ["x...x...x...x.x.", "x...x...x..xx.x."]], snare: ["....x.......x...", "....x.......x.xx", "............x...", "....x..g....x.g."], hat: ["..o...o...o...o.", "x...x...x...x...", "x.oxx.oxx.oxx.ox"],
  bass: [["x.o.x.o.x.o.x.o.", "x.o.x.o.x.o.xoxo"], ["x.....x.x.....x.", "x.....x.x.....o."], ["xxoxxxoxxxoxxxox", "xxoxxxoxxxoxxoxo"]], keys: ["x.x.x.x.x.x.x.x.", "x..x..x.x..x..x.", "x...x...x...x..."],
};
/** A white town over a warm sea: strummed strings, hands on wood and skin, A major at walking pace. */
const isle: Song = {
  bpm: 104, swing: 0.2, seed: 33, shift: 4, gain: 1.4, drums: "hands", low: "string", comp: "strum", lead: "string",
  chords: [[45, [57, 61, 64, 69]], [42, [57, 61, 66, 69]], [38, [57, 62, 66, 69]], [40, [56, 59, 64, 71]]], turn: [[47, [59, 62, 66, 71]], [40, [56, 59, 64, 68]], [42, [57, 61, 66, 69]], [38, [57, 62, 66, 69]]], scale: [69, 71, 73, 76, 78, 81, 83, 85],
  kick: [["x.....x.x.....x.", "x..x..x.x.....x."], ["x.......x.....x.", "x.......x......."], ["x..x..x.x..x..x.", "x..x..x.x..x.xx."]], snare: ["....x..g.g..x.g.", "....x..gxg..xgxx", "............x...", "..g.x.g.g.g.x.gx"], hat: ["xxoxxxoxxxoxxxox", "x.o.x.o.x.o.x.o.", "xxoxxxoxxxoxxxox"],
  bass: [["x.....x.o...x...", "x.....x.x...o.x."], ["x.......x.......", "x.......x.....x."], ["x..x..x.o..x..x.", "x..x..x.o.x.x.o."]], keys: ["x..xx.x..xx.x.x.", "x..x..xx..xxx.xx", "x.....x...x....."],
};
export const SONGS: Record<string, Song> = { harbour, neon, alps, isle };
