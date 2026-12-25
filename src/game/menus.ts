import { type CourseInfo, listed, medalFor } from "../courses";
import { OUTFITS } from "../render/rider";
import type { Mood } from "../render/mood";
import { type Course, START } from "../sim/course";
import { clamp } from "../sim/math";
import { PEOPLE, type Race } from "../sim/race";
import { clock } from "./clock";
import type { Controls } from "./controls";
import { BOARDS, goals, howOf, idOf, type Item, KITS, nearest, real } from "./goals";
import type { Hud } from "./hud";
import { type Page, Panel, type Row } from "./panel";
import { calm, type Save } from "./save";
import type { Sound } from "./sound";
import type { Stage } from "./stage";

export type Mode = "menu" | "race" | "pause" | "over" | "watch" | "load";
/** What the menus may ask of the game. Everything is read when it is needed, since races and courses come and go. */
export interface Shell {
  readonly stage: Stage; readonly save: Save; readonly controls: Controls; readonly sound: Sound; readonly hud: Hud; readonly panel: Panel; readonly race: Race; readonly course: Course; readonly racing: boolean; readonly falls: number; readonly bestCombo: number; readonly lastRun: { place: number; time: number; score: number } | null; readonly preview: { who: string; board: string; kit: string };
  mode: Mode; chosen: CourseInfo;
  go(rivals: boolean): Promise<void>; open(): Promise<void>; line(rivals: boolean): Promise<void>; watch(): void; dress(): void; settings(size?: boolean): void; resume(): void; fresh(): void;
}
const el = <T extends HTMLElement>(q: string) => document.querySelector(q) as T, pct = (v: number) => (v < 0.01 ? "Off" : `${Math.round(v * 100)}%`), step = (v: number, d: number) => clamp(Math.round((v + d * 0.1) * 10) / 10, 0, 1), n3 = (n: number) => Math.round(n).toLocaleString("en"), whole = (t: number) => clock(t).replace(/\.00$/, "");
const NTH = ["", "First", "Second", "Third", "Fourth", "Fifth"], MEDALS = ["No medal", "Bronze", "Silver", "Gold"], RIVALS = ["Relaxed", "Even", "Fierce"], dots = (n: number, of: number) => `${"●".repeat(n)}<span class="dim">${"●".repeat(Math.max(0, of - n))}</span>`, first = (id: string) => PEOPLE.find((p) => p.id === id)!.name, pair = ([a, b]: [string, string]) => `<div>${a}<span>${b}</span></div>`;
const disc = (m: number, got = true) => `<i class="medal ${["", "bronze", "silver", "gold"][m]}${got ? "" : " no"}"></i>`;
/** How long a fall takes, lying down and getting up to speed again. */
const FALL = 2.3;

/** Every page there is. */
export class Menus {
  private sizes = new Map<string, string>(); private layer = 0; private pictured = ""; private rest = false;
  constructor(private readonly g: Shell) {}
  private get save() { return this.g.save; }
  /** The courses on offer, and the one in use even if it isn't on the list. */
  private shelf() { const c = this.g.stage.info; return listed.includes(c) ? listed : [...listed, c]; }
  private long(c: CourseInfo) { let t = this.sizes.get(c.id); if (!t) { const q = c === this.g.stage.info ? this.g.course : c.make(); this.sizes.set(c.id, (t = `${((q.finish - START) / 1000).toFixed(1)} km`)); } return t; }
  private forks(c: CourseInfo) { return c === this.g.stage.info ? this.g.course.forks.length : this.save.at(c).forks; }
  private choose(d: number) { const l = this.shelf(); this.g.chosen = l[(l.indexOf(this.g.chosen) + d + l.length) % l.length]; this.long(this.g.chosen); }

