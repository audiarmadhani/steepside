import type { Vector4 } from "three";
import type { Event, Skater } from "../sim/skater";
import type { Race } from "../sim/race";
import { clamp } from "../sim/math";
import { clock } from "./clock";
import { beside, late } from "./hints";
import { calm } from "./save";
import type { Cue } from "./sound";

export { clock };
const ORD = ["", "st", "nd", "rd", "th", "th"], el = <T extends Element = HTMLElement>(q: string) => document.querySelector(q) as T;
/** Seconds a combo waits on the ground before it is banked, unless the rider says otherwise; and how far before the line the final stretch begins. */
const WAIT = 0.75; export const LAST = 400;
/** Seconds between the player and somebody else. Whoever is home already is measured from their time to when the player should get there. */
export function apart(race: Race, who: number): number {
  const s = race.skaters[0], o = race.skaters[who], home = race.finishes.find((f) => f.who === who), togo = Math.max(0, race.course.finish - s.progress); if (home) return Math.max(0, s.time + togo / Math.max(7, s.speed) - home.time);
  const d = o.progress - s.progress; return Math.abs(d) / Math.max(7, d > 0 ? s.speed : o.speed);
}
/** Everything drawn over the picture while racing. The middle of the road stays free. */
export class Hud {
  readonly root = el("#hud"); private place = el("#place"); private time = el("#time"); private speed = el("#speed b"); private fill = el("#boost i"); private more = el("#boost u"); private boost = el("#boost"); private trick = el("#trick"); private names = el("#trick .names"); private score = el("#trick .score"); private left = el("#trick .left i"); private call = el("#call"); private small = el("#say"); private line = el("#line"); private dots: HTMLElement[] = []; private points = el("#points"); private bal = el("#balance"); private mark = el<SVGCircleElement>("#balance circle"); private keys = [...document.querySelectorAll<HTMLElement>("#balance kbd")]; private way = el("#way"); private side = el("#side"); private near = [...document.querySelectorAll<HTMLElement>("#near div")]; private ghostGap = el("#gap");
  private hide = 0; private callT = 0; private sayT = 0; private shown = new Map<HTMLElement, string>(); private people: { name: string; colour: string }[] = [];
  private stood = 0; private standing = 0; private next = 0; private rank = -1; private full = false; private had = 0; private won = 0; private wonT = 0; private dry = false; private pressed = false; private owed = 0; private lost = 0; private stretch = false; private warned = 0; private wheels = false; private closest = 0; private counted = 0; private flight: Animation | null = null; private whoosh = false;
  /** Where the rider is on screen: middle x and y from 0 to 1, and half a rider's height. Kept up to date by the camera. */
  at: Vector4 | null = null;
  /** What the buttons are called now, and what should be heard with what is seen. */
  name: (n: "left" | "right" | "shoveL" | "shoveR") => string = () => ""; cue: (c: Cue, pan?: number) => void = () => {};
  /** Whether the player has found out what a button does. Until then its name stands beside it. */
  knows: (id: string) => boolean = () => true; /** What the player holds, and whether they look back. */ held: { boost: boolean; back: boolean } = { boost: false, back: false };
  /** Something is being said already, so nothing else should be. */
  get busy() { return this.sayT > 0 || this.way.classList.contains("on") || !!this.trick.className; }
  /** Passes on what the player has just done. */
  also: (e: Event) => void = () => {};
  private set(e: HTMLElement, s: string) { if (this.shown.get(e) !== s) { this.shown.set(e, s); e.innerHTML = s; } }
  show(on: boolean) { this.root.classList.toggle("on", on); }
  start(race: Race, colours: string[]) {
    this.people = race.people.map((p, i) => ({ name: p.name.split(" ")[0], colour: colours[i] })); this.line.querySelectorAll("em").forEach((d) => d.remove()); this.dots = race.people.map((p, i) => { const d = document.createElement("em"); d.style.background = colours[i]; d.title = p.name; if (!i) d.className = "me"; this.line.append(d); return d; });
    this.land(); this.call.className = this.small.className = this.way.className = this.side.className = this.bal.className = this.more.className = ""; this.hide = this.callT = this.sayT = this.stood = this.standing = this.next = this.won = this.wonT = this.lost = this.warned = this.counted = this.closest = 0; this.owed = 0; this.stretch = this.wheels = this.whoosh = this.full = this.dry = this.pressed = false; this.score.classList.remove("tipped"); this.had = race.skaters[0].boost; this.ghostGap.textContent = ""; this.line.classList.remove("last"); this.root.classList.toggle("solo", race.people.length < 2); this.root.classList.remove("over"); for (const n of this.near) this.set(n, "");
  }
  /** Big words high up in the sky; `small` ones are smaller and calmer. */
  say(text: string, kind = "", seconds = 1.1) { const s = kind.startsWith("small"), e = s ? this.small : this.call; e.textContent = text; e.className = ""; void e.offsetWidth; e.className = `on ${kind}`; if (s) this.sayT = seconds; else this.callT = seconds; }
  /** Takes the trick off the screen at once. */
  private land() { this.flight?.cancel(); this.flight = null; this.owed = 0; this.trick.className = ""; this.hide = 0; }
  /** What was won flies up to the points, round the sign of a side way if there is one, and only counts once it is there. */
  private fly(points: number) {
    this.flight?.cancel(); this.owed = points; const a = this.score.getBoundingClientRect(), b = this.points.getBoundingClientRect(), x = b.right - b.width / 2 - a.left - a.width / 2, y = b.top - a.top, sign = this.way.matches(".on.left") ? this.way.getBoundingClientRect().right - a.left + 14 : 0, side = Math.max(x * 0.06, sign), at = (dx: number, h: number, size: number) => `translate(${dx}px, ${y * h}px) scale(${size})`;
    const f = (this.flight = this.trick.animate(calm() ? [{ opacity: 1 }, { opacity: 1 }] : [{ transform: "none", opacity: 1, offset: 0 }, { transform: "none", opacity: 1, offset: 0.4 }, { transform: at(side, 0.08, 0.9), opacity: 1, offset: 0.55 }, { transform: at(side + x * 0.1, 0.85, 0.65), opacity: 0.85, offset: 0.78 }, { transform: at(x, 1, 0.45), opacity: 0.2 }], { duration: 900 })); f.onfinish = () => { if (this.flight === f) { this.land(); this.points.classList.remove("up"); void this.points.offsetWidth; this.points.classList.add("up"); } };
  }
  event(e: Event) {
    this.also(e);
    if (e.kind === "banked") { if (e.points) { this.trick.className = "on won"; this.set(this.names, ""); this.set(this.score, `+${e.points.toLocaleString("en")}`); this.fly(e.points); } } else if (e.kind === "lost") { this.flight?.cancel(); this.flight = null; this.trick.className = "on lost"; this.hide = 0.8; }
    else if (e.kind === "tip") { this.score.classList.remove("tipped"); void this.score.offsetWidth; this.score.classList.add("tipped"); } else if (e.kind === "fork" && e.route) this.cue("side"); else if (e.kind === "near") { if (e.side) this.cue("near", Math.sign(e.side) * 0.7); else this.whoosh = true; }
  }
  gap(seconds: number | null) { this.ghostGap.textContent = seconds === null ? "" : Math.abs(seconds) < 0.05 ? "0.0" : `${seconds > 0 ? "+" : "−"}${Math.abs(seconds).toFixed(1)}`; this.ghostGap.className = seconds !== null && seconds <= 0 ? "up" : ""; }

