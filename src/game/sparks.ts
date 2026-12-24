import { BufferAttribute, type Camera, DynamicDrawUsage, InstancedBufferAttribute, InstancedBufferGeometry, Mesh, ShaderMaterial, NormalBlending, Vector3 } from "three";
import { HAZE_GLSL } from "../render/light";

const MAX = 900;
export type Bit = "spray" | "spark" | "dust" | "glow" | "chip";
const KIND: Record<Bit, number> = { spray: 0, spark: 1, dust: 2, glow: 3, chip: 4 };
/** Water, sparks and dust: small squares facing the camera, stretched along their path. */
export class Sparks {
  readonly mesh: Mesh; private p = new Float32Array(MAX * 3); private v = new Float32Array(MAX * 3); private d = new Float32Array(MAX * 4); private grow = new Float32Array(MAX); private floor = new Float32Array(MAX); private next = 0; private g: InstancedBufferGeometry;
  constructor() {
    const g = (this.g = new InstancedBufferGeometry()); g.setAttribute("position", new BufferAttribute(new Float32Array([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0]), 3)); g.setIndex([0, 1, 2, 0, 2, 3]); for (const [n, a, k] of [["aAt", this.p, 3], ["aGo", this.v, 3], ["aData", this.d, 4]] as const) { const b = new InstancedBufferAttribute(a, k); b.setUsage(DynamicDrawUsage); g.setAttribute(n, b); } g.instanceCount = MAX;
    this.mesh = new Mesh(g, new ShaderMaterial({ transparent: true, depthWrite: false, blending: NormalBlending, premultipliedAlpha: true, vertexShader: `attribute vec3 aAt; attribute vec3 aGo; attribute vec4 aData; varying vec2 vC; varying vec4 vD; varying vec3 vW;
      void main() { vC = position.xy; vD = aData; float s = aData.y; if (aData.x <= 0.0) { gl_Position = vec4(2.0); return; } vec3 c = (viewMatrix * vec4(aAt, 1.0)).xyz, go = mat3(viewMatrix) * aGo; vec2 dir = go.xy; float l = length(dir); dir = l > 0.01 ? dir / l : vec2(0.0, 1.0); int k = int(aData.z + 0.5); float stretch = k == 1 ? 1.0 + l * 1.7 : k == 0 ? 1.0 + l * 0.14 : 1.0; vec2 o = dir * position.y * s * stretch + vec2(dir.y, -dir.x) * position.x * s; vW = aAt; gl_Position = projectionMatrix * vec4(c + vec3(o, 0.0), 1.0); }`,
      fragmentShader: `varying vec2 vC; varying vec4 vD; varying vec3 vW; ${HAZE_GLSL}
      void main() { float r = length(vC), a = smoothstep(1.0, 0.0, r), t = vD.x; int k = int(vD.z + 0.5); vec3 v = normalize(vW - cameraPosition); float sun = pow(max(dot(v, vec3(0.2178, 0.2504, -0.9433)), 0.0), 6.0); vec3 c; float o;
        if (k == 0) { c = mix(vec3(0.42, 0.42, 0.48), vec3(2.6, 1.7, 0.95), sun); o = a * a * 0.34 * smoothstep(0.0, 0.35, t); } else if (k == 1) { c = mix(vec3(3.0, 0.7, 0.12), vec3(12.0, 7.5, 3.4), t); o = a * smoothstep(0.0, 0.2, t); } else if (k == 2) { c = mix(vec3(0.38, 0.35, 0.34), vec3(1.7, 1.15, 0.72), sun); o = a * a * 0.2 * smoothstep(0.0, 0.5, t); } else if (k == 3) { c = vec3(3.6, 1.5, 0.42) * vD.w; o = a * a * 0.75 * t; } else { c = vec3(0.13, 0.1, 0.08) * (0.7 + 0.6 * vD.w); o = step(max(abs(vC.x), abs(vC.y)), 0.7); }
        if (o < 0.004) discard; gl_FragColor = vec4(c * o, k == 1 || k == 3 ? o * 0.15 : o); }` })); this.mesh.frustumCulled = false; this.mesh.renderOrder = 20;
  }
  add(kind: Bit, x: number, y: number, z: number, vx: number, vy: number, vz: number, size: number, life: number, grow = 0, floor = -1e3) { const i = this.next; this.next = (i + 1) % MAX; this.p.set([x, y, z], i * 3); this.v.set([vx, vy, vz], i * 3); this.d.set([1, size, KIND[kind], Math.random()], i * 4); this.grow[i] = grow; this.floor[i] = floor; this.life[i] = life; }
  private life = new Float32Array(MAX);
  update(dt: number) {
    const { p, v, d } = this; for (let i = 0; i < MAX; i++) { if (d[i * 4] <= 0) continue; d[i * 4] -= dt / this.life[i]; const k = d[i * 4 + 2]; v[i * 3 + 1] -= (k === 2 || k === 3 ? 0.4 : k === 0 ? 7 : 11) * dt; const drag = Math.exp(-(k === 1 || k === 4 ? 0.7 : 2.6) * dt); for (let a = 0; a < 3; a++) { v[i * 3 + a] *= drag; p[i * 3 + a] += v[i * 3 + a] * dt; } if ((k === 1 || k === 4) && p[i * 3 + 1] < this.floor[i]) { p[i * 3 + 1] = this.floor[i]; v[i * 3 + 1] *= -0.42; } d[i * 4 + 1] += this.grow[i] * dt; }
    for (const n of ["aAt", "aGo", "aData"]) this.g.attributes[n].needsUpdate = true;
  }
  clear() { this.d.fill(0); }
}
void ({} as Camera); void Vector3;
