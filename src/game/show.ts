import "./show.css";
import { type PerspectiveCamera, Vector3 } from "three";
import { now as mood } from "../render/light";
import type { Pipeline } from "../render/pipeline";
import { clamp, ease, mix, smooth, wrap } from "../sim/math";
import { type Race, STEP } from "../sim/race";
import { type Event, noInput, type Skater } from "../sim/skater";
import type { Cars } from "../world/cars";
import type { Actor } from "./actor";
import { above, aim, type Around, judge } from "./aim";
import type { Hud } from "./hud";
import type { Loose } from "./loose";
import { Room } from "./room";
import type { Sound } from "./sound";
import type { Rolling, Sparks } from "./sparks";
import type { Spot, Tape } from "./tape";

/** What the show needs from the game. Most of it is replaced for every run, so it is asked for each time. */
export interface Crew { readonly race: Race; readonly cast: Actor[]; readonly tape: Tape; readonly cars: Cars; readonly loose: Loose; readonly camera: PerspectiveCamera; readonly pipe: Pipeline; readonly fx: Sparks; readonly sound: Sound; readonly hud: Hud; /** The picture is to be kept calm: no slow motion. */ readonly calm: boolean; /** The results table has news. */ news(): void; /** The replay is over. */ ended(): void }
type Kind = "low" | "long" | "side" | "crane" | "behind";
interface Shot { kind: Kind; hand: number; from: number; to: number; rate: number; /** Part of a longer look at one moment, and how far through it this is. */ joined: boolean }
interface View { p: Vector3; l: Vector3; fov: number }
const KINDS: Kind[] = ["low", "long", "side", "crane"], NOBODY = { cars: [], gone: new Set<number>() }, TALL = 1.55, none = noInput(), OPEN = { sea: 0, tunnel: 0 }, V = new Vector3(), W = new Vector3();

/** Everything after the race is decided: the line in slow motion, a photograph when it was close, the rider rolling to a stop, the place behind the results, and the replay. */
export class Show {
  phase: "" | "line" | "photo" | "roll" | "rest" | "replay" = ""; /** How fast time runs, 0 to 1. */ rate = 1; /** Metres along the main road of what is being shown. */ along = 0; cars: { x: number; y: number; z: number }[] = [];
  readonly log: { at: number; e: Event; i: number }[] = [];
  private t = 0; private held = 0; private room: Room | null = null; private shots: Shot[] = []; private n = 0; private at = 0; private told = 0; private replayed = 0; private view: View = { p: new Vector3(), l: new Vector3(), fov: 40 }; private hand = 1; private angle: number | null = null; private goal = 0; private looked = 0; private bad = 0; private rested = 0; private skipped = 0; private after = 0; private over = false; private still = 0; private left = 0; private photo: HTMLElement;
  constructor(private set: Crew) { this.photo = document.createElement("div"); this.photo.id = "photo"; document.body.append(this.photo); }
  /** A new run begins. */
  reset() { this.phase = ""; this.rate = 1; this.angle = null; document.body.classList.remove("ending"); this.log.length = 0; this.over = false; this.t = this.held = this.after = this.rested = this.skipped = this.left = 0; this.shots = []; this.room = null; this.photo.className = ""; this.set.pipe.tone = 1; }
  private get space() { return (this.room ??= new Room(this.set.race.terrain)); }
  /** The ride stands still for a moment, as when somebody is hit. */
  hold(seconds: number) { this.held = Math.max(this.held, seconds); }