  /** A still of the chosen course over the picture. Behind the home page only for as long as another one is standing there. */
  cover(on = this.g.chosen !== this.g.stage.info) {
    const box = el("#cover"), c = this.g.chosen; box.classList.toggle("on", on); if (!on || this.pictured === c.id) return; this.pictured = c.id; const l = box.children, a = l[(this.layer ^= 1)] as HTMLElement, b = l[this.layer ^ 1] as HTMLElement, m: Mood = c.mood, tint = (k: number) => `rgb(${m.air.colour.map((v) => Math.round(255 * clamp(v * k, 0, 1) ** 0.45)).join(" ")})`;
    // The colours of its air stand in until the picture has arrived, or for good if there is none.
    a.style.backgroundImage = `url(${import.meta.env.BASE_URL}courses/${c.id}.webp), linear-gradient(${tint(1)}, ${tint(0.25)})`; a.className = "on"; b.className = "";
  }
  private leave = () => void this.g.line(true).then(() => this.home());
  private menu() { const { g } = this; g.mode = "menu"; g.hud.show(false); document.body.classList.remove("play"); el("#watch").classList.remove("on"); g.sound.quiet(); g.sound.music?.mood(0); g.sound.music?.muffle(0); g.fresh(); }

  home(at = 0) {
    const { g, save } = this, best = () => save.at(g.chosen).best, d = save.data; this.menu(); Object.assign(g.preview, { who: d.who, board: d.board, kit: d.kit }); g.dress(); this.cover(); g.sound.place(g.chosen);
    g.panel.open({ name: "home", rows: [
      { label: "Race", act: () => void g.go(true) },
      { label: "Solo run", act: () => void g.go(false), note: () => (best() && save.ghost(g.chosen) ? `Chase the ghost of your best, ${clock(best()!)}.` : save.kept ? "The road to yourself. Your best run comes back as a ghost." : "The road to yourself.") },
      { label: "Course", value: () => g.chosen.name, change: (w) => { this.choose(w); this.cover(); g.sound.place(g.chosen); }, act: () => this.course() },
      { label: "Rider", value: () => first(d.who), change: (w) => this.rider(w, true), act: () => this.riders() },
      { label: "Controls", act: () => this.keys(() => this.home(4)), minor: true }, { label: "Settings", act: () => this.settings(() => this.home(5)), minor: true },
    ], note: () => [!save.kept ? "Progress can't be saved in this window." : "", !d.runs ? `First to the bottom wins. ${g.controls.pad ? g.controls.key("steer") : g.controls.key("left", "right")} steer, ${g.controls.key("jump")} jumps.` : best() ? `${disc(save.medal(g.chosen), save.medal(g.chosen) > 0)}Best run ${clock(best()!)}` : `${g.chosen.sort}, ${this.long(g.chosen)}`].filter(Boolean).join("<br>") }, at);
  }

