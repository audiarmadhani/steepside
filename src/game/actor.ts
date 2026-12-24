import { CanvasTexture, Color, Group, Mesh, Matrix4, MeshBasicMaterial, PlaneGeometry, type MeshStandardMaterial, Quaternion, Vector3 } from "three";
import { idleLook, type Look, Rider } from "../render/rider";
import type { Terrain } from "../sim/course";
import { clamp, ease, mix, wrap } from "../sim/math";
import type { Skater } from "../sim/skater";
import { Fall } from "./fall";
import type { Sparks } from "./sparks";

const UP = new Vector3(0, 1, 0), F = new Vector3(), R = new Vector3(), N = new Vector3(), M = new Matrix4(), Q = new Quaternion(), T = new Quaternion();
/** What a rider looked like at one moment. Numbers only, so a whole race can be kept. */
export const FRAME = 34;
const LOOK_KEYS = ["speed", "steer", "lean", "crouch", "tuck", "slide", "slip", "spin", "flipRoll", "flipYaw", "flipT", "grabIn", "balance", "vy", "air", "push", "shove", "shoveSide", "stagger", "staggerSide", "grindKind", "hit", "cheer"] as const, MODES = ["ground", "air", "grind", "bail", "idle"] as const, GRABS: [string, string][] = [["R", "toe"], ["L", "heel"], ["R", "heel"], ["L", "nose"], ["R", "tail"]];

/** The dark patch right under a board, which holds it to the ground. */
let soot: MeshBasicMaterial | null = null; const under = () => { if (!soot) { const c = document.createElement("canvas"); c.width = 64; c.height = 128; const g = c.getContext("2d")!; g.scale(1, 2); const f = g.createRadialGradient(32, 32, 4, 32, 32, 31); f.addColorStop(0, "rgba(0,0,0,0.72)"); f.addColorStop(0.45, "rgba(0,0,0,0.42)"); f.addColorStop(1, "rgba(0,0,0,0)"); g.fillStyle = f; g.fillRect(0, 0, 64, 64); soot = new MeshBasicMaterial({ map: new CanvasTexture(c), transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -6 }); } const m = new Mesh(new PlaneGeometry(0.62, 1.25).rotateX(-Math.PI / 2).translate(0, 0.006, 0), soot); m.renderOrder = 2; return m; };

/** Joins a skater from the simulation with the body on screen. */
export class Actor {
  readonly look: Look = idleLook(); fall: Fall | null = null; private was = { x: 0, y: 0, z: 0, yaw: 0, slip: 0, spin: 0 }; private turnRate = 0; private up = new Vector3(0, 1, 0); private tilt = new Quaternion(); private rolled = 0; private rising = 0; readonly at = new Vector3(); private spray = 0; private seed = Math.floor(Math.random() * 90); heading = 0;
  readonly shade: Mesh = under();
  constructor(readonly rider: Rider) { this.group.add(this.shade); }
  get group(): Group { return this.rider.group; }

  /** Call before every simulation step. */
  keep(s: Skater) { const w = this.was; w.x = s.x; w.y = s.y; w.z = s.z; w.yaw = s.yaw; w.slip = s.slip; w.spin = s.spin; }
  reset(s: Skater) { this.keep(s); this.fall = null; this.turnRate = this.rising = 0; this.look.cheer = 0; this.rider.board.group.visible = true; }

