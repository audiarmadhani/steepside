import { BufferAttribute, BufferGeometry, Color, CylinderGeometry, Group, LatheGeometry, Mesh, MeshPhysicalMaterial, MeshStandardMaterial, Vector2, Vector3, BoxGeometry, TorusGeometry } from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { clamp, mix, smooth } from "../sim/math";
import { lit } from "./lit";

export const DECK = 0.118, WHEEL = 0.036, NOSE = 0.47;
/** Half the deck's width at a distance from the middle: full in the centre, pinched over the trucks, with blunt ends. Our own outline. */
export const outline = (z: number) => { const a = Math.abs(z) / NOSE; return 0.118 * (1 - 0.3 * smooth(0.5, 0.72, a)) * (a > 0.8 ? Math.sqrt(Math.max(0, 1 - ((a - 0.8) / 0.2) ** 2.6)) * 0.97 + 0.03 : 1); };
export const lift = (x: number, z: number) => 0.013 * (x / 0.118) ** 2 + 0.03 * smooth(0.68, 1, Math.abs(z) / NOSE) ** 1.3 - 0.006 * (1 - (z / NOSE) ** 2);

function deck(top: boolean): BufferGeometry {
  const P: number[] = [], U: number[] = [], I: number[] = [], nz = 64, nx = 10, y = top ? 0 : -0.011;
  for (let i = 0; i <= nz; i++) for (let k = 0; k <= nx; k++) { const z = mix(-NOSE, NOSE, i / nz), w = outline(z), x = mix(-w, w, k / nx); P.push(x, DECK + y + lift(x, z), z); U.push(x, z); }
  for (let i = 0; i < nz; i++) for (let k = 0; k < nx; k++) { const a = i * (nx + 1) + k, b = a + nx + 1; if (top) I.push(a, b, a + 1, a + 1, b, b + 1); else I.push(a, a + 1, b, a + 1, b + 1, b); }
  const g = new BufferGeometry(); g.setAttribute("position", new BufferAttribute(new Float32Array(P), 3)); g.setAttribute("uv", new BufferAttribute(new Float32Array(U), 2)); g.setIndex(I); g.computeVertexNormals(); return g;
}
function rim(): BufferGeometry {
  const P: number[] = [], U: number[] = [], I: number[] = [], n = 72;
  for (const s of [-1, 1]) { const o = P.length / 3; for (let i = 0; i <= n; i++) { const z = mix(-NOSE, NOSE, i / n), x = outline(z) * s; for (let k = 0; k < 3; k++) { P.push(x + s * (k === 1 ? 0.0016 : 0), DECK - 0.0055 * k + lift(x, z), z); U.push(k / 2, z); } } for (let i = 0; i < n; i++) for (let k = 0; k < 2; k++) { const a = o + i * 3 + k, b = a + 3; if (s > 0) I.push(a, a + 1, b, a + 1, b + 1, b); else I.push(a, b, a + 1, a + 1, b, b + 1); } }
  const g = new BufferGeometry(); g.setAttribute("position", new BufferAttribute(new Float32Array(P), 3)); g.setAttribute("uv", new BufferAttribute(new Float32Array(U), 2)); g.setIndex(I); g.computeVertexNormals(); return g;
}