  /** Choosing a course: its picture fills the window, left and right turn to the next. */
  course(back: () => void = () => this.home(2)) {
    const { g, save } = this, was = g.chosen, show = () => { this.cover(true); g.sound.place(g.chosen); }, turn = (w: number) => { this.choose(w); show(); }, at = () => save.at(g.chosen), l = this.shelf(); show(); this.long(g.chosen);
    g.sound.music?.mood(1); for (const c of l) new Image().src = `${import.meta.env.BASE_URL}courses/${c.id}.webp`;
    g.panel.open({ name: "course", get title() { return g.chosen.name; }, lead: () => `${g.chosen.sort}<small>${g.chosen.line}</small>`, tableKind: "sum",
      table: () => { const c = g.chosen, t = at(), m = t.medal, n = this.forks(c); return `<div class="medals">${[1, 2, 3].map((k) => `<span class="${m >= k ? "got" : ""}">${disc(k, m >= k)}${MEDALS[k]}<b>${whole(c.medals[3 - k])}</b></span>`).join("")}</div>` + ([[this.long(c), `Difficulty ${dots(c.difficulty, 3)}`], ["Best time", t.best ? clock(t.best) : "None yet"], ...(t.runs ? [["Best place", t.place ? `${NTH[t.place]}${t.wins > 1 ? `, won ${t.wins} times` : ""}` : "Not raced yet"], ["Best score", n3(t.score)]] : []), ...(n && t.runs ? [["Side ways found", `${t.ways.length} of ${n}`]] : [])] as [string, string][]).map(pair).join(""); },
      rows: [
        { label: "Race", act: () => void g.go(true) }, { label: "Solo run", act: () => void g.go(false) },
        { label: "Rivals", value: () => RIVALS[save.data.rivals], change: (w) => { save.data.rivals = ((save.data.rivals + w + 3) % 3) as 0 | 1 | 2; save.write(); }, note: () => ["They wait for you when you fall behind.", "They ride about as well as you do.", "They wait for nobody."][save.data.rivals] },
        { label: "Back", act: () => { g.chosen = was; back(); }, minor: true },
      ], turn: l.length > 1 ? turn : undefined, strip: () => (l.length > 1 ? l.map((c, i) => `<button data-i="${i}" tabindex="-1" class="${c === g.chosen ? "on" : ""}"><i style="background-image:url(${import.meta.env.BASE_URL}courses/${c.id}.webp)"></i>${save.medal(c) ? disc(save.medal(c)) : ""}${c.name}</button>`).join("") : ""), pick: (i) => { g.chosen = l[i]; show(); }, note: () => (l.length > 1 ? `${g.controls.pad ? g.controls.key("prev", "next") : "<kbd>◂</kbd> <kbd>▸</kbd>"} other courses` : ""), back: () => { g.chosen = was; back(); } } as Page);
  }

  private table(): [string, string][] {
    const k = this.g.controls, q = (...n: Parameters<Controls["key"]>) => k.key(...n), steer = k.pad ? q("steer") : `${q("left", "right")} or arrows`;
    return [["Steer", steer], ["Crouch for speed", q("tuck")], ["Brake", q("brake")], ["Slide round a bend", `${q("brake")} + steer`], ["Jump: hold, let go", q("jump")], ["Clean landing, for speed", `let go of ${q("jump")} as you land`], ["Flip, a direction changes it", q("flip")], ["Grab in the air", q("grab")], ["Manual (two wheels)", `${q("grab")} on the ground`], ["Spin", `${q("jump")} + steer in the air`], ["Grind a rail", q("grind")], ["Boost, filled by tricks", q("boost")], k.pad ? ["Shove whoever is beside you", q("shoveL")] : ["Shove left, right", q("shoveL", "shoveR")], ["Look back", q("back")], ...(k.pad ? [] : [["Start again: hold", q("again")] as [string, string]]), ["Pause", q("pause")]];
  }
  keys(back: () => void) { this.g.panel.open({ name: "keys", title: "Controls", tableKind: "keys", table: () => this.table().map(pair).join(""), rows: [{ label: "Back", act: back }], back }); }
  settings(back: () => void) {
    const { g } = this, s = this.save.data.settings, on = (v: boolean | null) => ((v ?? !calm()) ? "On" : "Off"), auto = (v: boolean | null) => () => (v === null && calm() ? "Off because your system asks for less motion." : "");
    g.panel.open({ name: "settings", title: "Settings", rows: [
      { label: "Sound", value: () => pct(s.sound), change: (d) => { s.sound = step(s.sound, d); g.settings(); } }, { label: "Music", value: () => pct(s.music), change: (d) => { s.music = step(s.music, d); g.settings(); } },
      { label: "Sharpness", value: () => ({ auto: "Automatic", high: "High", low: "Low" })[s.sharp], change: (d) => { const a = ["auto", "high", "low"] as const; s.sharp = a[(a.indexOf(s.sharp) + d + 3) % 3]; g.settings(true); }, note: () => "Automatic draws less finely when the machine can't keep up." },
      { label: "Motion blur", value: () => on(s.blur), change: () => { s.blur = !(s.blur ?? !calm()); g.settings(); }, note: auto(s.blur) }, { label: "Camera shake", value: () => on(s.shake), change: () => { s.shake = !(s.shake ?? !calm()); g.settings(); }, note: auto(s.shake) },
      { label: "Back", act: back },
    ], back });
  }

