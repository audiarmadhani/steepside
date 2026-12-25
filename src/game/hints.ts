import { REACH } from "../sim/skater";
import { type Race } from "../sim/race";
import type { Event, Skater } from "../sim/skater";
import type { Controls } from "./controls";
import type { Save } from "./save";

interface Here { race: Race; me: Skater; s: number; lat: number; learnt: (id: string) => boolean; now: Set<string>; held: Controls["input"]; back: boolean; ramp: boolean; straight: boolean; open: boolean; /** Metres that what a hint is about has to be away: far enough to read it first. */ lead: number }
/** `need` is the moment at which it helps to know, `done` is having done it. Seconds in `long` are how long it has to be done for. Without `text` it is never spoken of: something else on the screen shows it. */
interface Hint { id: string; need?: (h: Here) => boolean; done: (h: Here) => boolean; long?: number; text?: (k: Controls) => string }
const FLIPS = /flip|shove-it/i, SPIN = /^\d+$/;
/** So many in one race, so many seconds apart, and none for longer than that. */
export const MOST = 5, APART = 6, STAY = 5;
/** Who rides next to you, close enough to be shoved: -1 on the left, 1 on the right, 0 nobody. */
export function beside(race: Race, reach = REACH): number {
  const me = race.skaters[0], a = me.spots[me.route]; let best = 0, far = reach; if (me.mode === "bail") return 0;
  for (const o of race.skaters.slice(1)) { if (o.route !== me.route || o.mode === "bail" || Math.abs(o.y - me.y) > 1.2) continue; const b = o.spots[o.route], l = b.lat - a.lat; if (Math.hypot(b.s - a.s, l) < reach && Math.abs(l) < far) { far = Math.abs(l); best = Math.sign(l) || 1; } } return best;
}
/** True once the next side way can't be reached any more from here: a fast rider has to turn earlier, and so has one on the far side. tools/sim-late.ts holds it against real attempts. */
export function late(race: Pick<Race, "course" | "terrain">, i: number, me: Pick<Skater, "spots" | "speed"> = (race as Race).skaters[0]): boolean { const { s, lat } = me.spots[0]; return s + me.speed * 0.3 + Math.max(0, 3 - lat * race.terrain.mouths[i].side) * 0.9 > race.course.forks[i].from + 7; }
/** The most useful first. Read in passing, so: short. */
const HINTS: Hint[] = [
  { id: "shove", done: ({ now }) => now.has("shove") },
  { id: "steer", need: ({ race }) => race.clock < 1, done: ({ race, held }) => race.clock > 0 && Math.abs(held.x) > 0.3, long: 0.4, text: (k) => `${k.pad ? k.key("steer") : k.key("left", "right")} to steer` },
  { id: "tuck", need: ({ race, me, straight }) => race.clock > 4 && straight && me.tuck < 0.3 && me.mode === "ground", done: ({ me }) => me.tuck > 0.7, long: 0.8, text: (k) => `Hold ${k.key("tuck")} to go faster` },
  { id: "jump", need: ({ ramp }) => ramp, done: ({ now }) => now.has("pop"), text: (k) => `Hold ${k.key("jump")}, let go at the edge to jump` },
  { id: "boost", need: ({ race, me, straight }) => race.clock > 7 && me.boost > 0.28 && !me.boosting && straight && me.mode === "ground", done: ({ me }) => me.boosting, long: 0.4, text: (k) => `Hold ${k.key("boost")} to boost` },
  { id: "trick", need: ({ ramp, learnt }) => ramp && learnt("jump"), done: ({ now }) => now.has("trick"), text: (k) => `In the air: ${k.key("flip")} flips, ${k.key("grab")} grabs` },
  { id: "slide", need: ({ race, me, s, lead }) => { if (me.route || me.speed < 15 || me.mode !== "ground") return false; for (let d = Math.max(16, lead); d < 52; d += 6) if (Math.abs(race.course.main.near(s + d).curve) > 0.0155) return true; return false; }, done: ({ me }) => Math.abs(me.slide) > 0.7, long: 0.3, text: (k) => `Hold ${k.key("brake")} and steer to slide round the bend` },
  { id: "rail", need: ({ race, me, s, lat, lead }) => me.mode === "ground" && race.course.rails.some((r) => r.route === me.route && r.s0 - s > lead && r.s0 - s < 46 && Math.abs(r.lat - lat) < 3.2), done: ({ now }) => now.has("grind"), text: (k) => `Jump and hold ${k.key("grind")} to grind the rail` },
  { id: "spin", need: ({ ramp, learnt }) => ramp && learnt("trick"), done: ({ now }) => now.has("spin"), text: (k) => `In the air, hold ${k.key("jump")} and steer to spin` },
  { id: "manual", need: ({ race, me, open, straight, learnt }) => race.clock > 25 && open && straight && me.mode === "ground" && !me.manual && learnt("trick"), done: ({ me }) => me.manual, long: 0.5, text: (k) => `Hold ${k.key("grab")} for a manual, on two wheels` },
  { id: "back", need: ({ race, me, straight }) => race.clock > 40 && straight && race.skaters.some((o, i) => i > 0 && me.progress - o.progress > 4 && me.progress - o.progress < 16), done: ({ back }) => back, long: 0.2, text: (k) => `${k.key("back")} looks back` },
];

