import { CanvasTexture, Color, Group, Mesh, Matrix4, MeshBasicMaterial, PlaneGeometry, type MeshStandardMaterial, Quaternion, Vector3 } from "three";
import { idleLook, type Look, Rider } from "../render/rider";
import type { Ground, Terrain } from "../sim/course";
import type { Kind } from "../sim/route";
import { clamp, ease, mix, smooth, wrap } from "../sim/math";
import type { Skater } from "../sim/skater";
import { Fall, tall } from "./fall";
import type { Sparks } from "./sparks";

/** Seconds the body takes to be where the rules have it after a fall, and how far apart the two may be before it is a cut after all. */
const LAG = 0.5, FAR = 5, SPOT: Ground = { y: 0, slope: 0, side: 0, route: 0, s: 0, lat: 0, kind: "road", grip: 1, found: true };
const F = new Vector3(), R = new Vector3(), N = new Vector3(), M = new Matrix4(), Q = new Quaternion(), T = new Quaternion();
/** What a rider looked like at one moment. Numbers only, so a whole race can be kept. */
export const FRAME = 43;
const LOOK_KEYS = ["speed", "steer", "lean", "crouch", "tuck", "slide", "slip", "spin", "flipRoll", "flipYaw", "flipT", "grabIn", "balance", "vy", "air", "push", "shove", "shoveSide", "stagger", "staggerSide", "grindKind", "hit", "cheer"] as const, MORE = ["land", "bump", "rough", "brake", "done", "reachX", "reachY", "reachZ", "rise"] as const, MODES = ["ground", "air", "grind", "bail", "idle"] as const, GRABS: [string, string][] = [["R", "toe"], ["L", "heel"], ["R", "heel"], ["L", "nose"], ["R", "tail"]];
/** Recordings made before there was as much to remember, brought up to size. */
export function widen(f: Float32Array, count: number): Float32Array { const was = Math.round(f.length / Math.max(1, count)); if (was >= FRAME || was < 34) return f; const o = new Float32Array(count * FRAME); for (let i = 0; i < count; i++) { o.set(f.subarray(i * was, (i + 1) * was), i * FRAME); o[i * FRAME + 34] = 9; } return o; }

/** The dark patch right under a board, which holds it to the ground. */
let soot: MeshBasicMaterial | null = null; const under = () => { if (!soot) { const c = document.createElement("canvas"); c.width = 64; c.height = 128; const g = c.getContext("2d")!; g.scale(1, 2); const f = g.createRadialGradient(32, 32, 4, 32, 32, 31); f.addColorStop(0, "rgba(0,0,0,0.72)"); f.addColorStop(0.45, "rgba(0,0,0,0.42)"); f.addColorStop(1, "rgba(0,0,0,0)"); g.fillStyle = f; g.fillRect(0, 0, 64, 64); soot = new MeshBasicMaterial({ map: new CanvasTexture(c), transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -6 }); } const m = new Mesh(new PlaneGeometry(0.62, 1.25).rotateX(-Math.PI / 2).translate(0, 0.006, 0), soot); m.renderOrder = 2; return m; };

/** Everybody with a body, so that a hand can find a shoulder. */
const ALL = new Set<Actor>(), ROUGH: Partial<Record<Kind, number>> = { stairs: 1, stone: 0.55, wood: 0.22, ramp: 0.15, metal: 0.15, top: 0.1, roof: 0.2, walk: 0.12, road: 0.05 };
/** Joins a skater from the simulation with the body on screen. */
export class Actor {
  readonly look: Look = idleLook(); fall: Fall | null = null; private was = { x: 0, y: 0, z: 0, yaw: 0, slip: 0, spin: 0 }; private turnRate = 0; private up = new Vector3(0, 1, 0); private tilt = new Quaternion(); private rolled = 0; private rising = 0; readonly at = new Vector3(); private seed = Math.floor(Math.random() * 90); heading = 0;
  readonly shade: Mesh = under();
  /** How far, in metres, somebody had to be moved to get up again. Usually nothing worth a cut. */
  leap = 0; private lag = { t: 1, x: 0, y: 0, z: 0, vx: 0, vz: 0 }; private skater: Skater | null = null; private done = false; private over = 0; first = false;
  private spinWas = 0; private revert = 0; private facing = 1; private low = 0; private sank = 0; private skid = 0; private crashed = 0; private readonly drop = new Vector3(); private readonly lunge = new Vector3(); private readonly goal = new Vector3(); private readonly pull = new Vector3();
  constructor(readonly rider: Rider) { this.group.add(this.shade); ALL.add(this); }
  get group(): Group { return this.rider.group; }

