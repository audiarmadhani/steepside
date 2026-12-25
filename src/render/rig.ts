import { Bone, BufferAttribute, BufferGeometry, Matrix4, Quaternion, Skeleton, Vector3 } from "three";

export interface RigData { bones: string[]; heads: Vector3[]; tails: Vector3[]; parts: Map<string, BufferGeometry>; sole: number }
interface Header { bones: { name: string; head: number[]; tail: number[] }[]; parts: { name: string; vertices: number; indices: number; position: number; normal: number; uv: number; joints: number; weights: number; index: number }[] }

/** Reads what tools/build-riders.mjs wrote. */
export async function loadRig(url: string): Promise<RigData> {
  const r = await fetch(url), buf = await new Response(r.body!.pipeThrough(new DecompressionStream("gzip"))).arrayBuffer(), n = new DataView(buf).getUint32(0, true), head = JSON.parse(new TextDecoder().decode(new Uint8Array(buf, 4, n))) as Header, base = 4 + n, parts = new Map<string, BufferGeometry>();
  let sole = 0;
  for (const p of head.parts) {
    const g = new BufferGeometry(), f = (o: number, k: number) => new BufferAttribute(new Float32Array(buf.slice(base + o, base + o + p.vertices * k * 4)), k);
    g.setAttribute("position", f(p.position, 3)); g.setAttribute("normal", f(p.normal, 3)); g.setAttribute("uv", f(p.uv, 2));
    g.setAttribute("skinIndex", new BufferAttribute(new Uint8Array(buf.slice(base + p.joints, base + p.joints + p.vertices * 4)), 4)); g.setAttribute("skinWeight", f(p.weights, 4));
    g.setIndex(new BufferAttribute(new Uint32Array(buf.slice(base + p.index, base + p.index + p.indices * 4)), 1)); parts.set(p.name, g);
    if (p.name.startsWith("shoes")) { g.computeBoundingBox(); sole = Math.min(sole, g.boundingBox!.min.y); }
  }
  return { bones: head.bones.map((b) => b.name), heads: head.bones.map((b) => new Vector3(...b.head)), tails: head.bones.map((b) => new Vector3(...b.tail)), parts, sole };
}

const v = () => new Vector3(), q = () => new Quaternion();
const M = new Matrix4(), X = v(), Y = v(), Z = v();
/** The rotation whose first axis runs along `dir` with `hinge` across it. */
function frame(dir: Vector3, hinge: Vector3, out: Quaternion) {
  X.copy(dir).normalize(); Z.copy(hinge).addScaledVector(X, -hinge.dot(X)).normalize(); Y.crossVectors(Z, X); return out.setFromRotationMatrix(M.makeBasis(X, Y, Z));
}

interface Limb { a: number; b: number; c: number; l1: number; l2: number; inv1: Quaternion; inv2: Quaternion }

