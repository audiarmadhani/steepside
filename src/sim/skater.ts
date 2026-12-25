import { clamp, ease, mix, wrap } from "./math";
import { START, type Block, type Ground, type Rail, type Terrain } from "./course";
import type { Spot } from "./route";
import type { Car } from "./traffic";
import { FLIPS, GRABS, GRINDS, way, type Flip, type Grab, type Way } from "./tricks";

export interface Input {
  /** -1 left to 1 right, and -1 back to 1 forward. */
  x: number; y: number;
  jump: boolean; flip: boolean; grab: boolean; grind: boolean; boost: boolean; shoveL: boolean; shoveR: boolean;
}
export const noInput = (): Input => ({ x: 0, y: 0, jump: false, flip: false, grab: false, grind: false, boost: false, shoveL: false, shoveR: false });

/** How far away, hip to hip, somebody can be and still be shoved: an arm and a half step. */
export const REACH = 1.5;
export type Mode = "ground" | "air" | "grind" | "bail";
/**
 * What happens to a rider. `skater.events` collects them; whoever shows or plays them empties the list. Sides are -1 left, 1 right. Speeds are metres a second.
 *
 * | kind | fields | when |
 * |---|---|---|
 * | pop | clean: off the lip of a ramp | a jump, also a late one just after a lip or the end of a rail |
 * | land | hard: speed into the ground (5 soft, 12 hard, 26 a fall), clean: jump was let go just before | wheels touch down |
 * | clean | - | a clean landing: jump let go from 0.15 s before to 0.08 s after touching down. May come a few steps after `land` |
 * | trick | name, points: after repeats, staleness and speed, count: different tricks in the combo so far | |
 * | banked | points, boost: how much boost it gave, 0-1 | the combo is over and paid |
 * | lost | - | a fall took the combo |
 * | tip | points: what it cost | a manual tipped over, half of what wasn't banked is gone |
 * | grind | rail | board on a rail |
 * | offRail | fell: tipped or shoved off it, not jumped or ridden to its end | |
 * | slide | on: true with side; false with side, seconds, boost gained | begins, and ends if it lasted 0.15 s |
 * | empty / full | - | the boost ran out while held (it needs 0.08 before it starts again) / the bar just filled |
 * | near | side the car is on, gap: metres between body and car, moving: traffic or parked, car | once past it |
 * | shove | hit, side | an arm goes out (hit false), and again when it lands on somebody (hit true) |
 * | shoved | side: which way they are pushed | on the one who was hit |
 * | bail | vx, vy, vz: throw of the body, why, over: the body goes over the car it hit, car | a fall begins. It ends with `respawn` 1.25 s later |
 * | respawn | - | riding again, where the body lay |
 * | knock | block | something light was knocked away |
 * | scrape | - | along a wall, a car, a ledge or the side of a ramp |
 * | push | - | a foot comes down |
 * | fork | route | on a side way for good |
 */
export type Event =
  | { kind: "pop"; clean: boolean } | { kind: "land"; hard: number; clean: boolean } | { kind: "clean" } | { kind: "bail"; vx: number; vy: number; vz: number; why: Why; over: boolean; car: Block | Car | null } | { kind: "grind"; rail: Rail } | { kind: "offRail"; fell: boolean }
  | { kind: "trick"; name: string; points: number; count: number } | { kind: "banked"; points: number; boost: number } | { kind: "lost" } | { kind: "tip"; points: number } | { kind: "slide"; on: boolean; side: number; seconds: number; boost: number } | { kind: "empty" } | { kind: "full" }
  | { kind: "near"; side: number; gap: number; moving: boolean; car: Block | Car } | { kind: "shove"; hit: boolean; side: number } | { kind: "shoved"; side: number } | { kind: "knock"; block: Block } | { kind: "scrape" } | { kind: "push" } | { kind: "respawn" } | { kind: "fork"; route: number };
export type Why = "ground" | "wall" | "block" | "car" | "gap";

/** What a rider can do. 1 is average. */
export interface Skill { speed: number; turn: number; pop: number; balance: number }

const G = 15.5, POP = 5.6;
/** Metres per second. */
export const CRUISE = 23, FAST = 31;
/** What a trick pays the first, second, third time in one combo. */
const PAY = [1, 0.6, 0.35, 0.2, 0.1, 0.05];
/** How much less it pays for every time it was done in so many tricks before this combo. */
const STALE = 0.25, LATELY = 36;
/** Seconds around a touchdown or a lip in which a press still counts. */
const EARLY = 0.12, LATE = 0.1, CLEAN = [0.15, 0.08] as const;
/** How long a press on flip waits for the next jump, and one on grind for a rail. */
const WAITS = 0.22, HOOK = 0.25;
/** So many jumps off the bare road will one combo carry. A ramp, a rail or a gap starts the count again. */
const HOPS = 4;
/** Jump after jump on the bare road wears off: how much less each of the last ones but two makes the next one pay, and the seconds until most of that is forgotten. One every five seconds pays in full. */
const TIRED = 0.7, REST = 12;
/** How close to the side of a car the body can be, and the furthest that still counts as a near miss. */
export const SKIN = 0.45, NEAR = 1.1;
/** How high the side of a ramp may be before it is a wall. */
const LIP = 0.22;
const blank = () => ({ points: 0, count: 0, names: [] as string[], idle: 0, rolled: 0, ground: 0, lands: 0, hops: 0, manuals: 0, slid: 0, used: 0 });

export class Skater {
  x = 0; y = 0; z = 0; vx = 0; vy = 0; vz = 0;
  /** Direction of travel, and where the board points relative to it. */
  yaw = 0; slip = 0; spin = 0;
  mode: Mode = "ground"; route = 0; spots: Spot[] = [];
  ground: Ground = { y: 0, slope: 0, side: 0, route: 0, s: 0, lat: 0, kind: "road", grip: 1, found: true };
  speed = 0; steer = 0; crouch = 0; tuck = 0; charge = 0; slide = 0; push = 0; lean = 0; air = 0; bob = 0;
  flip: Flip | null = null; flipT = 0; flipName = ""; grab: Grab | null = null; grabT = 0; grabIn = 0;
  rail: Rail | null = null; grindKind = 0; balance = 0; wobble = 0; manual = false; manualIn = 0; railCool = 0;
  boost = 0.25; boosting = false;
  /** Rolling with the brake on: pressed, or because the race is over. Losing speed any other way is not braking. */
  braking = false;
  combo = blank(); score = 0; best = 0;
  /** What is left of a boost that has ended, 1 to 0 over 1.2 s, and seconds spent facing back up the hill. */
  glow = 0; wrongWay = 0;
  bailT = 0; safe = 0; shoveT = 0; shoveSide = 0; stagger = 0; staggerSide = 0;
  /** Metres along the main road, wherever the rider actually is. Decides the race order. */
  progress = 0; finished = false; time = 0; frozen = true;
  readonly events: Event[] = [];
  private held = { jump: false, flip: false, grab: false, grind: false, sl: false, sr: false };
  /** Starts the wobble of grinds and manuals. Different for every rider and race. */
  seed = 1;
  /** Share of the usual top speed. Rivals ride a little below or above their best with it. */
  pace = 1;
  /** Traffic to look out for when getting up again. */
  cars: readonly Car[] = [];
  private nearSeen = new Map<object, number>(); private airSpin = 0; private lastRoute = 0; private taken = new Set<number>(); private popAge = 9; private tipped = false; private touch = 0; fresh = 0; private swing = 0;
  private idleT = 0; private lately: string[] = []; private heldFor = 0; private flipAge = 9; private rush = 1; private hookAge = 9; private plain = false; private tired = 0; private rolls = 1; private flipUp = 9; private crossed = 0; private grace = false; private flipWay: Way = "none"; private open = 0; private tapT = 0; private letT = 0; private cleanT = 0; private jolt = 1; private late = 0; private lip = { slope: 0, vy: 0, ramp: false, rail: false }; private grabbed = false; private airPay = 1; private airTricks = 0; private railT = 0;
  private dry = false; private brim = false; private slideT = 0; private slideGain = 0; private slideSide = 0; private far = 0; private fellAt = -9; private scraped = -9; private passing = new Map<object, { gap: number; side: number; bad: boolean; moving: boolean; at: number }>(); private hurdle: object | null = null;

