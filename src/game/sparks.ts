import { BufferAttribute, DynamicDrawUsage, InstancedBufferAttribute, InstancedBufferGeometry, Mesh, ShaderMaterial, NormalBlending } from "three";
import { HAZE_GLSL, now } from "../render/light";
import { ease, smooth } from "../sim/math";
import type { Kind } from "../sim/route";
import { Marks } from "./marks";

const MAX = 1600;
/** What wheels throw up here: water, snow or dust. */
export const underfoot = (kind: Kind | string): "water" | "snow" | "dust" | "none" => (kind === "ice" || kind === "snow" || (now.snow.road > 0.3 && kind !== "metal" && kind !== "wood" && kind !== "ramp") ? "snow" : kind === "ramp" || kind === "top" ? "none" : now.wet > 0.25 ? "water" : "dust");
/** A rider as the wheels see it, taken from the race or from a recording. */
export interface Rolling { x: number; y: number; z: number; heading: number; slip: number; speed: number; slide: number; mode: string; kind: Kind | string; boosting: boolean; metal: boolean; /** Height of the ground under a rail. */ below: number; up: { x: number; y: number; z: number } }
export type Bit = "spray" | "spark" | "dust" | "glow" | "chip";
const KIND: Record<Bit, number> = { spray: 0, spark: 1, dust: 2, glow: 3, chip: 4 };
/** Water, sparks and dust: small squares facing the camera, stretched along their path. */
export class Sparks {
  readonly mesh: Mesh; readonly marks = new Marks(); private due = new Map<object, number>(); private shine = 0; /** The rider whose boost lights up the ground. */ own: object | null = null; private p = new Float32Array(MAX * 3); private v = new Float32Array(MAX * 3); private d = new Float32Array(MAX * 4); private grow = new Float32Array(MAX); private floor = new Float32Array(MAX); private next = 0; private g: InstancedBufferGeometry;
  constructor() {
    const g = (this.g = new InstancedBufferGeometry()); g.setAttribute("position", new BufferAttribute(new Float32Array([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0]), 3)); g.setIndex([0, 1, 2, 0, 2, 3]); for (const [n, a, k] of [["aAt", this.p, 3], ["aGo", this.v, 3], ["aData", this.d, 4]] as const) { const b = new InstancedBufferAttribute(a, k); b.setUsage(DynamicDrawUsage); g.setAttribute(n, b); } g.instanceCount = MAX;
    this.mesh = new Mesh<InstancedBufferGeometry, ShaderMaterial>(g, new ShaderMaterial({ transparent: true, depthWrite: false, blending: NormalBlending, premultipliedAlpha: true, vertexShader: `attribute vec3 aAt; attribute vec3 aGo; attribute vec4 aData; varying vec2 vC; varying vec4 vD; varying vec3 vW;
      void main() { vC = position.xy; vD = aData; float s = aData.y; if (aData.x <= 0.0) { gl_Position = vec4(2.0); return; } vec3 c = (viewMatrix * vec4(aAt, 1.0)).xyz, go = mat3(viewMatrix) * aGo; vec2 dir = go.xy; float l = length(dir); dir = l > 0.01 ? dir / l : vec2(0.0, 1.0); int k = int(aData.z + 0.5); float stretch = k == 1 ? 1.0 + l * 1.7 : k == 0 ? 1.0 + l * 0.14 : 1.0; vec2 o = dir * position.y * s * stretch + vec2(dir.y, -dir.x) * position.x * s; vW = aAt; gl_Position = projectionMatrix * vec4(c + vec3(o, 0.0), 1.0); }`,
      fragmentShader: `varying vec2 vC; varying vec4 vD; varying vec3 vW; ${HAZE_GLSL}
      uniform vec4 uSpray, uDust; uniform vec3 uSpraySun, uDustSun;
      void main() { float r = length(vC), a = smoothstep(1.0, 0.0, r), t = vD.x; int k = int(vD.z + 0.5); vec3 v = normalize(vW - cameraPosition); float sun = pow(max(dot(v, uSunDir), 0.0), 6.0); vec3 c; float o;
        if (k == 0) { c = mix(uSpray.rgb, uSpraySun, sun); o = a * a * uSpray.w * smoothstep(0.0, 0.35, t); } else if (k == 1) { c = mix(vec3(3.0, 0.7, 0.12), vec3(12.0, 7.5, 3.4), t); o = a * smoothstep(0.0, 0.2, t); } else if (k == 2) { c = mix(uDust.rgb, uDustSun, sun); o = a * a * uDust.w * smoothstep(0.0, 0.5, t); } else if (k == 3) { c = vec3(3.6, 1.5, 0.42) * vD.w; o = a * a * 0.75 * t; } else { c = vec3(0.13, 0.1, 0.08) * (0.7 + 0.6 * vD.w); o = step(max(abs(vC.x), abs(vC.y)), 0.7); }
        if (o < 0.004) discard; gl_FragColor = vec4(c * o, k == 1 || k == 3 ? o * 0.15 : o); }` })); this.mesh.frustumCulled = false; this.mesh.renderOrder = 20; this.mesh.add(this.marks.group);
  }
  add(kind: Bit, x: number, y: number, z: number, vx: number, vy: number, vz: number, size: number, life: number, grow = 0, floor = -1e3) { const i = this.next; this.next = (i + 1) % MAX; this.p.set([x, y, z], i * 3); this.v.set([vx, vy, vz], i * 3); this.d.set([1, size, KIND[kind], Math.random()], i * 4); this.grow[i] = grow; this.floor[i] = floor; this.life[i] = life; }
  private life = new Float32Array(MAX);
  update(dt: number) {
    this.marks.update(dt); const { p, v, d } = this; for (let i = 0; i < MAX; i++) { if (d[i * 4] <= 0) continue; d[i * 4] -= dt / this.life[i]; const k = d[i * 4 + 2]; v[i * 3 + 1] -= (k === 2 || k === 3 ? 0.4 : k === 0 ? 7 : 11) * dt; const drag = Math.exp(-(k === 1 || k === 4 ? 0.7 : 2.6) * dt); for (let a = 0; a < 3; a++) { v[i * 3 + a] *= drag; p[i * 3 + a] += v[i * 3 + a] * dt; } if ((k === 1 || k === 4) && p[i * 3 + 1] < this.floor[i]) { p[i * 3 + 1] = this.floor[i]; v[i * 3 + 1] *= -0.42; } d[i * 4 + 1] += this.grow[i] * dt; }
    for (const n of ["aAt", "aGo", "aData"]) this.g.attributes[n].needsUpdate = true;
  }
  clear() { this.d.fill(0); this.marks.clear(); }

