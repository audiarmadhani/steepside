import { BufferAttribute, BufferGeometry, DoubleSide, Group, InstancedMesh, type Material, Matrix4, MeshStandardMaterial, Object3D, type Camera, Quaternion, Euler, Vector3 } from "three";
import { lit } from "../../render/lit";
import { mix, rng } from "../../sim/math";
import type { V } from "../../world/mesher";
import type { Course } from "../../sim/course";
import { greens } from "../../world/plants";

/** Shown only near the camera, but always when the still shadows are drawn. */
export class Near extends Object3D {
  readonly isLOD = true; autoUpdate = true; private at = new Vector3();
  constructor(at: V, readonly reach: number) { super(); this.at.set(...at); }
  update(c: Camera & { isPerspectiveCamera?: boolean }) { const on = !c.isPerspectiveCamera || this.at.distanceToSquared(new Vector3().setFromMatrixPosition(c.matrixWorld)) < this.reach ** 2; for (const o of this.children) o.visible = on; }
}

type RGB = [number, number, number];
/** Cards of twigs and flowers with a colour of their own, shaded as one round thing. */
class Cards {
  P: number[] = []; N: number[] = []; U: number[] = []; I: number[] = []; T: number[] = [];
  constructor(readonly r: () => number) {}
  card(o: V, along: V, across: V, centre: V, tone: RGB, flower = false, flat = 0.25) {
    const i = this.P.length / 3, uv = flower ? [0.3, 0.55, 0.62, 0.85] : [0.98, 0.54, 0.16, 0.98]; for (const [a, b, u, v] of [[0, -0.5, uv[0], uv[1]], [0, 0.5, uv[2], uv[1]], [1, 0.5, uv[2], uv[3]], [1, -0.5, uv[0], uv[3]]]) { const p = [0, 1, 2].map((k) => o[k] + along[k] * a + across[k] * b), n = p.map((x, k) => x - centre[k]), l = Math.hypot(...n) || 1; this.P.push(...p); this.N.push(n[0] / l, (n[1] / l) * 0.8 + flat, n[2] / l); this.U.push(u, v); const k = mix(0.75, 1.1, a); this.T.push(tone[0] * k, tone[1] * k, tone[2] * k); } this.I.push(i, i + 1, i + 2, i, i + 2, i + 3);
  }
  /** One twig pointing any way, `size` long. */
  twig(p: V, size: number, centre: V, tone: RGB, flower = false, down = 0) { const { r } = this, b = r() * 6.283, y = (r() - 0.4) * 1.1 - down, l = size * (0.8 + r() * 0.5), d: V = [Math.cos(b) * l, y * l, Math.sin(b) * l], t = r() * 3.14, w = l * 0.72; this.card([p[0] - d[0] / 2, p[1] - d[1] / 2, p[2] - d[2] / 2], d, [-Math.sin(b) * w * Math.cos(t), w * Math.sin(t), Math.cos(b) * w * Math.cos(t)], centre, tone, flower); }
  geometry() { const g = new BufferGeometry(), a = (n: string, d: number[], k: number) => g.setAttribute(n, new BufferAttribute(new Float32Array(d), k)); a("position", this.P, 3); a("normal", this.N, 3); a("uv", this.U, 2); a("aTone", this.T, 3); g.setIndex(this.I); return g; }
}
/** Trunks and branches: rings along bent lines. */
function limbs(lines: [number, number, number, number][][], sides = 7): BufferGeometry {
  const P: number[] = [], N: number[] = [], U: number[] = [], I: number[] = []; for (const L of lines) { const base = P.length / 3; L.forEach(([x, y, z, r], i) => { for (let k = 0; k <= sides; k++) { const t = (k / sides) * 6.283, knot = 1 + 0.22 * Math.sin(t * 3 + y * 2.3) + 0.1 * Math.sin(t * 5 - y * 4); P.push(x + Math.cos(t) * r * knot, y, z + Math.sin(t) * r * knot); N.push(Math.cos(t), 0.1, Math.sin(t)); U.push((k / sides) * 2, y * 0.6); if (i && k < sides) { const a = base + (i - 1) * (sides + 1) + k, b = a + sides + 1; I.push(a, b, a + 1, a + 1, b, b + 1); } } }); }
  const g = new BufferGeometry(), a = (n: string, d: number[], k: number) => g.setAttribute(n, new BufferAttribute(new Float32Array(d), k)); a("position", P, 3); a("normal", N, 3); a("uv", U, 2); g.setIndex(I); return g;
}
const tone = (r: () => number, a: RGB, b: RGB): RGB => { const t = r(), k = 0.75 + r() * 0.5; return [mix(a[0], b[0], t) * k, mix(a[1], b[1], t) * k, mix(a[2], b[2], t) * k]; };
const OLIVE: [RGB, RGB] = [[0.62, 0.68, 0.48], [0.4, 0.47, 0.3]], VINE: [RGB, RGB] = [[0.42, 0.55, 0.2], [0.26, 0.38, 0.14]], BLOOM: [RGB, RGB] = [[1.05, 0.2, 0.42], [0.85, 0.12, 0.36]], CORAL: [RGB, RGB] = [[1.1, 0.42, 0.25], [0.95, 0.3, 0.2]], CYPRESS: [RGB, RGB] = [[0.2, 0.28, 0.14], [0.13, 0.19, 0.1]], DRY: [RGB, RGB] = [[0.62, 0.55, 0.32], [0.42, 0.42, 0.24]];
interface Shape { wood?: BufferGeometry; leaf: BufferGeometry }
function olive(seed: number): Shape {
  const r = rng(seed), c = new Cards(r), a0 = r() * 6, H = 1.5, wood: [number, number, number, number][][] = [[[0, -0.5, 0, 0.42], [0.06, 0.3, 0.05, 0.3], [0.16, 0.9, -0.05, 0.25], [0.1, H, 0.05, 0.27]]], blobs: V[] = [];
  for (let k = 0; k < 4; k++) { const a = a0 + (k / 4) * 6.283 + r() * 0.5, R = 1.05 + r() * 0.6, y = 2.7 + r() * 0.9, e: V = [Math.cos(a) * R, y, Math.sin(a) * R]; wood.push([[0.1, H - 0.2, 0.05, 0.17], [e[0] * 0.45, mix(H, y, 0.5), e[2] * 0.45, 0.11], [e[0] * 0.95, y, e[2] * 0.95, 0.05]]); blobs.push(e); } blobs.push([0, 3.7, 0]);
  for (const b of blobs) for (let i = 0; i < 40; i++) { const u = r() * 2 - 1, a = r() * 6.283, q = Math.sqrt(1 - u * u), k = 0.45 + 0.55 * Math.cbrt(r()); c.twig([b[0] + Math.cos(a) * q * 1.05 * k, b[1] + u * 0.78 * k, b[2] + Math.sin(a) * q * 1.05 * k], 0.72, [0, 2.7, 0], tone(r, ...OLIVE).map((v) => v * mix(0.6, 1.1, (u + 1) / 2)) as RGB); }
  return { wood: limbs(wood), leaf: c.geometry() };
}
/** A plant that hangs over a wall: 2.4 m wide, falling towards +z from a height of 0. */
function drape(seed: number, col: [RGB, RGB], share: number): Shape { const r = rng(seed), c = new Cards(r); for (let i = 0; i < 150; i++) { const u = r() * 2 - 1, fall = r() ** 1.3, long = 1.9 * (1 - 0.55 * u * u) * (0.75 + 0.25 * Math.sin(u * 7 + seed)), y = 0.32 * (1 - Math.abs(u)) - fall * long, z = 0.1 + 0.42 * Math.sin(Math.min(1, fall * 2.2 + 0.15) * 2.4) + r() * 0.16; const f = r() < share; c.twig([u * 1.25, y, z], f ? 0.3 : 0.42, [u * 0.9, y - 0.35, -0.7], f ? tone(r, ...col) : tone(r, ...VINE), f, 0.35); } return { leaf: c.geometry() }; }
/** Leaves on top of a pergola, one metre square. */
function roofing(seed: number): Shape { const r = rng(seed), c = new Cards(r); for (let i = 0; i < 26; i++) c.twig([r() - 0.5, r() * 0.28 - 0.06, r() - 0.5], 0.44, [0, -0.8, 0], tone(r, ...VINE)); for (let i = 0; i < 3; i++) c.twig([r() - 0.5, -0.2 - r() * 0.3, r() - 0.5], 0.3, [0, 0.5, 0], tone(r, ...VINE), false, 0.8); return { leaf: c.geometry() }; }
/** Something green in a pot, with or without flowers, about 0.7 m across. */
function bush(seed: number, col: [RGB, RGB] | null): Shape { const r = rng(seed), c = new Cards(r); for (let i = 0; i < 46; i++) { const u = r(), a = r() * 6.283, q = Math.sqrt(1 - u * u) * (0.5 + 0.5 * r()), f = !!col && r() < 0.4; c.twig([Math.cos(a) * q * 0.34, 0.1 + u * 0.46, Math.sin(a) * q * 0.34], f ? 0.17 : 0.26, [0, 0.1, 0], f ? tone(r, ...col!) : tone(r, ...VINE), f); } return { leaf: c.geometry() }; }
/** Low dry scrub that holds the slopes. */
function scrub(seed: number): Shape { const r = rng(seed), c = new Cards(r); for (let i = 0; i < 34; i++) { const u = r(), a = r() * 6.283, q = Math.sqrt(1 - u * u); c.twig([Math.cos(a) * q * 0.6, u * 0.36, Math.sin(a) * q * 0.6], 0.42, [0, -0.2, 0], tone(r, ...DRY)); } return { leaf: c.geometry() }; }
function cypress(seed: number): Shape { const r = rng(seed), c = new Cards(r); for (let i = 0; i < 260; i++) { const t = r(), a = r() * 6.283, R = 0.72 * Math.sin(Math.min(1, t * 1.5 + 0.18) * 1.57) * (1 - t ** 2.2) + 0.05, y = 0.4 + t * 7.2; c.twig([Math.cos(a) * R, y, Math.sin(a) * R], 0.55, [0, y - 0.7, 0], tone(r, ...CYPRESS), false, -0.9); } return { wood: limbs([[[0, -0.5, 0, 0.16], [0, 1, 0, 0.13]]], 6), leaf: c.geometry() }; }
/** Thick pointed leaves in a rosette. */
function agave(seed: number): Shape { const r = rng(seed), P: number[] = [], N: number[] = [], U: number[] = [], T: number[] = [], I: number[] = []; for (let i = 0; i < 26; i++) { const a = i * 2.4 + r() * 0.2, k = i / 26, l = mix(1.05, 0.5, k), lift = mix(0.18, 1.3, k), x = Math.cos(a), z = Math.sin(a), n = P.length / 3, tn = mix(0.8, 1.1, r()); for (let s = 0; s <= 3; s++) { const t = s / 3, w = 0.11 * (1 - t) ** 0.6 * (t < 0.1 ? 0.8 : 1.1), R = 0.06 + l * t * Math.cos(lift * (1 - t * 0.25)), y = l * t * Math.sin(lift) - 0.1 * t * t; for (const e of [-1, 1]) { P.push(x * R - z * w * e, y + 0.03, z * R + x * w * e); N.push(-z * e * 0.5 + x * -0.3, 0.8, x * e * 0.5 + z * -0.3); U.push(0.55, 0.7); T.push(0.42 * tn, 0.55 * tn, 0.42 * tn); } if (s) { const q = n + s * 2; I.push(q - 2, q - 1, q, q - 1, q + 1, q); } } } const g = new BufferGeometry(), A = (m: string, d: number[], k: number) => g.setAttribute(m, new BufferAttribute(new Float32Array(d), k)); A("position", P, 3); A("normal", N, 3); A("uv", U, 2); A("aTone", T, 3); g.setIndex(I); return { leaf: g }; }