  constructor(readonly terrain: Terrain, readonly skill: Skill, lane: number, readonly gone: Set<number>) { this.place(START - Math.abs(lane) * 0.4, lane); }

  get course() { return this.terrain.course; }

  place(s: number, lat: number, speed = 0, route = 0, again = false) {
    const r = this.course.routes[route], p = r.near(s);
    r.point(s, lat, this); this.route = route; if (!again) this.lastRoute = s > 40 ? route : 0; this.spots = this.course.routes.map((q) => q.locate(this.x, this.z)); this.spots[route] = { s, lat };
    this.y = this.terrain.surface(route, this.spots[route], this.y + 0.2, this.ground, this.gone).y;
    this.yaw = p.heading; this.speed = speed; this.vx = p.fx * speed; this.vz = p.fz * speed; this.vy = p.slope * speed;
    this.mode = "ground"; this.slip = this.spin = this.steer = this.balance = this.air = 0; this.flip = this.grab = null; this.rail = null; this.manual = this.braking = false; this.swing = this.glow = this.charge = this.wrongWay = 0; this.tapT = this.letT = this.cleanT = this.late = 0; this.flipAge = this.hookAge = 9; this.passing.clear(); this.hurdle = null; this.progress = this.reach(); this.far = again ? Math.max(this.far, this.progress) : this.progress;
  }

  private reach() { return this.route === 0 ? this.spots[0].s : this.terrain.along(this.route, this.spots[this.route].s); }

  emit(e: Event) { this.events.push(e); }

  /** Boost gained, with word when the bar is full. */
  fill(n: number) { this.boost = Math.min(1, this.boost + n); if (this.boost >= 1 && !this.brim) { this.brim = true; this.emit({ kind: "full" }); } }
  /** After a pause: whatever was held then is not let go now. */
  letGoQuietly() { this.held.jump = false; this.charge = this.tapT = this.letT = this.cleanT = this.late = 0; }
  /** How long a combo waits on the ground for the next trick. Every landing makes it more impatient, a manual that has just begun gets the time it takes to count. */
  get patience() { return Math.max(0.25, 0.8 - 0.1 * this.combo.lands) + (this.grace ? 0.25 : 0); }
  /** Seconds until the wheels touch down, over ground that falls away or rises. */
  private left() { const p = this.course.routes[this.route].near(this.spots[this.route].s), v = this.vy - p.slope * (this.vx * p.fx + this.vz * p.fz), h = Math.max(0, this.y - this.ground.y); return (v + Math.sqrt(Math.max(0, v * v + 2 * G * h))) / G; }

  /** `free` ones come by themselves and don't wear out. */
  private trick(name: string, points: number, free = false) {
    // Nothing is paid for ground that was covered before.
    if (this.finished || points < 1 || this.wrongWay > 0.5 || this.progress < this.far - 15) return 0;
    // The same trick again in one combo pays less each time and doesn't raise the multiplier, so it takes different ones to build a big combo, or to keep one going.
    const c = this.combo, again = c.names.filter((n) => n === name).length; points = Math.round((points * PAY[Math.min(again, PAY.length - 1)]) / (1 + (free ? 0 : STALE * this.lately.filter((n, i) => n === name && i < this.lately.length - c.used).length))); c.points += points;
    // Nor does what has worn off to almost nothing.
    if (!again && (points >= 40 || !c.count)) c.count++;
    // What was done again and again in the last three dozen tricks before this combo has gone a little stale.
    if (!free) { this.lately.push(name); c.used++; if (this.lately.length > LATELY + c.used) this.lately.shift(); } if (again < 3) c.idle = 0; c.names.push(name); this.airTricks++; this.emit({ kind: "trick", name, points, count: c.count }); return points;
  }
  private bank() {
    const c = this.combo; if (!c.count) return;
    const points = Math.round(c.points * (1 + (c.count - 1) * 0.5)), gain = points < 50 ? 0 : clamp(0.045 + points / 1700, 0, 0.6);
    this.score += points; this.best = Math.max(this.best, points); this.combo = blank(); this.emit({ kind: "banked", points, boost: gain }); this.fill(gain);
  }

  bail(push = 0, why: Why = "ground", car: Block | Car | null = null) {
    if (this.safe > 0 || this.mode === "bail" || this.finished) return;
    if (this.combo.count) this.emit({ kind: "lost" });
    this.combo = blank(); this.mode = "bail"; this.bailT = 0; this.rail = null; this.manual = false; this.flip = this.grab = null; this.boosting = this.braking = false; this.glow = 0; this.fellAt = this.time; this.hurdle = null;
    const p = this.course.routes[this.route].near(this.spots[this.route].s);
    // Thrown forwards, but never under a van: with something in the way the body flies only as far as there is room, or bounces back off it.
    const m = this.course.routes[this.route].point(this.spots[this.route].s, this.spots[this.route].lat, { x: 0, y: 0, z: 0 }), start = this.spots[this.route], v = this.vx * p.fx + this.vz * p.fz, w = this.vx * p.rx + this.vz * p.rz; let across = w * 0.75 + push, along = v * 0.75;
    const aim = () => { this.body = { x: m.x, z: m.z, vx: (p.fx * along + p.rx * across) * 0.87, vz: (p.fz * along + p.rz * across) * 0.87, wall: 0 }; };
    // A car stops the board, and the rider goes over it with what is left, if that is enough to come down on the far side.
    if (car && v > 0) for (const k of [0.4, 0.47, 0.54]) { this.hurdle = car; along = v * k; across = w * 0.3; aim(); const s = this.roomFor(); if (s > car.s + ("speed" in car ? car.speed * 1.25 + 2.2 : car.ls) + 0.45) break; this.hurdle = null; }
    if (!this.hurdle) {
      along = v * (car ? 0.5 : 0.75); across = w * 0.75 + push;
      // Not into a wall either: the drawn body would be flung off it to the far side of the street.
      for (let n = 0; n < 9; n++) { aim(); this.roomFor(); if (!this.body.wall) break; across -= this.body.wall * Math.max(1.5, Math.abs(across) * 0.3); }
      for (aim(); along > 1.5 && !this.roomFor(); aim()) { along *= 0.85; if (along <= 1.5) along = -2; } }
    aim(); this.spots[this.route] = start; this.emit({ kind: "bail", vx: this.body.vx / 0.87, vy: this.hurdle ? 6 : Math.max(1.5, this.vy * 0.4 + 2.5), vz: this.body.vz / 0.87, why, over: !!this.hurdle, car });
  }

