import { clamp, ease, mix, wrap } from "./math";
import { START, type Block, type Ground, type Rail, type Terrain } from "./course";
import type { Spot } from "./route";
import { FLIPS, GRABS, GRINDS, way, type Flip, type Grab } from "./tricks";

export interface Input {
  /** -1 left to 1 right, and -1 back to 1 forward. */
  x: number; y: number;
  jump: boolean; flip: boolean; grab: boolean; grind: boolean; boost: boolean; shoveL: boolean; shoveR: boolean;
}
export const noInput = (): Input => ({ x: 0, y: 0, jump: false, flip: false, grab: false, grind: false, boost: false, shoveL: false, shoveR: false });

export type Mode = "ground" | "air" | "grind" | "bail";
export type Event =
  | { kind: "pop"; clean: boolean } | { kind: "land"; hard: number; clean: boolean } | { kind: "bail"; vx: number; vy: number; vz: number } | { kind: "grind"; rail: Rail } | { kind: "offRail" }
  | { kind: "trick"; name: string; points: number; count: number } | { kind: "banked"; points: number; boost: number } | { kind: "lost" }
  | { kind: "near" } | { kind: "shove"; hit: boolean; side: number } | { kind: "knock"; block: Block } | { kind: "scrape" } | { kind: "push" } | { kind: "respawn" } | { kind: "fork"; route: number };

/** What a rider can do. 1 is average. */
export interface Skill { speed: number; turn: number; pop: number; balance: number }

const G = 15.5, POP = 5.6;
/** Metres per second. */
export const CRUISE = 23, FAST = 31;

export class Skater {
  x = 0; y = 0; z = 0; vx = 0; vy = 0; vz = 0;
  /** Direction of travel, and where the board points relative to it. */
  yaw = 0; slip = 0; spin = 0;
  mode: Mode = "ground"; route = 0; spots: Spot[] = [];
  ground: Ground = { y: 0, slope: 0, side: 0, route: 0, s: 0, lat: 0, kind: "road", found: true };
  speed = 0; steer = 0; crouch = 0; tuck = 0; charge = 0; slide = 0; push = 0; lean = 0; air = 0; bob = 0;
  flip: Flip | null = null; flipT = 0; flipName = ""; grab: Grab | null = null; grabT = 0; grabIn = 0;
  rail: Rail | null = null; grindKind = 0; balance = 0; wobble = 0; manual = false; manualIn = 0; railCool = 0;
  boost = 0.25; boosting = false;
  combo = { points: 0, count: 0, names: [] as string[], idle: 0, rolled: 0 }; score = 0; best = 0;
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
  cars: readonly { s: number; lat: number; speed: number }[] = [];
  private nearSeen = new Map<object, number>(); private airSpin = 0; private lastRoute = 0; private taken = new Set<number>(); private popAge = 9; private tipped = false; private touch = 0; private fresh = 0; private swing = 0;

  constructor(readonly terrain: Terrain, readonly skill: Skill, lane: number, readonly gone: Set<number>) { this.place(START - Math.abs(lane) * 0.4, lane); }

  get course() { return this.terrain.course; }

  place(s: number, lat: number, speed = 0, route = 0) {
    const r = this.course.routes[route], p = r.near(s);
    r.point(s, lat, this); this.route = route; this.lastRoute = s > 40 ? route : 0; this.spots = this.course.routes.map((q) => q.locate(this.x, this.z)); this.spots[route] = { s, lat };
    this.y = this.terrain.surface(route, this.spots[route], this.y + 0.2, this.ground, this.gone).y;
    this.yaw = p.heading; this.speed = speed; this.vx = p.fx * speed; this.vz = p.fz * speed; this.vy = p.slope * speed;
    this.mode = "ground"; this.slip = this.spin = this.steer = this.balance = this.air = 0; this.flip = this.grab = null; this.rail = null; this.manual = false; this.swing = 0; this.progress = this.reach();
  }

  private reach() { return this.route === 0 ? this.spots[0].s : this.terrain.along(this.route, this.spots[this.route].s); }

  emit(e: Event) { this.events.push(e); }

  private trick(name: string, points: number) {
    if (this.finished) return;
    // The same trick again in one combo pays half each time and doesn't raise the multiplier, so it takes different ones to build a big combo.
    const c = this.combo, again = c.names.filter((n) => n === name).length; if (!again) c.count++; points = Math.round(points / 2 ** Math.min(again, 6)); c.points += points; c.idle = 0; c.names.push(name); this.emit({ kind: "trick", name, points, count: c.count });
  }
  private bank() {
    const c = this.combo; if (!c.count) return;
    const points = Math.round(c.points * (1 + (c.count - 1) * 0.5)), gain = clamp(points / 1500, 0.03, 0.75);
    this.score += points; this.best = Math.max(this.best, points); this.boost = Math.min(1, this.boost + gain);
    this.emit({ kind: "banked", points, boost: gain }); this.combo = { points: 0, count: 0, names: [], idle: 0, rolled: 0 };
  }

