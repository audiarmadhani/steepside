import { BufferAttribute, BufferGeometry, Color } from "three";

/** Order of the scans in the texture array. */
export const LAYERS = ["asphalt", "asphaltFine", "paving", "cobble", "stucco", "plaster", "oldPlaster", "brick", "darkBrick", "tiles", "clayRoof", "slate", "concrete", "rock", "forest", "grass"] as const;
export type Layer = (typeof LAYERS)[number];
/** How the shader treats a surface. */
export const KIND = { plain: 0, road: 1, glass: 2, lamp: 3, metal: 4, gloss: 5, far: 6, wood: 7, sign: 8, land: 9, wall: 10, water: 11, cloth: 12, mural: 13, snow: 14, ice: 15, screen: 16, plate: 17 } as const;
export type Kind = keyof typeof KIND;
export type V = [number, number, number];
/** `p`, `q` mean something else for every kind (see notes in `surface.ts`); `light` is lamplight worked out by hand, 0 to 1; `dry` keeps rain and snow off, for whatever has a roof over it. */
export interface Skin { layer?: Layer; kind?: Kind; tint?: number | Color; p?: number; q?: number; light?: number; /** Lamplight at the far end of a piece of `strip`, where it differs. */ fade?: number; dry?: boolean }

const C = new Color(), tints = new Map<number, [number, number, number]>();
const rgb = (t: number | Color): [number, number, number] => {
  if (typeof t !== "number") return [t.r, t.g, t.b];
  let v = tints.get(t); if (!v) { C.set(t); v = [C.r, C.g, C.b]; tints.set(t, v); } return v;
};
export const sub = (a: V, b: V): V => [a[0] - b[0], a[1] - b[1], a[2] - b[2]], add = (a: V, b: V, k = 1): V => [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k];
export const cross = (a: V, b: V): V => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]], norm = (a: V): V => { const l = Math.hypot(...a) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };
export const lerp3 = (a: V, b: V, t: number): V => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];

/** Collects triangles that all share the city's one material. */
export class Mesher {
  private pos = new Float32Array(3 << 14); private nor = new Int8Array(4 << 14); private uv = new Float32Array(2 << 14); private tint = new Uint8Array(4 << 14); private data = new Uint8Array(4 << 14); private idx: number[] = []; n = 0;
  /** How many more windows than on Harbour Hill are lit, as a factor. */
  constructor(readonly windows = 1) {}
  get triangles() { return this.idx.length / 3; }
  private small: Mesher | null = null;
  /** Small parts that belong to this piece but are only drawn from within some 280 m: window bars, sills, pots. */
  get trim() { return (this.small ??= new Mesher(this.windows)); }

  vertex(x: number, y: number, z: number, n: V, u: number, v: number, s: Skin): number {
    const i = this.n++;
    if (i * 3 + 3 > this.pos.length) { const g = <T extends Float32Array | Int8Array | Uint8Array>(a: T): T => { const b = new (a.constructor as new (n: number) => T)(a.length * 2); b.set(a as never); return b; }; this.pos = g(this.pos); this.nor = g(this.nor); this.uv = g(this.uv); this.tint = g(this.tint); this.data = g(this.data); }
    this.pos[i * 3] = x; this.pos[i * 3 + 1] = y; this.pos[i * 3 + 2] = z; this.nor[i * 4] = n[0] * 127; this.nor[i * 4 + 1] = n[1] * 127; this.nor[i * 4 + 2] = n[2] * 127; this.uv[i * 2] = u; this.uv[i * 2 + 1] = v;
    const c = rgb(s.tint ?? 0xffffff); for (let k = 0; k < 3; k++) this.tint[i * 4 + k] = Math.min(255, Math.sqrt(c[k]) * 255); this.tint[i * 4 + 3] = (s.light ?? 0) * 255;
    this.data[i * 4] = (s.layer ? LAYERS.indexOf(s.layer) : 12) + (s.dry ? 16 : 0); this.data[i * 4 + 1] = KIND[s.kind ?? "plain"]; this.data[i * 4 + 2] = s.p ?? 0; this.data[i * 4 + 3] = s.q ?? 0; return i;
  }
  tri(a: number, b: number, c: number) { this.idx.push(a, b, c); }
  face(a: number, b: number, c: number, d: number) { this.idx.push(a, b, c, a, c, d); }