  /** Where the body is while it lies there. It flies for half a second and then slides, just as the drawn one does. */
  private body = { x: 0, z: 0, vx: 0, vz: 0, wall: 0 };
  /** One step of the body's slide. False when it ran into something. */
  private tumble(t: number, dt: number, ahead: number): boolean {
    const b = this.body, R = this.course.routes[this.route], v = Math.hypot(b.vx, b.vz), old = this.spots[this.route];
    if (t > 0.5 && v > 0) { const k = Math.max(0, v - 16 * dt) / v; b.vx *= k; b.vz *= k; }
    const x = b.x + b.vx * dt, z = b.z + b.vz * dt, q = R.locate(x, z, old.s), p = R.near(q.s), s = clamp(q.s, 2, R.length - 6), lat = clamp(q.lat, -(p.half + p.walkL) + 0.3, p.half + p.walkR - 0.3);
    if (Math.abs(q.lat - lat) > 0.02 && t > 0.1) b.wall = Math.sign(q.lat - lat);
    const meets = (bs: number, bl: number, ls: number, lw: number) => Math.abs(s - bs) < ls + 0.45 && Math.abs(lat - bl) < lw + 0.35 && Math.abs(s - bs) - ls < Math.abs(old.s - bs) - ls + 1e-6;
    // Low things are flown over at first, tall ones never.
    for (const o of this.terrain.blocks(this.route)) if (!o.soft && o !== this.hurdle && (o.h > 1 || t > 0.35) && meets(o.s, o.lat, o.ls, o.lw)) { b.vx = b.vz = 0; return false; }
    // Out of a pit nobody slides on under the road.
    if (this.terrain.gaps(this.route).some((g) => g.drop && old.s > g.from && old.s < g.to && s > g.to - 0.5)) { b.vx = b.vz = 0; return false; }
    // Oncoming drivers have their foot on the brake by now; those in front drive on.
    if (this.route === 0) for (const c of this.cars) if (c !== this.hurdle && meets(c.s + Math.max(0, c.speed) * ahead, c.lat, 2.2, 0.9)) { b.vx = b.vz = 0; return false; }
    const m = R.point(s, lat, { x: 0, y: 0, z: 0 }); b.x = m.x; b.z = m.z; this.spots[this.route] = { s, lat }; return true;
  }
  /** How far down the route the body gets, or 0 when something stops it. */
  private roomFor() { const at = this.spots[this.route]; let ok = true; for (let t = 0; t < 1.25 && ok; t += 1 / 40) ok = this.tumble(t, 1 / 40, t); const s = this.spots[this.route].s; this.spots[this.route] = at; return ok ? s : 0; }

  /** Knocked by somebody else. */
  hit(side: number, power: number) {
    if (this.safe > 0 || this.mode === "bail") return;
    this.stagger = 1; this.staggerSide = side; this.emit({ kind: "shoved", side }); const p = this.course.routes[this.route].near(this.spots[this.route].s);
    // On a rail it costs balance, and only the rail when that runs out.
    if (this.mode === "grind" || this.manual) this.balance = clamp(this.balance + side * 0.6, -1, 1); if (this.mode === "grind") return;
    this.vx += p.rx * side * power; this.vz += p.rz * side * power;
  }

  step(input: Input, dt: number) {
    const press = { jump: input.jump && !this.held.jump, letGo: !input.jump && this.held.jump, flip: input.flip && !this.held.flip, grind: input.grind && !this.held.grind, sl: input.shoveL && !this.held.sl, sr: input.shoveR && !this.held.sr };
    this.held = { jump: input.jump, flip: input.flip, grab: input.grab, grind: input.grind, sl: input.shoveL, sr: input.shoveR };
    if (press.jump) this.heldFor = 0; if (input.jump) this.heldFor += dt; if (press.flip) { this.flipAge = 0; this.flipWay = way(input.x, input.y); } else this.flipAge += dt; this.hookAge = press.grind ? 0 : this.hookAge + dt; this.flipUp = input.flip ? 0 : this.flipUp + dt; this.tired *= 1 - dt / REST;
    if (this.frozen) { this.crouch = ease(this.crouch, 0.25, 6, dt); return; }
    if (!this.finished) this.time += dt; const less = (n: number) => Math.max(0, n - dt);
    this.safe = less(this.safe); this.shoveT = Math.max(0, this.shoveT - dt * 2.4); this.stagger = Math.max(0, this.stagger - dt * 1.6); this.railCool = less(this.railCool); this.popAge += dt; this.touch = less(this.touch); this.fresh = less(this.fresh); this.open = less(this.open); this.tapT = less(this.tapT); this.letT = less(this.letT); this.cleanT = less(this.cleanT); this.late = less(this.late);
    if (this.mode === "bail") { this.endSlide(); return this.lieDown(dt); }
    if ((press.sl || press.sr) && this.shoveT <= 0 && this.time > 1.5) { this.shoveT = 1; this.shoveSide = press.sl ? -1 : 1; this.emit({ kind: "shove", hit: false, side: this.shoveSide }); }

    // An empty bar needs a little in it before the boost comes on again, or it would flicker.
    if (this.boost >= 0.08) this.dry = false; if (this.boost < 0.9) this.brim = false;
    this.boosting = input.boost && !this.dry && this.boost > 0.01 && this.mode !== "air" && !this.finished;
    if (this.boosting) { this.glow = 1; this.boost -= dt * 0.23; if (this.boost <= 0.01) { this.boost = 0; this.dry = true; this.emit({ kind: "empty" }); } } else if (this.mode !== "air") this.glow = Math.max(0, this.glow - dt / 1.2);
    // A knock against a wall turns the board over a few steps, not in one.
    if (this.swing) { const d = this.swing * (1 - Math.exp(-14 * dt)); this.yaw += d; this.swing = Math.abs(this.swing - d) < 0.002 ? 0 : this.swing - d; }
    this.braking = false; const railed = this.mode === "grind"; if (this.mode === "ground") this.roll(input, press, dt);
    else if (this.mode === "air") this.fly(input, press, dt);
    else this.grindOn(input, press, dt);
    // Coming off a rail, the rail has already moved the rider this step.
    if (!railed && (this.mode === "ground" || this.mode === "air")) this.settle(dt);
    if (this.mode !== "ground" || Math.abs(this.slide) < 0.5) this.endSlide();
    const c = this.combo; if (this.mode !== "ground" || (this.manual && this.manualIn > 0.25) || !this.manual) this.grace = false; if (this.mode === "ground") c.idle += dt; if (c.count && this.mode === "ground" && c.idle > this.patience) this.bank();
    this.bob += this.speed * dt;
    this.near();
    const main = this.progress = this.reach(); this.far = Math.max(this.far, main);
    if (this.mode === "ground" || this.mode === "air") { const face = Math.cos(wrap(this.course.routes[this.route].near(this.spots[this.route].s).heading - this.yaw)); this.wrongWay = face < -0.2 ? this.wrongWay + dt : face > 0.3 ? 0 : this.wrongWay; }
    // Who tumbles over the line was there when the body was.
    if (!this.finished && (this.crossed || main >= this.course.finish)) { this.bank(); this.finished = true; this.time = this.crossed || this.time; }
  }
  private endSlide() { if (this.slideT >= 0.15) this.emit({ kind: "slide", on: false, side: this.slideSide, seconds: this.slideT, boost: this.slideGain }); this.slideT = this.slideGain = 0; }