  /** Call before every simulation step. */
  keep(s: Skater) { const w = this.was; w.x = s.x; w.y = s.y; w.z = s.z; w.yaw = s.yaw; w.slip = s.slip; w.spin = s.spin; }
  reset(s: Skater) { this.keep(s); this.fall = null; this.turnRate = this.rising = this.spinWas = this.revert = this.skid = this.sank = this.leap = 0; this.lag.t = 1; this.low = s.y; this.done = this.first = false; this.look.cheer = this.look.done = 0; this.rider.board.group.visible = true; }

  update(s: Skater, terrain: Terrain, t: number, dt: number, fx: Sparks | null, idle = false) {
    const l = this.look, w = this.was; this.skater = s; if (s.mode === "bail") { this.tumble(s, terrain, dt, fx); return; }
    const jump = Math.hypot(s.x - w.x, s.z - w.z) > 3, k = jump || this.fall ? 1 : t; let x = mix(w.x, s.x, k), y = mix(w.y, s.y, k), z = mix(w.z, s.z, k); const yaw = w.yaw + wrap(s.yaw - w.yaw) * k, q = this.lag;
    if (this.fall) { // Up again. What little the body is away from where the rules have it goes over the first push.
      const p = this.fall.spot, g0 = this.fall.going; this.leap = Math.hypot(p.x - s.x, p.z - s.z); this.fall = null; l.lean = l.bump = l.stagger = 0; this.rising = 1; this.keep(s); this.turnRate = this.spinWas = this.revert = this.sank = this.skid = 0; this.heading = yaw; this.low = s.y; this.up.set(0, 1, 0); if (this.leap < FAR) Object.assign(q, { t: 0, x: p.x - s.x, y: p.y - s.y, z: p.z - s.z, vx: g0.x - s.vx, vz: g0.z - s.vz }); }
    if (q.t < 1) { const u = q.t, a = (1 - u) * (1 - u) * (1 + 2 * u), b = u * (1 - u) * (1 - u) * LAG; x += q.x * a + q.vx * b; y += q.y * a; z += q.z * a + q.vz * b; const g = terrain.course.routes[s.route]; if (s.mode === "ground") { const at = g.locate(x, z, s.spots[s.route].s); y = Math.min(y + 0.4, terrain.surface(s.route, at, y + 0.3, SPOT, s.gone).y); } q.t = Math.min(1, u + dt / LAG); }
    this.at.set(x, y, z);
    const rate = dt > 0 ? wrap(yaw - this.heading) / dt : 0; this.heading = yaw; this.turnRate = ease(this.turnRate, clamp(rate, -3, 3), 9, dt);
    const ground = s.mode === "ground", grind = s.mode === "grind", lean = grind ? s.balance * 0.15 : ground ? clamp(Math.atan((s.speed * this.turnRate) / 17) * 0.85 + s.steer * 0.1, -0.72, 0.72) * (1 - 0.3 * Math.abs(s.slide)) + s.slide * 0.42 : s.steer * 0.12;
    l.mode = idle ? "idle" : s.mode; l.speed = s.speed; l.steer = s.steer; l.lean = ease(l.lean, lean, 10, dt); l.crouch = s.crouch; l.tuck = s.tuck; l.slide = s.slide; l.spin = s.spin; l.balance = s.balance; l.manual = s.manual; l.vy = s.vy; l.air = s.air; l.push = s.push / 0.95; l.shove = s.shoveT > 0 ? 1 - s.shoveT + 0.001 : 0; l.shoveSide = s.shoveSide; l.stagger = s.stagger; l.staggerSide = s.staggerSide; l.grindKind = s.grindKind; l.hit = ease(l.hit, 0, 9, dt); l.rise = this.rising; this.rising = Math.max(0, this.rising - dt / 0.6);
    if (s.flip) { l.flipRoll = s.flip.roll; l.flipYaw = s.flip.yaw; l.flipT = s.flipT; } else l.flipT = 0; if (s.grab) { l.grabHand = s.grab.hand; l.grabTo = s.grab.to; } l.grabIn = s.grabIn * (s.mode === "air" ? 1 : 0);
    // The ground comes up through the wheels first, and only then lifts the body.
    this.low = ground && !jump ? clamp(ease(this.low + s.vy * dt, y, 11, dt), y - 0.12, y + 0.1) : y; l.bump = ground ? y - this.low : ease(l.bump ?? 0, 0, 14, dt); l.rough = ease(l.rough ?? 0, ground ? (ROUGH[s.ground.kind] ?? 0) * smooth(2, 16, s.speed) : 0, 9, dt); l.land = s.mode === "air" ? this.until(s, terrain) : 9;
    // Braking hard turns the board across the road a little; at the end of a race, all the way, and there it stays.
    this.skid = ease(this.skid, ground && !idle && !this.rising && Math.abs(s.slide) < 0.3 ? (s.finished && this.skid > 0.5 ? 1 : s.braking ? smooth(0.4, 3, s.speed) : 0) : 0, s.finished ? 7 : 9, dt); l.brake = this.skid * (s.finished ? smooth(0.2, 3, s.speed) : 1);
    if (s.finished && !this.done) { this.done = true; let n = 0; for (const a of ALL) if (a !== this && a.done && a.group.visible) n++; this.first = !n; } this.over = s.finished ? this.over + dt : 0; l.cheer = ease(l.cheer, this.first && ground && this.over > 0.2 ? 1 : 0, 5, dt); l.done = ease(l.done ?? 0, !this.first && ground && (this.over > 1 || (this.over > 0.2 && s.speed < 6)) ? 1 : 0, 3.5, dt);
    // A boardslide is ridden facing the way you go. Landing back to front, the board is swung round under the rider.
    if (grind && s.grindKind === 3) this.facing = -1; else if (Math.abs(s.slip) < 0.08 || Math.abs(s.slide) > 0.1) this.facing = 1; const slip = s.slip * this.facing; l.slip = slip + this.skid * (s.finished ? -1.15 : 0.8);
    const spin = Math.abs(s.spin - w.spin) > 1 ? s.spin : w.spin + (s.spin - w.spin) * k; if (Math.abs(spin - this.spinWas) > 1.2) this.revert = wrap(this.revert + this.spinWas - spin); this.spinWas = spin; const swing = (Math.abs(this.revert) * 5 + 3.5) * dt; this.revert = Math.abs(this.revert) < swing ? 0 : this.revert - Math.sign(this.revert) * swing;
    // Stand square to the surface on the ground, pitch with the flight in the air, and turn to the slope just before landing on it.
    const h = yaw + l.slip + spin + this.revert, r = terrain.course.routes[s.route].near(s.spots[s.route].s), soon = ground ? 1 : grind ? 0 : smooth(0.26, 0.06, l.land), slope = ground || grind ? s.ground.slope : mix(clamp((s.vy / Math.max(8, s.speed)) * 0.4, -0.3, 0.3), s.ground.slope, soon), side = s.ground.side * soon; N.set(-r.fx * slope - r.rx * side, 1, -r.fz * slope - r.rz * side).normalize(); this.up.lerp(N, 1 - Math.exp(-(ground ? 16 : 5 + 9 * soon) * dt)).normalize();
    // On a rail the axles sit on the metal, or the middle of the deck does.
    this.sank = ease(this.sank, grind && s.rail && s.rail.kind !== "ledge" && s.rail.kind !== "bench" ? (s.grindKind === 3 ? 0.1 : 0.028) : grind && s.grindKind === 3 ? 0.03 : 0, 16, dt);
    F.set(Math.sin(h), 0, -Math.cos(h)); R.crossVectors(F, this.up).normalize(); F.crossVectors(this.up, R); this.tilt.setFromRotationMatrix(M.makeBasis(R, this.up, F.negate())); this.group.position.copy(this.at); this.group.position.y -= this.sank; this.group.quaternion.copy(this.tilt); this.rider.body.rotation.set(0, 0, -l.lean * Math.cos(l.slip)); this.rolled += s.speed * dt * (s.mode === "air" ? 0.6 : 1); this.rider.board.roll(this.rolled, l.lean); this.group.position.add(this.lunge); this.goal.set(0, 0, 0); if (s.shoveT > 0) this.aimAt(s, t); this.goal.add(this.pull); this.pull.set(0, 0, 0); const way = 1 - Math.exp(-(this.goal.lengthSq() ? 34 : 7) * dt); this.lunge.add(this.goal.sub(this.lunge).multiplyScalar(way).clampLength(0, 11 * dt)); this.rider.update(l, dt); this.shade.visible = ground; if (fx) this.kick(s, dt, fx);
  }
  /** Seconds until there is something under the wheels: the ground, or a rail on the way down. */
  private until(s: Skater, terrain: Terrain) {
    const p = terrain.course.routes[s.route].near(s.spots[s.route].s), fall = (h: number, up: number) => (up + Math.sqrt(Math.max(0, up * up + 2 * 16 * Math.max(0, h)))) / 16; let t = fall(s.y - s.ground.y, s.vy - s.ground.slope * (s.vx * p.fx + s.vz * p.fz)); const at = s.spots[s.route];
    for (const r of terrain.course.rails) { if (r.route !== s.route || at.s < r.s0 - 3 || at.s > r.s1 || Math.abs(at.lat - r.lat) > 0.5) continue; const h = s.y - terrain.course.routes[r.route].deck(at.s, r.lat) - r.h; if (h > -0.1) t = Math.min(t, fall(h, s.vy)); } return Math.min(t, 9);
  }
  /** Finds the shoulder a shove is meant for. */
  private aimAt(s: Skater, t: number) {
    const l = this.look; let best = 2.4, hit: Actor | null = null; l.reachX = l.reachY = l.reachZ = 0;
    for (const o of ALL) { const k = o.skater; if (o === this || !k || !o.group.visible || o.fall || k.route !== s.route) continue; R.set(mix(o.was.x, k.x, t), mix(o.was.y, k.y, t), mix(o.was.z, k.z, t)); const struck = k.stagger > 0.55 && k.staggerSide === s.shoveSide, d = R.distanceTo(this.at) - (struck ? 1 : 0); if (d > best || ((R.x - this.at.x) * Math.cos(this.heading) + (R.z - this.at.z) * Math.sin(this.heading)) * s.shoveSide < 0) continue; best = d; R.sub(o.group.position).add(o.lunge); hit = struck ? o : null;
      // Its nearer shoulder, where that will be in this picture, seen from inside this body.
      let near = 9; for (const n of ["arm.L", "arm.R"]) { N.copy(o.rider.rig.p[o.rider.rig.at[n]]).add(o.rider.body.position).applyQuaternion(Q.copy(o.group.quaternion).multiply(o.rider.body.quaternion)).add(o.group.position).add(R); const g = N.distanceTo(this.at); if (g > near) continue; near = g; N.sub(this.group.position).applyQuaternion(Q.copy(this.group.quaternion).multiply(this.rider.body.quaternion).invert()).sub(this.rider.body.position); l.reachX = N.x; l.reachY = N.y; l.reachZ = N.z; this.goal.copy(R).add(o.group.position).sub(o.lunge).sub(this.at).setY(0); }
    }
    // The arm needs a certain room: the rider lunges, or leans off somebody too close, and whoever was hit is only thrown clear once the hand has landed.
    const far = this.goal.length() || 1, x = this.rider.shoveT > 2 ? 0 : this.rider.shoveT, along = Math.abs(this.goal.x * Math.sin(this.heading) - this.goal.z * Math.cos(this.heading)) / far, gap = clamp(far - (s.shoveSide < 0 ? 1 : 0.86) + 0.36 * along, -0.4, 0.8), own = gap * 0.6; if (hit && x < 0.11) hit.pull.copy(this.goal).multiplyScalar((own - gap) / far); this.goal.multiplyScalar(x < 0.18 ? own / far : 0);
  }

