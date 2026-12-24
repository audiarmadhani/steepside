import { PEOPLE } from "../sim/race";
import type { Skater } from "../sim/skater";

export interface Settings { sound: number; music: number; sharp: "auto" | "high" | "low"; blur: boolean; shake: boolean }
export interface Item { kind?: "board" | "clothes"; id: string; name: string; colour: string | null; wheels?: string; how: string }
/** Boards and clothes. The first of each is there from the start; the others are earned. */
export const BOARDS: Item[] = [
  { id: "own", name: "Own board", colour: null, how: "" }, { id: "slate", name: "Wet Slate", colour: "#39434c", wheels: "#8fd0c0", how: "Finish a run" }, { id: "signal", name: "Signal", colour: "#d8501f", wheels: "#f3ead6", how: "Win a race" },
  { id: "tide", name: "Low Tide", colour: "#1f6f78", wheels: "#f0b34c", how: "Grind 5 different rails in one run, falling no more than 8 times" }, { id: "plum", name: "Plum Alley", colour: "#5b2f55", wheels: "#e58f73", how: "Score 18,000 in one run, falling no more than 8 times" }, { id: "brass", name: "Brass", colour: "#b8862e", wheels: "#23262b", how: "Finish under 1:50" },
];
export const KITS: Item[] = [
  { id: "own", name: "Own clothes", colour: null, how: "" }, { id: "ink", name: "Ink", colour: "#141c2b", how: "Finish without falling" }, { id: "rust", name: "Rust", colour: "#8f3a1c", how: "Take the stairs, the rooftops and the canal" },
  { id: "moss", name: "Moss", colour: "#3a4a2a", how: "Beat your own best time" }, { id: "chalk", name: "Chalk", colour: "#b9b2a3", how: "Bank a combo worth 3,000, falling no more than 8 times" },
];
export interface Ghost { v: number; who: string; time: number; hz: number; frames: Float32Array; along: Float32Array }
/** Changes when the course does, so an old ghost never runs through a wall. */
const COURSE = 2;
interface Data { v: number; course: number; settings: Settings; who: string; board: string; kit: string; best: number | null; score: number; wins: number; runs: number; got: string[]; ways: number[] }
const calm = matchMedia("(prefers-reduced-motion: reduce)").matches;
const KEY = "steepside", GHOST = "steepside-ghost", fresh = (): Data => ({ v: 1, course: COURSE, settings: { sound: 0.8, music: 0.55, sharp: "auto", blur: !calm, shake: !calm }, who: "juno", board: "own", kit: "own", best: null, score: 0, wins: 0, runs: 0, got: [], ways: [] });

const pack = (f: Float32Array) => { const b = new Uint8Array(f.buffer, f.byteOffset, f.byteLength); let s = ""; for (let i = 0; i < b.length; i += 8192) s += String.fromCharCode(...b.subarray(i, i + 8192)); return btoa(s); };
const unpack = (s: string) => { const b = atob(s), u = new Uint8Array(b.length); for (let i = 0; i < b.length; i++) u[i] = b.charCodeAt(i); return new Float32Array(u.buffer); };

export interface Run { place: number; racing: boolean; time: number; falls: number; grinds: number; skater: Skater; ways: number[]; bestCombo: number }
export class Save {
  data = fresh();
  constructor() { try { const d = JSON.parse(localStorage.getItem(KEY) ?? "null") as Data | null; if (d?.v === 1) { const f = fresh(); this.data = { ...f, ...d, settings: { ...f.settings, ...d.settings } }; } } catch { /* A broken save starts afresh. */ } const t = this.data; if (!PEOPLE.some((p) => p.id === t.who)) t.who = "juno"; if (!BOARDS.some((b) => b.id === t.board)) t.board = "own"; if (!KITS.some((k) => k.id === t.kit)) t.kit = "own"; if (!Array.isArray(t.got)) t.got = []; if (!Array.isArray(t.ways)) t.ways = []; if (typeof t.best !== "number" || t.course !== COURSE) t.best = null; t.course = COURSE; }
  write() { try { localStorage.setItem(KEY, JSON.stringify(this.data)); } catch { /* No room or not allowed: the game still works. */ } }
  has(kind: "board" | "kit", id: string) { return id === "own" || this.data.got.includes(`${kind}:${id}`); }
  /** Counts a finished run and returns what it earned. */
  finish(r: Run): { best: boolean; items: Item[] } {
    const d = this.data, best = d.best === null || r.time < d.best, beaten = d.best !== null && best, items: Item[] = []; d.runs++; if (best) d.best = r.time; d.score = Math.max(d.score, r.skater.score); if (r.racing && r.place === 1) d.wins++; for (const w of r.ways) if (!d.ways.includes(w)) d.ways.push(w);
    const earn = (kind: "board" | "kit", id: string, ok: boolean) => { if (!ok || this.has(kind, id)) return; d.got.push(`${kind}:${id}`); items.push({ ...(kind === "board" ? BOARDS : KITS).find((i) => i.id === id)!, kind: kind === "board" ? "board" : "clothes" }); };
    earn("board", "slate", true); earn("board", "signal", r.racing && r.place === 1); const tidy = r.falls <= 8; earn("board", "tide", tidy && r.grinds >= 5); earn("board", "plum", tidy && r.skater.score >= 18000); earn("board", "brass", r.time < 110); earn("kit", "ink", r.falls === 0); earn("kit", "rust", [1, 2, 3].every((w) => d.ways.includes(w))); earn("kit", "moss", beaten); earn("kit", "chalk", tidy && r.bestCombo >= 3000);
    this.write(); return { best, items };
  }
  keepGhost(g: Omit<Ghost, "v">) { try { localStorage.setItem(GHOST, JSON.stringify({ ...g, v: COURSE, frames: pack(g.frames), along: pack(g.along) })); } catch { try { localStorage.removeItem(GHOST); } catch { /* Not allowed either. */ } } }
  ghost(): Ghost | null { try { const g = JSON.parse(localStorage.getItem(GHOST) ?? "null"); return g?.v === COURSE ? { ...g, frames: unpack(g.frames), along: unpack(g.along) } : null; } catch { return null; } }
}
