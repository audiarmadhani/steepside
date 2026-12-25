import { Matrix4, Quaternion, Vector3 } from "three";
import type { Block, Terrain } from "../sim/course";
import type { Skater } from "../sim/skater";
import type { Car } from "../sim/traffic";
import { clamp, mix, smooth } from "../sim/math";

/** Which joints are tied together. The later pairs only keep the trunk from folding up, and are let go when getting up. */
const TIES: [number, number][] = [[0, 1], [1, 2], [1, 3], [1, 4], [3, 4], [3, 5], [4, 6], [5, 7], [6, 8], [0, 9], [0, 10], [9, 10], [9, 11], [10, 12], [11, 13], [12, 14], [0, 3], [0, 4], [9, 3], [10, 4], [9, 4], [10, 3], [1, 9], [1, 10], [2, 3], [2, 4]], LIMBS = 16;
const APART: [number, number, number][] = [[7, 8, 0.2], [11, 12, 0.14], [13, 14, 0.16], [5, 0, 0.24], [6, 0, 0.24], [11, 1, 0.3], [12, 1, 0.3], [13, 0, 0.36], [14, 0, 0.36], [7, 0, 0.18], [8, 0, 0.18], [2, 11, 0.24], [2, 12, 0.24]];
const FAT = [0.13, 0.13, 0.12, 0.08, 0.08, 0.05, 0.05, 0.04, 0.04, 0.12, 0.12, 0.07, 0.07, 0.07, 0.07];
/** Halfway up: ahead, up, to the right, for somebody of 1.76 m, in the order of the rider's joints. From the belly on all fours with one knee forward; from the back sitting on the road, hands behind, feet pulled in. */
const FOURS: [number, number, number][] = [[-0.22, 0.52, 0], [0.12, 0.62, 0], [0.42, 0.74, 0], [0.18, 0.62, -0.18], [0.18, 0.62, 0.18], [0.3, 0.36, -0.25], [0.3, 0.36, 0.25], [0.36, 0.06, -0.24], [0.36, 0.06, 0.24], [-0.22, 0.48, -0.1], [-0.22, 0.48, 0.1], [0.18, 0.44, -0.16], [-0.12, 0.08, 0.14], [0.06, 0.08, -0.15], [-0.5, 0.1, 0.14]];
const SAT: [number, number, number][] = [[-0.42, 0.18, 0], [-0.5, 0.48, 0], [-0.34, 0.74, 0], [-0.52, 0.52, -0.18], [-0.52, 0.52, 0.18], [-0.72, 0.32, -0.28], [-0.72, 0.32, 0.28], [-0.72, 0.05, -0.27], [-0.72, 0.05, 0.27], [-0.42, 0.15, -0.1], [-0.42, 0.15, 0.1], [-0.12, 0.46, -0.14], [-0.12, 0.46, 0.14], [0.04, 0.08, -0.13], [0.0, 0.08, 0.13]];
/** Seconds: the picture stands still at the blow; the body starts to pick itself up, at the latest when it is still flying at UP; it is back on the board. The last one is how long the rules leave people lying (`lieDown` in sim/skater.ts). */
const HOLD = 0.08, UP = 0.58, LATE = 0.84, DOWN = 1.25;
/** How high the cars are as drawn, in the order of `DESIGNS` in world/cars.ts; the rules take them all for one height. */
const TALL = [1.44, 1.52, 2.02, 1.3];
export const tall = (c: Block | Car) => TALL[("id" in c ? c.id * 7 + 1 : c.style) % 4] ?? 1.4;
/** How a rider stands on the board again: joints and board on level ground, -Z ahead. */
export interface Stood { joints: Vector3[]; p: Vector3; q: Quaternion }