  bail(push = 0) {
    if (this.safe > 0 || this.mode === "bail" || this.finished) return;
    if (this.combo.count) this.emit({ kind: "lost" });
    this.combo = { points: 0, count: 0, names: [], idle: 0, rolled: 0 }; this.mode = "bail"; this.bailT = 0; this.rail = null; this.manual = false; this.flip = this.grab = null; this.boosting = false;
    const p = this.course.routes[this.route].near(this.spots[this.route].s);
    // Thrown forwards, but never under a van: with something in the way the body flies only as far as there is room, or bounces back off it.
    const m = this.course.routes[this.route].point(this.spots[this.route].s, this.spots[this.route].lat, { x: 0, y: 0, z: 0 }), start = this.spots[this.route]; let across = (this.vx * p.rx + this.vz * p.rz) * 0.75 + push, along = (this.vx * p.fx + this.vz * p.fz) * 0.75;
    const aim = () => { this.body = { x: m.x, z: m.z, vx: (p.fx * along + p.rx * across) * 0.87, vz: (p.fz * along + p.rz * across) * 0.87, wall: 0 }; };
    // Not into a wall either: the drawn body would be flung off it to the far side of the street.
    for (let n = 0; n < 9; n++) { aim(); this.roomFor(); if (!this.body.wall) break; across -= this.body.wall * Math.max(1.5, Math.abs(across) * 0.3); }
    for (aim(); along > 1.5 && !this.roomFor(); aim()) { along *= 0.85; if (along <= 1.5) along = -2; } aim();
    this.spots[this.route] = start; this.emit({ kind: "bail", vx: this.body.vx / 0.87, vy: Math.max(1.5, this.vy * 0.4 + 2.5), vz: this.body.vz / 0.87 });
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
    for (const o of this.terrain.blocks(this.route)) if (!o.soft && (o.h > 1 || t > 0.35) && meets(o.s, o.lat, o.ls, o.lw)) { b.vx = b.vz = 0; return false; }
    // Oncoming drivers have their foot on the brake by now; those in front drive on.
    if (this.route === 0) for (const c of this.cars) if (meets(c.s + Math.max(0, c.speed) * ahead, c.lat, 2.2, 0.9)) { b.vx = b.vz = 0; return false; }
    const m = R.point(s, lat, { x: 0, y: 0, z: 0 }); b.x = m.x; b.z = m.z; this.spots[this.route] = { s, lat }; return true;
  }
  private roomFor() { const at = this.spots[this.route]; let ok = true; for (let t = 0; t < 1.25 && ok; t += 1 / 40) ok = this.tumble(t, 1 / 40, t); this.spots[this.route] = at; return ok; }

  /** Knocked by somebody else. */
  hit(side: number, power: number) {
    if (this.safe > 0 || this.mode === "bail") return;
    this.stagger = 1; this.staggerSide = side; const p = this.course.routes[this.route].near(this.spots[this.route].s);
    this.vx += p.rx * side * power; this.vz += p.rz * side * power;
    if (this.mode === "grind") { this.leaveRail(side); if (power > 4.5) this.bail(side * 2); }
  }

