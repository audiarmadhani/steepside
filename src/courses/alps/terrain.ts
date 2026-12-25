import { BufferAttribute, BufferGeometry, ClampToEdgeWrapping, DataTexture, DataUtils, HalfFloatType, LinearFilter, LinearMipmapLinearFilter, Mesh, MeshStandardMaterial, RepeatWrapping, RGBAFormat, RGFormat, SRGBColorSpace, type Texture, TextureLoader, UnsignedByteType, Vector4 } from "three";
import { lit } from "../../render/lit";
import type { Course } from "../../sim/course";
import { clamp, mix } from "../../sim/math";
import { SNOW_GLSL } from "../../world/frost";
import { Land } from "../../world/land";
import { CAVE, MARKS as M, SHEDS } from "./course";
import { CELL, FAR, FX, FZ, N, NEAR, NH, NW, NX, NZ, unpack } from "./grid";
import { Sides } from "./sides";

/** What tools/alps-land.ts has made, and the scan of rock for the mountains. */
export interface Relief { far: Float32Array; near: Float32Array; /** Sun, open sky, woods and glacier ice of every far square, one after the other. */ light: Uint8Array; stone: Texture; stoneN: Texture }
export async function loadRelief(): Promise<Relief> {
  const base = import.meta.env.BASE_URL, scan = async (f: string, colour: boolean) => { const t = await new TextureLoader().loadAsync(`${base}tex/${f}.webp`); if (colour) t.colorSpace = SRGBColorSpace; t.wrapS = t.wrapT = RepeatWrapping; t.anisotropy = 4; return t; };
  const [b, stone, stoneN] = await Promise.all([fetch(`${base}courses/alps-land.bin`).then(async (r) => new Uint8Array(await new Response(r.body!.pipeThrough(new DecompressionStream("gzip"))).arrayBuffer())), scan("alpRock_c", true), scan("alpRock_n", false)]), n = N * N;
  return { far: unpack(b, 0, N, N, CELL), near: unpack(b, n * 2, NW, NH, CELL * 4), light: b.subarray(n * 2 + NW * NH * 2), stone, stoneN };
}

const look = (h: Float32Array, w: number, l: number, x: number, z: number) => { const u = clamp(x, 0, w - 1.001), v = clamp(z, 0, l - 1.001), i = Math.floor(u), k = Math.floor(v), q = k * w + i, f = u - i, g = v - k; return mix(mix(h[q], h[q + 1], f), mix(h[q + w], h[q + w + 1], f), g); };
/** The mountains, as they were carved beforehand. */
export class Alps extends Land {
  /** The near ground with all roads and channels dug out, and how far every square is from them. */
  readonly dug: Float32Array; readonly away: Float32Array; readonly sides: Sides;
  constructor(course: Course, readonly relief: Relief) {
    super(course, { loose: (r, s) => (!r && s > M.bridge - 4 && s < M.larch + 4) || (r === SHEDS && s > 40) || (!r && s > M.lake + 4) }); this.sides = new Sides(course);
    this.dug = relief.near.slice(); this.away = new Float32Array(NW * NH).fill(1e4);
    const crack = course.gaps.find((g) => g.route === CAVE); course.routes.forEach((r, ri) => { for (let s = 0; s <= r.length; s++) { const p = r.samples[s], w = p.half + p.walkL + 3; for (let l = -w; l <= w; l += 1) { const u = (p.x + p.rx * l - NX) / NEAR, v = (p.z + p.rz * l - NZ) / NEAR; for (const [a, b] of [[0, 0], [1, 0], [0, 1], [1, 1]]) { const q = (Math.floor(v) + b) * NW + Math.floor(u) + a; this.away[q] = 0; if ((!ri && s > M.bridge - 1 && s < M.larch + 1) || (ri === SHEDS && s > 40)) continue; this.dug[q] = Math.min(this.dug[q], p.y + p.tilt * l - (crack && ri === crack.route && s > crack.from - 3.5 && s < crack.to + 3.5 ? 7 : 0.5)); } } } });
    const A = this.away; for (const d of [1, -1]) for (let k = d > 0 ? 1 : NH - 2; k > 0 && k < NH - 1; k += d) for (let i = d > 0 ? 1 : NW - 2; i > 0 && i < NW - 1; i += d) { const q = k * NW + i; A[q] = Math.min(A[q], A[q - d] + 3, A[q - d * NW] + 3, A[q - d * (NW + 1)] + 4.24, A[q - d * (NW - 1)] + 4.24); }
  }
  height(x: number, z: number) { const u = (x - NX) / NEAR, v = (z - NZ) / NEAR; return u >= 0 && v >= 0 && u < NW - 1 && v < NH - 1 ? look(this.relief.near, NW, NH, u, v) : look(this.relief.far, N, N, (x - FX) / FAR, (z - FZ) / FAR); }
  carved(x: number, z: number) { const u = (x - NX) / NEAR, v = (z - NZ) / NEAR; return u >= 0 && v >= 0 && u < NW - 1 && v < NH - 1 ? look(this.dug, NW, NH, u, v) : this.height(x, z); }
  /** Metres to the nearest route, roughly. */
  distance(x: number, z: number) { return look(this.away, NW, NH, (x - NX) / NEAR, (z - NZ) / NEAR); }
  /** 0 sun, 1 open sky, 2 woods, 3 glacier, from 0 to 1. */
  shade(x: number, z: number, what: 0 | 1 | 2 | 3) { return this.relief.light[clamp(Math.round((z - FZ) / FAR), 0, N - 1) * N + clamp(Math.round((x - FX) / FAR), 0, N - 1) + what * N * N] / 255; }
  steep(x: number, z: number) { return Math.hypot(this.height(x + 3, z) - this.height(x - 3, z), this.height(x, z + 3) - this.height(x, z - 3)) / 6; }
}