  /** Water from the wheels, sparks from metal, a glow while boosting. */
  private kick(s: Skater, dt: number, fx: Sparks) {
    const { x, y, z } = this.at; fx.roll(this, { x, y, z, heading: this.heading, slip: s.slip, speed: s.speed, slide: s.slide, mode: s.mode, kind: s.ground.kind, boosting: s.boosting, metal: !!s.rail && s.rail.kind !== "bench", below: y - (s.rail?.h ?? 0), up: this.up }, dt);
  }

  private tumble(s: Skater, terrain: Terrain, dt: number, fx: Sparks | null) {
    if (!this.fall) { const e = [...s.events].reverse().find((q) => q.kind === "bail"), v = e && e.kind === "bail" ? e : { vx: s.vx * 0.7, vy: 2, vz: s.vz * 0.7 }; this.group.updateMatrixWorld(true); const m = this.rider.body.matrixWorld, b = new Vector3(); this.rider.board.group.getWorldPosition(b); const turn = this.rider.board.group.getWorldQuaternion(new Quaternion()), joints = this.rider.joints().map((j) => j.applyMatrix4(m)); const over = !!(e && e.kind === "bail" && e.over), k = over && e && e.kind === "bail" && e.car ? 1.45 + (tall(e.car) - 1.4) * 0.8 : 1; // The higher the roof, the sooner across, or there is no time to come down.
      this.fall = new Fall(joints, terrain, s, v.vx * k, v.vy, v.vz * k, b, turn, this.seed++, this.rider.standing()); this.fall.over = over; this.crashed = 0; this.drop.subVectors(joints[0], this.at); }
    this.shade.visible = false; const f = this.fall; f.update(dt); this.crashed += dt; const up = smooth(0.6, 1.2, this.crashed); this.group.position.copy(f.at[0]); this.at.copy(f.at[0]); this.drop.lerp(N.set(0, 0.3, 0), 1 - Math.exp(-6 * dt)); this.at.sub(this.drop); this.at.lerp(f.spot, up); this.group.quaternion.identity(); this.rider.body.position.set(0, 0, 0); this.rider.body.rotation.set(0, 0, 0); this.rider.limp(f.at.map((p) => p.clone().sub(f.at[0])), dt); const g = this.rider.board.group; g.position.copy(f.board.p).sub(f.at[0]); g.quaternion.copy(f.board.q);
    if (fx && f.speed > 3 && this.at.y - f.spot.y < 0.35 && Math.random() < dt * 90) fx.add(Math.random() < 0.7 ? "spray" : "dust", this.at.x + (Math.random() - 0.5) * 0.6, this.at.y + 0.2, this.at.z + (Math.random() - 0.5) * 0.6, (Math.random() - 0.5) * 3, 1 + Math.random() * 1.6, (Math.random() - 0.5) * 3, 0.04, 0.45, 0.35);
  }