  update(race: Race, s: Skater, dt: number) {
    const place = race.order.indexOf(0) + 1, n = race.people.length, going = race.clock > 1.5 && !s.finished, togo = race.course.finish - s.progress;
    this.set(this.place, n < 2 || race.clock < 1.5 ? "" : `${place}<sup>${ORD[place]}</sup>`); this.set(this.time, clock(Math.max(0, s.time))); this.set(this.speed, String(Math.round(s.speed * 3.6)));
    // A place counts once it has been held for a moment, or two riders side by side would make it blink.
    if (n > 1 && going) { if (!this.stood) this.stood = place; if (place === this.stood) this.standing = 0; else if ((this.standing += dt) > 0.35) { const up = place < this.stood; this.stood = place; this.standing = 0; this.place.classList.remove("up", "down"); void this.place.offsetWidth; this.place.classList.add(up ? "up" : "down"); this.cue(up ? "gain" : "loss"); } }
    if (this.callT > 0 && (this.callT -= dt) <= 0) this.call.className = ""; if (this.sayT > 0 && (this.sayT -= dt) <= 0) this.small.className = "";
    this.boosting(s, dt); this.tricks(s, dt); this.balance(s, dt); this.rivals(race, s, dt, going);
    const total = Math.max(this.counted, s.score - this.owed); this.counted += (total - this.counted) * Math.min(1, dt * 14); if (total - this.counted < 1) this.counted = total; this.set(this.points, `${Math.round(this.counted).toLocaleString("en")} <small>points</small>`);
    // Which side the next side way leaves on, from well before until it can't be reached any more.
    const T = race.terrain.mouths, f = s.route || s.mode === "bail" || s.finished || this.held.back ? -1 : race.course.forks.findIndex((q, i) => s.progress > q.from - 115 && !late(race, i)); this.way.classList.toggle("on", f >= 0); if (f >= 0) { const m = Math.round((race.course.forks[f].from - s.progress) / 10) * 10; this.way.classList.toggle("left", T[f].side < 0); this.way.classList.toggle("right", T[f].side >= 0); this.set(this.way, `${race.course.forks[f].label}<small>${m > 0 ? `${m} m` : ""}</small>`); }
    if (going && togo < LAST && !this.stretch) { this.stretch = true; this.line.classList.add("last"); this.say(`Last ${LAST} m`, "small", 1.6); this.cue("final"); }
    const r = race.course.routes[s.route].near(s.spots[s.route].s), v = s.vx * r.fx + s.vz * r.fz; this.lost = going && s.mode === "ground" && v < -1.5 ? this.lost + dt : 0; if (this.lost > 0.6) { this.lost = 0.3; this.say("Wrong way", "small bad", 0.7); }
    if (s.finished && !this.root.classList.contains("over")) { this.root.classList.add("over"); this.way.className = this.side.className = this.bal.className = this.small.className = ""; }
  }
  private boosting(s: Skater, dt: number) {
    // As in the ride: once empty it needs a little in it before it starts again.
    const b = s.boost, up = b - this.had; this.dry = b <= 0.01 || (this.dry && b < 0.08); this.fill.style.transform = `scaleX(${b.toFixed(3)})`; this.boost.classList.toggle("hot", s.boosting); this.boost.classList.toggle("ready", !this.dry); this.root.classList.toggle("new", !this.knows("boost"));
    const press = this.held.boost && !this.pressed; this.pressed = this.held.boost; if (press && this.dry && !s.finished) { this.boost.classList.remove("no"); void this.boost.offsetWidth; this.boost.classList.add("no"); this.cue("refuse"); }
    // The piece that was just won, always at the end of what is there.
    if (up > 0.015) { if (this.wonT <= 0) this.won = 0; this.won += up; this.wonT = 1.3; } else if (this.wonT > 0) this.wonT -= dt; const w = Math.min(this.won, b), on = this.wonT > 0 && !s.boosting; this.more.classList.toggle("on", on); if (on) { this.more.style.left = `${((b - w) * 100).toFixed(1)}%`; this.more.style.width = `${(w * 100).toFixed(1)}%`; } else if (s.boosting) this.wonT = 0;
    // What fills it has its own sound.
    if (b >= 0.995 && !this.full) { this.full = true; if (!this.flight) this.cue("full"); } else if (b < 0.9) this.full = false; if (b <= 0.01 && this.had > 0.01) this.cue("empty"); this.had = b;
  }
  private tricks(s: Skater, dt: number) {
    const c = s.combo; if (s.finished && !this.flight && this.trick.className) this.land();
    if (c.count && !s.finished) {
      this.flight?.cancel(); this.flight = null; this.owed = this.hide = 0; this.trick.className = "on"; const many = new Map<string, number>(); for (const q of c.names) { const k = many.get(q) ?? 0; many.delete(q); many.set(q, k + 1); }
      this.set(this.names, [...many].slice(-2).map(([q, k]) => (k > 1 ? `${q} ×${k}` : q)).join("<br>")); this.set(this.score, `${Math.round(c.points).toLocaleString("en")}${c.count > 1 ? ` <span>× ${(1 + (c.count - 1) * 0.5).toFixed(1)}</span>` : ""}`);
      const wait = (s as { patience?: number }).patience ?? WAIT; this.left.style.transform = `scaleX(${s.mode === "ground" && !s.manual ? clamp(1 - c.idle / wait, 0, 1).toFixed(3) : 1})`;
    } else if (this.hide > 0 && (this.hide -= dt) <= 0) this.land();
  }
  private balance(s: Skater, dt: number) {
    const on = (s.mode === "grind" || s.manual) && !s.finished, b = s.balance, near = Math.abs(b); this.bal.classList.toggle("on", on); if (s.manual && !this.wheels) this.cue("manual"); this.wheels = s.manual; this.warned = Math.max(0, this.warned - dt); if (!on) return;
    // Along the arc under the board. It stands beside the feet, wherever the camera has them.
    const t = (b + 1) / 2, x = -92 + 184 * t, y = -8 * (1 - t) ** 2 + 104 * t * (1 - t) - 8 * t * t; this.mark.setAttribute("cx", x.toFixed(1)); this.mark.setAttribute("cy", y.toFixed(1)); this.bal.classList.toggle("bad", near > 0.6);
    const a = this.at, w = innerWidth, h = innerHeight, k = near > 0.6 && !calm() ? (near - 0.6) * 11 : 0, j = (n: number) => Math.sin(performance.now() * n) * k; if (a) this.bal.style.transform = `translate(${(clamp(a.x, 0.2, 0.8) * w + j(0.071)).toFixed(1)}px, ${(Math.min(h * 0.9, (1 - a.y + a.z * 1.05) * h) + j(0.093)).toFixed(1)}px)`;
    this.set(this.keys[0], this.name("left")); this.set(this.keys[1], this.name("right")); this.keys[0].classList.toggle("now", b > 0.3); this.keys[1].classList.toggle("now", b < -0.3); if (near > 0.62 && !this.warned) { this.warned = near > 0.82 ? 0.16 : 0.3; this.cue("tip", Math.sign(b) * 0.5); }
  }
  constructor() { addEventListener("resize", () => { this.wide = 0; }); }
  /** Asking for it makes the browser lay out the page, so it is asked once. */
  private wide = 0;
  private rivals(race: Race, s: Skater, dt: number, going: boolean) {
    if (this.whoosh) { this.whoosh = false; let far = 9, pan = 0; const { s: at, lat } = s.spots[s.route]; for (const o of [...race.terrain.blocks(s.route), ...(s.route ? [] : race.traffic.cars)]) { const d = Math.abs(o.s - at) + Math.abs(o.lat - lat); if (d < far) { far = d; pan = Math.sign(o.lat - lat); } } this.cue("near", pan * 0.7); }
    if (race.people.length < 2) return;
    // On the line everybody has a place of their own, also side by side.
    const W = (this.wide ||= this.line.clientWidth) || 1, gap = 15, x = race.skaters.map((k) => clamp(k.progress / race.course.finish, 0, 1) * W), order = x.map((_, i) => i).sort((a, b) => x[a] - x[b] || b - a), me = order.indexOf(0); for (let i = me + 1; i < order.length; i++) x[order[i]] = Math.max(x[order[i]], x[order[i - 1]] + gap); for (let i = me - 1; i >= 0; i--) x[order[i]] = Math.min(x[order[i]], x[order[i + 1]] - gap); this.dots.forEach((d, i) => { d.style.transform = `translateX(${x[i].toFixed(1)}px)`; });
    const now = race.order.indexOf(0); if (now !== this.rank) { this.rank = now; this.next = 0; } if ((this.next -= dt) <= 0) {
      this.next = 0.2; const p = now, text = (who: number | undefined, ahead: boolean) => { const t = who === undefined || !going ? 99 : apart(race, who); return t > (ahead ? 9.9 : 3) ? "" : `<b>${ahead ? "▴" : "▾"}</b><i style="background:${this.people[who!].colour}"></i>${this.people[who!].name} <b>${t < 0.1 ? "level" : `${t.toFixed(1)} s`}</b>`; };
      // Whoever is behind only matters once they are close.
      const [a, b] = [text(race.order[p - 1], true), text(race.order[p + 1], false)]; this.set(this.near[0], a || b); this.set(this.near[1], a ? b : "");
    }
    const b = going ? beside(race) : 0; this.closest = Math.max(0, this.closest - dt); this.side.classList.toggle("on", !!b); if (b && this.at) { this.side.classList.toggle("left", b < 0); this.set(this.side, `<kbd>${this.name(b < 0 ? "shoveL" : "shoveR")}${this.knows("shove") ? "" : " shove"}</kbd>`); this.side.style.transform = `translate(${Math.min(innerWidth - 46, Math.max(46, this.at.x * innerWidth + b * this.at.z * 1.5 * innerHeight)).toFixed(0)}px, ${((1 - this.at.y) * innerHeight).toFixed(0)}px)`; if (!this.closest) this.cue("close", b * 0.6); this.closest = 3; }
  }
}
