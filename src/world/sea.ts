import { Mesh, MeshStandardMaterial, PlaneGeometry } from "three";
import { lit } from "../render/lit";

let water: MeshStandardMaterial | null = null;
const make = () => { const m = lit(new MeshStandardMaterial({ roughness: 0.12 }), { key: "sea", mirror: true, head: "uniform vec3 uSea, uSeaLight; float s2(vec2 p) { vec3 q = fract(vec3(p.xyx) * 0.1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); } float sn(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(s2(i), s2(i + vec2(1, 0)), f.x), mix(s2(i + vec2(0, 1)), s2(i + vec2(1, 1)), f.x), f.y); }",
  surface: `vec2 w = gWorld.xz; float d = length(vViewPosition); vec2 t = vec2(0.0); float k = 0.045, a = 0.32; for (int i = 0; i < 6; i++) { vec2 q = mat2(0.8, 0.6, -0.6, 0.8) * w; w = q; vec2 u = q * k + uTime * vec2(0.13, 0.31) * (1.0 + float(i) * 0.35); float n = sn(u), e = 0.09; float fade = exp(-d * k * 0.028); t += vec2(sn(u + vec2(e, 0.0)) - n, sn(u + vec2(0.0, e)) - n) / e * a * fade; k *= 2.17; a *= 0.72; } gTilt = vec3(t.x, 0.0, t.y) * 0.34; gRough = mix(0.07, 0.3, smoothstep(60.0, 1600.0, d)); gMirror = 1.0; diffuseColor.rgb = uSea + uSeaLight * smoothstep(0.1, 0.5, length(t));` }); m.userData.keep = true; return m; };
/** A sheet of open water round a place, coloured by the mood. Leave it out and there is no sea. */
export function sea(x: number, z: number, w = 9000, d = 6500, y = 0): Mesh {
  const m = new Mesh(new PlaneGeometry(w, d).rotateX(-Math.PI / 2).translate(x, y, z), (water ??= make())); m.receiveShadow = true; m.userData.sea = true; m.frustumCulled = false; return m;
}