  private roll(input: Input, press: { jump: boolean; letGo: boolean; flip: boolean; grind: boolean }, dt: number) {
    const R = this.course.routes[this.route], p = R.near(this.spots[this.route].s), k = this.skill;
    const braking = input.y < -0.4, sliding = braking && Math.abs(input.x) > 0.25 && this.speed > 7, vy = this.vy; this.braking = (braking && !sliding) || this.finished;
    // On two wheels leaning is mostly for balance.
    this.steer = ease(this.steer, this.finished ? 0 : input.x * (this.manual ? 0.4 : 1), this.steer * input.x < 0 ? 14 : 9, dt);
    this.slide = ease(this.slide, sliding ? Math.sign(input.x) : 0, sliding ? 9 : 6, dt);
    this.tuck = ease(this.tuck, input.y > 0.4 && Math.abs(input.x) < 0.5 && !input.jump ? 1 : 0, 6, dt);

    // Turning gets heavier with speed. A slide swings the board round and turns harder.
    // Somebody steering firmly into the mouth of a side way gets a tighter turn, since the way in is short at full speed.
    const into = this.route === 0 && Math.abs(this.steer) > 0.3 && this.terrain.mouth(this.spots[0].s) === Math.sign(this.steer) ? 1.4 : 1;
    // On ice everything the wheels do is weaker, and the way you were going counts for more.
    const grip = this.ground.grip, slick = grip < 1;
    const turn = (slick ? mix(0.45, 1, grip) : 1) * into * (2.5 / (1 + this.speed * 0.052)) * k.turn * (1 + Math.abs(this.slide) * 0.6) * (1 - this.tuck * 0.35);
    this.yaw += this.steer * turn * dt;
    // The road carries you round its bends a little, and more so when you let go.
    // Less so at boost speed, where a sharp corner wants a slide, which holds its line, and for somebody who hasn't touched the steering for a while.
    const off = wrap(p.heading - this.yaw), drift = Math.abs(this.slide), help = (1 - Math.abs(this.steer)) * 2.1 + 0.25 + drift * 2, fast = 1 - 0.4 * clamp((this.speed - 26) / 4, 0, 1) * (1 - drift), lazy = mix(1, 0.4, clamp(this.idleT - 0.8, 0, 1)); this.idleT = Math.abs(input.x) < 0.1 ? this.idleT + dt : 0;
    if (Math.abs(off) < 1.6) this.yaw += (off * help + p.curve * this.speed * Math.cos(off) * mix(0.75, 0.3, Math.abs(this.steer)) * lazy) * fast * dt;
    // Facing back up the hill for long, the board comes round by itself.
    if (this.wrongWay > 1.5) { this.yaw += Math.sign(off) * Math.min(Math.abs(off), 3.6 * dt); this.speed = Math.max(0, this.speed - 9 * dt); }

    const slope = this.ground.slope * Math.cos(wrap(this.yaw - p.heading));
    const top = mix(CRUISE + this.tuck * 2.6, FAST, this.glow) * k.speed * this.pace * (p.style.top ?? 1);
    let a = -slope * 11.5 + (this.ground.kind === "stairs" ? -0.4 : 0);
    a -= (this.speed / top) ** 2 * 1.3 + (this.speed > top ? (this.speed - top) * (this.glow && !this.boosting ? 1.5 : 3.6) : 0);
    if (this.boosting) a += 11;
    // Some side ways, like the roofs and the canal, are pushed along faster: the gaps want speed, and the canal is longer than the road.
    const run = p.style.run && this.ground.kind === p.style.ground ? p.style.run : 13 * this.pace;
    const again = this.push > 0 && this.fresh > 0; if ((this.speed < run || again) && !braking && !this.finished) { a += 5.2 * Math.max(0, 1 - this.speed / run);
      // The foot only comes down at a pace where that is possible. A stroke that has begun is finished.
      if (again || this.speed < (this.push ? 13 : 10)) this.push += dt * (this.fresh > 0 ? 1.8 : 1); else this.push = 0; if (this.push > 0.95) { this.push = 0; this.emit({ kind: "push" }); } } else this.push = 0;
    // One hard push after a fall and a quick pick-up, so that it costs a second or two and not the race.
    if (this.fresh > 0 && !braking && this.speed < 23) a += this.speed < 12 ? 21 : 19 * (1 - this.speed / 26);
    if (braking) a -= (sliding ? 5.5 - 3 * clamp((p.curve * this.slide) / 0.012, 0, 1) : 9) * (slick ? grip : 1);
    if (this.finished) a -= 7;
    a -= Math.abs(this.steer) * 0.7 + Math.abs(this.ground.side) * 0.6;
    this.speed = Math.max(0, this.speed + a * dt);
    // Sliding pays where the road bends that way. Swinging the board about on a straight costs more speed than it gives.
    if (Math.abs(this.slide) > 0.5) {
      const was = this.boost; if (this.speed > 11) this.fill(dt * (0.03 + 0.19 * clamp((p.curve * this.slide) / 0.012, 0, 1)));
      if (this.slideT < 0.15 && this.slideT + dt >= 0.15) this.emit({ kind: "slide", on: true, side: Math.sign(this.slide), seconds: 0, boost: 0 }); this.slideT += dt; this.slideGain += this.boost - was; this.slideSide = Math.sign(this.slide);
      if (this.combo.slid < 1.5) { this.combo.slid += dt; this.combo.idle -= dt; }
    }
    this.slip = ease(this.slip, this.slide * 1.25, 9, dt);

    const vx = Math.sin(this.yaw) * this.speed, vz = -Math.cos(this.yaw) * this.speed, stick = 1 - Math.exp(-dt * (this.stagger > 0 ? 3 : slick ? 22 * grip * grip : 22));
    this.vx += (vx - this.vx) * stick; this.vz += (vz - this.vz) * stick;
    // The canal's walls push back, so you ride up and get carried down again.
    if (this.ground.side) { this.vx -= p.rx * this.ground.side * 13 * dt; this.vz -= p.rz * this.ground.side * 13 * dt; this.yaw -= this.ground.side * 0.55 * dt; }

    // After tipping over the button has to be let go before the next one.
    if (!input.grab) this.tipped = false;
    const wantManual = input.grab && !input.jump && this.speed > 5 && !this.tipped, c = this.combo;
    if (wantManual && !this.manual) { this.manual = true; this.manualIn = 0; this.balance = this.wobble = 0; this.grace = c.count > 0 && c.manuals < 3; }
    if (this.manual) {
      const was = this.manualIn; this.manualIn += dt; this.balance = this.wander(this.balance, input.x, dt, 0.8, this.manualIn);
      // A quick tap is no manual, and three of them are all that will carry one combo.
      if (was < 0.25 && this.manualIn >= 0.25 && ++c.manuals <= 3) this.rolls = this.trick("Manual", 60 * this.worth()) / 60;
      if (this.manualIn >= 0.25 && c.manuals <= 3 && c.count) { c.idle = 0; c.ground += dt; c.points += ((Math.abs(this.balance) < 0.35 ? 150 : 80) * dt * 3 * this.rolls) / (3 + c.ground); }
      if (Math.abs(this.balance) >= 1) { this.tipped = true; if (c.count) { const half = Math.round(c.points / 2); c.points -= half; this.emit({ kind: "tip", points: half }); } this.speed *= 0.94; }
      if (!wantManual || this.tipped) this.manual = false;
    }

    if (input.jump) { this.charge = Math.min(1, this.charge + dt * 2.6); this.crouch = ease(this.crouch, 1, 12, dt); }
    else this.crouch = ease(this.crouch, Math.max(this.tuck * 0.85, 0.22 + Math.abs(this.steer) * 0.25), 7, dt);
    this.lip.slope = this.ground.slope; this.lip.vy = vy; this.lip.ramp = this.ground.kind === "ramp"; this.lip.rail = false;
    if (press.letGo) { if (this.cleanT > 0) this.clean(); else this.pop(); }
  }
  /** Tricks at walking pace are worth nothing, from 18 m/s on they pay in full, so that going slowly to fit more of them in gains nothing. */
  private worth() { const p = this.course.routes[this.route].near(this.spots[this.route].s), v = this.vx * p.fx + this.vz * p.fz; return v < 6 ? 0 : clamp((v - 4) / 14, 0, 1); }
  /** Letting go of the jump button just as you touch down. */
  private clean() { this.cleanT = this.letT = this.charge = 0; this.speed = Math.min(Math.max(this.speed, FAST), (this.speed / this.jolt) * 1.04); this.jolt = 1; this.crouch = 1; this.emit({ kind: "clean" }); this.trick("Clean Landing", 70 * this.airPay, true); }