  step(input: Input, dt: number) {
    const press = { jump: input.jump && !this.held.jump, letGo: !input.jump && this.held.jump, flip: input.flip && !this.held.flip, grind: input.grind && !this.held.grind, sl: input.shoveL && !this.held.sl, sr: input.shoveR && !this.held.sr };
    this.held = { jump: input.jump, flip: input.flip, grab: input.grab, grind: input.grind, sl: input.shoveL, sr: input.shoveR };
    if (this.frozen) { this.crouch = ease(this.crouch, 0.25, 6, dt); return; }
    if (!this.finished) this.time += dt;
    this.safe = Math.max(0, this.safe - dt); this.shoveT = Math.max(0, this.shoveT - dt * 2.4); this.stagger = Math.max(0, this.stagger - dt * 1.6); this.railCool = Math.max(0, this.railCool - dt); this.popAge += dt; this.touch = Math.max(0, this.touch - dt); this.fresh = Math.max(0, this.fresh - dt);
    if (this.mode === "bail") return this.lieDown(dt);
    if ((press.sl || press.sr) && this.shoveT <= 0) { this.shoveT = 1; this.shoveSide = press.sl ? -1 : 1; this.emit({ kind: "shove", hit: false, side: this.shoveSide }); }

    this.boosting = input.boost && this.boost > 0.01 && this.mode !== "air" && !this.finished;
    if (this.boosting) this.boost = Math.max(0, this.boost - dt * 0.23);
    // A knock against a wall turns the board over a few steps, not in one.
    if (this.swing) { const d = this.swing * (1 - Math.exp(-14 * dt)); this.yaw += d; this.swing = Math.abs(this.swing - d) < 0.002 ? 0 : this.swing - d; }
    const railed = this.mode === "grind"; if (this.mode === "ground") this.roll(input, press, dt);
    else if (this.mode === "air") this.fly(input, press, dt);
    else this.grindOn(input, press, dt);
    // Coming off a rail, the rail has already moved the rider this step.
    if (!railed && (this.mode === "ground" || this.mode === "air")) this.settle(dt);
    this.combo.idle += dt;
    if (this.combo.count && this.mode === "ground" && !this.manual && this.combo.idle > 0.75) this.bank();
    this.bob += this.speed * dt;
    this.near(dt);
    const main = this.progress = this.reach();
    if (!this.finished && main >= this.course.finish) { this.bank(); this.finished = true; }
  }

  private roll(input: Input, press: { jump: boolean; letGo: boolean; flip: boolean; grind: boolean }, dt: number) {
    const R = this.course.routes[this.route], p = R.near(this.spots[this.route].s), k = this.skill;
    const braking = input.y < -0.4, sliding = braking && Math.abs(input.x) > 0.25 && this.speed > 7;
    this.steer = ease(this.steer, this.finished ? 0 : input.x, this.steer * input.x < 0 ? 14 : 9, dt);
    this.slide = ease(this.slide, sliding ? Math.sign(input.x) : 0, sliding ? 9 : 6, dt);
    this.tuck = ease(this.tuck, input.y > 0.4 && Math.abs(input.x) < 0.5 && !input.jump ? 1 : 0, 6, dt);

    // Turning gets heavier with speed. A slide swings the board round and turns harder.
    // Somebody steering firmly into the mouth of a side way gets a tighter turn, since the way in is short at full speed.
    const into = this.route === 0 && Math.abs(this.steer) > 0.3 && this.terrain.mouth(this.spots[0].s) === Math.sign(this.steer) ? 1.4 : 1;
    const turn = into * (2.5 / (1 + this.speed * 0.052)) * k.turn * (1 + Math.abs(this.slide) * 0.75) * (1 - this.tuck * 0.35);
    this.yaw += this.steer * turn * dt;
    // The road carries you round its bends a little, and more so when you let go.
    const off = wrap(p.heading - this.yaw), help = (1 - Math.abs(this.steer)) * 2.1 + 0.25;
    if (Math.abs(off) < 1.6) this.yaw += off * help * dt + p.curve * this.speed * Math.cos(off) * mix(0.75, 0.3, Math.abs(this.steer)) * dt;

    const slope = this.ground.slope * Math.cos(wrap(this.yaw - p.heading));
    const top = (this.boosting ? FAST : CRUISE + this.tuck * 2.6) * k.speed * this.pace;
    let a = -slope * 11.5 + (this.ground.kind === "stairs" ? -0.4 : 0);
    a -= (this.speed / top) ** 2 * 1.3 + (this.speed > top ? (this.speed - top) * 3.6 : 0);
    if (this.boosting) a += 11;
    // The roofs and the canal are pushed along faster: the gaps want speed, and the canal is longer than the road.
    const run = this.ground.kind === "roof" || this.ground.kind === "canal" ? 20 : 13 * this.pace;
    if (this.speed < run && !braking && !this.finished) { a += 5.2 * (1 - this.speed / run);
      // The foot only comes down at a pace where that is possible. A stroke that has begun is finished.
      if (this.speed < (this.push ? 13 : 10)) this.push += dt; else this.push = 0; if (this.push > 0.95) { this.push = 0; this.emit({ kind: "push" }); } } else this.push = 0;
    // A few hard pushes after a fall, so that it costs a second or two and not the race.
    if (this.fresh > 0 && !braking && this.speed < 21) a += 7 * (1 - this.speed / 24);
    if (braking) a -= sliding ? 5.5 : 9;
    if (this.finished) a -= 7;
    a -= Math.abs(this.steer) * 0.7 + Math.abs(this.ground.side) * 0.6;
    this.speed = Math.max(0, this.speed + a * dt);
    if (Math.abs(this.slide) > 0.5) { this.boost = Math.min(1, this.boost + dt * 0.07); this.combo.idle = Math.min(this.combo.idle, 0.4); }
    this.slip = ease(this.slip, this.slide * 1.25, 9, dt);

    const vx = Math.sin(this.yaw) * this.speed, vz = -Math.cos(this.yaw) * this.speed, stick = 1 - Math.exp(-dt * (this.stagger > 0 ? 3 : 22));
    this.vx += (vx - this.vx) * stick; this.vz += (vz - this.vz) * stick;
    // The canal's walls push back, so you ride up and get carried down again.
    if (this.ground.side) { this.vx -= p.rx * this.ground.side * 13 * dt; this.vz -= p.rz * this.ground.side * 13 * dt; this.yaw -= this.ground.side * 0.55 * dt; }

    // After tipping over the button has to be let go before the next one.
    if (!input.grab) this.tipped = false;
    const wantManual = input.grab && !input.jump && this.speed > 5 && !this.tipped;
    if (wantManual && !this.manual) { this.manual = true; this.manualIn = 0; this.balance = 0; }
    if (this.manual) {
      this.manualIn += dt; this.combo.idle = 0; this.balance = this.wander(this.balance, input.x, dt, 0.8);
      const fair = Math.abs(this.balance) < 0.35;
      if (this.combo.count) { this.combo.rolled += dt; this.combo.points += ((fair ? 130 : 60) * dt * 3) / (3 + this.combo.rolled); } else if (this.manualIn > 0.35) this.trick("Manual", 40);
      if (Math.abs(this.balance) >= 1) this.tipped = true; if (!wantManual || this.tipped) this.manual = false;
    }

    if (input.jump) { this.charge = Math.min(1, this.charge + dt * 2.6); this.crouch = ease(this.crouch, 1, 12, dt); }
    else this.crouch = ease(this.crouch, Math.max(this.tuck * 0.85, 0.22 + Math.abs(this.steer) * 0.25), 7, dt);
    if (press.letGo) this.pop();
  }

