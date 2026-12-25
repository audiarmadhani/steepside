import { type CourseInfo, listed } from "../courses";
import { clock } from "./clock";
import { type Data, tally, type Tally } from "./save";

/** Everything that has to be reached, in one place. Change it freely: what somebody has already earned stays earned. tools/sim-goals.ts shows how soon pretend people get there. */
export const LIMITS = {
  runs: 5, manyRuns: 15, rails: 3, manyRails: 7, points: 5000, manyPoints: 13000, combo: 3000, medals: 6, harbourTime: 110, neonCombo: 2000, alpsMedal: 2,
};

/** How far along something is, from 0 to 1, and in words. */
export interface Along { part: number; say: string }
export interface Item { kind: "board" | "clothes"; id: string; name: string; colour: string | null; wheels?: string; how: string | (() => string); at?: (d: Data) => Along; course?: string; many?: boolean }
const ORDER = ["", "first", "second", "third", "fourth", "fifth"], n3 = (n: number) => Math.round(n).toLocaleString("en"), MEDALS = ["No medal", "Bronze", "Silver", "Gold"];
const all = (d: Data) => listed.map((c) => tally(c, d.courses[c.id])), top = (d: Data, f: (t: Tally) => number) => Math.max(0, ...all(d).map(f)), sum = (d: Data, f: (t: Tally) => number) => all(d).reduce((s, t) => s + f(t), 0);
const count = (n: number, need: number, unit: string): Along => ({ part: n / need, say: `${n3(Math.min(n, need))} of ${n3(need)} ${unit}`.trim() });
const info = (id: string) => listed.find((c) => c.id === id), nameOf = (id: string) => info(id)?.name ?? "", on = (d: Data, id: string) => { const c = info(id); return c ? tally(c, d.courses[id]) : null; };
/** The best place so far on its way to `need`. */
const place = (best: number | null | undefined, need: number): Along => ({ part: best ? (best <= need ? 1 : clampPart(1 - (best - need) * 0.3)) : 0, say: best ? `best so far ${ORDER[best] ?? best}` : "not raced yet" });
const faster = (best: number | null | undefined, need: number): Along => ({ part: best ? (best <= need ? 1 : clampPart(1 - (best - need) / (need * 0.25))) : 0, say: best ? (best <= need ? clock(best) : `${(best - need).toFixed(1)} s to go`) : `under ${clock(need).replace(/\.00$/, "")}` });
function clampPart(p: number) { return Math.min(0.97, Math.max(0.03, p)); }
const bestPlace = (d: Data) => { const p = all(d).map((t) => t.place).filter((p) => p !== null); return p.length ? Math.min(...p) : null; };
/** The course on which the most side ways are known, as a share of what there is. */
const ways = (d: Data, only?: string): Along => { let best: Along = { part: 0, say: "none found yet" }; for (const c of listed) { if (only && c.id !== only) continue; const t = tally(c, d.courses[c.id]); if (!t.ways.length || !t.forks) continue; const a = count(t.ways.length, t.forks, only ? "side ways" : `on ${c.name}`); if (a.part > best.part) best = a; } return best; };

/** Never more than there are to earn. */
const needMedals = () => Math.min(LIMITS.medals, listed.length * 3);