  private rider(d: number, keep = false) { const { g, save } = this, i = PEOPLE.findIndex((p) => p.id === g.preview.who); g.preview.who = PEOPLE[(i + d + PEOPLE.length) % PEOPLE.length].id; if (keep) { save.data.who = g.preview.who; save.write(); } g.dress(); }
  /** The page is called "rider" and its row "Board": the picture behind the menu looks at both. */
  riders(at = 0) {
    this.cover(false); const { g, save } = this, p = g.preview, back = () => { const d = save.data; d.who = p.who; if (save.has("board", p.board)) d.board = p.board; if (save.has("kit", p.kit)) d.kit = p.kit; save.write(); void g.line(true).then(() => this.home(3)); }, me = () => PEOPLE.find((q) => q.id === p.who)!;
    const bar = (n: string, k: "speed" | "turn" | "pop" | "balance") => { const all = PEOPLE.map((q) => q.skill[k]), lo = Math.min(...all); return pair([n, dots(clamp(2 + Math.round(((me().skill[k] - lo) / (Math.max(...all) - lo)) * 3), 2, 5), 5)]); };
    const thing = (label: string, l: Item[], k: "board" | "kit"): Row => { const it = () => l.find((i) => i.id === p[k]) ?? l[0], open = () => save.has(k, p[k]); return { label, value: () => it().name, colour: () => it().colour ?? (k === "board" ? OUTFITS[p.who].board : null), shut: () => !open(), change: (d) => { p[k] = l[(l.indexOf(it()) + d + l.length) % l.length].id; g.dress(); }, note: () => { if (open()) return ""; return `Locked. ${howOf(it())}.<br>${cap(it().at?.(save.data).say ?? "")}`; } }; }, all = goals(), got = () => all.filter((i) => save.data.got.includes(idOf(i))).length;
    g.panel.open({ name: "rider", right: true, get title() { return me().name; }, lead: () => me().line, tableKind: "sum", table: () => bar("Speed", "speed") + bar("Turning", "turn") + bar("Jump", "pop") + bar("Balance", "balance"), rows: [
      { label: "Rider", value: () => me().name.split(" ")[0], change: (d) => this.rider(d) }, thing("Board", real(BOARDS), "board"), thing("Clothes", real(KITS), "kit"),
      { label: "Goals", value: () => `${got()} of ${all.length}`, act: () => this.goals(() => this.riders(3)) }, { label: "Done", act: back, note: () => (save.has("board", p.board) && save.has("kit", p.kit) ? "" : "Locked things won't be used.") },
    ], back } as Page, at);
  }
  /** The three that are closest, then the rest in a line each, then what is done. */
  goals(back: () => void) {
    const d = this.save.data, all = goals(), done = all.filter((i) => d.got.includes(idOf(i))), open = all.filter((i) => !done.includes(i)).map((i) => ({ i, a: i.at!(d) })).sort((p, q) => q.a.part - p.a.part), dot = (i: Item) => `<i style="background:${i.colour}"></i>`;
    const near = open.slice(0, 3).map(({ i, a }) => `<div>${dot(i)}<b>${i.name}</b><span>${howOf(i)}</span><em>${cap(a.say)}</em><u style="--k:${clamp(a.part, 0, 1).toFixed(2)}"></u></div>`).join(""), rest = open.slice(3).map(({ i }) => `<div>${dot(i)}<b>${i.name}</b><span>${howOf(i)}</span></div>`).join("");
    this.g.panel.open({ name: "goals", title: "Goals", lead: () => (open.length ? "Boards and clothes to earn. These are closest:" : "Everything is yours. Well ridden."), tableKind: "goals", table: () => (near ? `<section class="near">${near}</section>` : "") + (rest ? `<section>${rest}</section>` : "") + (done.length ? `<h3>Yours, ${done.length} of ${all.length}</h3><p>${done.map((i) => `<span>${dot(i)}${i.name}</span>`).join("")}</p>` : ""), rows: [{ label: "Back", act: back }], back });
  }

