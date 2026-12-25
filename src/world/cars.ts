import { Color, Group, InstancedMesh, type Material, Matrix4, MeshPhysicalMaterial, type Object3D, Quaternion, Euler, Vector3 } from "three";
import { coupe } from "../cars/bodies/coupe"; import { hatch } from "../cars/bodies/hatch"; import { sedan } from "../cars/bodies/sedan"; import { trike } from "../cars/bodies/trike"; import { van } from "../cars/bodies/van";
import { buildCabin } from "../cars/cabin"; import { CAR } from "../cars/dims"; import { Hull } from "../cars/hull"; import { Sculptor } from "../cars/sculptor"; import { createPalette, SLOT_INDEX, SLOTS } from "../cars/slots"; import { buildWheel } from "../cars/wheel";
import { lit } from "../render/lit";
import { afar } from "./far";

export const PAINTS = ["#8c2f27", "#2a4a5a", "#d8cfba", "#48524a", "#c98d3f", "#3a3d42", "#7fa3a0"];
const DESIGNS = [hatch, sedan, van, coupe], RIDE = 0.45, /** The three-wheeler. Only drives where a course asks for it. */ TRIKE = 4;
const palettes = PAINTS.map((p) => createPalette(p)), flat = (f: (p: (typeof palettes)[number], i: number) => Color) => palettes.flatMap((p) => SLOTS.map((_, i) => f(p, i)));

/** One material for every car: the paint number comes with each copy. */
function material(lights: boolean): Material {
  const colours = flat((p, i) => p.colours[i]), fin = SLOTS.map((_, i) => new Vector3(...palettes[0].finishes.slice(i * 3, i * 3 + 3)));
  return lit(new MeshPhysicalMaterial({ clearcoat: 1, clearcoatRoughness: 0.04 }), {
    key: lights ? "car-on" : "car", snow: !lights, uniforms: { uCars: { value: colours }, uFin: { value: fin } },
    vertexHead: `attribute vec4 surface; attribute float aPaint; uniform vec3 uCars[${SLOTS.length * PAINTS.length}]; uniform vec3 uFin[${SLOTS.length}]; varying vec3 vPaint; varying vec3 vFin; varying vec3 vBody; flat varying int vSlot;`,
    vertexBody: `{ int slot = int(surface.x + 0.5); vSlot = slot; vPaint = uCars[slot + int(aPaint + 0.5) * ${SLOTS.length}]; vFin = uFin[slot]; vBody = position; }`,
    head: "varying vec3 vPaint; varying vec3 vFin; varying vec3 vBody; flat varying int vSlot; float cw(vec3 p) { return fract(sin(dot(floor(p), vec3(12.98, 78.23, 37.7))) * 43758.5); }",
    surface: `diffuseColor.rgb = vPaint * mix(0.6, 1.0, smoothstep(-0.32, 0.22, vBody.y)); gRough = vFin.x; gMetal = vFin.y; if (vSlot == ${SLOT_INDEX.glass}) { diffuseColor.rgb = vec3(0.012, 0.016, 0.018); gRough = 0.04; } if (vSlot <= 1) { float bead = cw(vBody * 95.0); gRough = mix(gRough, 0.08, step(0.8, bead)); }
      ${lights ? `if (vSlot == ${SLOT_INDEX.headLeft} || vSlot == ${SLOT_INDEX.headRight}) gGlow += vec3(1.0, 0.8, 0.52) * 11.0; if (vSlot == ${SLOT_INDEX.tail}) gGlow += vec3(1.0, 0.07, 0.03) * 3.2;` : ""}`,
  });
}
const mats = new Map<boolean, Material>(), models = new Map<number, { body: ReturnType<Sculptor["geometry"]>; wheel: ReturnType<Sculptor["geometry"]> }>();
const mat = (on: boolean) => { let m = mats.get(on); if (!m) { m = material(on); m.userData.keep = true; mats.set(on, m); } return m; };
function model(i: number) { let m = models.get(i); if (!m && i === TRIKE) { const out = new Sculptor(); trike(out); m = { body: out.geometry(), wheel: buildWheel(DESIGNS[0].wheel, "street") }; models.set(i, m); } if (!m) { const d = DESIGNS[i], out = new Sculptor(), hull = new Hull(d.hull); hull.build(out); if (d.cabin) buildCabin(out, hull, d.cabin); d.dress(out, hull); m = { body: out.finish().geometry, wheel: buildWheel(d.wheel, "street") }; models.set(i, m); } return m; }

