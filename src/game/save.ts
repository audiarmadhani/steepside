import { type CourseInfo, medalFor } from "../courses";
import { widen } from "./actor";
import { PEOPLE } from "../sim/race";
import type { Skater } from "../sim/skater";
import { BOARDS, idOf, type Item, KITS, newly } from "./goals";

/** `blur` and `shake` follow what the system asks for until somebody sets them here. */
export interface Settings { sound: number; music: number; sharp: "auto" | "high" | "low"; blur: boolean | null; shake: boolean | null }
export interface Ghost { v: number; who: string; time: number; hz: number; frames: Float32Array; along: Float32Array }
/** What is kept for each course. `rails`, `falls` and `combo` are the best of any one run, `medal` is the best ever earned: a new limit or layout takes none away. */
export interface Tally { version: number; best: number | null; score: number; wins: number; runs: number; ways: number[]; forks: number; place: number | null; combo: number; rails: number; falls: number | null; beaten: number; fierce: number; medal: number }
export interface Data { v: number; settings: Settings; who: string; board: string; kit: string; course: string; rivals: 0 | 1 | 2; runs: number; got: string[]; seen: string[]; courses: Record<string, Tally> }
export const calm = () => globalThis.matchMedia?.("(prefers-reduced-motion: reduce)").matches ?? false;
const KEY = "steepside", GHOST = "steepside-ghost", OLD = "steepside-old", ghostOf = (id: string) => `${GHOST}-${id}`, fresh = (): Data => ({ v: 2, settings: { sound: 0.8, music: 0.55, sharp: "auto", blur: null, shake: null }, who: "juno", board: "own", kit: "own", course: "harbour", rivals: 1, runs: 0, got: [], seen: [], courses: {} });
const num = (n: unknown) => (typeof n === "number" && n >= 0 && Number.isFinite(n) ? n : 0), some = (n: unknown) => (typeof n === "number" && n >= 0 && Number.isFinite(n) ? n : null), list = <T>(a: unknown, kind: string) => (Array.isArray(a) ? [...new Set(a.filter((x) => typeof x === kind))] : []) as T[], share = (n: unknown, or: number) => (typeof n === "number" && n >= 0 && n <= 1 ? n : or), flag = (b: unknown) => (typeof b === "boolean" ? b : null);
const names = (t: Record<string, unknown> | undefined): Tally => ({ version: num(t?.version), best: some(t?.best), score: num(t?.score), wins: num(t?.wins), runs: num(t?.runs), ways: list(t?.ways, "number"), forks: num(t?.forks), place: some(t?.place) || (num(t?.wins) ? 1 : null), combo: num(t?.combo), rails: num(t?.rails), falls: some(t?.falls), beaten: num(t?.beaten), fierce: num(t?.fierce), medal: Math.min(3, Math.floor(num(t?.medal))) });
/** What has been done on a course so far. A changed layout forgets the time and the side ways, not the rest. The medal of an older save follows from its time. */
export const tally = (c: CourseInfo, was: Tally | undefined): Tally => { const t = names(was as unknown as Record<string, unknown>), same = t.version === c.version; return { ...t, version: c.version, best: same ? t.best : null, ways: same ? t.ways : [], medal: Math.max(t.medal, same ? medalFor(c, t.best) : 0) }; };