  private pop(from = { slope: this.ground.slope, vy: this.vy, ramp: this.ground.kind === "ramp" }) {
    // Popping off the last stretch of a ramp is worth more height.
    const lip = from.ramp, up = (POP + this.charge * 1.9) * this.skill.pop * (lip ? 1.18 : 1);
    this.vy = Math.min(12, Math.max(0, from.vy) * 0.7 + this.speed * Math.max(from.slope, -0.12) * 0.5 + up); this.soften(); this.charge = 0; this.popAge = 0;
    this.emit({ kind: "pop", clean: lip }); this.takeOff(); this.late = 0; this.open = EARLY; const s = this.spots[this.route].s; this.plain = !lip && !this.terrain.gaps(this.route).some((g) => s > g.from - 12 && s < g.to); if (this.plain) { this.airPay /= 1 + TIRED * Math.max(0, this.tired - 2); this.tired++; } else this.combo.hops = 0; if (lip) this.trick("Clean Pop", 60 * this.airPay, true);
  }
  /** What counts is how fast the road falls away underneath. The last of a very big kick goes nowhere, so nobody sails much higher than six metres. */
  private soften() {
    const R = this.course.routes[this.route], s = this.spots[this.route].s, p = R.near(s), v = Math.max(0, this.vx * p.fx + this.vz * p.fz); let fall = 0; for (const d of [6, 14, 22, 30]) fall += clamp(R.near(s + d).slope, -0.3, 0.05) / 4;
    const rise = this.vy - fall * v; if (rise > 8.5) this.vy = fall * v + 8.5 + 4 * (1 - Math.exp((8.5 - rise) / 4));
  }
  private takeOff() { this.mode = "air"; this.air = 0; this.airSpin = 0; this.manual = false; this.spin = 0; this.grabbed = false; this.airTricks = 0; this.airPay = this.worth(); }
  /** Rolled off something. For a moment a jump still counts as made from there. */
  private slipOff(rail: boolean) { this.takeOff(); this.plain = false; this.lip.rail = rail; this.late = LATE; }

  private fly(input: Input, press: { jump: boolean; letGo: boolean; flip: boolean; grind: boolean }, dt: number) {
    if (press.letGo && this.late > 0 && this.heldFor > 0) { if (this.lip.rail) this.offEnd(input); else this.pop(this.lip); return; }
    // Nor is a press that comes a moment after the edge lost.
    if (press.jump && this.late > 0 && (this.lip.rail || this.lip.ramp || this.over(this.route) || this.course.gaps.some((g) => g.route === this.route && this.spots[g.route].s > g.from - 2 && this.spots[g.route].s < g.to))) { if (this.lip.rail) this.offEnd(input); else this.pop(this.lip); return; }
    // A long hold let go around the landing is a clean one, a quick tap just before it is the next jump.
    if (press.letGo) { if (this.heldFor < 0.16) this.tapT = EARLY; else this.letT = CLEAN[0]; }
    this.air += dt; this.vy -= G * dt * (this.vy > 0 ? 0.92 : 1.05);
    this.slide = ease(this.slide, 0, 6, dt); this.tuck = ease(this.tuck, 0, 4, dt); this.steer = ease(this.steer, input.x, 6, dt); this.push = 0;
    if (input.jump) this.charge = Math.min(1, this.charge + dt * 2.6); else this.charge = 0;
    // A gentle nudge in the air, and a spin when the button is held with a direction and you have height.
    const p = this.course.routes[this.route].near(this.spots[this.route].s);
    this.vx += p.rx * input.x * 5.5 * dt; this.vz += p.rz * input.x * 5.5 * dt;
    // The road's bend carries you along in the air too, or every jump in a corner would end in a wall.
    if (Math.abs(wrap(this.yaw - p.heading)) < 0.9) { const c = p.curve * this.speed * 0.9 * dt + wrap(p.heading - this.yaw) * 0.55 * (1 - Math.abs(input.x)) * dt, cs = Math.cos(c), sn = Math.sin(c), vx = this.vx; this.vx = vx * cs - this.vz * sn; this.vz = vx * sn + this.vz * cs; }
    // Too short a jump over a gap is helped along.
    const g = this.course.gaps.find((g) => this.spots[g.route].s > g.from - 3 && this.spots[g.route].s < g.to + 1 && this.over(g.route)); if (g) { const v = this.vx * p.fx + this.vz * p.fz; if (v > 8 && v < 21) { this.vx += p.fx * 16 * dt; this.vz += p.fz * 16 * dt; }
      // And a jump that would end just under the lip of the next roof is carried onto it.
      const s = this.spots[g.route].s, t = (g.to + 0.8 - s) / Math.max(8, v), miss = this.course.routes[g.route].height(g.to + 0.8) + 0.1 - (this.y + this.vy * t - (G / 2) * t * t);
      if (t > 0.03 && miss > 0 && miss < 2.5) this.vy += Math.min(miss / t, 40 * dt); }
    // Under the bridge there is only so much air.
    if (this.under()) { const m = this.spots[0], main = this.course.main, e = main.near(m.s); if (Math.abs(m.lat) < e.half + e.walkL + 2) this.vy = Math.min(this.vy, Math.max(-2, (main.height(m.s) - 2.1 - this.y) * 6)); }
    const spot = this.spots[this.route]; for (const l of this.course.lids ?? []) if (l.route === this.route && spot.s > l.from - 2 && spot.s < l.to) this.vy = Math.min(this.vy, Math.max(-2, (this.course.routes[l.route].height(spot.s) + l.h - 1.95 - this.y) * 6));
    // Close to the ground the board comes round by itself. Only somebody who is still holding on to a grab can land half-way through a spin.
    const h = Math.max(0, this.y - this.ground.y), low = (this.vy + Math.sqrt(Math.max(0, this.vy ** 2 + 2 * G * h))) / G < 0.32;
    const wantSpin = this.grab || (input.jump && !low) ? input.x : 0;
    this.airSpin = ease(this.airSpin, wantSpin * 6.6, wantSpin ? 7 : 5, dt); this.spin += this.airSpin * dt;
    if (!wantSpin) { const half = Math.round(this.spin / Math.PI) * Math.PI; this.spin = ease(this.spin, half, low ? 16 : 7, dt); if (low) this.airSpin = ease(this.airSpin, 0, 16, dt); }
    this.speed = Math.hypot(this.vx, this.vz); if (this.speed > 1) this.yaw += wrap(Math.atan2(this.vx, -this.vz) - this.yaw) * Math.min(1, dt * 8);
    this.slip = ease(this.slip, 0, 6, dt);

    // A flip pressed a little too early starts as soon as it can, also one held down since the crouch. Pressed just before touchdown it is meant for the next jump. A late one is hurried a little.
    if ((press.flip || (this.open > 0 && (this.flipAge < WAITS || (this.flipUp < 0.08 && this.flipAge < this.heldFor + EARLY)))) && !this.flip) { const left = this.left(); if (left > 0.15) { this.endGrab(); this.flip = FLIPS[press.flip || this.flipWay === "none" || this.flipAge > WAITS ? way(input.x, input.y) : this.flipWay]; this.flipT = 0; this.flipAge = 9; this.rush = clamp(left / (0.68 * this.flip.time), 0.75, 1); } }
    if (this.flip) { this.flipT += dt / (this.flip.time * this.rush); if (this.flipT >= 1) { this.trick(this.flip.name, this.flip.points * this.airPay); this.flip = null; } }
    if (input.grab && !this.flip && this.air > 0.12) {
      if (!this.grab) { this.grab = GRABS[way(input.x, input.y)]; this.grabT = 0; }
      this.grabT += dt;
    } else if (this.grab) { this.endGrab(); this.open = 0.02; }
    this.grabIn = ease(this.grabIn, this.grab ? 1 : 0, 11, dt);
    this.crouch = ease(this.crouch, this.grab ? 1 : this.flip ? 0.62 : 0.5, 10, dt);
    const hook = input.grind || this.hookAge < HOOK; if (this.railCool <= 0 && (hook || this.vy < 0)) this.catchRail(hook ? 1.15 : 0.42, input, dt);
  }
  private under() { const r = this.course.routes[this.route], s = this.spots[this.route].s; return !!r.role.under && s > 45 && s < r.length - 45; }
  /** On a route, or in the air just off a raised one. */
  private over(route: number) { return this.route === route || (route > 0 && this.lastRoute === 0 && Math.abs(this.spots[route].lat) < 6 && this.y > this.course.main.height(this.spots[0].s) + 1.5); }
  /** One grab counts in each jump, and only when it was held. */
  private endGrab() { if (this.grab && this.grabT >= 0.2 && !this.grabbed) { this.grabbed = true; this.trick(this.grab.name, this.grab.points * clamp((this.grabT - 0.08) / 0.4, 0, 1) * (0.7 + Math.min(1, this.grabT * 0.6)) * this.airPay); } this.grab = null; }

