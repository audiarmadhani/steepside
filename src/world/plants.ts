import { BufferAttribute, BufferGeometry, Color, DoubleSide, type Material, MeshBasicMaterial, MeshStandardMaterial, SRGBColorSpace, type Texture, TextureLoader } from "three";
import { lit } from "../render/lit";
import { mix, rng } from "../sim/math";

/** Flat cards of twigs, with normals that point out of the crown so it is shaded as one round thing. */
class Leaves {
  P: number[] = []; N: number[] = []; U: number[] = []; I: number[] = []; S: number[] = [];
  card(o: number[], along: number[], across: number[], uv: [number, number, number, number], centre: number[], shade: number, bend = 0) {
    const i = this.P.length / 3, [u0, v0, u1, v1] = uv; for (const [a, b, u, v] of [[0, -0.5, u0, v0], [0, 0.5, u1, v0], [1, 0.5, u1, v1], [1, -0.5, u0, v1]]) { const p = [0, 1, 2].map((k) => o[k] + along[k] * a + across[k] * b); p[1] -= bend * a * a; this.P.push(...p); const n = p.map((x, k) => x - centre[k]), l = Math.hypot(...n) || 1; this.N.push(n[0] / l, n[1] / l * 0.8 + 0.25, n[2] / l); this.U.push(u, v); this.S.push(shade * mix(0.7, 1.1, a)); } this.I.push(i, i + 1, i + 2, i, i + 2, i + 3);
  }
  geometry() { const g = new BufferGeometry(), a = (n: string, d: number[], k: number) => g.setAttribute(n, new BufferAttribute(new Float32Array(d), k)); a("position", this.P, 3); a("normal", this.N, 3); a("uv", this.U, 2); a("aShade", this.S, 1); g.setIndex(this.I); return g; }
}
function trunk(points: [number, number, number, number][], sides = 7) {
  const P: number[] = [], N: number[] = [], U: number[] = [], I: number[] = [], S: number[] = []; points.forEach(([x, y, z, r], i) => { for (let k = 0; k <= sides; k++) { const t = (k / sides) * 6.283; P.push(x + Math.cos(t) * r, y, z + Math.sin(t) * r); N.push(Math.cos(t), 0, Math.sin(t)); U.push(k / sides * 2, y * 0.4); S.push(1); if (i && k < sides) { const a = (i - 1) * (sides + 1) + k, b = a + sides + 1; I.push(a, b, a + 1, a + 1, b, b + 1); } } });
  const g = new BufferGeometry(), a = (n: string, d: number[], k: number) => g.setAttribute(n, new BufferAttribute(new Float32Array(d), k)); a("position", P, 3); a("normal", N, 3); a("uv", U, 2); a("aShade", S, 1); g.setIndex(I); return g;
}
const PINE: [number, number, number, number] = [0.02, 1 - 0.43, 0.23, 1 - 0.035], FROND: [number, number, number, number] = [0.98, 1 - 0.46, 0.16, 1 - 0.02];