  // ---- The line ----------------------------------------------------------
  /** How fast time runs for the ride: 1, or slower round the line. Call once a picture, before the ride moves. */
  pace(dt: number): number { return (this.rate = this.tempo(dt)); }
  private tempo(dt: number): number {
    const { race, calm } = this.set, me = race.skaters[0], c = race.course; if (this.held > 0) { this.held -= dt; return 0; }
    if (!this.phase) { if (me.finished || (race.clock > 0 && !me.route && me.mode !== "bail" && me.speed > 5 && c.finish - me.progress < me.speed * 0.09)) this.begin(); return 1; }
    this.t += dt; if (me.finished) this.after += dt; const close = this.phase === "line" ? this.rival() : null;
    if (this.phase === "line" && me.finished && this.t > (calm ? 0.5 : 0.95) && (!close || race.finishes.some((f) => f.who === close.who))) { if (close && close.gap < 0.3) this.snap(close); else this.roll(); }
    else if (this.phase === "photo" && this.t > 1.5) { this.photo.className = ""; this.set.pipe.tone = 1; this.roll(); }
    return this.phase === "line" ? (calm || (me.finished && this.t > 1.9) ? 1 : 0.24) : this.phase === "photo" ? 0 : 1;
  }
  private begin() {
    const { race, calm } = this.set, me = race.skaters[0], main = race.course.main, p = main.near(race.course.finish), a = me.spots[0].lat; this.phase = "line"; this.t = 0; document.body.classList.add("ending"); this.set.pipe.cut();
    // Far enough past the line that they come towards the camera, on the side they face, unless somebody else rides between.
    this.past = 1.2 + me.speed * (calm ? 0.5 : 0.2); const see = this.around(this.past), cost = (h: number) => { main.point(race.course.finish + this.past, h * this.out(p), V); return judge({ ...see, far: Math.hypot(V.x - see.x, V.z - see.z), tight: () => 0 }, Math.atan2(V.x - see.x, see.z - V.z)); }, l = cost(-1) + (a < 0 ? 0.4 : 0), r = cost(1) + (a > 0 ? 0.4 : 0); this.hand = r <= l ? 1 : -1;
  }
  private past = 1.2; private out(p: { half: number; walkL: number }) { return Math.min(p.half + p.walkL * 0.5, 4.6); }
  /** Which way the player's chest points, seen from above. */
  private chest(): number { const a = this.set.cast[0], r = a.rider.rig; V.set(0, 0, 1).applyQuaternion(r.q[r.at.chest]).transformDirection(a.rider.body.matrixWorld); return V.x * V.x + V.z * V.z < 0.04 ? a.heading : Math.atan2(V.x, -V.z); }
  /** Everything round the player that matters to a camera `far` metres away. Whoever is still rolling counts where they will stop. */
  private around(far: number): Around {
    const { race, cast } = this.set, main = race.course.main, me = race.skaters[0], a = cast[0].at, mine = me.finished ? this.stop(0) - me.spots[0].s : 0, spot = main.locate(a.x, a.z, me.spots[0].s).s, others: Around["others"] = race.skaters.flatMap((s, i) => { if (!i || !cast[i].group.visible) return []; const q = cast[i].at, d = this.stop(i) - s.spots[0].s - mine; if (s.route || d > 400 || (!s.finished && race.course.finish - s.progress > 60)) return []; const l = s.spots[0], at = clamp(l.s + d, 0, main.length), u = main.near(at).half; main.point(at, clamp(l.lat, -u, u), W); return [{ x: q.x, z: q.z, tx: W.x, tz: W.z }]; });
    return { x: a.x, z: a.z, chest: this.chest(), road: main.near(spot).heading, far, others, tight: (x, z) => { const q = main.locate(x, z, spot); return Math.abs(this.space.aside(0, q.s, q.lat, -1.2)) + Math.max(0, q.s - main.length + 3); }, hidden: (x, z) => { for (let i = 1; i < 6; i++) { const u = i / 6, X = mix(x, a.x, u), Z = mix(z, a.z, u); if (this.space.solid(NOBODY, [0], X, a.y + 0.75, Z, () => spot)) return true; } return false; } };
  }
  /** Whoever crosses the line within a third of a second of the player. */
  private rival(): { who: number; gap: number; ahead: boolean } | null {
    const { race } = this.set, me = race.skaters[0]; let best: { who: number; gap: number; ahead: boolean } | null = null; if (!me.finished) return null;
    race.skaters.forEach((s, i) => { if (!i) return; const f = race.finishes.find((q) => q.who === i), gap = f ? Math.abs(f.time - me.time) : race.clock - me.time + Math.max(0, race.course.finish - s.progress) / Math.max(4, s.speed); if (gap < 0.3 && s.mode !== "bail" && (!best || gap < best.gap)) best = { who: i, gap, ahead: !!f && f.time < me.time }; }); return best;
  }
  private snap(r: { who: number; gap: number; ahead: boolean }) { const { race, tape, hud } = this.set; this.phase = "photo"; this.t = 0; this.hand = Math.sin(this.chest() - race.skaters[0].yaw) < 0 ? -1 : 1; hud.show(false); this.still = clamp(tape.length - (race.clock - race.skaters[0].time + (r.ahead ? r.gap : 0)), 0, tape.length); const name = race.people[r.who].name.split(" ")[0], n = `${r.gap.toFixed(2)} s`; this.photo.innerHTML = `<b>${n}</b><span>${r.ahead ? `behind ${name}` : `ahead of ${name}`}</span>`; this.photo.className = "on still"; this.set.pipe.cut(); this.set.pipe.tone = 0.12; }
  private roll() {
    this.phase = "roll"; this.t = 0; const { race, hud } = this.set; hud.show(false); this.photo.innerHTML = `<b>${race.people.length > 1 ? ["", "First", "Second", "Third", "Fourth", "Fifth"][race.order.indexOf(0) + 1] : "Finish"}</b>`; this.photo.className = "on"; this.set.pipe.cut(); this.angle = null;
  }
  /** Moves round to the side the rider faces and stays there. When somebody comes to stand in the way it cuts to a free place. */
  private round(dt: number, far: number): number {
    const see = this.around(far); if (this.angle === null) { this.angle = this.goal = aim(see).angle; this.looked = this.bad = 0; }
    this.looked -= dt; if (this.looked <= 0) { this.looked = 0.25; const best = aim(see, this.goal); this.goal = best.angle; this.bad = judge(see, this.angle) > 5 && best.cost < 5 ? this.bad + 1 : 0; if (this.bad > 1) { this.angle = this.goal; this.bad = 0; this.set.pipe.cut(); } }
    return (this.angle += wrap(this.goal - this.angle) * (1 - Math.exp(-2.2 * dt)));
  }
  /** The rider has rolled out and it is time for the results. */
  get done() { return this.over || (this.phase === "roll" && this.t > 2.5); }
  /** Somebody pressed something afresh and wants to get on. `soft` is a button they may have pressed for the ride. */
  skip(soft = false): boolean { if (!this.phase || this.phase === "rest" || this.phase === "replay" || this.after < (soft ? 1.2 : 0.45)) return false; return (this.over = true); }

