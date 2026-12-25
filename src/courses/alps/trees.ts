import { BufferAttribute, BufferGeometry, DoubleSide, InstancedMesh, type Material, Matrix4, MeshStandardMaterial, type Object3D, type Texture, Vector3 } from "three";
import { lit } from "../../render/lit";
import { clamp, fbm, mix, noise, rng, smooth } from "../../sim/math";
import type { Greens } from "../../world/plants";
import type { Alps } from "./terrain";
import { MARKS as M } from "./course";

type Kind = "spruce" | "larch";
/** Twigs on flat cards, drooping with their load. How much snow each corner carries is part of the shape. */
function crown(kind: Kind, seed: number, detail: 0 | 1 | 2): BufferGeometry {
  const r = rng(seed), P: number[] = [], N: number[] = [], U: number[] = [], S: number[] = [], I: number[] = [], larch = kind === "larch", H = 10, rows = (larch ? [30, 16, 6] : [24, 16, 6])[detail], bare = larch ? 0.13 : 0.06, wide = larch ? 1.75 : 1.85;
  const card = (o: number[], al: number[], ac: number[], y0: number, shade: number, bend: number, snow: number) => { const i = P.length / 3; for (const [a, b, u, v] of [[0, -0.5, 0.02, 0.57], [0, 0.5, 0.23, 0.57], [0.55, 0.5, 0.23, 0.79], [0.55, -0.5, 0.02, 0.79], [1.05, 0.42, 0.21, 0.965], [1.05, -0.42, 0.04, 0.965]]) { const p = [0, 1, 2].map((k) => o[k] + al[k] * a + ac[k] * b); p[1] -= bend * a * a; P.push(...p); const l = Math.hypot(p[0], (p[1] - y0) * 0.9, p[2]) || 1; N.push(p[0] / l, ((p[1] - y0) * 0.9) / l * 0.6 + 0.45, p[2] / l); U.push(u, v); S.push(shade * mix(0.42, 1.08, Math.min(1, a)), snow * mix(0.65, 1, a)); } if (detail === 2) I.push(i, i + 1, i + 4, i, i + 4, i + 5); else I.push(i, i + 1, i + 2, i, i + 2, i + 3, i + 3, i + 2, i + 4, i + 3, i + 4, i + 5); };
  for (let j = 0; j < rows; j++) { const t = clamp((j + 0.2 * (r() - 0.5)) / (rows - 1), 0, 1), y = H * mix(bare, 0.965, clamp(t, 0, 1) ** 0.94), reach = wide * (larch ? Math.min(1, 0.45 + t * 3.2) * (1 - t) ** 0.7 + 0.1 : (1 - t) ** 0.82 + 0.11) * (0.82 + r() * 0.36) * [1, 1.08, 1.25][detail], n = Math.max(3, Math.round(mix([8, 6, 5][detail], [4, 4, 3][detail], t)));
    for (let k = 0; k < n; k++) { if (larch && r() < 0.08) continue; const a = (k / n) * 6.283 + j * 2.4 + r() * 0.7, dx = Math.cos(a), dz = Math.sin(a), l = reach * (0.75 + r() * 0.42), lift = larch ? mix(0.12, 0.65, t) : mix(-0.2, 0.62, t ** 1.4), w = l * (larch ? [0.42, 0.75, 1.5] : [0.62, 1.05, 1.6])[detail] + 0.12, shade = mix(0.6, 1, r()), droop = l * (larch ? 0.13 : 0.26) * mix(1, 0.3, t), roll = (r() - 0.5) * 0.8;
      card([dx * 0.04, y, dz * 0.04], [dx * l, lift * l, dz * l], [-dz * w * Math.cos(roll), w * Math.sin(roll), dx * w * Math.cos(roll)], y - 1.4, shade, droop, 0.35 + 0.65 * r()); if (detail < 1) card([dx * 0.04, y - 0.05, dz * 0.04], [dx * l * 0.9, lift * l - 0.12 * l, dz * l * 0.9], [-dz * w * 0.4, w * 0.62, dx * w * 0.4], y - 1.4, shade * 0.75, droop, 0.1); } }
  for (const [x, z] of [[0.5, 0], [0, 0.5]]) card([0, H * 0.925, 0], [0, 1.05, 0], [x, 0, z], H * 0.8, 0.9, 0, 0.6);
  // The trunk is part of the same shape, marked by a shade below zero.
  if (detail < 2) { const sides = [7, 4][detail], pts = larch ? [[-1.2, 0.27], [0.25, 0.22], [4, 0.16], [9.7, 0.02]] : [[-1.2, 0.25], [0.2, 0.2], [4, 0.14], [9.6, 0.02]], b0 = P.length / 3; pts.forEach(([y, q], i) => { for (let k = 0; k <= sides; k++) { const t = (k / sides) * 6.283; P.push(Math.cos(t) * q, y, Math.sin(t) * q); N.push(Math.cos(t), 0.1, Math.sin(t)); U.push(0.125, 0.76); S.push(-1, 0); if (i && k < sides) { const a = b0 + (i - 1) * (sides + 1) + k, b = a + sides + 1; I.push(a, b, a + 1, a + 1, b, b + 1); } } }); }
  // Far off a dark core holds the few twigs together, so that no light shows between them down to the ground.
  else { const b0 = P.length / 3; for (let k = 0; k <= 4; k++) { const t = (k / 4) * 6.283, c = Math.cos(t), s = Math.sin(t); for (const [y, q, l] of [[-1.2, 0.5, 0.42], [1.2, wide * (larch ? 0.5 : 0.62), 0.5], [9.4, 0.05, 0.8]]) { P.push(c * q, y, s * q); N.push(c, 0.35, s); U.push(0.125, 0.76); S.push(l, 0.3); } if (k < 4) { const i = b0 + k * 3; I.push(i, i + 1, i + 3, i + 3, i + 1, i + 4, i + 1, i + 2, i + 4); } } }
  const g = new BufferGeometry(), a = (n: string, d: number[], k: number) => g.setAttribute(n, new BufferAttribute(new Float32Array(d), k)); a("position", P, 3); a("normal", N, 3); a("uv", U, 2); a("aLoad", S, 2); g.setIndex(I); return g;
}
/** Needles with snow on the upper side of every branch, and the low sun coming through them. */
const needles = (map: Texture, kind: Kind) => lit(new MeshStandardMaterial({ map, color: 0xffffff, alphaTest: 0.36, side: DoubleSide, roughness: 0.9 }), {
  key: `alp-${kind}`, oneSided: true, vertexHead: "attribute vec2 aLoad; varying vec3 vLoad;", vertexBody: "vLoad = vec3(aLoad, instanceMatrix[3].x + instanceMatrix[3].z); { float w = sin(uTime * 1.3 + instanceMatrix[3].x * 0.2 + position.y * 0.4) + 0.5 * sin(uTime * 3.1 + position.x * 3.0 + instanceMatrix[3].z); transformed.xz += w * 0.0035 * max(position.y, 0.0) * vec2(0.7, 0.5); }",
  head: "varying vec3 vLoad; float t2(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); vec4 h = fract(sin(vec4(dot(i, vec2(127.1, 311.7)), dot(i + vec2(1, 0), vec2(127.1, 311.7)), dot(i + vec2(0, 1), vec2(127.1, 311.7)), dot(i + vec2(1, 1), vec2(127.1, 311.7)))) * 43758.5); return mix(mix(h.x, h.y, f.x), mix(h.z, h.w, f.x), f.y); }",
  surface: `if (vLoad.x < 0.0) { vec2 q = vec2(atan(gWorld.x - floor(gWorld.x), 0.5) * 9.0, gWorld.y * 1.4); float n = t2(q * vec2(3.0, 1.0)), up = t2(gWorld.xz * 14.0 + gWorld.y * 5.0); diffuseColor = vec4(mix(vec3(0.07, 0.052, 0.04), vec3(0.19, 0.15, 0.12), n) * (0.75 + 0.5 * up), 1.0); gRough = 0.95; } else { vec3 g = cross(dFdx(gWorld), dFdy(gWorld)); g = normalize(g); if (dot(g, cameraPosition - gWorld) < 0.0) g = -g; float tex = dot(diffuseColor.rgb, vec3(0.33)), own = fract(vLoad.z * 0.137), far_ = smoothstep(40.0, 260.0, length(vViewPosition));
    vec3 c = ${kind === "larch" ? "mix(vec3(0.33, 0.2, 0.085), vec3(0.25, 0.17, 0.09), own) * (0.45 + 3.2 * tex)" : "mix(vec3(0.075, 0.105, 0.075), vec3(0.06, 0.095, 0.085), own) * (0.4 + 3.0 * tex)"} * vLoad.x;
    float lump = t2(gWorld.xz * 2.3 + gWorld.y * 1.7) * 0.6 + t2(gWorld.xz * 6.1 - gWorld.y * 4.3) * 0.4, load = vLoad.y * ${kind === "larch" ? "0.62" : "1.0"}, on = smoothstep(0.5, 0.68, mix(lump, 0.5, far_ * 0.6) * 0.55 + load * 0.46 + ${kind === "larch" ? "-0.02" : "0.05"}) * smoothstep(-0.05, 0.35, g.y + 0.2 * far_);
    c = mix(c, vec3(0.7, 0.735, 0.8) * (0.72 + 0.32 * vLoad.x), on); diffuseColor.rgb = c; gRough = 0.9; vec3 v = normalize(gWorld - cameraPosition); float t = pow(max(dot(v, uSunDir), 0.0), 4.0); gGlow += c * vec3(1.35, 0.95, 0.5) * t * stillSun(gWorld + uSunDir * 2.2, vec3(0.0, 1.0, 0.0)) * (1.0 - 0.6 * on) * 1.1; }`,
});