/** Bones without a hierarchy: each gets a position and a rotation in rider space, worked out here. */
export class Rig {
  readonly skeleton: Skeleton; readonly p: Vector3[]; readonly q: Quaternion[]; readonly at: Record<string, number> = {};
  private legs: Limb[]; private arms: Limb[]; readonly palm: Vector3[]; readonly hipY: number; readonly legLength: number; readonly ankleUp: number;
  constructor(readonly data: RigData) {
    data.bones.forEach((b, i) => { this.at[b] = i; });
    const bones = data.heads.map((h) => { const b = new Bone(); b.position.copy(h); b.matrixAutoUpdate = true; return b; });
    this.skeleton = new Skeleton(bones, data.heads.map((h) => new Matrix4().makeTranslation(-h.x, -h.y, -h.z)));
    const parent = (b: string): string => { const [n, s] = b.split("."), f = /^f(\d)(\d)$/.exec(n); return f ? (f[2] === "1" ? `hand.${s}` : `f${f[1]}${+f[2] - 1}.${s}`) : ({ spine1: "hips", spine2: "spine1", chest: "spine2", neck: "chest", head: "neck", clav: "chest", arm: `clav.${s}`, bicep: `arm.${s}`, fore: `bicep.${s}`, wrist: `fore.${s}`, hand: `wrist.${s}`, thigh: "hips", shin: `thigh.${s}`, foot: `shin.${s}`, toe: `foot.${s}` } as Record<string, string>)[n]; };
    this.from = data.bones.map((b, i) => (i ? this.at[parent(b)] : 0));
    this.p = data.heads.map((h) => h.clone()); this.q = data.heads.map(() => q());
    const limb = (a: string, b: string, c: string, hinge: (d: Vector3) => Vector3): Limb => {
      const A = data.heads[this.at[a]], B = data.heads[this.at[b]], C = data.heads[this.at[c]], d1 = B.clone().sub(A), d2 = C.clone().sub(B);
      return { a: this.at[a], b: this.at[b], c: this.at[c], l1: d1.length(), l2: d2.length(), inv1: frame(d1, hinge(d1), q()).invert(), inv2: frame(d2, hinge(d2), q()).invert() };
    };
    // Knees fold backwards about the side axis, elbows fold forwards.
    this.legs = ["L", "R"].map((s) => limb(`thigh.${s}`, `shin.${s}`, `foot.${s}`, () => new Vector3(1, 0, 0)));
    this.arms = ["L", "R"].map((s) => limb(`arm.${s}`, `fore.${s}`, `hand.${s}`, (d) => new Vector3().crossVectors(d, new Vector3(0, 0, 1))));
    this.palm = ["L", "R"].map((s) => { const w = data.heads[this.at[`hand.${s}`]], i = data.heads[this.at[`f21.${s}`]], k = data.heads[this.at[`f51.${s}`]]; const n = i.clone().sub(w).cross(k.clone().sub(w)).normalize(); return s === "L" ? n.negate() : n; });
    this.hipY = data.heads[this.at["thigh.L"]].y; this.legLength = this.legs[0].l1 + this.legs[0].l2; this.ankleUp = data.heads[this.at["foot.L"]].y - data.sole;
  }
  /** Shoulder to wrist with the arm straight. */
  reach(side: 0 | 1) { const l = this.arms[side]; return l.l1 + l.l2; }
  /** The turn that points the hand along `dir` with the palm towards `palm`. */
  hold(side: 0 | 1, dir: Vector3, palm: Vector3, out: Quaternion) {
    const s = side ? "R" : "L", d = this.rest(`f31.${s}`).clone().sub(this.rest(`hand.${s}`)), was = frame(d, new Vector3().crossVectors(d, this.palm[side]), q()).invert(); return frame(dir, new Vector3().crossVectors(dir, palm), out).multiply(was);
  }
  /** From the wrist to where an edge lies in a closed hand: at the root of the fingers, `off` metres out from the bones. */
  crook(side: 0 | 1, turn: Quaternion, off: number, out: Vector3) {
    const s = side ? "R" : "L"; return out.copy(this.rest(`f31.${s}`)).add(this.rest(`f41.${s}`)).multiplyScalar(0.5).sub(this.rest(`hand.${s}`)).addScaledVector(this.palm[side], off).applyQuaternion(turn);
  }
  rest(name: string) { return this.data.heads[this.at[name]]; }

  /** Places a bone at the end of another, which has been placed already. */
  hang(name: string, from: string, turn: Quaternion) {
    const i = this.at[name], k = this.at[from]; this.q[i].copy(turn); this.p[i].copy(this.data.heads[i]).sub(this.data.heads[k]).applyQuaternion(this.q[k]).add(this.p[k]);
  }

  /** The way each elbow and knee points now, and how far it may swing round in this step. Without it they snap over when the wanted way passes behind the limb. */
  private bent = [v(), v(), v(), v()]; swing = Infinity;
  private solve(l: Limb, target: Vector3, pole: Vector3, flip: number, which: number) {
    const A = this.p[l.a], d = this.t1.copy(target).sub(A); let r = d.length(); const max = (l.l1 + l.l2) * 0.998; if (r > max) { d.multiplyScalar(max / r); r = max; target.copy(A).add(d); }
    if (r < 0.12) r = 0.12;
    const u = this.t2.copy(d).normalize(), n = this.t3.copy(pole).addScaledVector(u, -pole.dot(u)); if (n.lengthSq() < 1e-6) n.set(0, 0, 1).addScaledVector(u, -u.z); n.normalize();
    const was = this.bent[which]; if (this.swing < 3) { was.addScaledVector(u, -was.dot(u)); if (was.lengthSq() > 1e-4) { was.normalize(); const turn = Math.atan2(this.t4.crossVectors(was, n).dot(u), was.dot(n)); if (Math.abs(turn) > this.swing) n.copy(was).applyAxisAngle(u, Math.sign(turn) * this.swing).normalize(); } } was.copy(n);
    const cos = Math.max(-1, Math.min(1, (l.l1 * l.l1 + r * r - l.l2 * l.l2) / (2 * l.l1 * r))), sin = Math.sqrt(1 - cos * cos);
    const B = this.p[l.b].copy(A).addScaledVector(u, cos * l.l1).addScaledVector(n, sin * l.l1); this.p[l.c].copy(target);
    const hinge = this.t4.crossVectors(u, n).normalize().multiplyScalar(flip);
    this.q[l.a].copy(frame(this.t5.copy(B).sub(A), hinge, this.qa)).multiply(l.inv1); this.q[l.b].copy(frame(this.t5.copy(target).sub(B), hinge, this.qa)).multiply(l.inv2);
  }
  private t1 = v(); private t2 = v(); private t3 = v(); private t4 = v(); private t5 = v(); private qa = q(); private qb = q();
  /** The circle a knee can lie on for a foot at `ankle`: its middle, its size, and the two directions that span it, the first towards `pole`. */
  knee(side: 0 | 1, ankle: Vector3, pole: Vector3, mid: Vector3, n: Vector3, m: Vector3): number {
    const l = this.legs[side], A = this.p[l.a], u = this.t1.copy(ankle).sub(A), r = Math.min(Math.max(u.length(), 0.12), (l.l1 + l.l2) * 0.998); u.normalize(); n.copy(pole).addScaledVector(u, -pole.dot(u)).normalize(); m.crossVectors(u, n);
    const cos = Math.max(-1, Math.min(1, (l.l1 * l.l1 + r * r - l.l2 * l.l2) / (2 * l.l1 * r))); mid.copy(A).addScaledVector(u, cos * l.l1); return Math.sqrt(1 - cos * cos) * l.l1;
  }
  /** Turns every bone part of the way back to how it was, and hangs them all together again so that nothing stretches. */
  blend(was: readonly Quaternion[], k: number) {
    const { p, q: Q } = this; for (let i = 0; i < Q.length; i++) Q[i].slerp(was[i], k); for (let i = 1; i < p.length; i++) { const f = this.from[i]; p[i].copy(this.data.heads[i]).sub(this.data.heads[f]).applyQuaternion(Q[f]).add(p[f]); }
  }
  private from: number[] = [];

