import type { Event, Skater } from "../sim/skater";
import type { Race } from "../sim/race";
import { clamp } from "../sim/math";

export const clock = (t: number) => { const c = Math.floor(t * 100 + 1e-6); return `${Math.floor(c / 6000)}:${((c % 6000) / 100).toFixed(2).padStart(5, "0")}`; };
const ORD = ["", "st", "nd", "rd", "th", "th"], el = <T extends HTMLElement>(q: string) => document.querySelector(q) as T;
/** Everything drawn over the picture while racing. */
export class Hud {
  readonly root = el("#hud"); private place = el("#place"); private time = el("#time"); private speed = el("#speed b"); private fill = el("#boost i"); private boost = el("#boost"); private trick = el("#trick"); private names = el("#trick .names"); private score = el("#trick .score"); private call = el("#call"); private line = el("#line"); private dots: HTMLElement[] = []; private points = el("#points"); private bal = el("#balance"); private arrow = el("#balance i"); private way = el("#way"); private hide = 0; private callT = 0; private shown = new Map<HTMLElement, string>(); private ghostGap = el("#gap");
  private set(e: HTMLElement, s: string) { if (this.shown.get(e) !== s) { this.shown.set(e, s); e.innerHTML = s; } }
  show(on: boolean) { this.root.classList.toggle("on", on); }
  start(race: Race, colours: string[]) { this.line.querySelectorAll("em").forEach((d) => d.remove()); this.dots = race.people.map((p, i) => { const d = document.createElement("em"); d.style.background = colours[i]; d.title = p.name; if (!i) d.className = "me"; this.line.append(d); return d; }); this.trick.className = ""; this.call.className = ""; this.hide = this.callT = 0; this.ghostGap.textContent = ""; }
  say(text: string, kind = "", seconds = 1.1) { this.call.textContent = text; this.call.className = ""; void this.call.offsetWidth; this.call.className = `on ${kind}`; this.callT = seconds; }
  event(e: Event) {
    if (e.kind === "banked") { this.trick.className = "on won"; this.set(this.score, `+${e.points.toLocaleString("en")}`); this.hide = 1.1; } else if (e.kind === "lost") { this.trick.className = "on lost"; this.hide = 0.8; } else if (e.kind === "shove" && e.hit) this.say("Shove", "small", 0.7); else if (e.kind === "fork") this.say(["", "The Stairs", "The Rooftops", "The Canal"][e.route], "small", 1.4);
  }
  gap(seconds: number | null) { this.ghostGap.textContent = seconds === null ? "" : Math.abs(seconds) < 0.05 ? "0.0" : `${seconds > 0 ? "+" : "−"}${Math.abs(seconds).toFixed(1)}`; this.ghostGap.className = seconds !== null && seconds <= 0 ? "up" : ""; }
  update(race: Race, s: Skater, dt: number) {
    const place = race.order.indexOf(0) + 1, n = race.people.length; this.set(this.place, n > 1 && race.clock < 1.5 ? "" : n > 1 ? `${place}<sup>${ORD[place]}</sup><small>of ${n}</small>` : "Solo"); this.set(this.time, clock(Math.max(0, s.time))); this.set(this.speed, String(Math.round(s.speed * 3.6))); this.fill.style.transform = `scaleX(${s.boost.toFixed(3)})`; this.boost.classList.toggle("hot", s.boosting); this.boost.classList.toggle("ready", s.boost > 0.25); this.set(this.points, `${s.score.toLocaleString("en")} <small>points</small>`);
    const c = s.combo; if (c.count) { this.trick.className = "on"; this.set(this.names, c.names.slice(-4).join(" <span>+</span> ")); this.set(this.score, `${Math.round(c.points).toLocaleString("en")}${c.count > 1 ? ` <span>× ${(1 + (c.count - 1) * 0.5).toFixed(1)}</span>` : ""}`); this.hide = 0; } else if (this.hide > 0 && (this.hide -= dt) <= 0) this.trick.className = "";
    if (this.callT > 0 && (this.callT -= dt) <= 0) this.call.className = "";
    const b = s.mode === "grind" || s.manual; this.bal.classList.toggle("on", b); if (b) this.arrow.style.transform = `translateX(${(s.balance * 92).toFixed(1)}px)`;
    // Which side the next side way leaves on, for as long as there is time to take it.
    const f = s.route || s.mode === "bail" ? -1 : race.course.forks.findIndex((q) => s.progress > q.from - 85 && s.progress < q.from + 14); this.way.className = f < 0 ? "" : `on ${race.terrain.mouths[f].side < 0 ? "left" : "right"}`; if (f >= 0) this.set(this.way, race.course.forks[f].label);
    race.skaters.forEach((k, i) => { if (this.dots[i]) this.dots[i].style.left = `${(clamp(k.progress / race.course.finish, 0, 1) * 100).toFixed(2)}%`; });
  }
}