/** Kept from one visit to the next, like the shared plants. */
let stuff: Record<Kind, Material> | undefined;
/** Collects trees and gives them back as copies, nearer ones with more twigs. */
export class Forest {
  private sets = new Map<string, Matrix4[]>(); private r = rng(41);
  put(kind: Kind, detail: 0 | 1 | 2, x: number, y: number, z: number, size: number) { const c = [130, 220, 700][detail], v = detail ? 0 : Math.floor(this.r() * 2), k = `${kind}|${detail}|${v}|${Math.floor(x / c)}|${Math.floor(z / c)}`, a = this.r() * 6.28, e = (this.r() - 0.5) * 0.05; (this.sets.get(k) ?? this.sets.set(k, []).get(k)!).push(new Matrix4().makeRotationY(a).multiply(new Matrix4().makeRotationX(e)).scale(new Vector3(size * (0.85 + this.r() * 0.3), size, size * (0.85 + this.r() * 0.3))).setPosition(x, y, z)); }
  build(green: Greens): Object3D[] {
    const map = (green.pine as MeshStandardMaterial).map!, mats = (stuff ??= { spruce: needles(map, "spruce"), larch: needles(map, "larch") }), shadow = green.depth.get(green.pine)!; green.depth.set(mats.spruce, shadow); green.depth.set(mats.larch, shadow); mats.spruce.userData.keep = mats.larch.userData.keep = true; const shapes = new Map<string, BufferGeometry>(), shape = (kind: Kind, d: 0 | 1 | 2, v: number) => { const id = `${kind}${d}${v}`; let s = shapes.get(id); if (!s) shapes.set(id, (s = crown(kind, 11 + v * 7 + d, d))); return s; }, out: Object3D[] = [];
    // The same trees again with fewer twigs, for when the rider is far from them.
    for (const [k, m] of this.sets) { const [kind, d, v] = k.split("|") as [Kind, string, string], detail = +d as 0 | 1 | 2, make = (e: 0 | 1 | 2, from: number, to: number) => { const o = new InstancedMesh(shape(kind, e, e === detail ? +v : 0), mats[kind], m.length); m.forEach((t, i) => o.setMatrixAt(i, t)); o.receiveShadow = true; o.computeBoundingSphere(); if (from || to < 1e6) { const c = o.boundingSphere!.center; o.userData.span = [c.x, c.z, from, to]; o.visible = !from; } out.push(o); };
      if (detail === 0) { make(0, 0, 190); make(1, 190, 520); make(2, 520, 1e6); } else if (detail === 1) { make(1, 0, 420); make(2, 420, 1e6); } else make(2, 0, 1e6); } return out;
  }
}