/** Before there were several courses, everything belonged to Harbour Hill, whose layout number stood in `course`. */
const first = (d: Record<string, unknown>) => ({ ...d, v: 2, course: "harbour", courses: { harbour: { version: num(d.course), best: d.best, score: d.score, wins: d.wins, runs: d.runs, ways: d.ways } } });
/** Reads a saved game of any age. Null if it can't be understood. */
export function parse(raw: string | null): Data | null {
  if (!raw) return null; let d: Record<string, any>; try { d = JSON.parse(raw); } catch { return null; } if (d?.v === 1) d = first(d); if (d?.v !== 2) return null; const f = fresh(), s = d.settings ?? {}, is = <T extends { id: string }>(l: T[], id: unknown, or: string) => (l.some((x) => x.id === id) ? (id as string) : or);
  // Saves from before the hints were counted had blur and shake switched on for everybody, whether chosen or not.
  const chosen = Array.isArray(d.seen), pick = (b: unknown) => (chosen || b === false ? flag(b) : null);
  return { v: 2, settings: { sound: share(s.sound, f.settings.sound), music: share(s.music, f.settings.music), sharp: ["auto", "high", "low"].includes(s.sharp) ? s.sharp : "auto", blur: pick(s.blur), shake: pick(s.shake) }, who: is(PEOPLE, d.who, f.who), board: is(BOARDS, d.board, "own"), kit: is(KITS, d.kit, "own"), course: typeof d.course === "string" ? d.course : f.course, rivals: [0, 1, 2].includes(d.rivals) ? d.rivals : 1, runs: num(d.runs), got: list(d.got, "string"), seen: list(d.seen, "string"), courses: Object.fromEntries(Object.entries(d.courses && typeof d.courses === "object" ? d.courses : {}).map(([id, t]) => [id, names(t as Record<string, unknown>)])) };
}
/** Two windows can have the game open. Puts what this one did since `base` on top of what the other one wrote: nothing earned is ever lost, and a setting counts where it was changed. */
export function merge(mine: Data, theirs: Data, base: Data): Data {
  const own = <T>(m: T, t: T, b: T) => (m !== b ? m : t), add = (m: number, t: number, b = 0) => t + Math.max(0, m - b), low = (a: number | null, b: number | null) => (a === null ? b : b === null ? a : Math.min(a, b)), both = <T>(a: T[], b: T[]) => [...new Set([...a, ...b])], courses: Record<string, Tally> = {};
  for (const id of new Set([...Object.keys(theirs.courses), ...Object.keys(mine.courses)])) {
    const m = mine.courses[id], t = theirs.courses[id], b = base.courses[id]; if (!m || !t) { courses[id] = m ?? t; continue; } const n = m.version >= t.version ? m : t, same = m.version === t.version;
    courses[id] = { version: n.version, forks: n.forks, best: same ? low(m.best, t.best) : n.best, ways: same ? both(m.ways, t.ways) : n.ways, score: Math.max(m.score, t.score), combo: Math.max(m.combo, t.combo), rails: Math.max(m.rails, t.rails), place: low(m.place, t.place), falls: low(m.falls, t.falls), wins: add(m.wins, t.wins, b?.wins), runs: add(m.runs, t.runs, b?.runs), beaten: add(m.beaten, t.beaten, b?.beaten), fierce: add(m.fierce, t.fierce, b?.fierce), medal: Math.max(m.medal, t.medal) };
  }
  const set = Object.fromEntries(Object.keys(mine.settings).map((k) => { const q = k as keyof Settings; return [q, own(mine.settings[q], theirs.settings[q], base.settings[q])]; })) as unknown as Settings;
  return { v: 2, settings: set, who: own(mine.who, theirs.who, base.who), board: own(mine.board, theirs.board, base.board), kit: own(mine.kit, theirs.kit, base.kit), course: own(mine.course, theirs.course, base.course), rivals: own(mine.rivals, theirs.rivals, base.rivals), runs: add(mine.runs, theirs.runs, base.runs), got: both(theirs.got, mine.got), seen: both(theirs.seen, mine.seen), courses };
}

const pack = (f: Float32Array) => { const b = new Uint8Array(f.buffer, f.byteOffset, f.byteLength); let s = ""; for (let i = 0; i < b.length; i += 8192) s += String.fromCharCode(...b.subarray(i, i + 8192)); return btoa(s); };
const unpack = (s: string) => { const b = atob(s), u = new Uint8Array(b.length); for (let i = 0; i < b.length; i++) u[i] = b.charCodeAt(i); return new Float32Array(u.buffer); };