  /** Films the end of the race. False while the usual camera should. */
  film(dt = 0): boolean {
    this.spread(dt * this.rate); if (!this.phase) return false; const { race, cast, camera: c } = this.set, main = race.course.main, line = race.course.finish, me = race.skaters[0], a = cast[0].at, p = main.near(line); this.along = me.progress;
    if (this.phase === "line") { const at = line + this.past, lat = this.hand * this.out(p); main.point(at, lat, this.view.p); const l = this.view.l.set(a.x, a.y + 0.72, a.z), d = this.view.p.distanceTo(l); this.view.fov = clamp((Math.atan(TALL / (0.44 * 2 * d)) * 360) / Math.PI, 14, 62); this.view.p.y = Math.max(main.deck(at, lat) + 0.42, above(l.y, d, this.view.fov)); this.show(this.view, this.hand * 0.05); }
    else if (this.phase === "photo") {
      // The moment the first of them got there, straight across the line and wide enough for both.
      this.set.tape.play(this.still, cast, 0); const r = this.rival(), b = r ? cast[r.who].at : a, lat = this.hand * (p.half + Math.min(this.hand < 0 ? p.walkL : p.walkR, 1.6) - 0.5), sa = main.locate(a.x, a.z, line).s, sb = main.locate(b.x, b.z, line).s, at = (Math.min(sa, sb, line) + Math.max(sa, sb, line)) / 2, span = Math.max(3.6, Math.abs(sa - at) * 2 + 2.8, Math.abs(sb - at) * 2 + 2.8); main.point(at, lat, this.view.p); this.view.p.y = main.deck(at, lat) + 0.95; main.point(at, 0, this.view.l); this.view.l.y = main.height(at) + 0.72; const d = Math.max(2.5, Math.abs(lat - main.locate(a.x, a.z, line).lat)); this.view.fov = clamp((Math.atan(Math.max(span / c.aspect, 2.1) / 2 / d) * 360) / Math.PI, 14, 78); this.show(this.view); }
    else {
      // Round to the front while they roll to a stop; behind the results it stays there, with the way they came behind them.
      const rest = smooth(0, 1, this.rested / 2.2), k = smooth(0, 2.3, this.t), lead = clamp(me.speed * 0.09, 0, 1.6), far = mix(3, 3.9, k) + lead + rest * 0.7, h = this.round(dt, far) + (this.phase === "rest" ? Math.sin(this.rested * 0.16) * 0.08 : 0);
      const x = a.x + Math.sin(h) * far, z = a.z - Math.cos(h) * far, q = main.locate(x, z, me.spots[0].s), lat = q.lat + this.space.aside(0, q.s, q.lat, -0.6); main.point(q.s, lat, this.view.p); this.view.fov = mix(46, 42, k); const eye = a.y + mix(1.15, 1.08, rest); this.view.p.y = Math.min(Math.max(this.space.floor(0, q.s, lat) + 0.5, a.y + mix(0.6, 0.85, k), above(eye, far, this.view.fov, 0.38)), this.space.ceil(0, q.s, lat) - 0.4);
      // Next to the results there is only the right half of the picture for them.
      const w = W.set(a.x - this.view.p.x, 0, a.z - this.view.p.z).normalize(), off = rest * 1.25; this.view.l.set(a.x + w.z * off, eye, a.z - w.x * off); this.show(this.view);
    }
    return true;
  }
  /** Metres along the main road where somebody comes to a stop. The player always does so before the road ends, however fast they came. Rivals who would do so next to them or in front of the camera brake earlier, or roll on past it. */
  private stop(i: number): number {
    const { skaters: S, course: c } = this.set.race, at = (s: Skater) => Math.max(s.spots[0].s, s.finished ? 0 : c.finish), on = (s: Skater, room: number) => Math.min(Math.max(c.main.length - room, at(s)), at(s) + (s.speed * s.speed) / 15), mine = on(S[0], 20), to = i ? on(S[i], 12) : mine;
    if (!i || (!S[0].finished && c.finish - S[0].progress > 90)) return to; const back = mine - 6 - i * 0.7, past = Math.min(c.main.length - 12, mine + 8 + i * 0.7);
    return to <= back + 1.5 || to >= past ? to : back - at(S[i]) > (S[i].speed * S[i].speed) / 32 ? back : past;
  }
  /** Whoever would come to a stop beside, inside or in front of somebody else does so elsewhere, and steers a little to the side. */
  private spread(dt: number) {
    const S = this.set.race.skaters, main = this.set.race.course.main; for (const [i, s] of S.entries()) {
      if (!s.finished || s.route || (s.mode !== "ground" && s.mode !== "air")) continue; const air = s.mode === "air", me = s.spots[0], end = this.stop(i), way = end - me.s, natural = (s.speed * s.speed) / 15;
      if (way < natural - 0.3) s.speed -= clamp((s.speed * s.speed) / (2 * Math.max(way, 0.3)) - 3, 0, 18) * dt; else if (!air && way > 0.4 && way > natural + 0.3) s.speed += (s.speed < Math.min(5, Math.sqrt(6 * way)) ? 11 : clamp(7.5 - (s.speed * s.speed) / (2 * way), 0, 7.4)) * dt; s.speed = Math.max(0, s.speed); if (air) { const k = s.speed / Math.max(0.1, Math.hypot(s.vx, s.vz)); if (k < 1) { s.vx *= k; s.vz *= k; } } if (!i || air || s.speed < 2) continue;
      for (const [k, o] of S.entries()) { if (k === i || !o.finished || o.speed > s.speed) continue; const q = o.spots[0], gap = me.lat - q.lat, room = k ? 1.9 : 2.5; if (Math.abs(gap) > room || (Math.abs(end - this.stop(k)) > 5 && (q.s < me.s || q.s > end))) continue; const p = main.near(me.s); let side = gap < 0 ? -1 : 1; if (me.lat * side > p.half - 1) side = -side; s.x += p.rx * side * 3 * dt; s.z += p.rz * side * 3 * dt; break; }
    }
  }
  private show(v: View, roll = 0) { const c = this.set.camera; c.position.copy(v.p); c.up.set(0, 1, 0); c.lookAt(v.l); if (roll) c.rotateZ(roll); c.fov = v.fov; c.updateProjectionMatrix(); }