/** Triangles over a grid of heights, large where it is flat or far and small where it matters, without cracks: halves of squares are halved again for as long as their long side misses the ground by more than allowed there. `K` is the size of the largest square. */
function mesh(h: Float32Array, w: number, l: number, K: number, allowed: (q: number) => number, piece: number, use: (a: number, b: number, c: number) => boolean, each: (ids: number[], tris: number[]) => void) {
  const err = new Float32Array(w * l), E = (m: number, a: number, b: number) => Math.abs(h[m] - (h[a] + h[b]) / 2) / allowed(m);
  for (let s = 2; s <= K; s *= 2) { const f = s / 2, q = s / 4;
    for (let k = 0; k < l; k += f) for (let i = 0; i < w; i += f) { const a = (i / f) % 2, b = (k / f) % 2; if (a === b) continue; const m = k * w + i, o = a ? f : f * w; let e = E(m, m - o, m + o); if (s > 2) for (const x of [-q, q]) for (const z of [-q, q]) if (i + x >= 0 && i + x < w && k + z >= 0 && k + z < l) e = Math.max(e, err[m + z * w + x]); err[m] = e; }
    for (let k = f; k < l; k += s) for (let i = f; i < w; i += s) { const m = k * w + i, a = f * w + f, b = f * w - f; err[m] = Math.max(E(m, m - a, m + a), E(m, m - b, m + b), err[m - f], err[m + f], err[m - f * w], err[m + f * w]); } }
  const id = new Int32Array(w * l).fill(-1);
  for (let k0 = 0; k0 < l - 1; k0 += piece) for (let i0 = 0; i0 < w - 1; i0 += piece) { const ids: number[] = [], tris: number[] = [], V = (i: number, k: number) => { const q = k * w + i; if (id[q] < 0) { id[q] = ids.length; ids.push(q); } return id[q]; };
    const half = (ax: number, ay: number, bx: number, by: number, cx: number, cy: number) => { const mx = (ax + bx) / 2, my = (ay + by) / 2; if (Math.abs(ax - cx) + Math.abs(ay - cy) > 1 && err[my * w + mx] > 1) { half(cx, cy, ax, ay, mx, my); half(bx, by, cx, cy, mx, my); } else if (use(ay * w + ax, by * w + bx, cy * w + cx)) { if ((bx - ax) * (cy - ay) - (by - ay) * (cx - ax) > 0) tris.push(V(ax, ay), V(cx, cy), V(bx, by)); else tris.push(V(ax, ay), V(bx, by), V(cx, cy)); } };
    for (let k = k0; k < Math.min(l - 1, k0 + piece); k += K) for (let i = i0; i < Math.min(w - 1, i0 + piece); i += K) { half(i, k, i + K, k + K, i + K, k); half(i + K, k + K, i, k, i, k + K); }
    if (tris.length) each(ids, tris); for (const q of ids) id[q] = -1; }
}