/** A body thrown down the street, its board carrying on alone, and the two getting together again. */
export class Fall {
  readonly at: Vector3[]; private was: Vector3[]; private rest: number[]; private hint: number; private left = 0; private g = { y: 0, slope: 0, side: 0, route: 0, s: 0, lat: 0, kind: "road" as const, grip: 1, found: true };
  readonly board = { p: new Vector3(), v: new Vector3(), q: new Quaternion(), spin: new Vector3() }; speed = 0; thump = 0; /** Flung over a car: quickly across it, then down behind it. */ over = false;
  /** Where on the ground they will stand, and which way they'll face. */
  readonly spot = new Vector3(); readonly face = new Quaternion(); private goal: { s: number; lat: number } | null = null; private t = 0; private next = 0; private ahead = new Vector3(); private wall = Infinity; private flail: number; private readonly from: Vector3;
  /** Since when it is getting up, which way it lay (against the way it will stand), how far from the place, and the joints as they lay. */
  private up0 = 99; private lay = 0; private sat = false; private readonly off = new Vector3(); private local: Vector3[] = []; /** Of the place where they will stand. */ readonly going = new Vector3();
  constructor(joints: Vector3[], readonly terrain: Terrain, readonly skater: Skater, vx: number, vy: number, vz: number, board: Vector3, turn: Quaternion, seed: number, readonly stood: Stood | null = null) {
    this.at = joints.map((j) => j.clone()); this.rest = TIES.map(([a, b]) => joints[a].distanceTo(joints[b])); this.hint = skater.spots[skater.route].s; const c = joints[0], side = seed % 2 ? 1 : -1, p = terrain.course.routes[skater.route].near(this.hint), on = vx * p.fx + vz * p.fz, v = Math.hypot(vx, vz); this.flail = seed; this.from = c.clone();
    this.ahead.set(p.fx, 0, p.fz);
    // Whoever meets something solid is thrown back off it and over backwards. Otherwise the feet stop first and the body goes head over heels, a little sideways.
    const back = on < 0, over = back ? -3.4 : 3.2 + Math.min(4.5, v * 0.22) + (seed % 3) * 0.5, twist = side * (back ? 1.4 : 2.1), axis = new Vector3(p.rx, 0, p.rz).multiplyScalar(-over).addScaledVector(new Vector3(0, 1, 0), twist).addScaledVector(this.ahead, side * 0.9); if (back) this.wall = 0.34;
    this.was = this.at.map((q) => { const o = q.clone().sub(c); o.y += 0.25; return q.clone().sub(new Vector3(vx, back ? Math.max(vy, 3) : vy, vz).add(axis.clone().cross(o)).multiplyScalar(1 / 120)); });
    this.board.p.copy(board); this.board.v.set(vx * 1.05 + p.rx * side * 1.6, back ? 3.4 : 2.7, vz * 1.05 + p.rz * side * 1.6); this.board.q.copy(turn); this.board.spin.set(p.rx * -5 + p.fx * side * 7, side * 3.5, p.rz * -5 + p.fz * side * 7); this.spot.copy(c);
  }
  private ground(x: number, z: number, y: number) { const t = this.terrain, r = t.course.routes[this.skater.route], q = r.locate(x, z, this.hint), p = r.near(q.s); q.lat = clamp(q.lat, -(p.half + p.walkL), p.half + p.walkR); return t.surface(this.skater.route, q, y, this.g, this.skater.gone).y; }
  update(dt: number) { this.left += Math.min(dt, 0.05); while (this.left > 1 / 120) { this.step(1 / 120); this.left -= 1 / 120; } }