  // ---- Behind the results -------------------------------------------------
  /** Back to the finish, where the others arrive. */
  rest() { document.body.classList.remove("ending"); const { race, cast, pipe, loose, fx } = this.set; if (this.phase === "replay") { loose.reset(); fx.clear(); for (const [i, s] of race.skaters.entries()) { cast[i].reset(s); cast[i].update(s, race.terrain, 1, 0.016, null, false); } pipe.cut(); this.rested = Math.max(this.rested, 2.2); } else if (this.t < 2.3 || this.phase !== "roll") pipe.cut(); this.photo.className = ""; pipe.tone = 1; if (this.phase !== "roll") this.angle = null; this.phase = "rest"; this.rate = 1; this.t = 9; }
  private live(dt: number) {
    const { race, cast, cars, fx, loose, pipe, sound } = this.set, me = race.skaters[0], F = race.course.finish; this.rested += dt; const waiting = race.skaters.filter((s) => !s.finished), n = race.finishes.length;
    // Whoever is still far up the road is hurried along out of sight.
    if (waiting.length && this.skipped < 120 * 400 && !waiting.some((s) => s.progress > F - 90)) for (let i = 0; i < 60 && !race.skaters.some((s) => !s.finished && s.progress > F - 90); i++) { race.step(none); this.skipped++; }
    this.left = Math.min(this.left + dt, 0.1); while (this.left >= STEP) { race.skaters.forEach((s, i) => cast[i].keep(s)); race.step(none); this.left -= STEP; } const k = this.left / STEP; race.skaters.forEach((s, i) => { cast[i].update(s, race.terrain, k, dt, i ? fx : null, false); s.events.length = 0; }); this.cheer(); if (race.finishes.length !== n) this.set.news();
    cars.place(race.traffic.cars); this.cars = []; fx.update(dt); loose.update(dt); this.film(dt); sound.ride(me, dt, { gap: 99, pan: 0 }, 1, race.course.air?.(me.progress) ?? OPEN); pipe.exposure = ease(pipe.exposure, mood.exposure.replay, 2, dt); pipe.boost = ease(pipe.boost, 0, 7, dt); this.sharp();
  }
  /** The winner puts an arm up, once they are slow enough for it. */
  cheer() { const { race, cast } = this.set, first = race.finishes[0]?.who; if (first === undefined || (first && race.people.length < 2)) return; const s = race.skaters[first], l = cast[first].look as { cheer?: number }; if (s.finished && s.speed < 14 && s.mode === "ground") l.cheer = Math.max(l.cheer ?? 0, smooth(14, 5, s.speed)); }