  /** Water, snow or dust from the wheels, a sheet of it from a slide, sparks from metal and the glow of a boost. `id` tells riders apart. */
  roll(id: object, r: Rolling, dt: number) {
    const { x, y, z, speed: v, slide } = r, fx = Math.sin(r.heading), fz = -Math.cos(r.heading), rx = -fz, rz = fx, rnd = (k: number) => (Math.random() - 0.5) * k, what = underfoot(r.kind), hard = Math.abs(slide), side = Math.sign(slide), ground = r.mode === "ground", bx = Math.sin(r.heading + r.slip), bz = -Math.cos(r.heading + r.slip);
    this.marks.roll(id, r, what); if (id === this.own) { this.shine = ease(this.shine, r.boosting ? 0.8 + Math.random() * 0.25 : 0, r.boosting ? 14 : 5, dt); this.marks.glow(r, this.shine); } let due = (this.due.get(id) ?? 0) + (ground && what !== "none" ? dt * (v * (what === "water" ? 3 : 1.1) + smooth(0.25, 0.8, hard) * smooth(3, 14, v) * 330) : 0);
    for (; due > 1; due--) {
      if (hard > 0.3 && Math.random() < 0.85) {
        // A slide throws a sheet from the whole edge of the board, outwards and up.
        const u = Math.random() * 0.94 - 0.47, out = -side * (2 + Math.random() * 3.4) * (0.4 + v * 0.03), rise = 0.7 + Math.random() * (0.9 + v * 0.085), cloud = what !== "water" || Math.random() < 0.16, big = 0.016 + Math.random() * 0.03; this.add(what === "dust" ? "dust" : cloud ? (what === "snow" ? "spray" : "dust") : "spray", x + bx * u + rnd(0.1), y + 0.03, z + bz * u + rnd(0.1), fx * v * 0.62 + rx * out + rnd(0.9), rise, fz * v * 0.62 + rz * out + rnd(0.9), cloud ? big * 2.4 : big, 0.34 + Math.random() * 0.36, cloud ? 0.8 : 0.24);
      } else { const back = 0.3 + Math.random() * 0.2, e = Math.random() < 0.5 ? -0.1 : 0.1; this.add(what === "dust" ? "dust" : "spray", x - fx * back + rx * e, y + 0.03, z - fz * back + rz * e, fx * v * 0.5 + rx * (e * 14 + rnd(0.7)), 0.4 + Math.random() * (0.5 + v * 0.05), fz * v * 0.5 + rz * (e * 14 + rnd(0.7)), 0.011 + Math.random() * 0.018, 0.26 + Math.random() * 0.26, 0.2); }
    } this.due.set(id, due);
    if (r.mode === "grind" && r.metal) for (let i = 0; i < 3; i++) if (Math.random() < dt * 75) this.add("spark", x + rnd(0.2), y + 0.03, z + rnd(0.2), fx * v * 0.45 + rnd(3.5), 0.6 + Math.random() * 2.6, fz * v * 0.45 + rnd(3.5), 0.007 + Math.random() * 0.006, 0.3 + Math.random() * 0.45, 0, r.below);
    if (r.boosting) for (const e of [-1, 1]) if (Math.random() < dt * 90) this.add("glow", x - fx * 0.36 + rx * 0.1 * e, y + 0.05, z - fz * 0.36 + rz * 0.1 * e, fx * v * 0.82 + rnd(0.5), 0.2 + Math.random() * 0.4, fz * v * 0.82 + rnd(0.5), 0.045 + Math.random() * 0.03, 0.32, -0.06);
  }
  /** A ring of whatever lies on the ground, for landings and the start of a boost, or with `fan`, an angle, a spray to that side. `hard` in metres a second. */
  burst(x: number, y: number, z: number, vx: number, vz: number, kind: Kind | string, hard: number, back = 0, fan = NaN) {
    const what = underfoot(kind); if (what === "none") return; for (let n = 0; n < hard * 3.4; n++) { const all = fan !== fan, w = Math.random(), q = all ? w * 6.28 : fan + (w - 0.5) * 1.7, c = Math.cos(q), s = Math.sin(q), out = (all ? 1.4 : 0.3) + Math.random() * (all ? 0.8 + hard * 0.16 : 4.2), cloud = n % 4 === 0 || what === "dust"; this.add(cloud ? "dust" : "spray", x + c * 0.3, y + 0.04, z + s * 0.3, vx * (0.66 - back) + c * out, 0.4 + Math.random() * (0.8 + hard * 0.13), vz * (0.66 - back) + s * out, cloud ? 0.045 : all ? 0.014 + Math.random() * 0.018 : 0.007 + Math.random() ** 3 * 0.04, 0.3 + Math.random() * 0.35, cloud ? 0.8 : 0.22); }
  }
  /** Drops hanging in the air round somebody, for when time slows down. */
  hang(x: number, y: number, z: number, vx: number, vy: number, vz: number, kind: Kind | string) { const what = underfoot(kind); if (what === "none") return; for (let n = 0; n < 110; n++) { const q = Math.random() * 6.28, r = 0.3 + Math.random() * 1.7; this.add(what === "dust" ? "dust" : "spray", x + Math.cos(q) * r - vx * 0.02, y - 0.7 + Math.random() * 2.2, z + Math.sin(q) * r - vz * 0.02, vx * 0.93, vy + 1.6 + Math.random(), vz * 0.93, 0.012 + Math.random() * 0.024, 0.8 + Math.random() * 0.5, 0); } }
}