  update(s: Skater, terrain: Terrain, t: number, dt: number, fx: Sparks | null, idle = false) {
    const l = this.look, w = this.was; if (s.mode === "bail") { this.tumble(s, terrain, dt, fx); return; }
    if (this.fall) { this.fall = null; this.rising = 1; this.keep(s); this.rider.board.group.position.set(0, 0, 0); this.rider.board.group.quaternion.identity(); this.up.set(0, 1, 0); }
    const jump = Math.hypot(s.x - w.x, s.z - w.z) > 3, k = jump ? 1 : t, x = mix(w.x, s.x, k), y = mix(w.y, s.y, k), z = mix(w.z, s.z, k), yaw = w.yaw + wrap(s.yaw - w.yaw) * k; this.at.set(x, y, z);
    const rate = dt > 0 ? wrap(yaw - this.heading) / dt : 0; this.heading = yaw; this.turnRate = ease(this.turnRate, clamp(rate, -3, 3), 9, dt);
    const ground = s.mode === "ground", lean = s.mode === "grind" ? s.balance * 0.42 : ground ? clamp(Math.atan((s.speed * this.turnRate) / 17) * 0.8 + s.steer * 0.1, -0.72, 0.72) * (1 - 0.3 * Math.abs(s.slide)) + s.slide * 0.42 : s.steer * 0.12;
    l.mode = idle ? "idle" : s.mode; l.speed = s.speed; l.steer = s.steer; l.lean = ease(l.lean, lean, 10, dt); l.crouch = s.crouch; l.tuck = s.tuck; l.slide = s.slide; l.slip = s.slip; l.spin = s.spin; l.balance = s.balance; l.manual = s.manual; l.vy = s.vy; l.air = s.air; l.push = s.push / 0.95; l.shove = s.shoveT > 0 ? 1 - s.shoveT : 0; l.shoveSide = s.shoveSide; l.stagger = s.stagger; l.staggerSide = s.staggerSide; l.grindKind = s.grindKind; l.hit = ease(l.hit, 0, 9, dt); l.rise = this.rising; this.rising = Math.max(0, this.rising - dt / 0.6);
    if (s.flip) { l.flipRoll = s.flip.roll; l.flipYaw = s.flip.yaw; l.flipT = s.flipT; } else l.flipT = 0; if (s.grab) { l.grabHand = s.grab.hand; l.grabTo = s.grab.to; } l.grabIn = s.grabIn * (s.mode === "air" ? 1 : 0); l.cheer = ease(l.cheer, s.finished && s.speed < 9 ? 1 : 0, 3, dt);
    // Stand square to the surface on the ground, and pitch with the flight in the air.
    const h = yaw + s.slip + w.spin + (s.spin - w.spin) * k, r = terrain.course.routes[s.route].near(s.spots[s.route].s), slope = ground || s.mode === "grind" ? s.ground.slope : clamp((s.vy / Math.max(8, s.speed)) * 0.55, -0.35, 0.4); N.set(-r.fx * slope - r.rx * (ground ? s.ground.side : 0), 1, -r.fz * slope - r.rz * (ground ? s.ground.side : 0)).normalize(); this.up.lerp(N, 1 - Math.exp(-(ground ? 16 : 5) * dt)).normalize();
    F.set(Math.sin(h), 0, -Math.cos(h)); R.crossVectors(F, this.up).normalize(); F.crossVectors(this.up, R); this.tilt.setFromRotationMatrix(M.makeBasis(R, this.up, F.negate())); this.group.position.copy(this.at); this.group.quaternion.copy(this.tilt); this.rider.body.rotation.set(0, 0, -l.lean * Math.cos(s.slip)); this.rolled += s.speed * dt * (s.mode === "air" ? 0.6 : 1); this.rider.board.roll(this.rolled, l.lean); this.rider.update(l, dt); this.shade.visible = ground; if (fx) this.kick(s, dt, fx);
  }

  /** Water from the wheels, sparks from metal, a glow while boosting. */
  private kick(s: Skater, dt: number, fx: Sparks) {
    const { x, y, z } = this.at, v = s.speed, fxd = Math.sin(this.heading), fz = -Math.cos(this.heading), rnd = (k: number) => (Math.random() - 0.5) * k, damp = s.ground.kind !== "ramp" && s.ground.kind !== "wood"; this.spray += dt * (s.mode === "ground" ? (damp ? v * 2.3 : v * 0.8) + Math.abs(s.slide) * 130 : 0);
    while (this.spray > 1) { this.spray--; const back = 0.3 + Math.random() * 0.2, side = rnd(0.24), sl = s.slide; fx.add(Math.abs(sl) > 0.4 && Math.random() < 0.35 ? "dust" : "spray", x - fxd * back - fz * side, y + 0.04, z - fz * back + fxd * side, s.vx * 0.55 + rnd(1.6) - fz * sl * -4, 0.5 + Math.random() * (0.7 + v * 0.045) + Math.abs(sl) * 1.4, s.vz * 0.55 + rnd(1.6) + fxd * sl * -4, 0.014 + Math.random() * 0.022 + Math.abs(sl) * 0.02, 0.28 + Math.random() * 0.3, 0.16 + Math.abs(sl) * 0.4); }
    if (s.mode === "grind" && s.rail && s.rail.kind !== "bench") for (let i = 0; i < 3; i++) if (Math.random() < dt * 75) fx.add("spark", x + rnd(0.2), y + 0.03, z + rnd(0.2), s.vx * 0.45 + rnd(3.5), 0.6 + Math.random() * 2.6, s.vz * 0.45 + rnd(3.5), 0.007 + Math.random() * 0.006, 0.3 + Math.random() * 0.45, 0, y - s.rail.h);
    if (s.boosting) for (const e of [-1, 1]) if (Math.random() < dt * 90) fx.add("glow", x - fxd * 0.36 - fz * 0.1 * e, y + 0.05, z - fz * 0.36 + fxd * 0.1 * e, s.vx * 0.82 + rnd(0.5), 0.2 + Math.random() * 0.4, s.vz * 0.82 + rnd(0.5), 0.045 + Math.random() * 0.03, 0.32, -0.06);
  }