export interface Run { place: number; racing: boolean; time: number; falls: number; grinds: number; skater: Skater; ways: number[]; bestCombo: number }
/** What a finished run changed. `medal` is only set if it's better than the one before. */
export interface Outcome { best: boolean; items: Item[]; medal: number; was: number | null }
export class Save {
  data = fresh(); last: Outcome = { best: false, items: [], medal: 0, was: null };
  /** False while nothing can be written: a private window, or no room left. */
  kept = true; private base = fresh(); private wrote: string | null = null; private ghosts = new Map<string, Ghost | null>();
  constructor() {
    try {
      const raw = localStorage.getItem(KEY), d = parse(raw), g = localStorage.getItem(GHOST);
      // What can't be read, or is about to be changed into a newer form, is put aside and not just overwritten.
      if (raw && (!d || JSON.parse(raw).v !== 2)) localStorage.setItem(OLD, raw); if (g) { localStorage.setItem(ghostOf("harbour"), g); localStorage.removeItem(GHOST); }
      if (d) this.data = d; this.wrote = raw; this.base = structuredClone(this.data);
    } catch { this.kept = false; }
    this.write();
  }
  at(c: CourseInfo): Tally { return (this.data.courses[c.id] = tally(c, this.data.courses[c.id])); }
  medal(c: CourseInfo) { return this.at(c).medal; }
  /** Takes over what another window has written since. */
  private pull() { const raw = localStorage.getItem(KEY); if (raw === this.wrote) return; const d = parse(raw); this.wrote = raw; if (!d) return; const { settings, ...rest } = merge(this.data, d, this.base); Object.assign(this.data.settings, settings); Object.assign(this.data, rest); this.base = structuredClone(d); }
  write() { try { this.pull(); const s = JSON.stringify(this.data); if (s !== this.wrote) localStorage.setItem(KEY, s); this.wrote = s; this.base = structuredClone(this.data); this.kept = true; } catch { this.kept = false; } }
  has(kind: "board" | "kit", id: string) { return id === "own" || this.data.got.includes(`${kind}:${id}`); }
  /** Remembers that a hint has done its work. */
  learnt(id: string) { if (this.data.seen.includes(id)) return; this.data.seen.push(id); this.write(); }
  /** Counts a finished run and returns what it earned. */
  finish(c: CourseInfo, r: Run): Outcome {
    try { this.pull(); } catch { /* Then only this window counts. */ }
    const all = this.data, d = this.at(c), was = d.best, best = was === null || r.time < was, before = d.medal; all.runs++; d.runs++; d.forks = r.skater.course.forks.length; if (best) d.best = r.time; if (best && was !== null) d.beaten++;
    d.score = Math.max(d.score, r.skater.score); d.combo = Math.max(d.combo, r.bestCombo); d.rails = Math.max(d.rails, r.grinds); d.falls = Math.min(d.falls ?? r.falls, r.falls); for (const w of r.ways) if (!d.ways.includes(w)) d.ways.push(w); if (r.racing) { d.place = Math.min(d.place ?? 9, r.place); if (r.place === 1) { d.wins++; if (all.rivals === 2) d.fierce++; } }
    d.medal = Math.max(d.medal, medalFor(c, r.time)); const items = newly(all), medal = d.medal; all.got.push(...items.map(idOf)); this.write(); return (this.last = { best, items, medal: medal > before ? medal : 0, was });
  }
  /** False when there was no room for it. The one before is kept then. */
  keepGhost(c: CourseInfo, g: Omit<Ghost, "v">): boolean { const v = { ...g, v: c.version }; try { localStorage.setItem(ghostOf(c.id), JSON.stringify({ ...v, frames: pack(g.frames), along: pack(g.along) })); this.ghosts.set(c.id, v); return true; } catch { return false; } }
  ghost(c: CourseInfo): Ghost | null {
    let g = this.ghosts.get(c.id); if (g !== undefined) return g; try { const d = JSON.parse(localStorage.getItem(ghostOf(c.id)) ?? "null"); g = d?.v === c.version ? { ...d, frames: widen(unpack(d.frames), unpack(d.along).length), along: unpack(d.along) } : null; } catch { g = null; } this.ghosts.set(c.id, g!); return g!;
  }
}