  private pop() {
    // Popping off the last stretch of a ramp is worth more height.
    const lip = this.ground.kind === "ramp", up = (POP + this.charge * 1.9) * this.skill.pop * (lip ? 1.18 : 1);
    this.vy = Math.max(0, this.vy) * 0.7 + this.speed * Math.max(this.ground.slope, -0.12) * 0.5 + up; this.vy = Math.min(this.vy, 12); this.charge = 0; this.popAge = 0;
    this.emit({ kind: "pop", clean: lip }); this.takeOff(); if (lip) this.trick("Clean Pop", 60);
  }
  private takeOff() { this.mode = "air"; this.air = 0; this.airSpin = 0; this.manual = false; this.spin = 0; }

  private fly(input: Input, press: { jump: boolean; letGo: boolean; flip: boolean; grind: boolean }, dt: number) {
    this.air += dt; this.vy -= G * dt * (this.vy > 0 ? 0.92 : 1.05);
    this.combo.idle = 0; this.slide = ease(this.slide, 0, 6, dt); this.tuck = ease(this.tuck, 0, 4, dt); this.steer = ease(this.steer, input.x, 6, dt); this.push = 0;
    if (input.jump) this.charge = Math.min(1, this.charge + dt * 2.6); else this.charge = 0;
    // A gentle nudge in the air, and a spin when the button is held with a direction and you have height.
    const p = this.course.routes[this.route].near(this.spots[this.route].s);
    this.vx += p.rx * input.x * 5.5 * dt; this.vz += p.rz * input.x * 5.5 * dt;
    // The road's bend carries you along in the air too, or every jump in a corner would end in a wall.
    if (Math.abs(wrap(this.yaw - p.heading)) < 0.9) { const c = p.curve * this.speed * 0.9 * dt + wrap(p.heading - this.yaw) * 0.55 * (1 - Math.abs(input.x)) * dt, cs = Math.cos(c), sn = Math.sin(c), vx = this.vx; this.vx = vx * cs - this.vz * sn; this.vz = vx * sn + this.vz * cs; }
    // Too short a jump over a roof gap is helped along.
    if (this.course.gaps.some((g) => this.spots[2].s > g.from - 3 && this.spots[2].s < g.to + 1) && this.overRoofs()) { const v = this.vx * p.fx + this.vz * p.fz; if (v > 8 && v < 21) { this.vx += p.fx * 16 * dt; this.vz += p.fz * 16 * dt; }
      // And a jump that would end just under the lip of the next roof is carried onto it.
      const s = this.spots[2].s, g = this.course.gaps.find((q) => s < q.to + 1 && s > q.from - 3)!, t = (g.to + 0.8 - s) / Math.max(8, v), miss = this.course.routes[2].height(g.to + 0.8) + 0.1 - (this.y + this.vy * t - (G / 2) * t * t);
      if (t > 0.03 && miss > 0 && miss < 2.5) this.vy += Math.min(miss / t, 40 * dt); }
    // Under the bridge there is only so much air.
    if (this.under()) { const m = this.spots[0], main = this.course.main, e = main.near(m.s); if (Math.abs(m.lat) < e.half + e.walkL + 2) this.vy = Math.min(this.vy, Math.max(-2, (main.height(m.s) - 2.1 - this.y) * 6)); }
    // Close to the ground the board comes round by itself. Only somebody who is still holding on to a grab can land half-way through a spin.
    const h = Math.max(0, this.y - this.ground.y), low = (this.vy + Math.sqrt(Math.max(0, this.vy ** 2 + 2 * G * h))) / G < 0.32;
    const wantSpin = this.grab || (input.jump && !low) ? input.x : 0;
    this.airSpin = ease(this.airSpin, wantSpin * 6.6, wantSpin ? 7 : 5, dt); this.spin += this.airSpin * dt;
    if (!wantSpin) { const half = Math.round(this.spin / Math.PI) * Math.PI; this.spin = ease(this.spin, half, low ? 16 : 7, dt); if (low) this.airSpin = ease(this.airSpin, 0, 16, dt); }
    this.speed = Math.hypot(this.vx, this.vz); if (this.speed > 1) this.yaw += wrap(Math.atan2(this.vx, -this.vz) - this.yaw) * Math.min(1, dt * 8);
    this.slip = ease(this.slip, 0, 6, dt);

    if (press.flip && !this.flip && !this.grab) { this.flip = FLIPS[way(input.x, input.y)]; this.flipT = 0; }
    if (this.flip) { this.flipT += dt / this.flip.time; if (this.flipT >= 1) { this.trick(this.flip.name, this.flip.points); this.flip = null; } }
    if (input.grab && !this.flip && this.air > 0.12) {
      if (!this.grab) { this.grab = GRABS[way(input.x, input.y)]; this.grabT = 0; }
      this.grabT += dt;
    } else if (this.grab) this.endGrab();
    this.grabIn = ease(this.grabIn, this.grab ? 1 : 0, 11, dt);
    this.crouch = ease(this.crouch, this.grab ? 1 : this.flip ? 0.62 : 0.5, 10, dt);
    if (this.railCool <= 0 && (input.grind || this.vy < 0)) this.catchRail(input.grind ? 1.15 : 0.42, input);
  }
  private under() { const s = this.spots[3]?.s ?? 0; return this.route === 3 && s > 45 && s < this.course.routes[3].length - 45; }
  private overRoofs() { return this.route === 2 || (this.lastRoute === 0 && Math.abs(this.spots[2].lat) < 6 && this.y > this.course.main.height(this.spots[0].s) + 1.5); }
  private endGrab() { if (this.grab && this.grabT > 0.18) this.trick(this.grab.name, Math.round(this.grab.points * (0.7 + Math.min(1.6, this.grabT * 1.4)))); this.grab = null; }