  pause(why = "") {
    const { g } = this; if (g.mode !== "race") return; g.mode = "pause"; g.hud.show(false); g.sound.quiet(); g.sound.cue("pause"); g.sound.music?.muffle(0.8); document.body.classList.remove("play"); const again = () => { g.panel.close(); g.sound.cue("resume"); g.resume(); };
    const show = (at = 0) => g.panel.open({ name: "pause", title: "Paused", lead: () => why, rows: [{ label: "Carry on", act: again }, { label: "Start again", act: () => void g.go(g.racing) }, { label: "Controls", act: () => this.keys(() => show(2)), minor: true }, { label: "Settings", act: () => this.settings(() => show(3)), minor: true }, { label: "Leave", act: this.leave, minor: true }], back: again }, at); show();
  }

  /** Why it went the way it did, in one line. */
  private why(): string {
    const { g } = this, me = g.race.finishes.find((f) => f.who === 0), r = g.lastRun!, out: string[] = [], name = (i: number) => g.race.people[i].name.split(" ")[0], spare = g.race.skaters[0].boost; if (!me) return "";
    if (g.racing) { const at = g.race.finishes.indexOf(me), up = g.race.finishes[at - 1], down = g.race.finishes[at + 1]; if (up) out.push(`${(me.time - up.time).toFixed(2)} behind ${name(up.who)}.`); else if (down) out.push(`${(down.time - me.time).toFixed(2)} ahead of ${name(down.who)}.`); else out.push("Everybody else is still riding."); }
    if (g.falls) out.push(`${g.falls} fall${g.falls > 1 ? "s" : ""} cost about ${Math.round(g.falls * FALL)} s.`); else if (r.place > 1 && spare > 0.5) out.push(`${Math.round(spare * 100)}% of the boost was left over.`); else out.push("No falls."); return out.join(" ");
  }
  private against(): string { const o = this.save.last, t = this.g.lastRun!.time; if (o.was === null) return `${clock(t)}, your first time here`; const d = Math.abs(t - o.was).toFixed(2); return o.best ? `${clock(t)}, your best by ${d}` : `${clock(t)}, ${d} off your best`; }
  private standings() { const { g } = this; return g.race.order.map((i, k) => { const f = g.race.finishes.find((q) => q.who === i); return `<div class="${i ? "" : "me"}">${k + 1}<span>${g.race.people[i].name}</span><span>${f ? clock(f.time) : "still riding"}</span></div>`; }).join("") + `<div><i></i><span>Score ${n3(g.lastRun!.score)}</span><span>best combo ${n3(g.bestCombo)}</span></div>`; }

