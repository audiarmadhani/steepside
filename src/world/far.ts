import { type BufferGeometry, InstancedMesh } from "three";
import { MeshoptSimplifier } from "meshoptimizer/simplifier";

/** Metres to a group of copies from where fewer triangles do, and how far those may lie off: a third of a pixel. */
const AWAY = 120, OFF = 0.05;
export const simplifier = MeshoptSimplifier.ready;
const twins = new WeakMap<BufferGeometry, BufferGeometry>(), made = new WeakMap<BufferGeometry, number[]>();
function fewer(g: BufferGeometry): number[] {
  let t = made.get(g); if (t) return t; const p = g.attributes.position, at = new Float32Array(p.count * 3); for (let i = 0; i < p.count; i++) at.set([p.getX(i), p.getY(i), p.getZ(i)], i * 3);
  t = Array.from(MeshoptSimplifier.simplify(g.index ? Uint32Array.from(g.index.array) : Uint32Array.from({ length: p.count }, (_, i) => i), at, 3, 0, OFF, ["ErrorAbsolute", "Prune"])[0]); made.set(g, t); return t;
}
/** Has copies drawn simpler from afar: returns the mesh for that, which shares their places. World.tend swaps the two. */
export function afar(m: InstancedMesh, shape = m.geometry): InstancedMesh | null {
  const near = m.geometry, index = fewer(shape); if (!index.length || index.length > (near.index?.count ?? near.attributes.position.count) * 0.7) return null;
  // It shares its points with the original, so it goes when that goes.
  let g = twins.get(near); if (!g) { g = near.clone(); for (const k of Object.keys(near.attributes)) g.setAttribute(k, near.attributes[k]); g.setIndex(index); g.userData = { ...near.userData }; twins.set(near, g); const gone = g; near.addEventListener("dispose", () => gone.dispose()); }
  const f = new InstancedMesh(g, m.material, m.count); f.instanceMatrix = m.instanceMatrix; m.computeBoundingSphere(); m.computeBoundingBox(); f.boundingSphere = m.boundingSphere; f.boundingBox = m.boundingBox; f.receiveShadow = m.receiveShadow; f.castShadow = m.castShadow; f.userData = { ...m.userData }; f.visible = false;
  const c = m.boundingSphere!, d = AWAY + c.radius; m.userData.span = [c.center.x, c.center.z, 0, d]; f.userData.span = [c.center.x, c.center.z, d, 1e6]; return f;
}