/** Which way the ground faces at every square, x and z. */
function facing(h: Float32Array, w: number, l: number, cell: number) { const o = new Float32Array(w * l * 2); for (let k = 0; k < l; k++) for (let i = 0; i < w; i++) { const q = k * w + i, a = i ? 1 : 0, b = i < w - 1 ? 1 : 0, c = k ? w : 0, d = k < l - 1 ? w : 0, x = (h[q - a] - h[q + b]) / ((a + b) * cell), z = (h[q - c] - h[q + d]) / ((c / w + d / w) * cell), n = 1 / Math.hypot(x, 1, z); o[q * 2] = x * n; o[q * 2 + 1] = z * n; } return o; }
const smoothMap = (t: DataTexture) => { t.minFilter = LinearMipmapLinearFilter; t.magFilter = LinearFilter; t.wrapS = t.wrapT = ClampToEdgeWrapping; t.generateMipmaps = true; t.anisotropy = 4; t.needsUpdate = true; return t; };

/** Snow where it can lie, rock where it can't, woods painted on far slopes, and the glacier. */
function stuff(form: Float32Array, w: number, l: number, at: Vector4, shade: Texture, at2: Vector4, r: Relief): MeshStandardMaterial {
  const half = new Uint16Array(form.length); for (let i = 0; i < form.length; i++) half[i] = DataUtils.toHalfFloat(form[i]);
  const m = lit(new MeshStandardMaterial({ roughness: 0.9 }), {
    key: "alps", uniforms: { uForm: { value: smoothMap(new DataTexture(half, w, l, RGFormat, HalfFloatType)) }, uFormAt: { value: at }, uShade: { value: shade }, uShadeAt: { value: at2 }, uStone: { value: r.stone }, uStoneN: { value: r.stoneN } },
    vertexHead: "varying vec3 vNor;", vertexBody: "vNor = objectNormal;",
    head: /* glsl */ `varying vec3 vNor; uniform sampler2D uForm, uShade, uStone, uStoneN; uniform vec4 uFormAt, uShadeAt;
      float h2(vec2 p) { vec3 q = fract(vec3(p.xyx) * 0.1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
      float vn(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(h2(i), h2(i + vec2(1, 0)), f.x), mix(h2(i + vec2(0, 1)), h2(i + vec2(1, 1)), f.x), f.y); }
      float fb(vec2 p) { return vn(p) * 0.52 + vn(p * 2.13 + 7.1) * 0.29 + vn(p * 4.37 + 3.7) * 0.19; }
      ${SNOW_GLSL}
      /** The rock scan laid on from two sides, at one size. */
      void rock(vec3 p, vec2 k, float size, float w, inout vec3 c, inout vec3 t) { vec2 a = p.zy / size, b = p.xy / size; if (k.x > 0.02) { c += texture2D(uStone, a).rgb * k.x * w; vec2 n = texture2D(uStoneN, a).rg * 2.0 - 1.0; t += vec3(0.0, n.y, n.x) * k.x * w; } if (k.y > 0.02) { c += texture2D(uStone, b + 0.37).rgb * k.y * w; vec2 n = texture2D(uStoneN, b + 0.37).rg * 2.0 - 1.0; t += vec3(n.x, n.y, 0.0) * k.y * w; } }`,
    surface: /* glsl */ `{
      vec3 P = gWorld, Nv = normalize(vNor); float dist = length(vViewPosition); vec2 e = texture2D(uForm, (P.xz - uFormAt.xy) * uFormAt.zw).rg; vec3 M = vec3(e.x, sqrt(max(1.0 - dot(e, e), 0.01)), e.y); vec4 S = texture2D(uShade, (P.xz - uShadeAt.xy) * uShadeAt.zw);
      { vec3 q = (uSunMatrix * vec4(P, 1.0)).xyz; vec2 rim = min(q.xy, 1.0 - q.xy); gSun = mix(S.r, 1.0, uSunOn * smoothstep(0.0, 0.015, min(rim.x, rim.y))); }
      vec3 c, tilt; float rough; float broad = fb(P.xz * 0.004 + 2.0); gToSun = uSunDir; snowy(P, M, dist, 0.0, 0.0, 0.0, vec3(1.0), c, rough, tilt); c *= 0.95 + 0.1 * broad;
      float bare = 0.0; vec3 stone = vec3(0.0), st = vec3(0.0);
      if (M.y < 0.93) {
        // The further away, the larger the scan is laid on, so that cliffs keep their grain at every distance.
        vec2 k = pow(abs(M.xz) + 0.001, vec2(3.0)); k /= k.x + k.y; float z = max(log2(dist / 45.0) * 0.5, 0.0), i = floor(z), f = smoothstep(0.25, 0.75, fract(z)), size = 7.0 * exp2(i * 2.0); rock(P, k, size, 1.0 - f, stone, st); rock(P, k, size * 4.0, f, stone, st);
        float strata = fb(vec2((P.y + 330.0 * vn(P.xz * 0.0023 + vec2(5.0, 0.0)) + 0.1 * P.x - 0.06 * P.z) * 0.035 + broad * 3.0, dot(P.xz, vec2(0.004)))), g = dot(stone, vec3(0.33)); stone = mix(vec3(g), stone, 0.22) * mix(vec3(1.05, 1.1, 1.2), vec3(1.75, 1.72, 1.68), strata) * (0.66 + 0.5 * vn(P.xz * 0.02 + P.y * 0.03)) + 0.012;
        float hold = normalize(M + st * 0.85).y + 0.16 * (strata - 0.5) + 0.1 * (fb(P.xz * 0.03 + P.y * 0.02) - 0.5); bare = smoothstep(0.72, 0.6, hold) * smoothstep(0.93, 0.86, M.y); }
      c = mix(c, stone, bare); rough = mix(rough, 0.72, bare); tilt = mix(tilt, st * 1.25, bare);
      // Woods too far away to stand there as trees.
      float wood = S.b * smoothstep(520.0, 900.0, dist); if (wood > 0.01) { vec2 g = P.xz / 7.0 + vn(P.xz * 0.05); float px = smoothstep(2.0, 6.0, max(length(dFdx(g)), length(dFdy(g)))), crown = mix(length(fract(g) - 0.5 + 0.3 * (vec2(h2(floor(g)), h2(floor(g) + 5.0)) - 0.5)), 0.42, px), here = smoothstep(0.32, 0.55, wood + 0.35 * (mix(h2(floor(g) + 9.0), 0.5, px) - 0.5)); vec3 t = mix(vec3(0.028, 0.04, 0.036), vec3(0.09, 0.07, 0.045), vn(P.xz * 0.013) * 0.8); c = mix(c, mix(t, c * 0.8, smoothstep(0.18, 0.62, crown) * 0.55), here * (1.0 - 0.5 * bare)); tilt += vec3(h2(floor(g)) - 0.5, 0.2, h2(floor(g) + 3.0) - 0.5) * here * (1.0 - px); }
      // Old ice, blue where it is torn open.
      if (S.a > 0.02) { vec2 g = P.xz * vec2(0.016, 0.03) + 2.2 * fb(P.xz * 0.006); float rift = smoothstep(0.09, 0.02, abs(fb(g) - 0.5)) * smoothstep(0.995, 0.95, M.y + 0.03 * broad); c = mix(c, vec3(0.2, 0.36, 0.45), S.a * rift * 0.8); c = mix(c, vec3(0.5, 0.6, 0.67), S.a * 0.35 * broad); }
      c *= mix(0.6, 1.0, S.g); diffuseColor.rgb = c; gRough = rough; gTilt = M - Nv + tilt * mix(1.0, 0.75, smoothstep(300.0, 1500.0, dist)); }`,
  });
  m.userData.sky = true; return m;
}