  /** Pulls the board onto a rail that is close enough. Holding grind reaches further. */
  private catchRail(reach: number, input: Input, dt: number) {
    const { s, lat } = this.spots[this.route], R = this.course.routes[this.route], q = R.near(s); if (this.vx * q.fx + this.vz * q.fz < 3) return;
    for (const r of this.course.rails) {
      if (r.route !== this.route || s < r.s0 - 0.2 || s > r.s1 - 1.5 || Math.abs(lat - r.lat) > reach) continue;
      const top = R.deck(s, r.lat) + r.h; if (this.y < top - 0.35) continue;
      // Too high over it: the button brings the board down, or a jump a little too early would sail over the whole rail.
      if (this.y > top + (reach > 1 ? 0.75 : 0.3)) { if (reach > 1 && this.y < top + 3) this.vy = Math.max(this.vy - 45 * dt, Math.min(this.vy, q.slope * this.speed - 6)); continue; }
      this.rail = r; this.mode = "grind"; this.balance = clamp((lat - r.lat) * 0.2, -0.25, 0.25); this.wobble = this.railT = 0; if (this.flip && this.flipT > 0.6) this.trick(this.flip.name, this.flip.points * this.airPay);
      this.flip = null; this.endGrab(); this.spin = Math.round(this.spin / Math.PI) * Math.PI;
      this.grindKind = Math.abs(input.x) > 0.5 ? 3 : input.y > 0.4 ? 2 : input.y < -0.4 ? 1 : 0;
      this.plain = false; this.combo.hops = 0; this.trick(GRINDS[this.grindKind], 90 * this.worth()); this.emit({ kind: "grind", rail: r }); this.speed = Math.max(this.speed, 9); return;
    }
  }

  private grindOn(input: Input, press: { jump: boolean; letGo: boolean }, dt: number) {
    const r = this.rail!, R = this.course.routes[this.route], spot = this.spots[this.route], p = R.near(spot.s);
    this.speed = Math.min(FAST, Math.max(8, this.speed + (-p.slope * 9 - 0.9 + (this.boosting ? 10 : 0) - Math.max(0, this.speed - 26) * 1.5) * dt)); spot.s += this.speed * dt * (1 / Math.max(0.5, 1 - p.curve * r.lat)); spot.lat = ease(spot.lat, r.lat, 18, dt);
    const oy = this.y; R.point(spot.s, spot.lat, this); this.y = ease(oy + p.slope * this.speed * dt, R.deck(spot.s, r.lat) + r.h, 25, dt);
    this.vx = p.fx * this.speed; this.vz = p.fz * this.speed; this.vy = p.slope * this.speed; this.yaw += wrap(p.heading - this.yaw) * (1 - Math.exp(-16 * dt)); this.slip = ease(this.slip, this.grindKind === 3 ? 1.45 : 0, 12, dt); this.steer = ease(this.steer, input.x, 7, dt); this.slide = 0;
    const c = this.combo; this.railT += dt; this.balance = this.wander(this.balance, input.x, dt, 1, this.railT); c.idle = 0; c.rolled += dt;
    // Staying near the middle pays more than twice as much. Every second pays less than the one before.
    c.points += ((Math.abs(this.balance) < 0.35 ? 260 : 110) * dt * 3) / (3 + c.rolled);
    this.crouch = ease(this.crouch, input.jump ? 1 : 0.5, 9, dt); if (input.jump) this.charge = Math.min(1, this.charge + dt * 2.6);
    if (press.letGo) { this.leaveRail(0); this.offEnd(input); return; }
    if (spot.s >= r.s1) { this.leaveRail(0); this.slipOff(true); this.vy = Math.max(this.vy, p.slope * this.speed) + 1.2; return; }
    if (Math.abs(this.balance) >= 1) this.leaveRail(Math.sign(this.balance));
  }
  /** Jumps off a rail, also just after its end. */
  private offEnd(input: Input) { const p = this.course.routes[this.route].near(this.spots[this.route].s), side = input.x; this.vy = Math.max(0, p.slope * this.speed) + (POP + this.charge * 1.2) * this.skill.pop; this.charge = this.late = this.popAge = 0; this.open = EARLY; this.vx += p.rx * side * 3; this.vz += p.rz * side * 3; this.emit({ kind: "pop", clean: false }); }
  private leaveRail(side: number) {
    if (!this.rail) return; const p = this.course.routes[this.route].near(this.spots[this.route].s);
    // Falling off costs nothing but the bonus, and always ends on the road side.
    if (side) { const s = this.rail.kind === "guard" ? -Math.sign(this.rail.lat) : side; this.vx += p.rx * s * 2.6; this.vz += p.rz * s * 2.6; this.vy = 1.4; }
    this.rail = null; this.railCool = 0.35; this.takeOff(); this.emit({ kind: "offRail", fell: !!side });
  }

  /** Balance tips by itself, faster the further it is gone, the faster you go and the longer it lasts. The first moments are kind. */
  private wander(b: number, x: number, dt: number, rate: number, t: number) {
    this.seed = (this.seed * 16807) % 2147483647; const n = this.seed / 2147483647 - 0.5, hard = ((0.8 + this.speed / 30) * (1 + 0.4 * t) * Math.min(1, 0.45 + t)) / this.skill.balance;
    this.wobble = ease(this.wobble, n * 9, 1.6, dt); return clamp(b + ((b * 1.12 + this.wobble * 0.6) * hard + x * 2.3) * dt * rate, -1, 1);
  }

