import { AdditiveBlending, BufferAttribute, DoubleSide, InstancedBufferAttribute, InstancedBufferGeometry, Mesh, NormalBlending, type Object3D, ShaderMaterial, Sphere, Vector3 } from "three";
import { HAZE_GLSL, shared } from "../../render/light";
import type { V } from "../../world/mesher";

/** Something soft in the air: smoke that rises, mist that lies in a valley, snow the wind takes off a crest, or a beam of sunlight. */
export interface Puff { at: V; size: number; /** Where it goes in one life, in metres. */ way: V; /** Seconds from its start to its end. */ life: number; phase: number; dense: number; grow: number; flat?: number }
const NOISE = `float h(vec2 p) { return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); } float n(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(h(i), h(i + vec2(1, 0)), f.x), mix(h(i + vec2(0, 1)), h(i + vec2(1, 1)), f.x), f.y); }`;
export function puffs(list: Puff[], glow = 1): Object3D {
  const g = new InstancedBufferGeometry(); g.setAttribute("position", new BufferAttribute(new Float32Array([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0]), 3)); g.setIndex([0, 1, 2, 0, 2, 3]); g.instanceCount = list.length;
  const a = (n: string, k: number, f: (p: Puff) => number[]) => g.setAttribute(n, new InstancedBufferAttribute(new Float32Array(list.flatMap(f)), k)); a("aAt", 4, (p) => [...p.at, p.size]); a("aWay", 4, (p) => [...p.way, p.life]); a("aHow", 4, (p) => [p.phase, p.dense, p.grow, p.flat ?? 1]);
  const m = new ShaderMaterial({ transparent: true, depthWrite: false, blending: NormalBlending, side: DoubleSide, uniforms: { ...shared, uGlow: { value: glow } },
    vertexShader: `attribute vec4 aAt, aWay, aHow; uniform float uTime; varying vec2 vC; varying vec4 vS; varying vec3 vP; void main() { float t = fract(uTime / aWay.w + aHow.x), s = aAt.w * mix(1.0, aHow.z, t); vec3 c = aAt.xyz + aWay.xyz * t; c.xz += vec2(sin(uTime * 0.3 + aHow.x * 40.0), cos(uTime * 0.23 + aHow.x * 31.0)) * s * 0.12; vec4 v = viewMatrix * vec4(c, 1.0); float near = smoothstep(s * 0.4, s * 1.6 + 1.0, -v.z); v.xy += position.xy * s * vec2(1.0, aHow.w); vC = position.xy; vS = vec4(aHow.y * smoothstep(0.0, 0.14, t) * smoothstep(1.0, 0.45, t) * near, aHow.x * 57.0, t, 0.0); vP = c; gl_Position = projectionMatrix * v; }`,
    fragmentShader: `varying vec2 vC; varying vec4 vS; varying vec3 vP; uniform float uTime, uGlow; ${HAZE_GLSL} ${NOISE}
      void main() { float r = length(vC); if (r > 1.0) discard; vec2 q = vC * 1.6 + vS.y; float f = n(q + uTime * 0.08) * 0.55 + n(q * 2.3 - uTime * 0.12) * 0.3 + n(q * 5.1) * 0.15, k = smoothstep(1.0, 0.2, r + (f - 0.5) * 0.9) * vS.x * smoothstep(0.25, 0.7, f + 0.25 * (1.0 - r)); vec3 way = normalize(vP - cameraPosition); float sun = pow(max(dot(way, uSunDir), 0.0), 6.0); vec3 c = mix(uAir * 1.05, uAirSun * 1.25, sun * 0.75 + 0.12) * uGlow * (0.85 + 0.3 * f); gl_FragColor = vec4(throughAir(c, cameraPosition, vP), k); }` });
  return wrap(new Mesh(g, m), list);
}
const wrap = (o: Mesh, list: { at: V }[]) => { const c = new Vector3(); for (const p of list) c.add(new Vector3(...p.at)); c.divideScalar(Math.max(1, list.length)); let r = 0; for (const p of list) r = Math.max(r, c.distanceTo(new Vector3(...p.at))); o.geometry.boundingSphere = new Sphere(c, r + 60); o.userData.moving = true; o.renderOrder = 5; o.castShadow = o.receiveShadow = false; return o; };

