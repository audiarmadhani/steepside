import { BufferAttribute, BufferGeometry, type Camera, InstancedBufferAttribute, InstancedMesh, Matrix4, MeshStandardMaterial, Vector3 } from "three";
import { lit } from "../render/lit";
import { shared } from "../render/light";
import { rng } from "../sim/math";
import type { V } from "./mesher";

/** One pigeon, 30 cm long, looking towards -z. The last number of `aPart` is how far out on a wing a corner is, the first how dark it is. */
function pigeon(): BufferGeometry {
  const P: number[] = [], N: number[] = [], A: number[] = [], I: number[] = [], rings = [[0.2, 0.075, 0.012, 0.45], [0.1, 0.085, 0.032, 0.6], [0.0, 0.085, 0.056, 0.9], [-0.075, 0.105, 0.048, 0.7], [-0.115, 0.15, 0.026, 0.32], [-0.15, 0.175, 0.028, 0.36], [-0.185, 0.172, 0.006, 0.7]], K = 6;
  rings.forEach(([z, y, r, tone], i) => { for (let k = 0; k <= K; k++) { const a = (k / K) * 6.283; P.push(Math.cos(a) * r * (i ? 1 : 3), y + Math.sin(a) * r, z); N.push(Math.cos(a), Math.sin(a), 0); A.push(tone, 0); if (i && k < K) { const q = (i - 1) * (K + 1) + k, w = q + K + 1; I.push(q, q + 1, w, q + 1, w + 1, w); } } });
  for (const e of [-1, 1]) { const n = P.length / 3; for (const [d, z0, z1, tone] of [[0.03, -0.07, 0.08, 0.85], [0.17, -0.09, 0.07, 0.6], [0.34, 0, 0.07, 0.25]]) for (const z of [z0, z1]) { P.push(0, 0.115, z); N.push(0, 1, 0); A.push(tone, d * e); } for (const q of [0, 2]) I.push(n + q, n + q + 1, n + q + 2, n + q + 1, n + q + 3, n + q + 2, n + q, n + q + 2, n + q + 1, n + q + 1, n + q + 2, n + q + 3); }
  const g = new BufferGeometry(); g.setAttribute("position", new BufferAttribute(new Float32Array(P), 3)); g.setAttribute("normal", new BufferAttribute(new Float32Array(N), 3)); g.setAttribute("aPart", new BufferAttribute(new Float32Array(A), 2)); g.setIndex(I); return g;
}
const feathers = () => lit(new MeshStandardMaterial({ roughness: 0.8 }), { key: "bird",
  vertexHead: "attribute vec2 aPart; attribute vec4 aFly; varying float vTone;",
  vertexBody: /* glsl */ `{ float seed = aFly.z, t = aFly.x > 0.0 ? max(uTime - aFly.x - seed * 0.45, 0.0) : 0.0, on = smoothstep(0.0, 0.12, t), d = abs(aPart.y), e = sign(aPart.y); vTone = aPart.x * (0.55 + 0.7 * fract(seed * 7.3));
    float flap = mix(-1.15, sin(t * (21.0 + 5.0 * seed) + seed * 40.0) * 0.95 + 0.25, on), peck = (1.0 - on) * smoothstep(0.55, 0.8, sin(uTime * (0.9 + seed) + seed * 50.0)) * (0.5 + 0.5 * sin(uTime * 13.0)) * 0.75;
    if (d > 0.0) transformed += vec3(e * (cos(flap) * d * mix(0.35, 1.0, on) + 0.02), sin(flap) * d * mix(0.2, 1.0, on), 0.0); else if (transformed.z < -0.05) transformed.y -= peck * (-transformed.z - 0.05) * 1.3;
    float a = aFly.y + t * (seed - 0.5) * 0.5, far = 9.0 * (t - (1.0 - exp(-1.8 * t)) / 1.8), c = cos(a * on), s = sin(a * on); transformed.xz = mat2(c, s, -s, c) * transformed.xz; transformed += vec3(sin(a) * far, (2.9 + seed) * t * smoothstep(0.0, 0.5, t) - 0.05 * t * t, -cos(a) * far); transformed *= mix(1.0, step(t, 9.0), on); }`,
  head: "varying float vTone;", surface: "diffuseColor.rgb = vec3(0.42, 0.45, 0.5) * vTone * vTone; gRough = 0.75;" });
/** Pigeons on the ground, in flocks. A flock flies up when somebody comes near and is back once they are gone. One draw call for the whole course: `site.add(birds(flocks))`. */
export function birds(flocks: V[][], reach = 23): InstancedMesh {
  const all = flocks.flat(), r = rng(all.length + 3), geo = pigeon(), m = new InstancedMesh(geo, feathers(), all.length), fly = new InstancedBufferAttribute(new Float32Array(all.length * 4), 4); geo.setAttribute("aFly", fly);
  all.forEach((p, i) => { m.setMatrixAt(i, new Matrix4().makeRotationY(r() * 6.28).scale(new Vector3().setScalar(1.05 + r() * 0.25)).setPosition(p[0], p[1], p[2])); fly.setXYZW(i, 0, (r() - 0.5) * 2.4, r(), 0); });
  let n = 0; const sets = flocks.map((f) => { const c = f.reduce((a, p) => [a[0] + p[0] / f.length, a[1] + p[1] / f.length, a[2] + p[2] / f.length], [0, 0, 0]), from = n; n += f.length; return { at: new Vector3(...(c as V)), from, to: n, up: 0 }; }), eye = new Vector3();
  m.frustumCulled = false; m.receiveShadow = true; m.userData.moving = true;
  m.onBeforeRender = (_r, _s, camera: Camera) => {
    if (!(camera as unknown as { isPerspectiveCamera?: boolean }).isPerspectiveCamera || (camera.parent as unknown as { isCubeCamera?: boolean } | null)?.isCubeCamera) return; eye.setFromMatrixPosition(camera.matrixWorld); const now = shared.uTime.value as number, set = (k: (typeof sets)[number], v: number) => { k.up = v; for (let i = k.from; i < k.to; i++) fly.setX(i, v); fly.needsUpdate = true; };
    for (const k of sets) { const d = k.at.distanceToSquared(eye); if (k.up ? now < k.up || (d > 14400 && now > k.up + 9) : false) set(k, 0); if (!k.up && d < reach * reach) set(k, Math.max(now, 0.001)); }
  }; return m;
}