  /** Moves, finds the surface underneath, and decides between rolling, flying and landing. */
  private settle(dt: number) {
    this.x += this.vx * dt; this.z += this.vz * dt;
    const T = this.terrain, routes = this.course.routes;
    // Whoever is deep in a pit when it ends runs into its far wall, and isn't lifted out onto the road.
    { const i = this.route, was = this.spots[i], g = T.gaps(i).find((g) => g.drop && was.s > g.from && was.s < g.to); if (g) { const q = routes[i].locate(this.x, this.z, was.s); if (q.s >= g.to - 0.4 && this.y < routes[i].height(g.to) - 1) { const y = this.y; this.spots[i] = { s: g.to - 0.5, lat: was.lat }; routes[i].point(g.to - 0.5, was.lat, this); this.y = y; this.bail(0, "gap"); if ((this.mode as Mode) === "bail") { this.ground = T.surface(i, this.spots[i], this.y, this.ground, this.gone); return; } } } }
    let best: Ground | null = null, bestY = -Infinity;
    for (let i = 0; i < routes.length; i++) {
      const forks = this.course.forks[i - 1];
      if (i !== this.route && i > 0 && (this.progress < forks.from - 30 || this.progress > forks.to + 30)) continue;
      const known = this.spots[i], jump = i === this.route || Math.hypot(known.s) >= 0 && this.tracked(i);
      // On a side way that cuts off a loop of the road, the nearest bit of road is lost sight of: look for it again from where the side way says you are.
      const lost = i === 0 && this.route > 0 && (routes[this.route].role.skips || Math.abs(known.s - this.progress) > 40), spot = routes[i].locate(this.x, this.z, lost ? T.along(this.route, this.spots[this.route].s) : jump ? known.s : -1); this.spots[i] = spot;
      if ((lost && Math.abs(spot.s - this.progress) > 20) || !T.contains(i, spot)) continue;
      // Nobody rolls sideways off one way into the hole of another.
      if (i !== this.route && T.gaps(i).some((g) => spot.s > g.from && spot.s < g.to)) continue;
      // Out of the middle of a canal nobody jumps up through the bridge.
      if (i === 0 && this.under()) continue;
      const g = T.surface(i, spot, this.y, i === this.route ? this.ground : { ...this.ground }, this.gone);
      // A roof's lip may be a little above you. A road overhead may not, or a jump in the canal would end on the bridge.
      if (g.y > this.y + (this.mode === "air" ? (i === this.route || routes[i].role.lip ? 1 : 0.4) : i === this.route || routes[i].role.lip ? 0.75 : 0.35)) continue;
      if (g.y > bestY + (i === this.route ? -0.05 : 0.05)) { bestY = g.y; best = g; }
    }
    if (!best) best = this.fence();
    if (this.mode === "bail") return;
    this.ground = best; this.route = best.route;
    // Rolling across either end of a side way is not the same as taking it.
    if (this.route === 0) this.lastRoute = 0; else if (this.route !== this.lastRoute && best.s > 40 && best.s < routes[this.route].length - 40) { if (!this.taken.has(this.route)) this.emit({ kind: "fork", route: this.route }); this.taken.add(this.route); this.lastRoute = this.route; }
    this.bump(); if ((this.mode as Mode) === "bail") return; if (this.mode === "ground") this.kerb(dt);

    const p = routes[this.route].near(best.s), v = this.vx * p.fx + this.vz * p.fz, w = this.vx * p.rx + this.vz * p.rz, climb = best.slope * v + best.side * w;
    if (this.mode === "ground") {
      const fall = this.vy - G * dt, y = this.y + fall * dt;
      // Small dips are ridden, real drops and crests are flown over.
      if (y > best.y + 0.35 || (y > best.y + 0.05 && this.vy - climb > 1.15)) { this.vy = fall; this.y = y; this.slipOff(false); }
      else { const rise = (best.y - this.y) / dt; this.y = best.y; this.vy = Math.abs(rise) < 14 ? ease(this.vy, clamp(rise, climb - 3, climb + 3), 30, dt) : climb; }
    } else {
      this.y += this.vy * dt;
      if (this.y <= best.y && this.vy - climb <= 0.5 && this.popAge > 0.06) this.land(best, climb);
    }
  }
  private track: number[] = [];
  /** Side routes are searched from scratch until they've been followed for a step. */
  private tracked(i: number) { const now = Math.round(this.time * 1000), ok = now - (this.track[i] ?? -999) < 40; this.track[i] = now; return ok; }

  private land(g: Ground, climb: number) {
    const hard = climb - this.vy, pay = this.airPay, pit = this.terrain.pit(g.route, g.s);
    this.y = g.y; if (pit) { this.vy = climb; this.mode = "ground"; this.bail(0, "gap"); if ((this.mode as Mode) === "bail") return; } this.vy = climb; this.mode = "ground";
    const turned = this.spin / Math.PI, half = Math.round(turned), off = Math.abs(turned - half);
    if (Math.abs(half) >= 1) this.trick(`${Math.abs(half) * 180}`, 80 * Math.abs(half) ** 1.3 * pay);
    const unfinished = this.flip !== null && this.flipT < 0.62; if (this.flip && !unfinished) this.trick(this.flip.name, this.flip.points * pay);
    const stuck = this.grab !== null && this.grabT > 0.12 && hard > 7; this.endGrab(); this.flip = null; this.spin = 0; this.grabIn = 0;
    if (unfinished || (off > 0.4 && Math.abs(turned) > 0.3) || hard > 26 || (stuck && off > 0.2)) { this.bail(); return; }
    if (this.air > 1.15) this.trick("Big Air", Math.min(2.2, this.air) * 90 * pay, true);
    // An empty hop doesn't keep a combo alive.
    const c = this.combo; if (c.count) { c.lands++; if (this.plain) c.hops++; } if (this.airTricks) c.idle = 0; const long = this.air > 0.4, clean = long && this.letT > 0;
    this.jolt = hard > 12 ? 0.93 : 1; this.speed *= this.jolt; this.emit({ kind: "land", hard, clean }); this.air = 0; this.charge = 0; this.crouch = Math.min(1, 0.35 + hard * 0.05); this.late = 0;
    if (clean) this.clean(); if (c.hops >= HOPS) this.bank(); if (clean) return; if (this.tapT > 0) { this.tapT = 0; this.pop(); } else if (long && this.held.jump && this.heldFor > 0.16) this.cleanT = CLEAN[1];
  }

  /** Outside every route: slide along the edge, or crash if it was hit head-on. */
  private fence(): Ground {
    let i = this.route; const p0 = this.course.routes[i];
    if (i > 0 && (this.spots[i].s < 0 || this.spots[i].s > p0.length || this.terrain.gaps(i).some((g) => !g.drop && this.spots[i].s > g.from - 1 && this.spots[i].s < g.to))) i = 0;
    const R = this.course.routes[i], spot = this.spots[i]; spot.s = clamp(spot.s, 0, R.length - 0.01);
    const p = R.near(spot.s), l = -(p.half + p.walkL), r = p.half + p.walkR, lat = clamp(spot.lat, l + 0.02, r - 0.02), deep = Math.abs(spot.lat - lat), side = Math.sign(spot.lat - lat);
    const into = (this.vx * p.rx + this.vz * p.rz) * side;
    if (deep > 1.3 || into > (this.mode === "air" ? 15 : 13)) { const x = this.x, z = this.z, y = this.y; spot.lat = lat; if (deep < 0.5) { R.point(spot.s, lat, this); this.y = y; } this.bail(-side * 3, "wall"); if (this.mode === "bail") return this.terrain.surface(i, spot, this.y, this.ground, this.gone); this.x = x; this.z = z; }
    // Where the walls close in all at once they push you over a few steps.
    spot.lat = side ? side * Math.max(side * lat, side * spot.lat - 12 / 120) : lat; const y = this.y; R.point(spot.s, spot.lat, this); this.y = y;
    if (into > 0) { this.vx -= p.rx * into * side * 1.25; this.vz -= p.rz * into * side * 1.25; this.swing = wrap(p.heading - this.yaw) * 0.5; if (into > 1.5) { this.speed *= 1 - Math.min(0.25, into * 0.025); this.scrape(); } }
    return this.terrain.surface(i, spot, this.y, this.ground, this.gone);
  }