/** Woods over the lower slopes: thick along the last run, single trees higher up, none on the pass. */
export function plant(land: Alps, forest: Forest) {
  const r = rng(5), { main } = land.course, top = 190, E = main.samples[main.length];
  // Close to the road, one by one.
  for (let k = 0; k < 26000; k++) { const s = 480 + r() * (main.length - 440), side = r() < 0.5 ? -1 : 1, far = r() ** 1.5, lat = side * (8.5 + far * 120), p = main.near(s), x = p.x + p.rx * lat, z = p.z + p.rz * lat, y = land.height(x, z); if (y < 3.2 || !land.plan.free(x, z)) continue; const d = land.distance(x, z); if (d < 1.6) continue;
    const vill = smooth(M.out - 10, M.out + 20, s) * smooth(M.bridge + 10, M.bridge - 20, s); if (vill > 0.3 && Math.abs(lat) < 46) continue; const h = smooth(top + 22, 60, y), clump = fbm(x * 0.022, z * 0.022, 3), dense = (s > M.larch - 30 ? 0.66 : s > M.turnoff ? 0.62 : 0.3) * h * smooth(0.34, 0.54, clump + 0.1 * h); if (r() > dense * 0.62 || land.steep(x, z) > 0.95) continue; if (!room(land, x, z, 1.5 + 1.1 * r())) continue;
    const larch = r() < (s > M.larch - 30 ? 0.62 : 0.3) * (0.4 + noise(x * 0.012, z * 0.012)), size = (0.55 + 0.85 * r() ** 0.8) * mix(0.62, 1.1, h); forest.put(larch ? "larch" : "spruce", d < 17 ? 0 : d < 96 ? 1 : 2, x, y - 0.15, z, size); }
  // A small wood on the knoll outside the last hairpin, which looks heaped up without it.
  { const q = rng(8); for (let k = 0; k < 90; k++) { const a = q() * 6.28, d = 21 * q() ** 0.7, x = 19 + Math.cos(a) * d, z = -955 + Math.sin(a) * d; if (land.plan.free(x, z) && land.distance(x, z) > 7 && land.steep(x, z) < 1.4 && room(land, x, z, 2.4)) forest.put(q() < 0.3 ? "larch" : "spruce", land.distance(x, z) < 19 ? 0 : 1, x, land.height(x, z) - 0.3, z, 0.6 + 0.6 * q()); } }
  // Whole slopes of them further off.
  for (let k = 0; k < 60000; k++) { const x = E.x - 780 + r() * 1650, z = -3500 + r() * 3300, i = land.shade(x, z, 2); if (i < 0.3 || r() > i * 0.6) continue; const d = land.distance(x, z); if (d < 118 && x > -540 && x < 560 && z > -2900) continue; const y = land.height(x, z); if (y < 3.4) continue; const s = land.steep(x, z); if (s > 0.95) continue; forest.put(noise(x * 0.01, z * 0.01) > 0.5 ? "larch" : "spruce", 2, x, y - 0.3, z, 0.75 + 0.75 * r()); }
}
/** Keeps a place for one tree. */
const taken = new WeakMap<Alps, Set<number>>();
export function room(land: Alps, x: number, z: number, wide: number) { let t = taken.get(land); if (!t) taken.set(land, (t = new Set())); const a = Math.floor(x), b = Math.floor(z), R = Math.ceil(wide); for (let i = -R; i <= R; i++) for (let k = -R; k <= R; k++) if (i * i + k * k <= wide * wide && t.has((a + i) * 65536 + b + k)) return false; t.add(a * 65536 + b); return true; }