  private tumble(s: Skater, terrain: Terrain, dt: number, fx: Sparks | null) {
    if (!this.fall) { const e = [...s.events].reverse().find((q) => q.kind === "bail"), v = e && e.kind === "bail" ? e : { vx: s.vx * 0.7, vy: 2, vz: s.vz * 0.7 }; this.group.updateMatrixWorld(true); const m = this.rider.body.matrixWorld, b = new Vector3(); this.rider.board.group.getWorldPosition(b); this.fall = new Fall(this.rider.joints().map((j) => j.applyMatrix4(m)), terrain, s, v.vx, v.vy, v.vz, b, this.rider.board.group.getWorldQuaternion(new Quaternion()), this.seed++); }
    this.shade.visible = false; const f = this.fall; f.update(dt); this.group.position.copy(f.at[0]); this.at.copy(f.at[0]); this.at.y -= 0.3; this.group.quaternion.identity(); this.rider.body.rotation.set(0, 0, 0); this.rider.limp(f.at.map((p) => p.clone().sub(f.at[0]))); const g = this.rider.board.group; g.position.copy(f.board.p).sub(f.at[0]); g.quaternion.copy(f.board.q);
    if (fx && f.speed > 3 && Math.random() < dt * 50) fx.add("spray", this.at.x + (Math.random() - 0.5) * 0.6, this.at.y + 0.25, this.at.z + (Math.random() - 0.5) * 0.6, (Math.random() - 0.5) * 3, 1 + Math.random() * 1.6, (Math.random() - 0.5) * 3, 0.04, 0.45, 0.35);
  }

  /** Writes this moment into a recording. */
  write(o: Float32Array, i: number) {
    const g = this.group, l = this.look, q = Q.copy(g.quaternion).multiply(T.setFromAxisAngle(new Vector3(0, 0, 1), this.fall ? 0 : this.rider.body.rotation.z)); o[i] = g.position.x; o[i + 1] = g.position.y; o[i + 2] = g.position.z; o[i + 3] = q.x; o[i + 4] = q.y; o[i + 5] = q.z; o[i + 6] = q.w; o[i + 7] = this.fall ? 3 : MODES.indexOf(l.mode); LOOK_KEYS.forEach((k, n) => { o[i + 8 + n] = l[k]; }); o[i + 31] = Math.max(0, GRABS.findIndex(([h, t]) => h === l.grabHand && t === l.grabTo)); o[i + 32] = l.manual ? 1 : -(l.rise ?? 0); o[i + 33] = this.heading;
  }
  /** Shows a moment from a recording, part of the way to the next one. */
  read(o: Float32Array, i: number, j: number, t: number, dt: number) {
    const g = this.group, l = this.look, m = (k: number) => mix(o[i + k], o[j + k], t), far = Math.hypot(o[j] - o[i], o[j + 2] - o[i + 2]) > 6; if (far) t = 0; g.position.set(m(0), m(1), m(2)); g.quaternion.set(o[i + 3], o[i + 4], o[i + 5], o[i + 6]).slerp(Q.set(o[j + 3], o[j + 4], o[j + 5], o[j + 6]), t); this.rider.body.rotation.set(0, 0, 0); this.rider.board.group.position.set(0, 0, 0); l.mode = MODES[o[i + 7]] ?? "ground"; LOOK_KEYS.forEach((k, n) => { l[k] = m(8 + n); }); if (o[j + 18] < o[i + 18]) l.flipT = o[i + 18]; [l.grabHand, l.grabTo] = GRABS[o[i + 31]] ?? GRABS[0]; l.manual = o[i + 32] > 0.5; l.rise = Math.max(0, -m(32)); this.at.copy(g.position); this.heading = o[i + 33]; this.rolled += l.speed * dt; this.rider.board.roll(this.rolled, l.lean); this.shade.visible = l.mode === "ground" || l.mode === "idle"; if (l.mode === "bail") { l.mode = "ground"; l.crouch = 1; l.stagger = 1; } this.rider.update(l, dt);
  }
  /** A pale see-through version, for the ghost of an earlier run. */
  fade() { this.shade.removeFromParent(); const m = new MeshBasicMaterial({ color: new Color(0.55, 0.75, 0.95), transparent: true, opacity: 0.22, depthWrite: false }); this.group.traverse((o) => { const q = o as unknown as { isMesh?: boolean; material?: MeshStandardMaterial | MeshBasicMaterial; castShadow: boolean; receiveShadow: boolean }; if (q.isMesh) { q.material = m; q.castShadow = false; q.receiveShadow = false; } }); }
}
void UP;