  private scrape() { this.scraped = this.time; if (this.touch <= 0) this.emit({ kind: "scrape" }); this.touch = 0.3; }
  private bump() {
    const spot = this.spots[this.route], R = this.course.routes[this.route], ahead = (p = R.near(spot.s)) => this.vx * p.fx + this.vz * p.fz;
    /** Pushes the rider to one side over a few steps, and takes the speed that way off them. */
    const aside = (to: number, side: number) => { const p = R.near(spot.s); spot.lat = side * Math.min(side * to, side * spot.lat + 8 / 120); const y = this.y; R.point(spot.s, spot.lat, this); this.y = y; const v = (this.vx * p.rx + this.vz * p.rz) * side; if (v < 0) { this.vx -= p.rx * v * side * 1.3; this.vz -= p.rz * v * side * 1.3; this.speed *= 0.985; this.swing = wrap(p.heading - this.yaw) * 0.4; } };
    for (const b of this.terrain.beside(this.route, spot.s)) {
      const ds = spot.s - b.s, dl = spot.lat - b.lat, skin = b.near ? SKIN : 0.27; if (Math.abs(ds) > b.ls + 0.35 || Math.abs(dl) > b.lw + skin - 0.02 || this.gone.has(b.id)) continue;
      if (this.y > R.deck(b.s, b.lat) + b.h - 0.22) continue;
      if (b.soft) { if (Math.abs(dl) > b.lw + 0.25) continue; this.gone.add(b.id); this.speed *= 0.93; this.emit({ kind: "knock", block: b }); continue; }
      // Square on is a fall, whichever way they were going. A corner or a flank pushes you aside over a few steps and costs a little speed.
      if (Math.abs(dl) < b.lw * 0.62 && ds * ahead() < 0 && this.speed > 6) { const car = b.near && b.lw > 0.8; this.bail(0, car ? "car" : "block", car ? b : null); if ((this.mode as Mode) === "bail") return; }
      this.scrape(); const side = Math.sign(dl) || 1; aside(b.lat + side * (b.lw + skin), side);
    }
    // Only the front of a ramp lets you up. The sides and the back are walls once they stand higher than a kerb.
    for (const q of this.terrain.ramps(this.route)) {
      const u = spot.s - q.s, dl = spot.lat - q.lat, w = q.half + 0.12; if (u < 0 || u > q.len + 0.12 || Math.abs(dl) >= w || this.y > R.deck(spot.s, spot.lat) + Math.min(1, u / q.len) ** 1.35 * q.h - LIP) continue;
      this.scrape(); if (ahead() < 0 && q.len + 0.12 - u < w - Math.abs(dl)) { const p = R.near(spot.s), v = ahead(p), y = this.y; spot.s = Math.min(q.s + q.len + 0.13, spot.s + 0.3); R.point(spot.s, spot.lat, this); this.y = y; this.vx -= p.fx * v; this.vz -= p.fz * v; this.speed = 0; } else { const side = Math.sign(dl) || 1; aside(q.lat + side * (w + 0.01), side); }
    }
  }

  /** Rails, ledges and benches are solid from the side. The way round them starts a little before, unless a jump is coming. */
  private kerb(dt: number) {
    const spot = this.spots[this.route], R = this.course.routes[this.route], p = R.near(spot.s), ahead = this.held.jump ? 0 : 1 + this.speed * 0.13;
    for (const r of this.course.rails) {
      if (r.route !== this.route || spot.s < r.s0 - ahead || spot.s > r.s1 || this.y > R.deck(spot.s, r.lat) + r.h - 0.2) continue;
      const dl = spot.lat - r.lat, wide = (r.kind === "ledge" ? 0.3 : r.kind === "bench" ? 0.24 : 0.06) + 0.24; if (Math.abs(dl) >= wide) continue;
      // Always the side with more room; a guard rail only has one.
      const side = r.kind === "guard" ? -Math.sign(r.lat) : Math.abs(dl) > 0.03 ? Math.sign(dl) : -Math.sign(r.lat) || 1, at = spot.s >= r.s0; spot.lat = side * Math.min(side * r.lat + wide + 0.01, side * spot.lat + (at ? 8 : 5) * dt); const y = this.y; R.point(spot.s, spot.lat, this); this.y = y;
      const v = (this.vx * p.rx + this.vz * p.rz) * side; if (v < 0) { this.vx -= p.rx * v * side * 1.2; this.vz -= p.rz * v * side * 1.2; this.swing = wrap(p.heading - this.yaw) * 0.4; }
      if (at) { if (this.touch <= 0) this.speed *= 0.97; this.scrape(); }
    }
  }

  /** Passing something solid closely at speed pays, once it is behind and only if it wasn't touched. */
  private near() {
    const spot = this.spots[this.route];
    // Flying over it is not passing it.
    for (const b of this.terrain.beside(this.route, spot.s)) if (b.near && !b.soft && Math.abs(spot.s - b.s) < b.ls + 0.4 && this.y < this.course.routes[this.route].deck(b.s, b.lat) + b.h) this.close(b, spot.lat - b.lat, b.lw, false);
    for (const [car, q] of this.passing) { if (this.time - q.at < 0.03) continue; this.passing.delete(car);
      if (q.bad || q.gap < SKIN || q.gap > NEAR || this.speed < 14 || this.mode === "bail" || this.wrongWay || this.time - this.fellAt < 3 + 1.25 || this.time - this.scraped < 0.5 || this.time - (this.nearSeen.get(car) ?? -9) < 4) continue;
      this.nearSeen.set(car, this.time); this.trick("Near Miss", 120, true); this.fill(0.04); this.emit({ kind: "near", side: q.side, gap: q.gap, moving: q.moving, car: car as Block | Car }); }
  }
  /** Beside a car at this moment, `dl` metres to the right of its middle. */
  close(car: Block | Car, dl: number, half: number, moving: boolean) {
    const gap = Math.abs(dl) - half, q = this.passing.get(car); if (!q) { this.passing.set(car, { gap, side: -Math.sign(dl) || 1, bad: this.touch > 0, moving, at: this.time }); return; }
    if (gap < q.gap) { q.gap = gap; q.side = -Math.sign(dl) || 1; } q.bad ||= this.touch > 0; q.at = this.time;
  }
  /** Pushed off the flank of a moving car. */
  nudge(side: number, deep: number) { const p = this.course.routes[this.route].near(this.spots[this.route].s), out = (this.vx * p.rx + this.vz * p.rz) * side, push = Math.max(0, Math.min(4, 1 + deep * 8) - out); this.vx += p.rx * side * push; this.vz += p.rz * side * push; this.scrape(); }

  /** The free place nearest to where they lie, with a second's room ahead. */
  private clear(route: number, s: number, lat: number): Spot {
    const R = this.course.routes[route]; let best = { s, lat }, cost = Infinity;
    for (let d = 0; d <= 12; d += 1.5) for (const at of d ? [s - d, s + d] : [s]) {
      if (at < 2 || at > R.length - 6 || d >= cost) continue; let lo = -99, hi = 99;
      for (let i = 0; i <= 14; i += 2) { const p = R.near(at + i); lo = Math.max(lo, -(p.half + Math.min(p.walkL, 2.6)) + 0.5); hi = Math.min(hi, p.half + Math.min(p.walkR, 2.6) - 0.5); }
      const here = clamp(lat, lo, hi);
      for (const l of [here, ...Array.from({ length: Math.floor((hi - lo) / 0.3) + 1 }, (_, i) => lo + i * 0.3)]) {
        let c = d + Math.abs(l - lat); if (c >= cost) continue;
        for (const b of this.terrain.blocks(route)) if (!b.soft && b.s + b.ls > at - 0.6 && b.s - b.ls < at + 13 && Math.abs(b.lat - l) < b.lw + 0.7) c += 40;
        for (const q of this.terrain.ramps(route)) if (at > q.s - 0.5 && at < q.s + q.len + 0.3 && Math.abs(q.lat - l) < q.half + 0.4) c += 40;
        if (route === 0) for (const k of this.cars) { const gap = k.s - at; if (Math.abs(k.lat - l) < 1.7 && gap > (k.speed > 0 ? -8 : -3) && gap < (k.speed > 0 ? 16 : 40)) c += 40; }
        if (c < cost) { cost = c; best = { s: at, lat: l }; }
      }
    }
    return best;
  }

  private lieDown(dt: number) {
    this.tumble(this.bailT, dt, 0); this.bailT += dt; this.speed = Math.hypot(this.body.vx, this.body.vz); this.progress = this.reach(); if (this.crossed) this.time = this.crossed; else if (this.progress >= this.course.finish) this.crossed = this.time; if (this.bailT < 1.25) return;
    // Up again where the body stopped, moved only as far as it takes to be clear of things.
    const route = this.route, spot = this.spots[route]; for (const g of this.terrain.gaps(route)) if (spot.s > g.from - 6 && spot.s < g.to + 1) spot.s = g.to + 2;
    const at = this.clear(route, spot.s, spot.lat); this.place(at.s, at.lat, Math.max(3, Math.min(12, this.speed)), route, true); this.push = 0; this.safe = 2; this.fresh = 2.5; this.emit({ kind: "respawn" });
  }

}