/** Sunlight made visible by the cold air, as thin sheets between two edges. Each is the top edge (two points), the way the light runs and how far. */
export function beams(list: { a: V; b: V; run: V; k: number }[]): Object3D {
  const P: number[] = [], C: number[] = [], K: number[] = [], I: number[] = []; for (const { a, b, run, k } of list) { const i = P.length / 3; for (const [p, u, v] of [[a, 0, 0], [b, 1, 0], [[b[0] + run[0], b[1] + run[1], b[2] + run[2]] as V, 1, 1], [[a[0] + run[0], a[1] + run[1], a[2] + run[2]] as V, 0, 1]] as const) { P.push(...p); C.push(u, v); K.push(k); } I.push(i, i + 1, i + 2, i, i + 2, i + 3); }
  const g = new InstancedBufferGeometry(); g.setAttribute("position", new BufferAttribute(new Float32Array(P), 3)); g.setAttribute("aC", new BufferAttribute(new Float32Array(C), 2)); g.setAttribute("aK", new BufferAttribute(new Float32Array(K), 1)); g.setIndex(I); g.instanceCount = 1;
  const m = new ShaderMaterial({ transparent: true, depthWrite: false, blending: AdditiveBlending, side: DoubleSide, uniforms: shared, vertexShader: `attribute vec2 aC; attribute float aK; varying vec2 vC; varying float vK; varying vec3 vP; void main() { vC = aC; vK = aK; vP = position; gl_Position = projectionMatrix * viewMatrix * vec4(position, 1.0); }`,
    fragmentShader: `varying vec2 vC; varying float vK; varying vec3 vP; uniform float uTime; uniform vec3 uAirSun, uSunDir; ${NOISE} void main() { vec3 way = normalize(vP - cameraPosition); float d = length(vP - cameraPosition), e = smoothstep(0.0, 0.18, vC.x) * smoothstep(1.0, 0.82, vC.x) * smoothstep(1.0, 0.35, vC.y) * smoothstep(0.0, 0.04, vC.y), dust = 0.55 + 0.6 * n(vP.xz * 0.9 + vP.y * 0.7 + uTime * 0.12); gl_FragColor = vec4(uAirSun * vK * e * dust * (0.35 + 0.9 * pow(max(dot(way, uSunDir), 0.0), 2.0)) * smoothstep(0.8, 5.0, d) * smoothstep(90.0, 30.0, d), 1.0); }` });
  return wrap(new Mesh(g, m), list.map(({ a }) => ({ at: a })));
}

/** Lamps that go on and off: those with beat 0 together, others by turns. */
export interface Blink { at: V; size: number; beat: number }
export function blinkers(list: Blink[]): Object3D {
  const g = new InstancedBufferGeometry(); g.setAttribute("position", new BufferAttribute(new Float32Array([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0]), 3)); g.setIndex([0, 1, 2, 0, 2, 3]); g.instanceCount = list.length; g.setAttribute("aAt", new InstancedBufferAttribute(new Float32Array(list.flatMap((b) => [...b.at, b.size])), 4)); g.setAttribute("aBeat", new InstancedBufferAttribute(new Float32Array(list.map((b) => b.beat)), 1));
  const m = new ShaderMaterial({ transparent: true, depthWrite: false, blending: AdditiveBlending, uniforms: shared, vertexShader: `attribute vec4 aAt; attribute float aBeat; uniform float uTime; varying vec2 vC; varying float vOn; void main() { float t = fract(uTime * 1.25 + aBeat * 0.5); vOn = smoothstep(0.0, 0.05, t) * smoothstep(0.52, 0.42, t); vec4 v = viewMatrix * vec4(aAt.xyz, 1.0); v.xyz *= 1.0 - 0.25 / max(length(v.xyz), 1.0); v.xy += position.xy * aAt.w; vC = position.xy; gl_Position = projectionMatrix * v; }`,
    fragmentShader: `varying vec2 vC; varying float vOn; void main() { float r = length(vC); if (r > 1.0) discard; gl_FragColor = vec4(vec3(1.0, 0.42, 0.06) * vOn * (6.0 * smoothstep(0.2, 0.1, r) + 0.5 * pow(1.0 - r, 3.0)), 1.0); }` });
  return wrap(new Mesh(g, m), list);
}