  /** Writes this moment into a recording. */
  write(o: Float32Array, i: number) {
    const g = this.group, l = this.look, q = Q.copy(g.quaternion).multiply(T.setFromAxisAngle(new Vector3(0, 0, 1), this.fall ? 0 : this.rider.body.rotation.z)); o[i] = g.position.x; o[i + 1] = g.position.y; o[i + 2] = g.position.z; o[i + 3] = q.x; o[i + 4] = q.y; o[i + 5] = q.z; o[i + 6] = q.w; o[i + 7] = this.fall ? 3 : MODES.indexOf(l.mode); LOOK_KEYS.forEach((k, n) => { o[i + 8 + n] = l[k]; }); o[i + 31] = Math.max(0, GRABS.findIndex(([h, t]) => h === l.grabHand && t === l.grabTo)); o[i + 32] = l.manual ? 1 : -(l.rise ?? 0); o[i + 33] = this.heading; MORE.forEach((k, n) => { o[i + 34 + n] = l[k] ?? 0; });
  }
  /** Shows a moment from a recording, part of the way to the next one. */
  read(o: Float32Array, i: number, j: number, t: number, dt: number) {
    const g = this.group, l = this.look, m = (k: number) => mix(o[i + k], o[j + k], t), cut = Math.hypot(g.position.x - o[i], g.position.z - o[i + 2]) > 6, far = Math.hypot(o[j] - o[i], o[j + 2] - o[i + 2]) > 6; if (far) t = 0; g.position.set(m(0), m(1), m(2)); g.quaternion.set(o[i + 3], o[i + 4], o[i + 5], o[i + 6]).slerp(Q.set(o[j + 3], o[j + 4], o[j + 5], o[j + 6]), t); this.rider.body.rotation.set(0, 0, 0); this.rider.board.group.position.set(0, 0, 0); l.mode = MODES[o[i + 7]] ?? "ground"; LOOK_KEYS.forEach((k, n) => { l[k] = m(8 + n); }); if (o[j + 18] < o[i + 18]) l.flipT = o[i + 18]; [l.grabHand, l.grabTo] = GRABS[o[i + 31]] ?? GRABS[0]; l.manual = o[i + 32] > 0.5; MORE.forEach((k, n) => { l[k] = m(34 + n); }); this.at.copy(g.position); this.heading = o[i + 33]; this.rolled += l.speed * dt; this.rider.board.roll(this.rolled, l.lean); this.shade.visible = l.mode === "ground" || l.mode === "idle"; if (l.mode === "bail") { l.mode = "ground"; l.crouch = 1; l.stagger = 1; } if (cut) this.rider.settle(l); this.rider.update(l, dt);
  }
  /** A pale see-through version, for the ghost of an earlier run. */
  fade() { ALL.delete(this); this.shade.removeFromParent(); const m = new MeshBasicMaterial({ color: new Color(0.55, 0.75, 0.95), transparent: true, opacity: 0.22, depthWrite: false }); this.group.traverse((o) => { const q = o as unknown as { isMesh?: boolean; material?: MeshStandardMaterial | MeshBasicMaterial; castShadow: boolean; receiveShadow: boolean }; if (q.isMesh) { q.material = m; q.castShadow = false; q.receiveShadow = false; } }); }
}