  /** Pulls the board onto a rail that is close enough. Holding grind reaches further. */
  private catchRail(reach: number, input: Input) {
    const { s, lat } = this.spots[this.route], R = this.course.routes[this.route];
    for (const r of this.course.rails) {
      if (r.route !== this.route || s < r.s0 - 0.2 || s > r.s1 - 1.5 || Math.abs(lat - r.lat) > reach) continue;
      const top = R.height(s) + r.h; if (this.y < top - 0.35 || this.y > top + (reach > 1 ? 0.75 : 0.3)) continue;
      this.rail = r; this.mode = "grind"; this.balance = clamp((lat - r.lat) * 0.3, -0.4, 0.4); this.wobble = 0; if (this.flip && this.flipT > 0.6) this.trick(this.flip.name, this.flip.points);
      this.flip = null; this.endGrab(); this.spin = Math.round(this.spin / Math.PI) * Math.PI;
      this.grindKind = Math.abs(input.x) > 0.5 ? 3 : input.y > 0.4 ? 2 : input.y < -0.4 ? 1 : 0;
      this.trick(GRINDS[this.grindKind], 90); this.emit({ kind: "grind", rail: r }); this.speed = Math.max(this.speed, 9); return;
    }
  }

  private grindOn(input: Input, press: { jump: boolean; letGo: boolean }, dt: number) {
    const r = this.rail!, R = this.course.routes[this.route], spot = this.spots[this.route], p = R.near(spot.s);
    this.speed = Math.min(FAST, Math.max(8, this.speed + (-p.slope * 9 - 0.9 + (this.boosting ? 10 : 0)) * dt)); spot.s += this.speed * dt * (1 / Math.max(0.5, 1 - p.curve * r.lat)); spot.lat = ease(spot.lat, r.lat, 18, dt);
    const oy = this.y; R.point(spot.s, spot.lat, this); this.y = ease(oy + p.slope * this.speed * dt, R.height(spot.s) + r.h, 25, dt);
    this.vx = p.fx * this.speed; this.vz = p.fz * this.speed; this.vy = p.slope * this.speed; this.yaw += wrap(p.heading - this.yaw) * (1 - Math.exp(-16 * dt)); this.slip = ease(this.slip, this.grindKind === 3 ? 1.45 : 0, 12, dt); this.steer = ease(this.steer, input.x, 7, dt); this.slide = 0;
    this.balance = this.wander(this.balance, input.x, dt, 1); this.combo.idle = 0;
    // Staying near the middle pays more than twice as much.
    this.combo.points += (Math.abs(this.balance) < 0.35 ? 230 : 95) * dt;
    this.crouch = ease(this.crouch, input.jump ? 1 : 0.5, 9, dt); if (input.jump) this.charge = Math.min(1, this.charge + dt * 2.6);
    if (press.letGo) { this.leaveRail(0); this.vy = Math.max(0, this.vy) + (POP + this.charge * 1.2) * this.skill.pop; this.charge = 0; const side = input.x; this.vx += p.rx * side * 3; this.vz += p.rz * side * 3; this.emit({ kind: "pop", clean: false }); return; }
    if (spot.s >= r.s1) { this.leaveRail(0); this.vy = Math.max(this.vy, p.slope * this.speed) + 1.2; return; }
    if (Math.abs(this.balance) >= 1) this.leaveRail(Math.sign(this.balance));
  }
  private leaveRail(side: number) {
    if (!this.rail) return; const p = this.course.routes[this.route].near(this.spots[this.route].s);
    // Falling off costs nothing but the bonus, and always ends on the road side.
    if (side) { const s = this.rail.kind === "guard" ? -Math.sign(this.rail.lat) : side; this.vx += p.rx * s * 2.6; this.vz += p.rz * s * 2.6; this.vy = 1.4; }
    this.rail = null; this.railCool = 0.35; this.takeOff(); this.emit({ kind: "offRail" });
  }