  leg(side: 0 | 1, ankle: Vector3, knee: Vector3, foot: Quaternion, toes = 0) {
    const s = side ? "R" : "L"; this.solve(this.legs[side], ankle, knee, -1, side); this.q[this.at[`foot.${s}`]].copy(foot); this.hang(`toe.${s}`, `foot.${s}`, toes ? this.qa.setFromAxisAngle(this.t1.set(1, 0, 0), -toes).premultiply(foot) : foot);
  }
  /** `turn` overrides how the hand is held; without it the hand follows the forearm. */
  arm(side: 0 | 1, wrist: Vector3, elbow: Vector3, curl: number, turn?: Quaternion, amount = 1) {
    const s = side ? "R" : "L", l = this.arms[side], fore = this.at[`fore.${s}`], wr = this.at[`wrist.${s}`], hand = this.at[`hand.${s}`];
    // The collarbone goes part of the way, and the twist is shared between shoulder and elbow so sleeves don't wring.
    const clav = this.at[`clav.${s}`], rest = this.t1.copy(this.data.heads[l.b]).sub(this.data.heads[l.a]).normalize(), lift = new Quaternion().setFromUnitVectors(rest.clone().applyQuaternion(this.q[clav]), this.t2.copy(wrist).sub(this.p[l.a]).normalize());
    this.q[clav].premultiply(new Quaternion().slerp(lift, 0.16)); this.hang(`arm.${s}`, `clav.${s}`, this.q[clav]); this.solve(l, wrist, elbow, 1, 2 + side);
    const way = this.p[l.b].clone().sub(this.p[l.a]).normalize(), plain = new Quaternion().setFromUnitVectors(rest.copy(this.data.heads[l.b]).sub(this.data.heads[l.a]).normalize().applyQuaternion(this.q[clav]), way).multiply(this.q[clav]), low = this.at[`bicep.${s}`];
    // The half at the elbow folds as a clean hinge, the half at the shoulder keeps most of the twist out of the armpit.
    this.q[low].copy(this.q[l.a]); this.q[l.a].slerp(plain, 0.8); this.p[low].copy(this.data.heads[low]).sub(this.data.heads[l.a]).applyQuaternion(this.q[l.a]).add(this.p[l.a]);
    this.q[hand].copy(this.q[fore]); if (turn) this.q[hand].slerp(turn, amount);
    this.q[wr].copy(this.q[fore]).slerp(this.q[hand], 0.45);
    // The wrist half of the forearm turns with the hand but stays in line with the arm.
    const along = this.t5.copy(this.p[hand]).sub(this.p[fore]).normalize(), was = this.t4.copy(this.data.heads[hand]).sub(this.data.heads[fore]).normalize().applyQuaternion(this.q[wr]); this.q[wr].premultiply(this.qb.setFromUnitVectors(was, along));
    this.p[wr].copy(this.data.heads[wr]).sub(this.data.heads[fore]).applyQuaternion(this.q[fore]).add(this.p[fore]);
    for (let f = 1; f <= 5; f++) {
      const base = this.at[`f${f}1.${s}`], dir = this.t1.copy(this.data.tails[base]).sub(this.data.heads[base]).normalize(), axis = this.t2.crossVectors(dir, this.palm[side]).normalize(); const spread = f === 1 ? 0.45 : 0.85 + f * 0.06;
      let from = `hand.${s}`; const turnBy = this.qb.setFromAxisAngle(axis, curl * spread), acc = this.qa.copy(this.q[hand]);
      for (let k = 1; k <= 3; k++) { acc.multiply(turnBy); this.hang(`f${f}${k}.${s}`, from, acc); from = `f${f}${k}.${s}`; }
    }
  }
  commit() { this.skeleton.bones.forEach((b, i) => { b.position.copy(this.p[i]); b.quaternion.copy(this.q[i]); }); }
}