/** Says what a button does where it is needed, until it has been done once. */
export class Hints {
  private box = document.querySelector("#hint") as HTMLElement; private on: Hint | null = null; private t = 0; private rest = 0; private said = new Set<string>(); private long = new Map<string, number>(); private now = new Set<string>(); private told = 0; private html = ""; private happy = 0;
  constructor(readonly controls: Controls, readonly save: Save) {}
  start() { this.on = null; this.t = this.rest = this.happy = this.told = 0; this.said.clear(); this.long.clear(); this.now.clear(); this.box.className = ""; }
  /** What the player has just done. */
  event(e: Event) { if (e.kind === "trick") this.now.add(SPIN.test(e.name) ? "spin" : FLIPS.test(e.name) || /indy|melon|stalefish|grab/i.test(e.name) ? "trick" : ""); else if (e.kind !== "shove" || e.hit) this.now.add(e.kind); }
  private say(html: string) { if (html !== this.html) this.box.innerHTML = this.html = html; }
  /** `busy`: something else is being said, or a combo runs. */
  update(dt: number, race: Race, holding: number, riding: boolean, busy = false) {
    if (holding > 0.08 && riding) { this.say(`Keep holding ${this.controls.key("again")} to start again`); this.box.className = "on"; this.on = null; this.rest = 1; return; }
    const me = race.skaters[0], { s, lat } = me.spots[me.route], c = race.course, R = c.routes[me.route], seen = this.save.data.seen; if (me.finished) { this.box.className = ""; return; }
    const lead = this.on ? 6 : Math.max(6, me.speed * 1.4), h: Here = { race, me, s, lat, lead, now: this.now, held: this.controls.input, back: this.controls.back, learnt: (id) => seen.includes(id), ramp: me.mode === "ground" && c.ramps.some((r) => r.route === me.route && r.s - s > lead && r.s - s < 48 && Math.abs(r.lat - lat) < r.half + 2.4), straight: Math.max(Math.abs(R.near(s + 12).curve), Math.abs(R.near(s + 35).curve)) < 0.009, open: !c.ramps.some((r) => r.route === me.route && r.s - s > -4 && r.s - s < 60) };
    if (race.clock > 0 && me.mode !== "bail") for (const q of HINTS) { if (seen.includes(q.id) || !q.done(h)) continue; const t = (this.long.get(q.id) ?? 0) + dt; this.long.set(q.id, t); if (t >= (q.long ?? 0)) { this.save.learnt(q.id); if (this.on === q) { this.happy = 1.1; this.box.className = "on done"; } } }
    this.now.clear(); this.rest -= dt; this.t += dt;
    if (this.happy > 0) { if ((this.happy -= dt) <= 0) this.drop(); return; }
    // Nobody reads while falling, flying or in the middle of a combo.
    const hands = busy || me.mode !== "ground" || me.manual || me.combo.count > 0;
    if (this.on) { if (hands || this.t > STAY || (this.t > 2.2 && !this.on.need!(h))) this.drop(); else if ((this.t % 0.3) < dt) this.say(this.on.text!(this.controls)); return; }
    if (hands || this.rest > 0 || this.told >= MOST) return; const next = HINTS.find((q) => q.text && !seen.includes(q.id) && !this.said.has(q.id) && q.need!(h)); if (!next) return;
    this.on = next; this.t = 0; this.told++; this.said.add(next.id); this.say(next.text!(this.controls)); this.box.className = "on";
  }
  private drop() { this.on = null; this.rest = APART; this.happy = 0; this.box.className = ""; }
}