export interface Plant { wood: BufferGeometry; leaf: BufferGeometry; kind: "pine" | "broad" }
/** A pine about ten metres high. The far one has fewer, bigger cards. */
export function pine(seed: number, near: boolean): Plant {
  const r = rng(seed), L = new Leaves(), H = 10, bare = 0.16 + r() * 0.12, rows = near ? 17 : 11;
  for (let i = 0; i < rows; i++) { const t = i / (rows - 1), y = mix(H * bare, H * 0.97, t ** 0.92), reach = mix(2.3, 0.35, t ** 1.15) * (0.8 + r() * 0.4), n = near ? Math.round(mix(9, 4, t)) : Math.round(mix(7, 4, t)); for (let k = 0; k < n; k++) { const a = (k / n) * 6.283 + i * 2.4 + r() * 0.6, dx = Math.cos(a), dz = Math.sin(a), lift = mix(-0.22, 0.6, t), l = reach * (0.8 + r() * 0.35), w = l * (near ? 0.62 : 0.95), at = [dx * 0.05, y, dz * 0.05], al = [dx * l, lift * l, dz * l], shade = mix(0.55, 1, r()); L.card(at, al, near ? [-dz * w, 0, dx * w] : [-dz * w * 0.86, w * (k % 2 ? 0.62 : -0.62), dx * w * 0.86], PINE, [0, y - 1.2, 0], shade, l * 0.16); if (near) L.card(at, al, [-dz * w * 0.5, w * 0.62, dx * w * 0.5], PINE, [0, y - 1.2, 0], shade, l * 0.16); } }
  L.card([0, H * 0.93, 0], [0, 1.1, 0], [0.55, 0, 0], PINE, [0, H * 0.8, 0], 1); L.card([0, H * 0.93, 0], [0, 1.1, 0], [0, 0, 0.55], PINE, [0, H * 0.8, 0], 1);
  return { wood: trunk([[0, -1, 0, 0.21], [0.03, H * 0.4, 0, near ? 0.14 : 0.1], [0, H * 0.97, 0, near ? 0.03 : 0.005]], near ? 7 : 4), leaf: L.geometry(), kind: "pine" };
}
/** A street tree with a round, feathery crown. */
export function broad(seed: number): Plant {
  const r = rng(seed), L = new Leaves(), c = [0, 4.7, 0]; for (let i = 0; i < 330; i++) { const u = r() * 2 - 1, a = r() * 6.283, q = Math.sqrt(1 - u * u), k = 0.3 + 0.7 * Math.cbrt(r()), lump = 1 + 0.22 * Math.sin(a * 3 + u * 4 + seed), p = [Math.cos(a) * q * 1.75 * k * lump, c[1] + u * 1.5 * k, Math.sin(a) * q * 1.75 * k * lump], l = 0.75 + r() * 0.4, b = r() * 6.283, dx = Math.cos(b), dz = Math.sin(b), dy = (r() - 0.35) * 1.1, t = r() * 3.14; L.card([p[0] - dx * l * 0.5, p[1] - dy * l * 0.5, p[2] - dz * l * 0.5], [dx * l, dy * l, dz * l], [-dz * 0.55 * Math.cos(t), 0.55 * Math.sin(t), dx * 0.55 * Math.cos(t)], FROND, c, mix(0.35, 1.05, k), 0.1); }
  return { wood: trunk([[0, -0.4, 0, 0.13], [0.05, 1.6, 0.02, 0.1], [0.1, 3.2, -0.03, 0.085], [0, 5, 0, 0.03]]), leaf: L.geometry(), kind: "broad" };
}
/** A tuft of long grass. */
export function tuft(seed: number): BufferGeometry {
  const r = rng(seed), P: number[] = [], N: number[] = [], U: number[] = [], S: number[] = [], I: number[] = []; for (let i = 0; i < 22; i++) { const a = r() * 6.283, d = r() * 0.28, h = 0.25 + r() * 0.45, w = 0.012 + r() * 0.012, x = Math.cos(a) * d, z = Math.sin(a) * d, b = r() * 6.283, lx = Math.cos(b) * h * 0.5, lz = Math.sin(b) * h * 0.5, n = P.length / 3, tone = 0.6 + r() * 0.5; for (const [t, s] of [[0, 1], [0, -1], [0.55, 0.8], [0.55, -0.8], [1, 0]]) { P.push(x + lx * t * t - Math.sin(b) * w * s, h * t * (1 - 0.15 * t), z + lz * t * t + Math.cos(b) * w * s); N.push(lx * 0.4, 1, lz * 0.4); U.push(0.5, 0.5); S.push(tone * (0.35 + 0.75 * t)); } I.push(n, n + 1, n + 2, n + 1, n + 3, n + 2, n + 2, n + 3, n + 4); }
  const g = new BufferGeometry(), a = (n: string, d: number[], k: number) => g.setAttribute(n, new BufferAttribute(new Float32Array(d), k)); a("position", P, 3); a("normal", N, 3); a("uv", U, 2); a("aShade", S, 1); g.setIndex(I); return g;
}