  /** Where the rules have the body by now, and later the free place next to it where they will let it ride on. */
  private aim(dt: number) {
    const k = this.skater, route = k.route, R = this.terrain.course.routes[route]; let { s, lat } = k.spots[route];
    if (this.t > UP) { if (!this.goal || (k.speed > 0.5 && this.t > this.next)) { const T = Math.min(Math.max(0, DOWN - this.t), k.speed / 16); let at = s + (this.wall < 9 ? -1 : 1) * (k.speed * T - 8 * T * T); for (const g of this.terrain.gaps(route)) if (at > g.from - 6 && at < g.to + 1) at = g.to + 2; this.goal = k["clear"](route, at, lat); this.next = this.t + 0.09; } ({ s, lat } = this.goal); }
    const o = R.point(s, lat, { x: 0, y: 0, z: 0 }), p = R.near(s), f = 1 - Math.exp(-(this.t > UP ? 9 : 14) * dt); this.spot.x += (o.x - this.spot.x) * f; this.spot.z += (o.z - this.spot.z) * f; this.spot.y = this.ground(this.spot.x, this.spot.z, this.at[0].y);
    this.ahead.set(p.fx, 0, p.fz); const z = new Vector3(-p.fx, -p.slope, -p.fz).normalize(), x = new Vector3(p.rx, 0, p.rz), y = new Vector3().crossVectors(z, x); this.face.setFromRotationMatrix(M.makeBasis(x, y, z));
  }
  private step(dt: number) {
    this.spotWas.copy(this.spot);
    const { at, was, terrain } = this; this.t += dt; const slowly = this.t < HOLD ? 0.1 : 1, r = terrain.course.routes[this.skater.route]; this.hint = r.locate(at[0].x, at[0].z, this.hint).s; const p0 = r.near(this.hint), lo = -(p0.half + p0.walkL) + 0.45, hi = p0.half + p0.walkR - 0.45; let hit = 0; this.aim(dt); this.going.subVectors(this.spot, this.spotWas).divideScalar(dt);
    if (this.t < HOLD) { // The blow: everything stops but the head and the arms.
      at.forEach((p, i) => { const k = i === 2 || i > 4 && i < 9 ? 0.45 : slowly; V.subVectors(p, was[i]).multiplyScalar(k); p.add(V); was[i].add(V); }); this.tie(LIMBS, 3); this.speed = 0; return; }
    if (this.stood && this.up0 === 99 && this.t > UP && (this.t > LATE || this.high(r) < (this.over ? 0.6 : 0.42))) this.wake();
    const up = smooth(this.up0, this.up0 + 0.14, this.t), past = this.over && this.t > 0.36 && this.t < 1 && this.high(r) > this.at[0].y - this.ground(at[0].x, at[0].z, at[0].y) - 0.3, slow = past ? Math.exp(-9 * dt) : 1, live = 1 - up, arms = (1 - smooth(0.35, 0.8, this.t)) * dt * dt;
    at.forEach((p, i) => { const d = 0.9985 * (1 - up), vx = (p.x - was[i].x) * d * slow, vy = (p.y - was[i].y) * d, vz = (p.z - was[i].z) * d * slow; was[i].copy(p); p.x += vx; p.y += vy - (past ? 34 : 15.5) * dt * dt * live; p.z += vz; });
    // Arms and legs keep looking for something to hold on to.
    for (const [i, f, a] of KICK) { const w = this.t * f + this.flail + i; at[i].x += Math.sin(w) * a * arms; at[i].y += Math.cos(w * 1.1) * a * arms; at[i].z += Math.sin(w * 0.9 + 2) * a * arms; }
    // The drawn body ends up where the rules have it. Across a car it is ahead of them, and waits.
    if (this.t > (this.over ? 0.42 : 0.25)) { const k = 1 - Math.exp(-(this.t > this.up0 || (!this.over && this.t > UP) ? 0 : 5) * dt); let dx = (this.spot.x - at[0].x) * k, dz = (this.spot.z - at[0].z) * k; const b = this.over ? Math.min(0, dx * this.ahead.x + dz * this.ahead.z) : 0; dx -= this.ahead.x * b; dz -= this.ahead.z * b; for (let i = 0; i < 15; i++) { at[i].x += dx; at[i].z += dz; was[i].x += dx; was[i].z += dz; } }
    if (this.wall < 9) for (let i = 0; i < 15; i++) { const d = (at[i].x - this.from.x) * this.ahead.x + (at[i].z - this.from.z) * this.ahead.z - this.wall; if (d > 0) { at[i].addScaledVector(this.ahead, -Math.min(d, 8 * dt)); } }
    if (up > 0) this.rise(up);
    this.tie(up > 0 ? LIMBS : TIES.length, up > 0.5 ? 4 : 7);
    at.forEach((p, i) => { const y = this.ground(p.x, p.z, p.y) + FAT[i] * (1 - 0.5 * up); if (p.y < y) { const vy = p.y - was[i].y; hit = Math.max(hit, -vy / dt); p.y = y; const grip = 0.055 * live; was[i].x += (p.x - was[i].x) * grip; was[i].z += (p.z - was[i].z) * grip; was[i].y = p.y + vy * 0.3 * live; } const lat = (p.x - p0.x) * p0.rx + (p.z - p0.z) * p0.rz, out = clamp(lat < lo ? lo - lat : lat > hi ? hi - lat : 0, -5 * dt, 5 * dt); if (out) { p.x += p0.rx * out; p.z += p0.rz * out; was[i].x += p0.rx * out; was[i].z += p0.rz * out; } });
    if (up < 0.5) this.outOf(dt);
    if (hit > 3 && !up) this.thump = Math.max(this.thump, hit); this.speed = up ? 0 : at[0].distanceTo(was[0]) / dt;
    this.loose(dt);
  }
  /** How high the hips are above the road itself, not above a car's roof. */
  private high(R: Terrain["course"]["routes"][number]) { const p = this.at[0], q = R.locate(p.x, p.z, this.hint); return p.y - R.deck(q.s, q.lat); }
  /** The moment it starts to get up. On its back it sits up towards its feet, on its belly it gets onto hands and knees: nobody goes head over heels again. */
  private wake() {
    const at = this.at; Q.copy(this.face).invert(); V.subVectors(at[1], at[0]); W.subVectors(at[4], at[3]); this.sat = V.clone().cross(W).y > 0; W.subVectors(at[2], at[0]).applyQuaternion(Q); if (this.sat) W.negate(); this.lay = Math.atan2(-W.x, -W.z); this.up0 = this.t;
    this.off.copy(at[0]).sub(this.spot).applyQuaternion(Q); const p = this.sat ? SAT : FOURS, c = Math.cos(this.lay), s = Math.sin(this.lay); this.off.x += s * p[0][0]; this.off.z += c * p[0][0]; this.off.y = 0;
    this.local = at.map((j) => { V.copy(j).sub(this.spot).applyQuaternion(Q).sub(this.off); return new Vector3(c * V.x - s * V.z, V.y, s * V.x + c * V.z); });
  }
  /** Muscles: up onto the hands, round to the board, and one foot after the other onto it. Everything in the frame of the body, which turns as a whole. */
  private rise(up: number) {
    const st = this.stood!, k = clamp((this.t - this.up0) / (DOWN - 0.03 - this.up0), 0, 1), a = smooth(0, 0.42, k), b = smooth(0.36, 1, k), pose = this.sat ? SAT : FOURS, size = this.rest[0] + this.rest[1] > 0.62 ? 1.03 : 0.95;
    // Standing sideways on the board is a quarter turn to the right of the way it goes. Behind the heels first, so that the board has room.
    let turn = -Math.PI / 2 - this.lay; turn -= Math.round(turn / (2 * Math.PI)) * 2 * Math.PI; const way = this.lay + turn * smooth(0.12, 0.8, k), c = Math.cos(way), s = Math.sin(way), ox = mix(this.off.x, -0.42 * (1 - b), a), oz = mix(this.off.z, 0, a);
    for (let i = 0; i < 15; i++) {
      const [f, h, r] = pose[i], to = st.joints[i], foot = i > 12, u = foot ? smooth(i === 13 ? 0.36 : 0.6, i === 13 ? 0.7 : 0.94, k) : i === 7 || i === 8 ? smooth(0.5, 1, k) : b; V.set(r * size, h * size, -f * size); if (a < 1) V.lerpVectors(this.local[i], V, a);
      V.lerp(W.set(to.z, to.y, -to.x), u); if (foot) V.y += Math.sin(Math.PI * u) * 0.13; const x = V.x, z = V.z; V.set(c * x + s * z + ox, V.y, -s * x + c * z + oz).applyQuaternion(this.face).add(this.spot).sub(this.at[i]).multiplyScalar(up); this.at[i].add(V); this.was[i].add(V);
    }
  }
  /** Nobody ends up inside a car or a crate: out by the nearest side, or over the top when that is near or where the flight goes. */
  private outOf(dt: number) {
    const k = this.skater, R = this.terrain.course.routes[k.route], boxes: { s: number; lat: number; ls: number; lw: number; h: number }[] = this.terrain.beside(k.route, this.hint).filter((b) => !b.soft && b.h > 0.3 && Math.abs(b.s - this.hint) < b.ls + 3).map((b) => (b.kind === "car" ? { s: b.s, lat: b.lat, ls: b.ls, lw: b.lw + 0.08, h: tall(b) } : b));
    if (k.route === 0) for (const c of k.cars) if (Math.abs(c.s - this.hint) < 6) boxes.push({ s: c.s, lat: c.lat, ls: 2.1, lw: 0.98, h: tall(c) });
    for (const b of boxes) { const f = R.near(b.s), o = R.point(b.s, b.lat, { x: 0, y: 0, z: 0 }), top = R.deck(b.s, b.lat) + b.h + 0.08;
      for (let i = 0; i <= 15; i++) { const p = this.at[i] ?? this.board.p, x = p.x - o.x, z = p.z - o.z, ds = x * f.fx + z * f.fz, dl = x * f.rx + z * f.rz, a = b.ls + 0.08 - Math.abs(ds), l = b.lw + 0.08 - Math.abs(dl), h = top - p.y; if (a <= 0 || l <= 0 || h <= 0) continue;
        if (this.over || h < Math.min(a, l)) { p.y += Math.min(h, 11 * dt); if (this.over && ds < 0 && a < 0.5 && i < 15) { const m = Math.min(a, 9 * dt); p.x -= f.fx * m; p.z -= f.fz * m; this.was[i].x -= f.fx * m; this.was[i].z -= f.fz * m; } if (i < 15) this.was[i].y = Math.max(this.was[i].y, p.y); else this.board.v.y = Math.max(0, this.board.v.y); continue; }
        const m = Math.min(a, l, 7 * dt), sx = a < l ? f.fx * Math.sign(ds || 1) * m : f.rx * Math.sign(dl || 1) * m, sz = a < l ? f.fz * Math.sign(ds || 1) * m : f.rz * Math.sign(dl || 1) * m; p.x += sx; p.z += sz; if (i < 15) { this.was[i].x += sx; this.was[i].z += sz; } } }
  }
  private tie(n: number, rounds: number) {
    const at = this.at, pull = (a: number, b: number, d0: number, only: boolean) => { const A = at[a], B = at[b], dx = B.x - A.x, dy = B.y - A.y, dz = B.z - A.z, d = Math.hypot(dx, dy, dz) || 1e-5; if (only && d >= d0) return; const f = ((d - d0) / d) * 0.5; A.x += dx * f; A.y += dy * f; A.z += dz * f; B.x -= dx * f; B.y -= dy * f; B.z -= dz * f; };
    for (let k = 0; k < rounds; k++) { for (let i = 0; i < n; i++) pull(TIES[i][0], TIES[i][1], this.rest[i], false); if (n > LIMBS) for (const [a, b, m] of APART) pull(a, b, m, true); }
  }
  /** The board flies, lands, rolls out, and comes back under the feet. */
  private readonly spotWas = new Vector3();
  private loose(dt: number) {
    const b = this.board, back = this.stood ? smooth(UP - 0.08, DOWN - 0.3, this.t) : 0; b.v.y -= 15.5 * dt; b.p.addScaledVector(b.v, dt); if (this.wall < 9) { const d = (b.p.x - this.from.x) * this.ahead.x + (b.p.z - this.from.z) * this.ahead.z - this.wall + 0.2; if (d > 0) b.p.addScaledVector(this.ahead, -d); }
    const by = this.ground(b.p.x, b.p.z, b.p.y); if (b.p.y < by) { b.p.y = by; if (b.v.y < 0) b.v.y *= -0.36; b.v.x *= 0.985; b.v.z *= 0.985; b.spin.x *= 0.88; b.spin.z *= 0.88; b.spin.y *= 0.985; const up = V.set(0, 1, 0).applyQuaternion(b.q), want = up.y >= 0 || back > 0 ? 1 : -1; b.q.premultiply(Q.identity().slerp(Q2.setFromUnitVectors(up, W.set(0, want, 0)), 0.12)); if (want < 0) b.p.y = by + 0.1; }
    // It never gets far away from its rider.
    const dx = b.p.x - this.spot.x, dz = b.p.z - this.spot.z, far = Math.hypot(dx, dz); if (far > 2.2 && this.t > 0.3) { const k = (1 - 2.2 / far) * (1 - Math.exp(-6 * dt)); b.p.x -= dx * k; b.p.z -= dz * k; }
    const w = b.spin, a = w.length() * dt * (1 - back); if (a > 1e-5) b.q.premultiply(Q.setFromAxisAngle(V.copy(w).normalize(), a)).normalize();
    if (back > 0) { const st = this.stood!, k = 1 - Math.exp(-(3 + 30 * back) * dt); b.v.multiplyScalar(1 - k); b.p.addScaledVector(V.subVectors(this.spot, this.spotWas), back); V.copy(st.p).applyQuaternion(this.face).add(this.spot).sub(b.p).multiplyScalar(k).clampLength(0, 13 * dt); b.p.add(V); b.q.slerp(Q.copy(this.face).multiply(st.q), k); }
  }
}
const M = new Matrix4(), V = new Vector3(), W = new Vector3(), Q = new Quaternion(), Q2 = new Quaternion(), KICK: [number, number, number][] = [[7, 13, 34], [8, 15, 34], [13, 9, 26], [14, 11, 26], [2, 8, 10]];
