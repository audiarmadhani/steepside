import { type BufferGeometry, Euler, Group, InstancedMesh, type Material, Matrix4, Mesh, type MeshStandardMaterial, Quaternion, type Texture, Vector3 } from "three";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { MeshoptDecoder } from "three/examples/jsm/libs/meshopt_decoder.module.js";
import { lit } from "../render/lit";
import { afar, simplifier } from "./far";
import type { Placed } from "./works";

interface Part { geometry: BufferGeometry; material: Material }
const T = new Matrix4(), Q = new Quaternion(), E = new Euler(), P = new Vector3(), S = new Vector3();
export const matrixOf = (p: Placed, out = T) => out.compose(P.set(p.x, p.y, p.z), Q.setFromEuler(E.set(p.pitch ?? 0, -p.yaw, p.tilt ?? 0, "YXZ")), (p.stretch ? S.set(...p.stretch) : S.setScalar(1)).multiplyScalar(p.scale ?? 1));

/** Scans stay loaded while the course in use needs them. */
const models = new Map<string, Promise<Part[]>>(), loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
async function one(n: string): Promise<Part[]> {
  const g = await loader.loadAsync(`${import.meta.env.BASE_URL}props/${n}.glb`), parts: Part[] = []; g.scene.updateMatrixWorld(true); g.scene.traverse((o) => { if (!(o instanceof Mesh)) return; const m = (o.material as MeshStandardMaterial).clone(), wet = /rock|cliff|boulder/.test(n); if (m.map) m.map.anisotropy = 8; if (m.transparent) { m.transparent = false; m.opacity = 1; m.roughness = 0.1; } const glow = n === "street_lamp_01" && (o.material as MeshStandardMaterial).transparent;
        lit(m, { snow: !glow, key: `prop${glow ? "-glow" : ""}${wet ? "-wet" : ""}`, surface: glow ? "diffuseColor.rgb = vec3(0.6, 0.5, 0.4); gGlow += vec3(1.0, 0.62, 0.3) * 2.6 * uNight.x; gRough = 0.2;" : wet ? "{ float g = dot(diffuseColor.rgb, vec3(0.333)); diffuseColor.rgb = mix(vec3(g), diffuseColor.rgb, 0.35) * vec3(1.25, 1.2, 1.12); gRough = 0.72; }" : "gRough *= 0.8;" });
        const geo = (o.geometry as BufferGeometry).clone().applyMatrix4(o.matrixWorld); m.userData.keep = true; geo.userData.keep = true; parts.push({ geometry: geo, material: m }); }); return parts;
}
/** Throws away the scans that a course doesn't use. */
export async function keepOnly(names: readonly string[]) { for (const [n, p] of models) if (!names.includes(n)) { models.delete(n); for (const { geometry, material } of await p) { geometry.dispose(); for (const [k, t] of Object.entries(material)) if (k !== "envMap" && (t as Texture | null)?.isTexture) (t as Texture).dispose(); material.dispose(); } } }

/** Scanned models, drawn as copies in groups small enough to be left out when out of view. */
export class Props {
  readonly group = new Group(); private parts = new Map<string, Part[]>(); private spots = new Map<number, { meshes: InstancedMesh[]; at: number; p: Placed }>();
  async load(names: readonly string[]) { await Promise.all(names.map(async (n) => { let p = models.get(n); if (!p) { p = one(n).catch((e): Part[] => { console.warn(`Without ${n}:`, e); return []; }); models.set(n, p); } this.parts.set(n, await p); })); await simplifier; }
  add(list: Placed[], size = 130) {
    const cells = new Map<string, Placed[]>(); for (const p of list) { const k = `${p.name}|${p.id === undefined ? "s" : "d"}|${Math.floor(p.x / size)}|${Math.floor(p.z / size)}`; (cells.get(k) ?? cells.set(k, []).get(k)!).push(p); }
    for (const [k, items] of cells) { const [name, kind] = k.split("|"), meshes: InstancedMesh[] = []; for (const part of this.parts.get(name) ?? []) { const m = new InstancedMesh(part.geometry, part.material, items.length); items.forEach((p, i) => m.setMatrixAt(i, matrixOf(p))); m.receiveShadow = true; m.castShadow = kind === "d"; m.userData.moving = kind === "d"; for (const q of [m, afar(m)]) if (q) { meshes.push(q); this.group.add(q); } m.computeBoundingSphere(); m.computeBoundingBox(); } items.forEach((p, i) => { if (p.id !== undefined) this.spots.set(p.id, { meshes, at: i, p }); }); }
  }
  /** Where a loose thing is now. Knocked ones fly off. */
  move(id: number, m: Matrix4) { const s = this.spots.get(id); if (!s) return; for (const q of s.meshes) { q.setMatrixAt(s.at, m); q.instanceMatrix.needsUpdate = true; q.frustumCulled = false; } }
  placed(id: number) { return this.spots.get(id)?.p; }
}