export class Board {
  readonly group = new Group(); readonly wheels: Mesh[] = []; readonly trucks: Group[] = []; private readonly axles: Group[] = []; private inked: { color: Color }[] = []; private rolled: { color: Color }[] = []; private ink = new Color(); private second = new Color();
  constructor(colour: string, wheel: string, art = 0, mid = { value: new Vector3() }) {
    this.match(colour);
    const c = this.ink.set(colour), grip = lit(new MeshStandardMaterial({ color: 0x15161a, roughness: 0.94 }), { key: "grip", mid, uniforms: { uInk: { value: c } }, vertexHead: "varying vec2 vB;", vertexBody: "vB = uv;", head: "varying vec2 vB; uniform vec3 uInk; float gh(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }",
      surface: `float g = gh(floor(vB * 1500.0)); float mid = smoothstep(0.05, 0.075, abs(vB.x)) + smoothstep(0.3, 0.33, abs(vB.y)); diffuseColor.rgb = mix(diffuseColor.rgb * 1.6, uInk * 0.85, 0.3 + 0.6 * min(mid, 1.0)); diffuseColor.rgb *= 0.72 + 0.6 * g; gRough = 0.8 + 0.18 * g; float a = abs(vB.y + 0.06 + abs(vB.x) * 0.9); float cut = smoothstep(0.0055, 0.004, abs(a - 0.02)) + smoothstep(0.0025, 0.0012, abs(a - 0.034)); diffuseColor.rgb = mix(diffuseColor.rgb, uInk, clamp(cut, 0.0, 1.0) * 0.9); diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.16, 0.15, 0.14), smoothstep(0.35, 0.8, gh(floor(vB * 60.0))) * 0.12);` });
    const ply = lit(new MeshStandardMaterial({ color: 0xffffff, roughness: 0.45 }), { key: "ply", mid, vertexHead: "varying vec2 vB;", vertexBody: "vB = uv;", head: "varying vec2 vB;", surface: `float k = floor(vB.x * 7.0); diffuseColor.rgb = mix(vec3(0.86, 0.62, 0.38), vec3(0.55, 0.32, 0.17), mod(k, 2.0)) * (0.9 + 0.12 * sin(vB.y * 190.0 + k * 3.0));` });
    // Painted wood, dull enough to keep its colours above a shining road. Two bold colours, and a different picture for everybody.
    const under = lit(new MeshStandardMaterial({ color: c, roughness: 0.8, envMapIntensity: 0.55 }), { key: "under", mid, uniforms: { uInk: { value: this.second }, uArt: { value: art } }, vertexHead: "varying vec2 vB;", vertexBody: "vB = uv;", head: "varying vec2 vB; uniform vec3 uInk; uniform float uArt;",
      surface: `float x = vB.x, z = vB.y, k; int n = int(uArt + 0.5);
        if (n == 0) k = step(z, 0.02 + x * 0.9) * (1.0 - step(length(vB - vec2(0.0, -0.17)), 0.062)) + step(length(vB - vec2(0.0, 0.19)), 0.062);
        else if (n == 1) k = step(0.5, fract((z + abs(x) * 1.1) * 5.4));
        else if (n == 2) k = step(length(vB * vec2(1.0, 0.75) - vec2(0.0, 0.06)), 0.092) + step(0.26, abs(z + 0.0)) * step(abs(z), 0.33);
        else if (n == 3) k = step(x + 0.045 * sin(z * 16.0), 0.0);
        else k = step(0.5, fract(z * 3.2 + 0.25 + step(0.0, x) * 0.5));
        diffuseColor.rgb = mix(diffuseColor.rgb, uInk, clamp(k, 0.0, 1.0)); float scuff = smoothstep(0.03, 0.0, abs(x - 0.01 + 0.012 * sin(z * 40.0))) * step(abs(z), 0.13); diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.45, 0.32, 0.2), scuff * 0.35); gRough = 0.8;` });
    this.inked.push(under);
    const metal = lit(new MeshStandardMaterial({ color: 0xb8bcc2, metalness: 1, roughness: 0.32 }), { key: "metal", mid }), dark = lit(new MeshStandardMaterial({ color: 0x1c1d20, roughness: 0.7 }), { key: "plain", mid });
    for (const [g, m] of [[deck(true), grip], [deck(false), under], [rim(), ply]] as const) this.add(new Mesh(g, m));
    const urethane = lit(new MeshPhysicalMaterial({ color: wheel, roughness: 0.34, clearcoat: 0.35, clearcoatRoughness: 0.3 }), { key: "wheel", mid, vertexHead: "varying vec3 vB;", vertexBody: "vB = position;", head: "varying vec3 vB;", surface: `float r = length(vB.yz); float dirt = smoothstep(0.03, 0.036, r); diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * 0.45 + 0.04, dirt * 0.7); if (r < 0.0185) { diffuseColor.rgb = vec3(0.09); gRough = 0.4; float s = atan(vB.y, vB.z); if (r > 0.0125 && abs(fract(s * 1.114) - 0.5) < 0.2) diffuseColor.rgb = vec3(0.02); } if (r < 0.0115) { diffuseColor.rgb = vec3(0.55); gMetal = 1.0; gRough = 0.3; }` });
    this.rolled.push(urethane as MeshPhysicalMaterial);
    const shape = [[0.004, -0.0235], [0.016, -0.0235], [0.026, -0.0255], [0.0325, -0.0245], [0.036, -0.019], [0.036, 0.019], [0.0325, 0.0245], [0.026, 0.0255], [0.016, 0.0235], [0.004, 0.0235]].map(([r, x]) => new Vector2(r, x)), tyre = new LatheGeometry(shape, 28).rotateZ(-Math.PI / 2);
    const rubber = lit(new MeshStandardMaterial({ color: wheel, roughness: 0.5 }), { key: "plain", mid }); this.rolled.push(rubber);
    for (const z of [-0.335, 0.335]) {
      const t = new Group(); t.position.set(0, WHEEL, z); const s = Math.sign(z);
      const bits = mergeGeometries([new CylinderGeometry(0.0075, 0.012, 0.13, 10).rotateZ(Math.PI / 2), new CylinderGeometry(0.004, 0.004, 0.246, 8).rotateZ(Math.PI / 2), new BoxGeometry(0.05, 0.02, 0.03).translate(0, 0.012, 0), new CylinderGeometry(0.011, 0.016, 0.04, 10).rotateX(-0.7 * s).translate(0, 0.036, -0.014 * s)].map((g) => g.toNonIndexed()))!;
      const plate = new Mesh(new BoxGeometry(0.056, 0.007, 0.085), dark); plate.position.set(0, DECK - 0.018 - WHEEL + 0.002, 0.008 * s); const bush = new Mesh(new CylinderGeometry(0.0135, 0.0135, 0.022, 12), rubber); bush.position.set(0, 0.034, 0.016 * s);
      bush.userData.tiny = true; const axle = new Group(), hanger = new Mesh(bits, metal); axle.add(hanger); for (const m of [hanger, plate, bush]) m.castShadow = m.receiveShadow = true; t.add(axle, plate, bush); this.axles.push(axle);
      for (const x of [-0.098, 0.098]) { const w = new Mesh(tyre, urethane); w.position.x = x; w.castShadow = w.receiveShadow = true; axle.add(w); this.wheels.push(w); }
      this.group.add(t); this.trucks.push(t);
    }
    const bolts = mergeGeometries([-1, 1].flatMap((s) => [-1, 1].flatMap((x) => [0.03, -0.024].map((z) => new CylinderGeometry(0.0042, 0.0042, 0.002, 8).translate(x * 0.02, DECK + 0.0005 + lift(0.02, s * 0.335), s * 0.335 + z))))); this.add(new Mesh(bolts!, metal)); this.group.children.at(-1)!.userData.tiny = true; void TorusGeometry;
  }
  /** Another deck and set of wheels. */
  paint(colour: string, wheel: string) { this.ink.set(colour); this.match(colour); for (const m of this.inked) m.color.set(colour); for (const m of this.rolled) m.color.set(wheel); }
  /** The second colour underneath: cream on dark boards, near black on light ones. */
  private match(colour: string) { const c = this.second.set(colour), l = c.r * 0.3 + c.g * 0.59 + c.b * 0.11; c.set(l > 0.22 ? 0x1a1c22 : 0xefe2c4); }
  private add(m: Mesh) { m.castShadow = m.receiveShadow = true; this.group.add(m); }
  /** The deck leans over wheels that stay on the road, as far as it can before it touches them. Returns the lean that is left. */
  flat(lean: number): number { const a = clamp(lean, -0.3, 0.3); for (const x of this.axles) x.rotation.z = a; return lean - a; }
  /** Trucks steer into the lean; wheels turn with the ground. */
  roll(metres: number, lean: number) { for (const w of this.wheels) w.rotation.x = -(metres / WHEEL) % (Math.PI * 2); this.trucks.forEach((t, i) => { t.rotation.y = clamp(lean, -0.7, 0.7) * (i ? 0.32 : -0.32); }); }
}