  /** Four corners, anticlockwise seen from the front, starting bottom left. Texture coordinates are in metres unless given. */
  quad(a: V, b: V, c: V, d: V, s: Skin, uv?: [number, number, number, number]) {
    const n = norm(cross(sub(c, a), sub(d, b))); let t: number[][];
    if (uv) t = [[uv[0], uv[1]], [uv[2], uv[1]], [uv[2], uv[3]], [uv[0], uv[3]]];
    else {
      // Walls run along the ground and up from sea level, so patterns line up between neighbours.
      const flat = Math.abs(n[1]) > 0.75, r: V = flat ? [1, 0, 0] : norm(cross([0, 1, 0], n)), u: V = flat ? [0, 0, -1] : cross(n, r);
      t = [a, b, c, d].map((p) => [p[0] * r[0] + p[1] * r[1] + p[2] * r[2], p[0] * u[0] + p[1] * u[1] + p[2] * u[2]]);
      const ou = Math.floor(t[0][0] / 24) * 24, ov = Math.floor(t[0][1] / 24) * 24; for (const q of t) { q[0] -= ou; q[1] -= ov; }
    }
    const i = [a, b, c, d].map((p, k) => this.vertex(p[0], p[1], p[2], n, t[k][0], t[k][1], s)); this.face(i[0], i[1], i[2], i[3]);
  }
  /** The pointed top of a wall, from bottom left to bottom right to its peak. */
  peak(a: V, b: V, c: V, s: Skin, u: number, v: number) {
    const n = norm(cross(sub(b, a), sub(c, a))), w = Math.hypot(b[0] - a[0], b[2] - a[2]); this.tri(this.vertex(...a, n, u, v, s), this.vertex(...b, n, u + w, v, s), this.vertex(...c, n, u + w / 2, v + c[1] - a[1], s));
  }
  /** A box on a frame: origin at one corner, with its three edges. Bottom is left out unless asked for. */
  box(o: V, x: V, y: V, z: V, s: Skin, bottom = false, top: Skin = s) {
    const p = (i: number, j: number, k: number): V => [o[0] + x[0] * i + y[0] * j + z[0] * k, o[1] + x[1] * i + y[1] * j + z[1] * k, o[2] + x[2] * i + y[2] * j + z[2] * k];
    const flip = cross(x, y)[0] * z[0] + cross(x, y)[1] * z[1] + cross(x, y)[2] * z[2] < 0;
    const q = (a: V, b: V, c: V, d: V, t: Skin) => (flip ? this.quad(b, a, d, c, t) : this.quad(a, b, c, d, t));
    q(p(0, 0, 1), p(1, 0, 1), p(1, 1, 1), p(0, 1, 1), s); q(p(1, 0, 0), p(0, 0, 0), p(0, 1, 0), p(1, 1, 0), s); q(p(1, 0, 1), p(1, 0, 0), p(1, 1, 0), p(1, 1, 1), s); q(p(0, 0, 0), p(0, 0, 1), p(0, 1, 1), p(0, 1, 0), s);
    q(p(0, 1, 1), p(1, 1, 1), p(1, 1, 0), p(0, 1, 0), top); if (bottom) q(p(0, 0, 0), p(1, 0, 0), p(1, 0, 1), p(0, 0, 1), s);
  }
  /** Upright box turned about its middle. */
  block(cx: number, y: number, cz: number, w: number, h: number, d: number, yaw: number, s: Skin, top: Skin = s) {
    const c = Math.cos(yaw), q = Math.sin(yaw); this.box([cx - (c * w) / 2 + (q * d) / 2, y, cz - (q * w) / 2 - (c * d) / 2], [c * w, 0, q * w], [0, h, 0], [-q * d, 0, c * d], s, false, top);
  }
  /** Round bar through points. */
  tube(points: V[], radius: number, s: Skin, sides = 6, caps = false) {
    const rings: number[][] = []; let along = 0, up: V = [0, 1, 0];
    points.forEach((p, i) => {
      const a = points[Math.max(0, i - 1)], b = points[Math.min(points.length - 1, i + 1)], d = norm(sub(b, a)); if (Math.abs(d[1]) > 0.95) up = [1, 0, 0]; const r = norm(cross(d, up)), u = cross(r, d); if (i) along += Math.hypot(...sub(p, points[i - 1]));
      rings.push(Array.from({ length: sides + 1 }, (_, k) => { const t = (k / sides) * Math.PI * 2, n: V = [r[0] * Math.cos(t) + u[0] * Math.sin(t), r[1] * Math.cos(t) + u[1] * Math.sin(t), r[2] * Math.cos(t) + u[2] * Math.sin(t)]; return this.vertex(p[0] + n[0] * radius, p[1] + n[1] * radius, p[2] + n[2] * radius, n, (k / sides) * radius * 6.28, along, s); }));
    });
    for (let i = 0; i < rings.length - 1; i++) for (let k = 0; k < sides; k++) this.face(rings[i][k], rings[i][k + 1], rings[i + 1][k + 1], rings[i + 1][k]);
    if (caps) for (const [i, f] of [[0, 1], [points.length - 1, 0]] as const) { const d = norm(sub(points[i ? i : 1], points[i ? i - 1 : 0])), n: V = i ? d : [-d[0], -d[1], -d[2]], m = this.vertex(...points[i], n, 0, 0, s); const ring = rings[i].map((k) => this.vertex(this.pos[k * 3], this.pos[k * 3 + 1], this.pos[k * 3 + 2], n, 0, 0, s)); for (let k = 0; k < sides; k++) f ? this.tri(m, ring[k + 1], ring[k]) : this.tri(m, ring[k], ring[k + 1]); }
  }
  geometry(): BufferGeometry {
    const g = new BufferGeometry(), n = this.n; g.setAttribute("position", new BufferAttribute(this.pos.slice(0, n * 3), 3)); g.setAttribute("normal", new BufferAttribute(this.nor.slice(0, n * 4), 4, true)); g.setAttribute("uv", new BufferAttribute(this.uv.slice(0, n * 2), 2)); g.setAttribute("aTint", new BufferAttribute(this.tint.slice(0, n * 4), 4, true)); g.setAttribute("aData", new BufferAttribute(this.data.slice(0, n * 4), 4)); g.setIndex(new BufferAttribute(n > 65535 ? new Uint32Array(this.idx) : new Uint16Array(this.idx), 1)); g.computeBoundingSphere(); return g;
  }
}