/** In rough order of difficulty. The first of each is there from the start. Those with a `course` only exist once that course does, those with `many` once there is more than one. */
export const BOARDS: Item[] = ([
  { id: "own", name: "Own board", colour: null, how: "" },
  { id: "slate", name: "Wet Slate", colour: "#39434c", wheels: "#8fd0c0", how: "Finish a run", at: (d) => count(sum(d, (t) => t.runs), 1, "runs") },
  { id: "fern", name: "Fern", colour: "#5d7a45", wheels: "#f0e2c0", how: "Come in the top three", at: (d) => place(bestPlace(d), 3) },
  { id: "signal", name: "Signal", colour: "#d8501f", wheels: "#f3ead6", how: "Win a race", at: (d) => (sum(d, (t) => t.wins) ? { part: 1, say: "won" } : place(bestPlace(d), 1)) },
  { id: "arcade", name: "Last Arcade", colour: "#3a2f6b", wheels: "#f07fae", course: "neon", how: () => `Top three on ${nameOf("neon")}`, at: (d) => place(on(d, "neon")?.place, 3) },
  { id: "tide", name: "Low Tide", colour: "#1f6f78", wheels: "#f0b34c", how: `Grind ${LIMITS.manyRails} different rails in one run`, at: (d) => count(top(d, (t) => t.rails), LIMITS.manyRails, "rails") },
  { id: "glaze", name: "Blue Glaze", colour: "#2f62a8", wheels: "#f5efe2", course: "isle", how: () => `Find every side way on ${nameOf("isle")}`, at: (d) => ways(d, "isle") },
  { id: "bell", name: "Cowbell", colour: "#b9c4c6", wheels: "#a8432b", course: "alps", how: () => `Earn ${MEDALS[LIMITS.alpsMedal].toLowerCase()} on ${nameOf("alps")}`, at: (d) => { const c = info("alps"); return c ? { ...faster(on(d, "alps")?.best, c.medals[3 - LIMITS.alpsMedal]), ...(on(d, "alps")!.medal >= LIMITS.alpsMedal ? { part: 1 } : {}) } : { part: 0, say: "" }; } },
  { id: "plum", name: "Plum Alley", colour: "#5b2f55", wheels: "#e58f73", how: `Score ${n3(LIMITS.manyPoints)} in one run`, at: (d) => count(top(d, (t) => t.score), LIMITS.manyPoints, "") },
  { id: "brass", name: "Brass", colour: "#b8862e", wheels: "#23262b", course: "harbour", how: () => `Finish ${nameOf("harbour")} under ${clock(LIMITS.harbourTime).replace(/\.00$/, "")}`, at: (d) => faster(on(d, "harbour")?.best, LIMITS.harbourTime) },
  { id: "oil", name: "Midnight Oil", colour: "#17191f", wheels: "#d8b04a", many: true, how: "Earn gold on every course", at: (d) => count(listed.filter((c) => tally(c, d.courses[c.id]).medal > 2).length, listed.length, listed.length > 1 ? "golds" : "gold") },
] as Omit<Item, "kind">[]).map((i) => ({ ...i, kind: "board" }));
export const KITS: Item[] = ([
  { id: "own", name: "Own clothes", colour: null, how: "" },
  { id: "moss", name: "Moss", colour: "#3a4a2a", how: "Beat your own best time", at: (d) => (sum(d, (t) => t.beaten) ? { part: 1, say: "done" } : { part: sum(d, (t) => t.runs) ? 0.6 : 0, say: sum(d, (t) => t.runs) ? "ride a course again, faster" : "ride a course twice" }) },
  { id: "sand", name: "Sand", colour: "#a58a62", how: `Finish ${LIMITS.runs} runs`, at: (d) => count(sum(d, (t) => t.runs), LIMITS.runs, "runs") },
  { id: "sage", name: "Sage", colour: "#6f8f86", how: `Grind ${LIMITS.rails} different rails in one run`, at: (d) => count(top(d, (t) => t.rails), LIMITS.rails, "rails") },
  { id: "corn", name: "Corn", colour: "#b98b2a", how: `Score ${n3(LIMITS.points)} in one run`, at: (d) => count(top(d, (t) => t.score), LIMITS.points, "") },
  { id: "rust", name: "Rust", colour: "#8f3a1c", how: "Find every side way of one course", at: (d) => ways(d) },
  { id: "sky", name: "Open Sky", colour: "#5f87ad", many: true, how: "Finish every course", at: (d) => count(all(d).filter((t) => t.runs).length, listed.length, "courses") },
  { id: "tube", name: "Tube Light", colour: "#2b8a8f", course: "neon", how: () => `A ${n3(LIMITS.neonCombo)} combo on ${nameOf("neon")}`, at: (d) => count(on(d, "neon")?.combo ?? 0, LIMITS.neonCombo, "") },
  { id: "lilac", name: "Lilac", colour: "#7d6b96", how: () => `Earn ${needMedals()} medals (silver 2, gold 3)`, at: (d) => count(medals(d), needMedals(), "medals") },
  { id: "dusk", name: "Dusk", colour: "#4b4a63", how: `Finish ${LIMITS.manyRuns} runs`, at: (d) => count(sum(d, (t) => t.runs), LIMITS.manyRuns, "runs") },
  { id: "chalk", name: "Chalk", colour: "#b9b2a3", how: `Bank a ${n3(LIMITS.combo)} combo`, at: (d) => count(top(d, (t) => t.combo), LIMITS.combo, "") },
  { id: "ink", name: "Ink", colour: "#141c2b", course: "harbour", how: () => `Finish ${nameOf("harbour")} without falling`, at: (d) => { const m = on(d, "harbour")?.falls ?? null; return { part: m === null ? 0 : m ? clampPart(0.9 - m * 0.1) : 1, say: m === null ? "not ridden yet" : m ? `best so far ${m} fall${m > 1 ? "s" : ""}` : "no falls" }; } },
  { id: "ember", name: "Ember", colour: "#5a1f1f", many: true, how: "Win on every course against Fierce rivals", at: (d) => count(all(d).filter((t) => t.fierce).length, listed.length, listed.length > 1 ? "courses" : "course") },
] as Omit<Item, "kind">[]).map((i) => ({ ...i, kind: "clothes" }));

/** What can be had in this version of the game. */
export const real = (l: Item[]) => l.filter((i) => (!i.course || info(i.course)) && (!i.many || listed.length > 1));
export const howOf = (i: Item) => (typeof i.how === "string" ? i.how : i.how());
export const idOf = (i: Item) => `${i.kind === "board" ? "board" : "kit"}:${i.id}`;
export const goals = () => [...real(BOARDS), ...real(KITS)].filter((i) => i.at);
/** One for bronze, two for silver, three for gold, over all courses. */
export const medals = (d: Data) => listed.reduce((s, c) => s + tally(c, d.courses[c.id]).medal, 0);
export const newly = (d: Data) => goals().filter((i) => !d.got.includes(idOf(i)) && i.at!(d).part >= 1);
/** The one thing worth trying next: whatever is closest to done, a medal on this course included. */
export function nearest(d: Data, c: CourseInfo): { name: string; how: string } & Along | null {
  const open = goals().filter((i) => !d.got.includes(idOf(i))).map((i) => ({ name: i.name, how: howOf(i), ...i.at!(d) })), { best, medal: m } = tally(c, d.courses[c.id]);
  if (m < 3 && best !== null) open.unshift({ name: MEDALS[m + 1], how: `${MEDALS[m + 1]} on ${c.name}`, ...faster(best, c.medals[2 - m]) });
  return open.length ? open.reduce((a, b) => (b.part > a.part + 1e-6 ? b : a)) : null;
}