  // ---- The replay ---------------------------------------------------------
  /** Chooses the best moments of the run and who films them. */
  play() { this.phase = "replay"; this.plan(); this.n = -1; this.told = 0; this.photo.className = ""; this.set.pipe.tone = 1; this.next(); }
  private plan() {
    const { tape, race } = this.set, P = tape.path, c = race.course, end = P.findIndex((q) => q.along >= c.finish), line = end < 0 ? tape.length : P[end].t, last = Math.min(tape.length, line + 1.7), zone = (t: number) => { const q = tape.spot(t); return q.route ? `way ${q.route}` : c.main.near(q.along).zone; };
    interface Clip { from: number; to: number; worth: number } const list: Clip[] = tape.moments.map((m) => ({ from: m.at - m.before, to: m.at + m.after, worth: m.worth })); for (let t = 9; t < line - 5; t += 3) { const q = tape.spot(t); list.push({ from: t - 1.7, to: t + 1.7, worth: q.speed + (q.route ? 25 : 0) + (q.boosting ? 15 : 0) + (q.mode === "bail" ? -40 : 0) }); }
    // Getting up after a fall is a small jump of the body: a clip ends before it or starts after it.
    const ups = P.flatMap((q, i) => (i && P[i - 1].mode === "bail" && q.mode !== "bail" ? [q.t] : [])); for (const m of list) for (const u of ups) if (u > m.from - 0.1 && u < m.to + 0.1) { if (u - m.from > m.to - u) m.to = Math.min(m.to, u - 0.1); else m.from = Math.max(m.from, u + 0.1); }
    const ok = list.filter((m) => m.to - m.from > 1.3 && m.from > 5.5 && m.to < line - 2.7).sort((a, b) => b.worth - a.worth), chosen: Clip[] = [], per = new Map<string, number>(); let sum = Math.min(4.3, last); for (const m of ok) { if (sum > 19.5) break; const z = zone((m.from + m.to) / 2); if ((per.get(z) ?? 0) > 1 || chosen.some((q) => m.from < q.to + 0.8 && m.to > q.from - 0.8)) continue; per.set(z, (per.get(z) ?? 0) + 1); chosen.push(m); sum += m.to - m.from; }
    const top = chosen[0]; chosen.sort((a, b) => a.from - b.from); chosen.push({ from: Math.max(0, Math.min(line - 2.6, last - 1.5)), to: last, worth: 0 }); this.shots = []; let turn = 0;
    for (const m of chosen) { const long = m.to - m.from, n = Math.max(1, Math.round(long / (m === top ? 1.6 : 1.9)), Math.ceil(long / 2.5)); for (let i = 0; i < n; i++) { const from = mix(m.from, m.to, i / n), to = mix(m.from, m.to, (i + 1) / n), s = this.pick(from, to, turn, m.worth === 0 && i === n - 1, m.worth === 0 && i === n - 2 ? "crane" : this.shots[this.shots.length - 1]?.kind); turn = KINDS.indexOf(s.kind) + 1; this.shots.push({ ...s, rate: m === top && i === n - 1 && !this.set.calm ? 0.65 : 1, joined: i > 0 }); } }
  }
  /** The first of the four kinds of shot, in turn, that sees the rider all the way through. */
  private pick(from: number, to: number, turn: number, finish: boolean, not?: Kind): Shot {
    let best: Shot = { kind: "behind", hand: 1, from, to, rate: 1, joined: false }, least = 0.75; const order = finish ? [3, 1, 2, 0] : [0, 1, 2, 3].map((k) => (k + turn) % 4), w = wrap(this.set.tape.spot(to).heading - this.set.tape.spot(from).heading), hand = w > 0.1 ? -1 : 1; // The right is where people face.
    for (const k of order) if (KINDS[k] !== not) for (const h of [hand, -hand]) { const s: Shot = { kind: KINDS[k], hand: h, from, to, rate: 1, joined: false }, bad = this.faults(s); if (bad < 0.04) return s; if (bad < least) { least = bad; best = s; } } return best;
  }
  /** Share of a shot in which something is wrong with it: inside or behind something, too close, or somebody else in the way. */
  faults(s: Shot): number {
    const { tape } = this.set, n = Math.max(4, Math.round((s.to - s.from) / 0.1)); let bad = 0; const v: View = { p: new Vector3(), l: new Vector3(), fov: 40 };
    for (let i = 0; i <= n; i++) {
      const t = mix(s.from, s.to, i / n), q = tape.spot(t); this.frame(s, t, v); const d = v.p.distanceTo(V.set(q.x, q.y + 0.9, q.z)), ways = q.route ? [q.route, 0] : [0], h = (r: number) => (r === q.route ? q.s : q.along), size = TALL / (2 * d * Math.tan((v.fov * Math.PI) / 360));
      let wrong = d < 1.7 || size < 0.24 || size > 0.5 || this.space.solid(NOBODY, ways, v.p.x, v.p.y - 0.12, v.p.z, (r) => (s.kind === "long" && r === q.route ? tape.spot(s.to).s + 8 : h(r))) || this.fenced(v.p, q); const others = tape.others(t); if (others.some((o) => Math.hypot(o.x - v.p.x, o.z - v.p.z) < 1.7 && Math.abs(o.y - v.p.y) < 2)) wrong = true;
      // Both the chest and the shins have to be in sight; of somebody lying down there is less.
      const cars = tape.traffic(t), lying = q.mode === "bail"; for (let k = 2; k < 18 && !wrong; k++) { const u = (k >> 1) / 9, x = mix(v.p.x, q.x, u), y = mix(v.p.y, q.y + (k & 1 ? (lying ? 0.3 : 0.4) : lying ? 0.5 : 1.15), u), z = mix(v.p.z, q.z, u), along = s.kind === "long" ? mix(tape.spot(s.to).s + 8, q.s, u) : q.s; if (this.space.solid(NOBODY, ways, x, y, z, (r) => (r === q.route ? along : h(r))) || cars.some((c) => this.inCar(c, x, y, z)) || others.some((o) => Math.hypot(o.x - x, o.z - z) < 0.45 && y > o.y && y < o.y + 1.7)) wrong = true; } if (wrong) bad++;
    } return bad / (n + 1);
  }
  /** Is there a rail between the camera and the rider? */
  private fenced(p: Vector3, q: Spot): boolean {
    const r = this.set.race.course.routes[q.route], c = r.locate(p.x, p.z, q.s); return this.set.race.course.rails.some((f) => { if (f.route !== q.route || (f.lat - c.lat) * (f.lat - q.lat) >= 0) return false; const u = (f.lat - c.lat) / (q.lat - c.lat), s = mix(c.s, q.s, u); return s > f.s0 - 0.3 && s < f.s1 + 0.3 && mix(p.y, q.y + 0.9, u) < r.deck(s, f.lat) + f.h + 0.06; });
  }
  private inCar(c: { x: number; y: number; z: number; yaw: number }, x: number, y: number, z: number) { const dx = x - c.x, dz = z - c.z, f = dx * Math.sin(c.yaw) - dz * Math.cos(c.yaw), r = dx * Math.cos(c.yaw) + dz * Math.sin(c.yaw); return Math.abs(f) < 2.4 && Math.abs(r) < 1.05 && y > c.y && y < c.y + 1.55; }
  /** Where the camera of a shot stands at a moment and what it looks at. */
  private frame(s: Shot, t: number, v: View): View {
    const { tape, race } = this.set, room = this.space, R = race.course.routes, u = clamp((t - s.from) / Math.max(0.1, s.to - s.from), 0, 1); let q: Spot = tape.spot(t); const at = { x: 0, y: 0, z: 0 }; let n = 0; for (const d of [-0.16, -0.08, 0, 0.08, 0.16]) { const w = 3 - Math.abs(d) / 0.08, o = tape.spot(clamp(t + d, 0, tape.length)); if (Math.hypot(o.x - q.x, o.z - q.z) > 9) continue; at.x += o.x * w; at.y += o.y * w; at.z += o.z * w; n += w; } at.x /= n; at.y /= n; at.z /= n;
    const place = (route: number, x: number, z: number, hint: number, up: number) => { const r = R[route], w = r.locate(x, z, hint), k = clamp(w.s, 0, r.length), lat = w.lat + room.aside(route, k, w.lat), y = room.floor(route, k, lat); r.point(w.s, lat, v.p); v.p.y = Math.min(y + up, room.ceil(route, k, lat) - 0.35); return y; };
    let size = 0.42; const air = Math.max(0, at.y - room.floor(q.route, clamp(q.s, 0, R[q.route].length), q.lat));
    if (s.kind === "long") { const e = tape.spot(s.to), r = R[e.route], s1 = Math.min(e.s + 8, r.length - 1), p = r.near(s1), lat = s.hand * p.half * 0.7; q = e; r.point(s1, lat, v.p); v.p.y = Math.min(room.floor(e.route, s1, lat) + 0.75 + u * 0.35, room.ceil(e.route, s1, lat) - 0.35); size = 0.36; }
    else { const a = q.heading, [turn, far, up] = s.kind === "low" ? [s.hand * mix(2.45, 1.25, u), 2.35, 0.3] : s.kind === "side" ? [s.hand * mix(1.75, 1.35, u), 3.1, 0.95] : s.kind === "crane" ? [s.hand * mix(0.55, 1.5, u), mix(4.6, 5.6, u), mix(0.6, 3.4, smooth(0, 1, u))] : [Math.PI + s.hand * 0.3, 3.3, 1.2]; place(q.route, at.x + Math.sin(a + turn) * far, at.z - Math.cos(a + turn) * far, q.s + Math.cos(turn) * far, up); v.p.y = Math.max(v.p.y, Math.min(v.p.y + air * 0.75, room.ceil(q.route, q.s, q.lat) - 0.4)); size = s.kind === "crane" ? 0.3 : s.kind === "low" ? 0.46 : 0.42; }
    v.l.set(at.x, at.y + 0.8, at.z); const d = v.p.distanceTo(v.l); v.fov = clamp((Math.atan(TALL / (2 * size * d)) * 360) / Math.PI, 6, 68); if (s.kind !== "crane") v.p.y = Math.max(v.p.y, Math.min(above(v.l.y, Math.hypot(v.p.x - v.l.x, v.p.z - v.l.z), v.fov, 0.3), room.ceil(q.route, clamp(q.s, 0, R[q.route].length), q.lat) - 0.4)); return v;
  }
  private next() {
    const { pipe, fx, loose } = this.set, was = this.shots[this.n]; this.n++; const s = this.shots[this.n]; if (!s) { this.set.ended(); return; } this.at = s.from; pipe.cut();
    if (!was || !s.joined) { fx.clear(); loose.reset(); this.replayed = 0; for (const k of loose.log) if (k.at < this.at) this.replayed++; while (this.told < this.log.length && this.log[this.told].at < this.at) this.told++; }
  }
  /** One picture of whatever comes after the race. */
  update(dt: number) {
    const { tape, cast, cars, loose, fx, camera: c, race, pipe } = this.set; if (this.phase !== "replay" || tape.count < 2) { this.live(dt); return; } let s = this.shots[this.n]; this.at += dt * s.rate; if (this.at >= s.to) { this.next(); if ((this.phase as string) !== "replay") return; s = this.shots[this.n]; } const gdt = dt * s.rate, q = tape.spot(this.at);
    const spots = tape.play(this.at, cast, gdt); cars.place(spots); this.cars = spots; this.along = q.along; while (this.replayed < loose.log.length && loose.log[this.replayed].at <= this.at) { const k = loose.log[this.replayed++]; loose.launch(k.id, k.route, k.vx, k.vz); }
    const main = race.course.main; cast.forEach((a, i) => { const l = a.look, r = i ? null : race.course.routes[q.route].near(q.s); a.group.updateMatrixWorld(); const e = a.group.matrixWorld.elements; fx.roll(a, { x: a.at.x, y: a.at.y, z: a.at.z, heading: a.heading, slip: l.slip, speed: l.speed, slide: l.slide, mode: l.mode, kind: r ? r.style.ground : main.near(q.along).style.ground, boosting: !i && q.boosting, metal: true, below: a.at.y - 0.6, up: { x: e[4], y: e[5], z: e[6] } } as Rolling, gdt); }); fx.update(gdt); loose.update(gdt);
    this.show(this.frame(s, this.at, this.view)); this.hear(dt, c); pipe.exposure = ease(pipe.exposure, mood.exposure.replay, 5, dt); pipe.boost = ease(pipe.boost, 0, 7, dt); this.sharp();
  }
  /** Heard from the camera's place, as it was during the ride. */
  private hear(dt: number, c: PerspectiveCamera) {
    const { cast, sound, race } = this.set; for (; this.told < this.log.length && this.log[this.told].at <= this.at; this.told++) { const { e, i } = this.log[this.told], d = cast[i].at.distanceTo(c.position), dx = cast[i].at.x - c.position.x, dz = cast[i].at.z - c.position.z, m = c.matrixWorld.elements; if (e.kind !== "trick" && e.kind !== "banked" && e.kind !== "lost") sound.event(e, clamp(1.15 - d / 45, 0, 1) * (i ? 0.6 : 1), clamp((dx * m[0] + dz * m[2]) / 10, -0.8, 0.8), false); }
    const l = cast[0].look, r = race.skaters[0]; sound.ride({ speed: l.speed * clamp(1.3 - cast[0].at.distanceTo(c.position) / 40, 0.15, 1), mode: l.mode === "idle" ? "ground" : l.mode, slide: l.slide, balance: l.balance, boosting: false, rail: null, ground: { ...r.ground, kind: "road" } } as unknown as Skater, dt, { gap: 99, pan: 0 }, 1, OPEN);
  }
  /** The rider stays clear while the street around them smears. */
  sharp() { const { cast, camera: c, pipe } = this.set; V.copy(cast[0].at); V.y += 0.85; const d = V.distanceTo(c.position); V.project(c); pipe.focus.set(V.x * 0.5 + 0.5, V.y * 0.5 + 0.5, clamp(0.95 / (d * Math.tan((c.fov * Math.PI) / 360) * 2), 0.05, 0.6), 1); }
}