/** Everything from the snow behind the road's edge to the last range. */
export function mountains(land: Alps): Mesh[] {
  const { relief: r, dug, away } = land, out: Mesh[] = [], n = N * N, l4 = new Uint8Array(n * 4); for (let q = 0; q < n; q++) for (let e = 0; e < 4; e++) l4[q * 4 + e] = r.light[q + e * n];
  const shade = smoothMap(new DataTexture(l4, N, N, RGBAFormat, UnsignedByteType)), at = (x: number, z: number, c: number, w: number, l: number) => new Vector4(x - c / 2, z - c / 2, 1 / (w * c), 1 / (l * c)), farAt = at(FX, FZ, FAR, N, N);
  const put = (h: Float32Array, form: Float32Array, w: number, x0: number, z0: number, c: number, m: MeshStandardMaterial, skirt: number) => (ids: number[], tris: number[]) => {
    const p: number[] = [], nr: number[] = []; for (const q of ids) { const i = q % w, k = (q - i) / w, a = form[q * 2], b = form[q * 2 + 1], rim = skirt && (!i || !k || i === w - 1 || k === NH - 1); p.push(x0 + i * c, h[q] - (rim ? skirt : 0), z0 + k * c); nr.push(a * 32767, Math.sqrt(Math.max(0, 1 - a * a - b * b)) * 32767, b * 32767, 0); }
    const g = new BufferGeometry(); g.setAttribute("position", new BufferAttribute(new Float32Array(p), 3)); g.setAttribute("normal", new BufferAttribute(new Int16Array(nr), 4, true)); g.setIndex(ids.length > 65535 ? new BufferAttribute(new Uint32Array(tris), 1) : new BufferAttribute(new Uint16Array(tris), 1)); g.computeBoundingSphere(); const o = new Mesh(g, m); o.receiveShadow = true; o.matrixAutoUpdate = false; out.push(o); };
  // A square is lost at the far grid's last row, where nobody looks.
  const F = N + 1, wide = new Float32Array(F * F); for (let k = 0; k < F; k++) for (let i = 0; i < F; i++) wide[k * F + i] = r.far[Math.min(k, N - 1) * N + Math.min(i, N - 1)];
  const c = land.course.main.samples[Math.round(land.course.main.length * 0.6)], formF = facing(wide, F, F, FAR), a0 = (NX - FX) / FAR, a1 = a0 + ((NW - 1) * NEAR) / FAR, b0 = (NZ - FZ) / FAR, b1 = b0 + ((NH - 1) * NEAR) / FAR, inside = (q: number) => { const i = q % F, k = (q - i) / F; return i >= a0 && i <= a1 && k >= b0 && k <= b1; }, rim = (q: number) => { const i = q % F, k = (q - i) / F; return inside(q) && (i === a0 || i === a1 || k === b0 || k === b1); };
  const farStuff = stuff(formF, F, F, at(FX, FZ, FAR, F, F), shade, farAt, r), wet = (h: Float32Array) => (q: number) => h[q] < 1.97 && h[q] > 1.9;
  const allow = new Float32Array(F * F); for (let q = 0; q < F * F; q++) { const i = q % F, k = (q - i) / F; allow[q] = rim(q) ? 1e-6 : inside(q) ? 1e6 : clamp((Math.hypot(FX + i * FAR - c.x, (FZ + k * FAR - c.z) * 0.8) - 700) * 0.002, 1.5, 14); }
  const lakeF = wet(wide); mesh(wide, F, F, 256, (q) => allow[q], 256, (x, y, z) => !(inside(x) && inside(y) && inside(z)) && !(lakeF(x) && lakeF(y) && lakeF(z)), put(wide, formF, F, FX, FZ, FAR, farStuff, 0));
  const formN = facing(dug, NW, NH, NEAR), nearStuff = stuff(formN, NW, NH, at(NX, NZ, NEAR, NW, NH), shade, farAt, r), lakeN = wet(dug);
  mesh(dug, NW, NH, 64, (q) => clamp(0.06 + away[q] * 0.009, 0.06, 2.2), 128, (x, y, z) => !(lakeN(x) && lakeN(y) && lakeN(z)), put(dug, formN, NW, NX, NZ, NEAR, nearStuff, 0.3)); return out;
}