  private wander(b: number, x: number, dt: number, rate: number) {
    this.seed = (this.seed * 16807) % 2147483647; const n = this.seed / 2147483647 - 0.5;
    this.wobble = ease(this.wobble, n * 9, 1.6, dt); return clamp(b + (b * 0.85 + this.wobble * 0.42 + x * 2.1) * dt * rate / this.skill.balance, -1, 1);
  }

  /** Moves, finds the surface underneath, and decides between rolling, flying and landing. */
  private settle(dt: number) {
    const ox = this.x, oz = this.z; this.x += this.vx * dt; this.z += this.vz * dt;
    const T = this.terrain, routes = this.course.routes;
    let best: Ground | null = null, bestY = -Infinity;
    for (let i = 0; i < routes.length; i++) {
      const forks = this.course.forks[i - 1];
      if (i !== this.route && i > 0 && (this.progress < forks.from - 30 || this.progress > forks.to + 30)) continue;
      const known = this.spots[i], jump = i === this.route || Math.hypot(known.s) >= 0 && this.tracked(i);
      const spot = routes[i].locate(this.x, this.z, jump ? known.s : -1); this.spots[i] = spot;
      if (!T.contains(i, spot)) continue;
      // Out of the middle of the canal nobody jumps up through the bridge.
      if (i === 0 && this.under()) continue;
      const g = T.surface(i, spot, this.y, i === this.route ? this.ground : { ...this.ground }, this.gone);
      // A roof's lip may be a little above you. A road overhead may not, or a jump in the canal would end on the bridge.
      if (g.y > this.y + (this.mode === "air" ? (i === this.route || i === 2 ? 1 : 0.4) : i === this.route || i === 2 ? 0.75 : 0.35)) continue;
      if (g.y > bestY + (i === this.route ? -0.05 : 0.05)) { bestY = g.y; best = g; }
    }
    if (!best) best = this.fence();
    if (this.mode === "bail") return;
    this.ground = best; this.route = best.route;
    // Rolling across either end of a side way is not the same as taking it.
    if (this.route === 0) this.lastRoute = 0; else if (this.route !== this.lastRoute && best.s > 40 && best.s < routes[this.route].length - 40) { if (!this.taken.has(this.route)) this.emit({ kind: "fork", route: this.route }); this.taken.add(this.route); this.lastRoute = this.route; }
    this.bump(ox, oz); if ((this.mode as Mode) === "bail") return; if (this.mode === "ground") this.kerb(dt);

    const p = routes[this.route].near(best.s), v = this.vx * p.fx + this.vz * p.fz, w = this.vx * p.rx + this.vz * p.rz, climb = best.slope * v + best.side * w;
    if (this.mode === "ground") {
      const fall = this.vy - G * dt, y = this.y + fall * dt;
      // Small dips are ridden, real drops and crests are flown over.
      if (y > best.y + 0.35 || (y > best.y + 0.05 && this.vy - climb > 1.15)) { this.vy = fall; this.y = y; this.takeOff(); }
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
    const hard = climb - this.vy; this.y = g.y; this.vy = climb; this.mode = "ground";
    const turned = this.spin / Math.PI, half = Math.round(turned), off = Math.abs(turned - half);
    if (Math.abs(half) >= 1) this.trick(`${Math.abs(half) * 180}`, 80 * Math.abs(half) ** 1.3);
    const unfinished = this.flip !== null && this.flipT < 0.62; if (this.flip && !unfinished) this.trick(this.flip.name, this.flip.points);
    const stuck = this.grab !== null && this.grabT > 0.12 && hard > 7; this.endGrab(); this.flip = null; this.spin = 0; this.grabIn = 0;
    if (unfinished || (off > 0.4 && Math.abs(turned) > 0.3) || hard > 26 || (stuck && off > 0.2)) { this.bail(); return; }
    // Letting go of the jump button just as you touch down is a clean landing.
    const clean = this.charge > 0.02 && this.charge < 0.75 && this.air > 0.5;
    if (clean) this.trick("Clean Landing", 70); if (clean) this.speed *= 1.04; else if (hard > 12) this.speed *= 0.93;
    if (this.air > 1.15) this.trick("Big Air", Math.round(this.air * 90));
    this.emit({ kind: "land", hard, clean }); this.combo.idle = 0; this.air = 0; this.charge = 0; this.crouch = Math.min(1, 0.35 + hard * 0.05);
  }

  /** Outside every route: slide along the edge, or crash if it was hit head-on. */
  private fence(): Ground {
    let i = this.route; const p0 = this.course.routes[i];
    if (i > 0 && (this.spots[i].s < 0 || this.spots[i].s > p0.length || this.course.gaps.some((g) => i === 2 && this.spots[i].s > g.from - 1 && this.spots[i].s < g.to))) i = 0;
    const R = this.course.routes[i], spot = this.spots[i]; spot.s = clamp(spot.s, 0, R.length - 0.01);
    const p = R.near(spot.s), l = -(p.half + p.walkL), r = p.half + p.walkR, lat = clamp(spot.lat, l + 0.02, r - 0.02), deep = Math.abs(spot.lat - lat), side = Math.sign(spot.lat - lat);
    const into = (this.vx * p.rx + this.vz * p.rz) * side;
    if (deep > 1.3 || into > (this.mode === "air" ? 15 : 13)) { const x = this.x, z = this.z, y = this.y; spot.lat = lat; if (deep < 0.5) { R.point(spot.s, lat, this); this.y = y; } this.bail(-side * 3); if (this.mode === "bail") return this.terrain.surface(i, spot, this.y, this.ground, this.gone); this.x = x; this.z = z; }
    // Where the walls close in all at once they push you over a few steps.
    spot.lat = side * Math.max(side * lat, side * spot.lat - 12 / 120); const y = this.y; R.point(spot.s, spot.lat, this); this.y = y;
    if (into > 0) { this.vx -= p.rx * into * side * 1.25; this.vz -= p.rz * into * side * 1.25; this.swing = wrap(p.heading - this.yaw) * 0.5; if (into > 1.5) { this.speed *= 1 - Math.min(0.25, into * 0.025); this.emit({ kind: "scrape" }); } }
    return this.terrain.surface(i, spot, this.y, this.ground, this.gone);
  }

  private bump(ox: number, oz: number) {
    const spot = this.spots[this.route], R = this.course.routes[this.route]; void ox; void oz;
    for (const b of this.terrain.blocks(this.route)) {
      const ds = spot.s - b.s, dl = spot.lat - b.lat; if (Math.abs(ds) > b.ls + 0.35 || Math.abs(dl) > b.lw + 0.25 || this.gone.has(b.id)) continue;
      if (this.y > R.height(b.s) + b.h - 0.22) continue;
      if (b.soft) { this.gone.add(b.id); this.speed *= 0.93; this.emit({ kind: "knock", block: b }); continue; }
      // Square on is a fall. A corner or a flank pushes you aside over a few steps and costs a little speed.
      const p = R.near(spot.s); if (Math.abs(dl) < b.lw * 0.62 && ds < 0 && this.speed > 6) { this.bail(); if ((this.mode as Mode) === "bail") return; }
      if (this.touch <= 0) this.emit({ kind: "scrape" }); this.touch = 0.3;
      const side = Math.sign(dl) || 1; spot.lat = side * Math.min(side * b.lat + b.lw + 0.27, side * spot.lat + 8 / 120); const y = this.y; R.point(spot.s, spot.lat, this); this.y = y;
      const v = (this.vx * p.rx + this.vz * p.rz) * side; if (v < 0) { this.vx -= p.rx * v * side * 1.3; this.vz -= p.rz * v * side * 1.3; this.speed *= 0.985; this.swing = wrap(p.heading - this.yaw) * 0.4; }
    }
  }

  /** Rails, ledges and benches are solid from the side. The way round them starts a little before, unless a jump is coming. */
  private kerb(dt: number) {
    const spot = this.spots[this.route], R = this.course.routes[this.route], p = R.near(spot.s), ahead = this.held.jump ? 0 : 1 + this.speed * 0.13;
    for (const r of this.course.rails) {
      if (r.route !== this.route || spot.s < r.s0 - ahead || spot.s > r.s1 || this.y > R.height(spot.s) + r.h - 0.2) continue;
      const dl = spot.lat - r.lat, wide = (r.kind === "ledge" ? 0.3 : r.kind === "bench" ? 0.24 : 0.06) + 0.24; if (Math.abs(dl) >= wide) continue;
      // Always the side with more room; a guard rail only has one.
      const side = r.kind === "guard" ? -Math.sign(r.lat) : Math.abs(dl) > 0.03 ? Math.sign(dl) : -Math.sign(r.lat) || 1, at = spot.s >= r.s0; spot.lat = side * Math.min(side * r.lat + wide + 0.01, side * spot.lat + (at ? 8 : 5) * dt); const y = this.y; R.point(spot.s, spot.lat, this); this.y = y;
      const v = (this.vx * p.rx + this.vz * p.rz) * side; if (v < 0) { this.vx -= p.rx * v * side * 1.2; this.vz -= p.rz * v * side * 1.2; this.swing = wrap(p.heading - this.yaw) * 0.4; }
      if (at && this.touch <= 0) { this.emit({ kind: "scrape" }); this.speed *= 0.97; } if (at) this.touch = 0.3;
    }
  }

  /** Passing something solid closely at speed pays. */
  private near(dt: number) {
    if (this.speed < 14) return; const spot = this.spots[this.route];
    for (const b of this.terrain.blocks(this.route)) {
      if (b.soft || (b.kind !== "car" && b.kind !== "barrier" && b.kind !== "covered")) continue; const ds = spot.s - b.s; if (Math.abs(ds) > 0.7) continue;
      this.close(b, Math.abs(spot.lat - b.lat) - b.lw, dt);
    }
  }
  close(thing: object, gap: number, _dt = 0) {
    if (gap > 0.95 || gap < 0 || this.mode === "bail" || this.time - (this.nearSeen.get(thing) ?? -9) < 2) return;
    this.nearSeen.set(thing, this.time); this.trick("Near Miss", 120); this.boost = Math.min(1, this.boost + 0.04); this.emit({ kind: "near" });
  }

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
        if (route === 0) for (const k of this.cars) { const gap = k.s - at; if (Math.abs(k.lat - l) < 1.7 && gap > (k.speed > 0 ? -8 : -3) && gap < (k.speed > 0 ? 16 : 40)) c += 40; }
        if (c < cost) { cost = c; best = { s: at, lat: l }; }
      }
    }
    return best;
  }

  private lieDown(dt: number) {
    this.tumble(this.bailT, dt, 0); this.bailT += dt; this.speed = Math.hypot(this.body.vx, this.body.vz); this.progress = this.reach(); if (this.bailT < 1.25) return;
    // Up again where the body stopped, moved only as far as it takes to be clear of things.
    const route = this.route, spot = this.spots[route]; for (const g of this.course.gaps) if (route === 2 && spot.s > g.from - 6 && spot.s < g.to + 1) spot.s = g.to + 2;
    const at = this.clear(route, spot.s, spot.lat); this.place(at.s, at.lat, 14, route); this.safe = 1.6; this.fresh = 2.5; this.emit({ kind: "respawn" });
  }

}
