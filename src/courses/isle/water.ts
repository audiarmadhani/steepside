import { DataTexture, HalfFloatType, LinearFilter, Mesh, MeshStandardMaterial, PlaneGeometry, RedFormat, DataUtils, Vector4 } from "three";
import { lit } from "../../render/lit";
import type { IsleLand } from "./land";

export const NOISE = /* glsl */ `float s2(vec2 p) { vec3 q = fract(vec3(p.xyx) * 0.1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); } float sn(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(s2(i), s2(i + vec2(1, 0)), f.x), mix(s2(i + vec2(0, 1)), s2(i + vec2(1, 1)), f.x), f.y); }
  /** Nets of light that waves throw on whatever is near them. */
  float net(vec2 p, float t) { float v = 0.0, a = 1.0; for (int i = 0; i < 3; i++) { vec2 q = p + vec2(sn(p * 1.3 + t * 0.7), sn(p * 1.3 + 7.0 - t * 0.6)) * 1.1; float n = abs(sn(q + t * vec2(0.35, 0.22)) - 0.5) * 2.0; v += a * pow(1.0 - n, 7.0); p = mat2(0.8, 0.6, -0.6, 0.8) * p * 1.7 + 3.1; a *= 0.6; } return v; }`;

/** Clear water that shows its floor: sand and rock near the shore, then turquoise, then deep blue. It knows the shape of the ground below it from a picture of heights. */
export function water(land: IsleLand, piers: (x: number, z: number) => number): Mesh {
  const { plan, gw, gh, grid } = land, W = gw * 2 - 1, H = gh * 2 - 1, d = new Uint16Array(W * H); for (let k = 0; k < H; k++) for (let i = 0; i < W; i++) { const x = plan.x0 + i * 2, z = plan.z0 + k * 2, a = (k >> 1) * gw + (i >> 1), y = i % 2 || k % 2 ? land.height(x, z) : grid[a]; d[k * W + i] = DataUtils.toHalfFloat(Math.max(y, piers(x, z))); }
  const bed = new DataTexture(d, W, H, RedFormat, HalfFloatType); bed.minFilter = bed.magFilter = LinearFilter; bed.needsUpdate = true;
  const m = lit(new MeshStandardMaterial({ roughness: 0.06 }), { key: "isle-sea", mirror: true, uniforms: { uBed: { value: bed }, uBedAt: { value: new Vector4(plan.x0 - 1, plan.z0 - 1, 1 / (W * 2), 1 / (H * 2)) } }, head: `uniform sampler2D uBed; uniform vec4 uBedAt; uniform vec3 uSea, uSeaLight; ${NOISE}
    float bed(vec2 p) { vec2 u = (p - uBedAt.xy) * uBedAt.zw, e = min(u, 1.0 - u); return mix(-26.0, texture2D(uBed, clamp(u, 0.0, 1.0)).r, smoothstep(0.0, 0.04, min(e.x, e.y))); }`,
    surface: /* glsl */ `vec2 w = gWorld.xz; float d = length(vViewPosition), deep0 = -bed(w), calm = smoothstep(0.0, 7.0, deep0); vec2 t = vec2(0.0); float k = 0.07, a = 0.26; for (int i = 0; i < 6; i++) { w = mat2(0.8, 0.6, -0.6, 0.8) * w; vec2 u = w * k + uTime * vec2(0.17, 0.36) * (1.0 + float(i) * 0.35); float n = sn(u), e = 0.09; float fade = exp(-d * k * 0.022); t += vec2(sn(u + vec2(e, 0.0)) - n, sn(u + vec2(0.0, e)) - n) / e * a * fade; k *= 2.13; a *= 0.72; }
      gTilt = vec3(t.x, 0.0, t.y) * mix(0.1, 0.3, calm); gRough = mix(0.05, 0.26, smoothstep(60.0, 1600.0, d)); gMirror = 1.0;
      // The look goes on under the surface, bent down, until it meets the floor.
      vec3 v = normalize(gWorld - cameraPosition), r = refract(v, normalize(vec3(gTilt.x, 1.0, gTilt.z)), 0.75); vec2 step_ = r.xz / max(-r.y, 0.2); float deep = deep0; for (int i = 0; i < 3; i++) deep = mix(deep, max(-bed(gWorld.xz + step_ * deep), 0.0), 0.7); vec2 at = gWorld.xz + step_ * deep;
      float grit = sn(at * 0.9) * 0.6 + sn(at * 3.7) * 0.4, bend = sn(at * 0.06 + 11.0) * 9.0, weed = smoothstep(0.5, 0.74, sn(at * 0.07 + bend * 0.12) * 0.55 + sn(at * 0.23 + bend * 0.2) * 0.3 + sn(at * 0.9) * 0.15) * 0.85 * smoothstep(0.8, 3.0, deep), light = net(at * 0.75, uTime) * exp(-deep * 0.12) * smoothstep(0.05, 0.8, deep);
      vec3 floor_ = mix(vec3(0.62, 0.55, 0.42) * (0.8 + 0.35 * grit), vec3(0.075, 0.095, 0.05) * (0.7 + 0.7 * grit), weed); floor_ *= 0.72 + light * 1.1;
      float way = deep * (1.0 + 1.0 / max(-r.y, 0.3)); vec3 through = exp(-way * vec3(0.21, 0.034, 0.026)); vec3 body = mix(uSeaLight, uSea, smoothstep(3.0, 24.0, deep));
      diffuseColor.rgb = floor_ * through + body * (1.0 - through);
      // Foam: a wash that comes and goes along the shore, and a few white crests outside.
      float wash = sn(gWorld.xz * 0.35 + uTime * 0.12), beat = 0.5 + 0.5 * sin(uTime * 0.8 + wash * 6.0 + deep0 * 1.4), lace = sn(gWorld.xz * 2.1 + t * 2.0) * 0.6 + sn(gWorld.xz * 6.3 - uTime * 0.2) * 0.4, shore = deep0 / max(length(vec2(bed(gWorld.xz + vec2(2.0, 0.0)), bed(gWorld.xz + vec2(0.0, 2.0))) + deep0) * 0.5, 0.2), edge = smoothstep(4.2 + beat * 3.4, 0.4, min(shore, deep0 * 2.5 + 1.5)), foam = smoothstep(0.75 - edge * 0.55, 0.95 - edge * 0.5, lace) * smoothstep(0.02, 0.25, edge);
      vec2 cw = mat2(0.86, 0.5, -0.5, 0.86) * gWorld.xz; float crest = smoothstep(0.74, 0.86, sn(cw * vec2(0.05, 0.19) + uTime * vec2(0.05, 0.16)) * 0.6 + sn(cw * vec2(0.3, 0.9) + uTime * 0.3) * 0.4) * smoothstep(16.0, 24.0, deep0) * smoothstep(700.0, 150.0, d) * 0.55; foam = clamp(foam + crest * lace, 0.0, 1.0);
      diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.82, 0.86, 0.86), foam); gRough = mix(gRough, 0.7, foam); gMirror = 1.0 - foam;` });
  const mesh = new Mesh(new PlaneGeometry(16000, 16000).rotateX(-Math.PI / 2).translate(plan.x0 + plan.w / 2, 0, plan.z0 + plan.h / 2), m); mesh.receiveShadow = true; mesh.userData.sea = true; mesh.frustumCulled = false; m.addEventListener("dispose", () => bed.dispose()); return mesh;
}