const MAKE = { olive0: () => olive(1), olive1: () => olive(5), olive2: () => olive(9), bloom0: () => drape(2, BLOOM, 0.62), bloom1: () => drape(3, BLOOM, 0.5), coral: () => drape(4, CORAL, 0.5), vine: () => drape(6, VINE, 0), roof0: () => roofing(7), roof1: () => roofing(8), pot0: () => bush(11, null), pot1: () => bush(12, [[1, 0.24, 0.2], [0.9, 0.35, 0.4]]), pot2: () => bush(13, [[1.05, 0.9, 0.8], [1, 0.8, 0.5]]), scrub0: () => scrub(14), scrub1: () => scrub(15), cypress: () => cypress(16), agave: () => agave(17) };
export type Green = keyof typeof MAKE;
let leafy: { cut: Material; solid: Material } | null = null; const shapes = new Map<Green, Shape>();
/** The island's own plants, drawn as copies in groups that are left out when far away. */
export class Flora {
  readonly group = new Group(); private sets = new Map<string, Matrix4[]>();
  constructor(readonly course?: Course) {}
  /** How long a hanging plant may be where people ride past, or 0 where nothing may stand: beside a rail the camera runs along the wall, and side ways cut through the slopes. */
  private room(kind: Green, x: number, y: number, z: number, tall: number): number {
    const { course: c } = this, drapes = /bloom|coral|vine/.test(kind), ground = /agave|scrub|olive|cypress/.test(kind); if (!c || !(drapes || ground)) return tall;
    for (const [i, r] of c.routes.entries()) { if (ground && !i) continue; const q = r.locate(x, z); if (q.s <= 0 || q.s >= r.length) continue; const p = r.near(q.s), w = p.half + Math.max(0, q.lat < 0 ? p.walkL : p.walkR), d = Math.abs(q.lat) - w, up = y - r.height(q.s); if (ground) { if (d < (/olive|cypress/.test(kind) ? 2.6 : 1.1) && up > -4 && up < 0.6) return 0; continue; }
      if (d > 1.5 || up < -0.5 || up - 2 * tall > 3.3) continue; if (up > 4) tall = Math.min(tall, (up - 3.2) / 2); else if (d < -0.3 || c.rails.some((k) => k.route === i && k.lat * q.lat > 0 && Math.abs(k.lat) > w - 1.8 && q.s > k.s0 - 8 && q.s < k.s1 + 5)) return 0; } return tall;
  }
  put(kind: Green, x: number, y: number, z: number, yaw: number, size = 1, tall = 1, tilt = 0) { const fits = this.room(kind, x, y, z, tall * size) / size; if (!fits) return; if (fits < tall) tall = fits; const near = !/olive|cypress/.test(kind), c = near ? 105 : 170, k = `${kind}|${Math.floor(x / c)}|${Math.floor(z / c)}|${c}`; let m = this.sets.get(k); if (!m) this.sets.set(k, (m = [])); m.push(new Matrix4().compose(new Vector3(x, y, z), new Quaternion().setFromEuler(new Euler(tilt, -yaw, 0, "YXZ")), new Vector3(size, size * tall, size))); }
  /** The leaves come from a file that is still loading, so the copies are made when it is there. */
  grow(): Group {
    void greens().then((g) => {
      if (!leafy) { const from = (g.broad as MeshStandardMaterial).map, make = (cut: boolean, key: string) => lit(new MeshStandardMaterial({ map: cut ? from : null, alphaTest: cut ? 0.38 : 0, side: DoubleSide, roughness: 0.85 }), { key, oneSided: true, vertexHead: "attribute vec3 aTone; varying vec3 vTone;", vertexBody: `vTone = aTone;\n#ifdef USE_INSTANCING\n { vec3 o = instanceMatrix[3].xyz; float w = sin(uTime * 1.5 + o.x * 0.3 + position.y * 0.8) + 0.5 * sin(uTime * 3.9 + position.x * 3.0 + o.z); transformed.xz += w * 0.008 * vec2(0.7, 0.5); }\n#endif`, head: "varying vec3 vTone;", surface: `{ float z = vViewPosition.z, a = max(smoothstep(1.2, 2.8, length(vViewPosition)), 0.0); if (z < 4.6) a = min(a, smoothstep(0.7, 1.5, length(vViewPosition.xy - vec2(0.0, 0.5)))); if (a < 0.999 && fract(52.98 * fract(dot(gl_FragCoord.xy, vec2(0.0671, 0.00584)))) >= a) discard; }
${cut ? "float l = dot(diffuseColor.rgb, vec3(0.3, 0.59, 0.11)); diffuseColor.rgb = vTone * (0.25 + l * 2.6) * 0.62;" : "diffuseColor.rgb = vTone * 0.62;"} gRough = 0.75; { vec3 v = normalize(gWorld - cameraPosition); gGlow += diffuseColor.rgb * (0.1 + 0.9 * pow(max(dot(v, uSunDir), 0.0), 2.0) * stillSun(gWorld + uSunDir * 0.7, vec3(0.0, 1.0, 0.0))); }` }); leafy = { cut: make(true, "isle-leaf"), solid: make(false, "isle-agave") }; leafy.cut.userData.keep = leafy.solid.userData.keep = true; g.depth.set(leafy.cut, g.depth.get(g.broad)!); }
      for (const [k, m] of this.sets) { const [kind, cx, cz, c] = k.split("|"), key = kind as Green, s = shapes.get(key) ?? shapes.set(key, MAKE[key]()).get(key)!, size = +c, at: V = [(+cx + 0.5) * size, m[0].elements[13], (+cz + 0.5) * size], cell = new Near(at, !/pot|agave|scrub|bloom|coral|vine|roof/.test(kind) ? 650 : /pot|scrub/.test(kind) ? 120 : kind === "agave" ? 160 : 240);
        for (const [geo, mat] of [[s.leaf, kind === "agave" ? leafy.solid : leafy.cut], [s.wood, g.bark]] as const) { if (!geo) continue; geo.userData.keep = true; const q = new InstancedMesh(geo, mat, m.length); m.forEach((t, i) => q.setMatrixAt(i, t)); q.computeBoundingSphere(); q.receiveShadow = true; cell.add(q); } this.group.add(cell); }
    }); return this.group;
  }
}