const texture = async (n: string): Promise<Texture> => { const t = await new TextureLoader().loadAsync(`${import.meta.env.BASE_URL}tex/${n}.webp`); t.colorSpace = SRGBColorSpace; t.anisotropy = 4; return t; };
export interface Greens { pine: Material; broad: Material; bark: Material; pineBark: Material; grass: Material; depth: Map<Material, Material> }
/** Smaller copies of a cut-out picture that keep as much leaf as the full one, so far trees don't go bald. */
function keepLeaf(t: Texture, cut = 0.38) {
  let src = t.image as HTMLImageElement | HTMLCanvasElement, w = src.width, h = src.height; const cover = (d: Uint8ClampedArray, k: number) => { let n = 0; for (let i = 3; i < d.length; i += 4) if (d[i] * k > cut * 255) n++; return n / (d.length / 4); }, levels: HTMLCanvasElement[] = []; let want = 0;
  for (let first = true; ; first = false) { const c = document.createElement("canvas"); c.width = w; c.height = h; const g = c.getContext("2d", { willReadFrequently: true })!; g.imageSmoothingQuality = "high"; g.drawImage(src, 0, 0, w, h); src = c; const out = document.createElement("canvas"); out.width = w; out.height = h; const q = out.getContext("2d")!, d = g.getImageData(0, 0, w, h); if (first) want = cover(d.data, 1); else { let a = 1, b = 6; for (let i = 0; i < 8; i++) { const m = (a + b) / 2; if (cover(d.data, m) < want) a = m; else b = m; } for (let i = 3; i < d.data.length; i += 4) d.data[i] *= b; } q.putImageData(d, 0, 0); levels.push(out); if (w === 1 && h === 1) break; w = Math.max(1, w >> 1); h = Math.max(1, h >> 1); }
  t.image = levels[0]; (t as unknown as { mipmaps: unknown[] }).mipmaps = levels; t.generateMipmaps = false; t.needsUpdate = true; return t;
}
/** Leaves let the low sun through and move a little in the wind. */
export async function greens(): Promise<Greens> {
  const [p, b, k, pk] = await Promise.all([texture("pine"), texture("leafSprig"), texture("bark_brown_02_c"), texture("pine_bark_c")]);
  keepLeaf(p); keepLeaf(b);
  const leaf = (map: Texture | null, tint: number, key: string, sway: number) => lit(new MeshStandardMaterial({ map, color: tint, alphaTest: map ? 0.38 : 0, side: DoubleSide, roughness: 0.9 }), { key, oneSided: true, vertexHead: "attribute float aShade; varying float vShade;", vertexBody: `vShade = aShade; { vec3 o = vec3(0.0);\n#ifdef USE_INSTANCING\n o = instanceMatrix[3].xyz;\n#endif\n float w = sin(uTime * 1.6 + o.x * 0.2 + o.z * 0.13 + position.y * 0.4) + 0.5 * sin(uTime * 3.7 + position.x * 3.0 + o.x); transformed.xz += w * ${sway.toFixed(4)} * max(position.y, 0.0) * vec2(0.7, 0.5); }`, head: "varying float vShade;", surface: `diffuseColor.rgb *= vShade; gRough = 0.88; { vec3 v = normalize(gWorld - cameraPosition); float t = pow(max(dot(v, vec3(0.2178, 0.2504, -0.9433)), 0.0), 3.0); gGlow += diffuseColor.rgb * vec3(1.5, 1.05, 0.35) * t * stillSun(gWorld + vec3(0.2178, 0.2504, -0.9433) * ${map ? 2.6 : 0.1}, vec3(0.0, 1.0, 0.0)) * 1.3; gGlow += diffuseColor.rgb * vec3(0.42, 0.42, 0.36) * ${map ? 0.34 : 0.06}; }` });
  const wood = (map: Texture, key: string) => lit(new MeshStandardMaterial({ map, roughness: 0.85 }), { key });
  const g: Greens = { pine: leaf(p, 0x7c9068, "pine", 0.006), broad: leaf(b, 0x98a467, "broad", 0.012), grass: leaf(null, 0x7d8a4c, "tuft", 0.1), bark: wood(k, "bark"), pineBark: wood(pk, "bark"), depth: new Map() };
  for (const [m, map] of [[g.pine, p], [g.broad, b]] as const) g.depth.set(m, new MeshBasicMaterial({ map, alphaTest: 0.38, side: DoubleSide, colorWrite: false })); return g;
}
void Color;