  /** After a race: how it went, then what it earned, then what next. Anything but 0 means coming back from the replay. */
  results(at = 0) {
    const { g, save } = this, fresh = g.mode === "race", o = save.last, r = g.lastRun!; if (fresh) { this.rest = !o.medal && !o.items.length; g.sound.quiet(); }
    g.mode = "over"; g.sound.music?.mood(1); g.controls.release(); g.hud.show(false); el("#watch").classList.remove("on"); document.body.classList.remove("play"); if (at) this.rest = true;
    const sum = () => ([["Score", n3(r.score)], ["Best combo", n3(g.bestCombo)], ["Medal", MEDALS[medalFor(g.stage.info, r.time)]]] as [string, string][]).map(pair).join(""), title = g.racing ? NTH[r.place] : clock(r.time), page = (rows: Row[], extra: Partial<Page>, row = 0) => g.panel.open({ name: "over", title, lead: () => `${g.racing ? this.against() : this.against().replace(/^[^,]*, /, "").replace(/^./, (c) => c.toUpperCase())}<small>${this.why()}</small>`, tableKind: g.racing ? "" : "sum", table: g.racing ? () => this.standings() : sum, rows, ...extra }, row);
    const after = (label = "Race again") => {
      const l = listed, i = l.indexOf(g.stage.info), next = l.length > 1 ? l[(i + 1) % l.length] : null, goal = nearest(save.data, g.stage.info), rows: Row[] = [
        ...(next ? [{ label: "Next course", value: () => next.name, act: () => { void g.line(true).then(() => { this.menu(); g.chosen = next; this.course(() => this.home()); }); } }] : []),
        { label: "Race again", act: () => void g.go(g.racing) }, { label: "Replay", act: () => g.watch() }, { label: "Goals", act: () => this.goals(() => after("Goals")), minor: true }, { label: "Menu", act: this.leave, minor: true } ]; if (!g.racing) rows.find((q) => q.label === "Race again")!.label = "Ride again";
      page(rows, { note: () => (goal ? `Next: <b>${goal.name}</b>. ${goal.how}.<br>${cap(goal.say)}.` : "Everything is yours. Well ridden."), back: this.leave }, Math.max(0, rows.findIndex((q) => q.label === label || (label === "Race again" && q.label === "Ride again"))));
    };
    if (this.rest) { after(at ? "Replay" : "Race again"); if (fresh || at) g.panel.hold(fresh ? 1.5 : 0.5, fresh ? 0.6 : 0.3); return; }
    const earned = () => {
      this.rest = true; const put = (k: "board" | "kit", id: string) => { save.data[k] = g.preview[k] = id; save.write(); g.dress(); }, one = o.items.length === 1 ? o.items[0] : null;
      // Of several, each is tried on where it is chosen.
      const rack = (k: "board" | "kit", all: Item[], l: Item[]): Row[] => { if (one || !l.length) return []; const was = all.find((i) => i.id === save.data[k]) ?? all[0], of = [was, ...l.filter((i) => i !== was)], at = () => of.find((i) => i.id === save.data[k])!; return [{ label: k === "board" ? "Board" : "Clothes", value: () => at().name, colour: () => at().colour ?? (k === "board" ? OUTFITS[g.preview.who].board : null), change: (d) => put(k, of[(of.indexOf(at()) + d + of.length) % of.length].id) }]; }; g.sound.cue(o.medal ? "medal" : "unlock");
      g.panel.open({ name: "earned", title: o.items.length + (o.medal ? 1 : 0) > 1 ? "All yours" : "Yours", tableKind: `earned${o.items.length + (o.medal ? 1 : 0) > 3 ? " many" : ""}`, table: () => (o.medal ? `<div>${disc(o.medal)}<b>${MEDALS[o.medal]}</b><span>${g.stage.info.name} in ${clock(r.time)}</span></div>` : "") + o.items.map((i) => `<div><i style="background:${i.colour}"></i><b>${i.name}</b><span>New ${i.kind}<u>. ✓ ${howOf(i)}</u></span></div>`).join(""), rows: [{ label: "Carry on", act: () => after() }, ...(one ? [{ label: one.kind === "board" ? "Ride it now" : "Wear it now", act: () => { put(one.kind === "board" ? "board" : "kit", one.id); after(); } }] : []), ...rack("board", BOARDS, o.items.filter((i) => i.kind === "board")), ...rack("kit", KITS, o.items.filter((i) => i.kind === "clothes"))], back: () => after() }); g.panel.hold(1, 0.5);
    };
    page([{ label: "Carry on", act: earned }], { back: earned }); g.panel.hold();
  }
}
const cap = (s: string) => s.replace(/^./, (c) => c.toUpperCase());