export interface CarSpot { x: number; y: number; z: number; yaw: number; pitch: number; style: number; paint: number; roll: number }
const T = new Matrix4(), W = new Matrix4(), Q = new Quaternion(), E = new Euler(), P = new Vector3(), ONE = new Vector3(1, 1, 1), SMALL = new Vector3(0.5, 0.72, 0.72);
/** A set of cars, drawn as copies. Parked ones never move; traffic is placed again every frame. */
export class Cars {
  readonly group = new Group(); private sets: { style: number; index: number[]; body: InstancedMesh; wheel: InstancedMesh }[] = [];
  constructor(spots: readonly CarSpot[], lights: boolean) {
    for (let k = 0; k <= TRIKE; k++) {
      const index = spots.map((c, i) => [c, i] as const).filter(([c]) => (c.style === -1 ? TRIKE : c.style % 4) === k).map(([, i]) => i); if (!index.length) continue; const { body, wheel } = model(k), g = body.clone(), w = wheel.clone();
      const b = new InstancedMesh(g, mat(lights), index.length), h = new InstancedMesh(w, mat(lights), index.length * 4), paint = (n: number) => new Float32Array(index.flatMap((i) => Array(n).fill(spots[i].paint % PAINTS.length) as number[]));
      g.setAttribute("aPaint", new InstancedBufferAttribute(paint(1), 1)); w.setAttribute("aPaint", new InstancedBufferAttribute(paint(4), 1)); for (const m of [b, h]) { m.castShadow = m.receiveShadow = true; m.frustumCulled = false; this.group.add(m); } this.sets.push({ style: k, index, body: b, wheel: h });
    }
    this.place(spots); if (!lights) for (const s of this.sets) for (const [m, g] of [[s.body, model(s.style).body], [s.wheel, model(s.style).wheel]] as const) { const f = afar(m, g); if (f) this.group.add(f); }
  }
  dispose() { this.group.removeFromParent(); for (const s of this.sets) for (const m of [s.body, s.wheel]) { m.dispose(); m.geometry.dispose(); } }
  place(spots: readonly CarSpot[]) {
    for (const s of this.sets) {
      s.index.forEach((i, n) => { const c = spots[i]; T.compose(P.set(c.x, c.y + RIDE, c.z), Q.setFromEuler(E.set(c.pitch, -c.yaw, 0, "YXZ")), ONE); s.body.setMatrixAt(n, T); [[1, -1], [-1, -1], [1, 1], [-1, 1]].forEach(([x, z], k) => { const three = s.style === TRIKE; W.compose(P.set(three ? (z < 0 ? 0 : x * 0.62) : x * CAR.halfTrack, CAR.wheelRadius * (three ? 0.72 : 1) - RIDE, three ? (z < 0 ? -1.42 : 0.95) : z * CAR.halfBase), Q.setFromEuler(E.set(-(c.roll / CAR.wheelRadius) * x, x > 0 ? 0 : Math.PI, 0, "YXZ")), three ? SMALL : ONE); s.wheel.setMatrixAt(n * 4 + k, W.premultiply(T)); }); });
      s.body.instanceMatrix.needsUpdate = s.wheel.instanceMatrix.needsUpdate = true; s.body.computeBoundingSphere(); s.body.frustumCulled = true; s.wheel.computeBoundingSphere(); s.wheel.frustumCulled = true;
    }
  }
}
import { InstancedBufferAttribute } from "three";
export type { Object3D };
