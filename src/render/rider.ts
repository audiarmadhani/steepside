import { BackSide, Color, DoubleSide, Euler, Group, type Material, Matrix4, Mesh, MeshPhysicalMaterial, MeshStandardMaterial, Quaternion, RepeatWrapping, SkinnedMesh, SphereGeometry, SRGBColorSpace, type Texture, TextureLoader, TorusGeometry, Vector2, Vector3, Vector4 } from "three";
import { clamp, ease, mix, smooth } from "../sim/math";
import { Board, DECK, lift, NOSE, outline } from "./board";
import { lit } from "./lit";
import { loadRig, Rig, type RigData } from "./rig";

export interface Outfit { wear: string; shoes: "shoe_a" | "shoe_b"; hair: string; helmet?: string; board: string; wheels: string; hairTint?: number }
export const OUTFITS: Record<string, Outfit> = {
  juno: { wear: "wear_juno", shoes: "shoe_a", hair: "ponytail01", helmet: "#ded6c4", board: "#b5562f", wheels: "#e8c37a" },
  teo: { wear: "wear_teo", shoes: "shoe_b", hair: "short02", board: "#48524a", wheels: "#c84a34" },
  marlow: { wear: "wear_marlow", shoes: "shoe_a", hair: "afro01", board: "#c69a45", wheels: "#f0eadb" },
  ines: { wear: "wear_ines", shoes: "shoe_b", hair: "braid01", helmet: "#27434f", board: "#27434f", wheels: "#d9784f" },
  dov: { wear: "wear_dov", shoes: "shoe_b", hair: "short04", helmet: "#8c2f27", board: "#8c2f27", wheels: "#7fa3a0" },
};

const loader = new TextureLoader(), cache = new Map<string, Promise<Texture>>();
const tex = (name: string, colour = true) => { let t = cache.get(name); if (!t) { t = loader.loadAsync(`${import.meta.env.BASE_URL}tex/${name}.webp`).then((x) => { if (colour) x.colorSpace = SRGBColorSpace; x.anisotropy = 8; x.wrapS = x.wrapT = RepeatWrapping; return x; }); cache.set(name, t); } return t; };
const rigs = new Map<string, Promise<RigData>>();

/** What the body should be doing. Everything here is blended over time, so poses flow into one another. */
export interface Stance {
  crouch: number; hipYaw: number; chestYaw: number; headYaw: number; bend: number; side: number; hipZ: number; hipX: number; hipUp: number;
  handL: Vector3; handR: Vector3; curlL: number; curlR: number; feetUp: number; feetIn: number; pushing: number; headPitch: number;
  /** Both arms thrown straight back, like a cartoon ninja running. */
  trail: number;
  /** Standing at ease, arms hanging; and standing beside the board with a hand on it. */
  rest: number; hold: number;
}
const stance = (): Stance => ({ crouch: 0.25, hipYaw: 0.45, chestYaw: 0.75, headYaw: 1.35, bend: 0.25, side: 0, hipZ: 0, hipX: 0, hipUp: 0, handL: new Vector3(), handR: new Vector3(), curlL: 0.35, curlR: 0.35, feetUp: 0, feetIn: 0, pushing: 0, headPitch: 0, trail: 0, rest: 0, hold: 0 });

/** The part of a skater the picture needs. The game, the ghost and the replay all provide this. */
export interface Look {
  mode: "ground" | "air" | "grind" | "bail" | "idle"; speed: number; steer: number; lean: number; crouch: number; tuck: number; slide: number; slip: number; spin: number; flipRoll: number; flipYaw: number; flipT: number;
  grab: string; grabTo: string; grabHand: string; grabIn: number; balance: number; manual: boolean; vy: number; air: number; push: number; shove: number; shoveSide: number; stagger: number; staggerSide: number; grindKind: number; bob: number; hit: number; cheer: number;
  /** 0 to 1: standing beside the board, which is held upright with its painted side to the front. */
  hold?: number;
  /** 1 fading to 0: getting up again after a fall. */
  rise?: number;
}
export const idleLook = (): Look => ({ mode: "idle", speed: 0, steer: 0, lean: 0, crouch: 0.2, tuck: 0, slide: 0, slip: 0, spin: 0, flipRoll: 0, flipYaw: 0, flipT: 0, grab: "", grabTo: "", grabHand: "", grabIn: 0, balance: 0, manual: false, vy: 0, air: 0, push: 0, shove: 0, shoveSide: 0, stagger: 0, staggerSide: 0, grindKind: 0, bob: 0, hit: 0, cheer: 0, hold: 0, rise: 0 });

const Yaxis = new Vector3(0, 1, 0), e = new Euler();
export class Rider {
  /** Moves with the ground. `body` leans inside it. */
  readonly group = new Group(); readonly body = new Group(); readonly board: Board; readonly rig: Rig; readonly meshes: Mesh[] = [];
  private s = stance(); private g = stance(); private t = 0; private wind = { value: 0 }; private dye = { value: new Vector4() }; private land = 0; private rose = 0;
  readonly helmetMesh: Mesh | null = null; private helmet: Group | null = null; private readonly size: number;

  private constructor(data: RigData, mats: Map<string, Material>, readonly outfit: Outfit, wind: { value: number }) {
    this.wind = wind; this.rig = new Rig(data); this.size = data.heads[this.rig.at.head].y / 1.5; this.board = new Board(outfit.board, outfit.wheels); this.group.add(this.body); this.body.add(this.board.group);
    for (const b of this.rig.skeleton.bones) this.body.add(b);
    for (const [name, g] of data.parts) { const m = new SkinnedMesh(g, mats.get(name)!); m.bind(this.rig.skeleton, new Matrix4()); m.frustumCulled = false; m.castShadow = !/eye/.test(name); m.receiveShadow = true; this.body.add(m); this.meshes.push(m); }
    if (outfit.helmet) { this.helmet = this.makeHelmet(outfit.helmet); this.body.add(this.helmet); }
    this.settle(idleLook());
  }

  static async load(id: string): Promise<Rider> {
    const o = OUTFITS[id]; let r = rigs.get(id); if (!r) { r = loadRig(`${import.meta.env.BASE_URL}riders/${id}.bin`); rigs.set(id, r); }
    const [data, skin, wear, wearN, shoe, hair, brow, lash, eye] = await Promise.all([r, tex(`skin_${id}`), tex(o.wear), tex(`${o.wear}_n`, false), tex(o.shoes), tex(`hair_${o.hair}`), tex("eyebrow"), tex("eyelash"), tex("eye")]);
    const wind = { value: 0 }, dye = { value: new Vector4(1, 1, 1, 0) }, mats = new Map<string, Material>();
    for (const n of data.parts.keys()) {
      if (n === "body") mats.set(n, lit(new MeshPhysicalMaterial({ map: skin, roughness: 0.52, sheen: 0.25, sheenRoughness: 0.5, sheenColor: new Color(0.9, 0.45, 0.3) }), { key: "skin", surface: `
        // Light bleeding through thin skin, seen when the sun is behind.
        float back = pow(clamp(dot(normalize(gWorld - cameraPosition), ${"vec3(0.2178,0.2504,-0.9433)"}), 0.0, 1.0), 3.0); gGlow += diffuseColor.rgb * vec3(0.5, 0.13, 0.05) * back * 0.35 * stillSun(gWorld, vec3(0.0, 1.0, 0.0)); gRough = 0.46;` }));
      // A base layer under the clothes, so bending never bares a back.
      else if (n === "base") mats.set(n, lit(new MeshStandardMaterial({ color: 0x1b1d22, roughness: 0.92 }), { key: "plain" }));
      else if (n.startsWith("shoes")) mats.set(n, lit(new MeshStandardMaterial({ map: shoe, roughness: 0.72, side: DoubleSide }), { key: "shoe" }));
      else if (n === o.hair) mats.set(n, lit(new MeshPhysicalMaterial({ map: hair, roughness: 0.48, alphaTest: 0.42, side: DoubleSide, sheen: 0.6, sheenRoughness: 0.35, sheenColor: new Color(0.7, 0.5, 0.35) }), { key: "hair" }));
      else if (n === "low-poly") mats.set(n, lit(new MeshPhysicalMaterial({ map: eye, roughness: 0.08, clearcoat: 1, clearcoatRoughness: 0.02 }), { key: "eye" }));
      else if (n.startsWith("eye")) mats.set(n, new MeshStandardMaterial({ map: n.startsWith("eyebrow") ? brow : lash, transparent: true, roughness: 0.9, depthWrite: false, side: DoubleSide, polygonOffset: true, polygonOffsetFactor: -2 }));
      else mats.set(n, lit(new MeshPhysicalMaterial({ map: wear, normalMap: wearN, normalScale: new Vector2(1.25, 1.25), roughness: 0.88, side: DoubleSide, sheen: 0.5, sheenRoughness: 0.8, sheenColor: new Color(0.45, 0.43, 0.4) }), { key: "cloth", uniforms: { uWind: wind, uDye: dye }, vertexHead: "uniform float uWind; varying vec2 vCloth;",
        // Loose cloth flutters in the wind of your own speed: most over the back and hem, not at all at cuffs and knees.
        vertexBody: `vCloth = uv; { float loose = smoothstep(0.86, 1.05, position.y) * smoothstep(1.42, 1.2, position.y) * smoothstep(0.36, 0.2, abs(position.x)); float f = sin(position.y * 31.0 + position.x * 13.0 + uTime * 27.0) + 0.6 * sin(position.x * 41.0 - position.y * 19.0 - uTime * 39.0); transformed += objectNormal * loose * uWind * (0.0045 * f + 0.012 * smoothstep(0.02, -0.08, position.z)); }`,
        head: "varying vec2 vCloth; uniform vec4 uDye;", surface: `float ink = dot(diffuseColor.rgb, vec3(0.3, 0.59, 0.11)); diffuseColor.rgb = mix(diffuseColor.rgb, uDye.rgb * (0.28 + 1.5 * sqrt(ink)), uDye.w); vec2 w = vCloth * 620.0; float weave = sin(w.x * 6.2832) * sin(w.y * 6.2832); float near = smoothstep(5.0, 1.2, length(vViewPosition)); diffuseColor.rgb *= 1.0 + weave * 0.09 * near; gRough = 0.86 + weave * 0.05;` }));
    }
    const rider = new Rider(data, mats, o, wind); rider.dye = dye; return rider;
  }

  /** Other colours for the clothes (null keeps their own) and the board. */
  dress(kit: string | null, deck: string | null, wheels: string | null) { const c = new Color(kit ?? "#ffffff"); this.dye.value.set(c.r, c.g, c.b, kit ? 0.86 : 0); this.board.paint(deck ?? this.outfit.board, wheels ?? this.outfit.wheels); }

  private makeHelmet(colour: string): Group {
    const h = new Group(), shell = new SphereGeometry(1, 40, 28), p = shell.attributes.position; const v = new Vector3();
    for (let i = 0; i < p.count; i++) { v.fromBufferAttribute(p, i); const ridge = Math.abs(v.x) < 0.75 && v.y > 0.1 ? 0.03 * (Math.cos(v.x * 14) * 0.5 + 0.5) * smooth(0.1, 0.5, v.y) : 0; v.multiplyScalar(1 + ridge); const cut = -0.18 - 0.22 * smooth(0.2, -0.7, v.z) + 0.24 * smooth(0.35, 0.95, v.z); if (v.y < cut) { v.x *= 0.985; v.z *= 0.985; v.y = cut; } p.setXYZ(i, v.x, v.y, v.z); }
    shell.computeVertexNormals(); const m = new Mesh(shell, lit(new MeshPhysicalMaterial({ color: colour, roughness: 0.34, clearcoat: 1, clearcoatRoughness: 0.08 }), { key: "helmet", vertexHead: "varying vec3 vB;", vertexBody: "vB = position;", head: "varying vec3 vB;", surface: `for (int i = -1; i <= 1; i++) { vec2 c = vec2(float(i) * 0.36, 0.0); vec2 q = vec2(vB.x - c.x, abs(vB.z + 0.06) - 0.32); if (vB.y > 0.3 && length(vec2(q.x * 2.4, max(q.y, 0.0) * 1.0 + min(q.y + 0.2, 0.0))) < 0.13) { diffuseColor.rgb = vec3(0.012); gRough = 0.9; } } if (abs(vB.x) < 0.045 && vB.y > -0.1) diffuseColor.rgb *= 0.35;` }));
    m.scale.set(0.094, 0.106, 0.117).multiplyScalar(this.size); m.position.set(0, 0.1 * this.size, 0.016 * this.size); const inner = new Mesh(shell, new MeshStandardMaterial({ color: 0x0c0c0e, roughness: 1, side: BackSide })); inner.scale.copy(m.scale).multiplyScalar(0.97); inner.position.copy(m.position);
    const strap = new Mesh(new TorusGeometry(0.083 * this.size, 0.0055, 6, 40, Math.PI), new MeshStandardMaterial({ color: 0x141416, roughness: 0.8 })); strap.rotation.set(0, 0, Math.PI); strap.scale.y = 1.2; strap.position.set(0, 0.06 * this.size, 0.022 * this.size);
    for (const x of [m, inner, strap]) { x.castShadow = x.receiveShadow = true; h.add(x); } return h;
  }

  /** Works out the pose this look asks for. Local space: -Z is ahead, the rider stands side-on facing +X. */
  private aim(l: Look, g: Stance) {
    const air = l.mode === "air", grind = l.mode === "grind", breathe = Math.sin(this.t * 1.7) * 0.012;
    g.crouch = clamp(0.12 + l.crouch * 0.72 + this.land * 0.4, 0, 1); g.hipYaw = 0.5; g.chestYaw = 0.72; g.headYaw = 1.42; g.bend = 0.22 + g.crouch * 0.52; g.side = 0; g.hipZ = 0.02; g.hipX = -0.03 - g.crouch * 0.09; g.hipUp = breathe; g.feetUp = g.feetIn = 0; g.curlL = g.curlR = 0.34; g.pushing = 0; g.headPitch = 0.02; g.trail = 0; g.rest = l.mode === "idle" ? 1 : 0; g.hold = clamp(l.hold ?? 0, 0, 1);
    // Hands, relative to the chest: x out in front of the body, y up, z towards the tail.
    g.handL.set(0.17, -0.3 + breathe, -0.5); g.handR.set(0.1, -0.36 - breathe, 0.44);
    const s = l.steer * smooth(1, 7, l.speed); g.handL.y += 0.1 * Math.abs(s); g.handL.z -= 0.06 * Math.abs(s); g.handR.y += 0.16 * Math.abs(s); g.handR.z += 0.05 * Math.abs(s); g.crouch += Math.abs(s) * 0.12; g.side += s * 0.05; g.bend += s * 0.13;
    if (l.tuck > 0.01) { const k = l.tuck; g.crouch = mix(g.crouch, 0.8, k); g.hipYaw = mix(g.hipYaw, 1.0, k); g.chestYaw = mix(g.chestYaw, 1.32, k); g.bend = mix(g.bend, 1.24, k); g.hipZ = mix(g.hipZ, 0.1, k); g.handL.lerp(P1.set(-0.13, -0.33, -0.17), k); g.handR.lerp(P1.set(-0.13, -0.33, 0.17), k); g.curlL = g.curlR = mix(0.34, 0.85, k); g.headPitch = mix(g.headPitch, -0.72, k); }
    if (l.mode === "ground" && !l.manual) { const k = (g.trail = smooth(5, 10, l.speed) * (1 - Math.min(1, Math.abs(l.slide) * 1.6)) * (1 - Math.min(1, l.stagger * 1.5)) * (l.push > 0.001 || l.shove > 0.01 ? 0 : 1)); g.crouch = mix(g.crouch, Math.max(g.crouch, 0.42), k); g.hipYaw = mix(g.hipYaw, 0.98, k); g.chestYaw = mix(g.chestYaw, 1.34, k); g.bend = mix(g.bend, 1.0 + l.tuck * 0.24, k); g.hipZ = mix(g.hipZ, 0.07, k); g.headPitch = mix(g.headPitch, -0.5 - l.tuck * 0.22, k); g.curlL = g.curlR = mix(g.curlL, 0.12, k); }
    const sl = Math.abs(l.slide); if (sl > 0.02) { g.crouch = mix(g.crouch, 0.95, sl); g.side += l.slide * 0.1; g.bend = mix(g.bend, 0.72, sl); g.handR.lerp(P1.set(l.slide > 0 ? 0.42 : -0.32, -0.62, 0.3), sl); g.handL.lerp(P1.set(0.2, 0.16, -0.52), sl); g.curlR = mix(g.curlR, 0.12, sl); }
    if (l.mode === "ground" && l.crouch > 0.7 && l.tuck < 0.4) { const k = smooth(0.7, 1, l.crouch); g.handL.lerp(P1.set(0.05, -0.42, -0.3), k); g.handR.lerp(P1.set(-0.12, -0.34, 0.42), k); }
    if (air) { const up = smooth(3, -4, l.vy); g.crouch = 0.42 + 0.25 * (1 - up); g.bend = 0.46; g.handL.set(0.12, 0.06 - up * 0.12, -0.56); g.handR.set(0.02, 0.1 - up * 0.14, 0.54); g.chestYaw = 0.6; if (l.flipT > 0) { const k = Math.sin(clamp(l.flipT, 0, 1) * Math.PI); g.feetUp = 0.2 * k; g.crouch = 0.66; g.feetIn = 0.05 * k; } }
    if (l.grabIn > 0.02) { g.crouch = mix(g.crouch, 0.72, l.grabIn); g.bend = mix(g.bend, 0.85, l.grabIn); if (l.grabHand === "R") g.handL.lerp(P1.set(0.1, 0.32, -0.5), l.grabIn); else g.handR.lerp(P1.set(-0.02, 0.36, 0.46), l.grabIn);
      const [hipYaw, chestYaw, bend, side, hipZ] = HOLDS[`${l.grabHand}${l.grabTo}`] ?? HOLDS.Rtoe, k = l.grabIn; g.hipYaw = mix(g.hipYaw, hipYaw, k); g.chestYaw = mix(g.chestYaw, chestYaw, k); g.bend = mix(g.bend, bend, k); g.side = mix(g.side, side, k); g.hipZ = mix(g.hipZ, hipZ, k); if (l.grabHand === "R") g.curlR = mix(g.curlR, 0.74, k); else g.curlL = mix(g.curlL, 0.74, k); }
    if (grind || l.manual) { g.crouch = 0.42 + 0.1 * Math.abs(l.balance); g.handL.set(0.12, 0.05 + l.balance * 0.24, -0.58); g.handR.set(0.02, 0.05 - l.balance * 0.24, 0.56); g.bend = 0.36 + l.balance * 0.2; if (l.manual) g.hipZ = 0.13; }
    if (l.push > 0.001) { const k = Math.sin(l.push * Math.PI); g.pushing = l.push; g.crouch = mix(g.crouch, 0.5, k); g.hipYaw = mix(g.hipYaw, 1.2, k); g.chestYaw = mix(g.chestYaw, 1.3, k); g.bend = mix(g.bend, 0.5, k); g.headPitch = mix(g.headPitch, -0.16, k); g.hipZ -= 0.13 * k; g.handL.lerp(P1.set(0.2, -0.3, -0.05), k); g.handR.lerp(P1.set(0.3, -0.15, 0.2), k); }
    if (l.shove > 0.01) { const k = Math.sin(clamp(l.shove, 0, 1) * Math.PI); const right = l.shoveSide > 0; g.chestYaw += k * 0.25; (right ? g.handR : g.handL).lerp(right ? P1.set(0.72, -0.02, 0.05) : P1.set(-0.2, -0.02, -0.72), k); g.curlL = g.curlR = 0.15; }
    if (l.stagger > 0.01) { const k = l.stagger; g.bend += 0.25 * k * l.staggerSide; g.handL.y += 0.45 * k; g.handR.y += 0.4 * k; g.handR.x += 0.2 * k * Math.sin(this.t * 19); }
    if (l.mode === "idle") { g.crouch = 0.06; g.bend = 0.07; g.curlL = g.curlR = 0.2; g.hipYaw = 0.25; g.chestYaw = 0.4; g.headYaw = 0.9 + Math.sin(this.t * 0.4) * 0.25; g.handL.set(0.12, -0.5 + breathe, -0.31); g.handR.set(0.02, -0.5 + breathe, 0.33); g.hipZ = 0.02 + Math.sin(this.t * 0.7) * 0.012; }
    if (g.hold > 0) { const k = g.hold; g.crouch = mix(g.crouch, 0.03, k); g.bend = mix(g.bend, 0.04, k); g.hipYaw = mix(g.hipYaw, 1.2, k); g.chestYaw = mix(g.chestYaw, 1.3, k); g.headYaw = mix(g.headYaw, 1.42 + Math.sin(this.t * 0.4) * 0.12, k); g.hipZ = mix(g.hipZ, 0, k); g.hipX = mix(g.hipX, -0.05, k); g.handL.lerp(P1.set(-0.33, -0.5 + breathe, -0.02), k); const mid = Math.sin(k * Math.PI); g.crouch += 0.24 * mid; g.handL.x -= 0.16 * mid; g.handL.z -= 0.22 * mid; g.handL.y += 0.1 * mid; g.handR.z += 0.08 * mid; }
    if ((l.rise ?? 0) > 0) { const k = smooth(0, 1, l.rise!); g.crouch = mix(g.crouch, 1, k); g.hipUp -= 0.13 * k; g.hipYaw = mix(g.hipYaw, 0.55, k); g.chestYaw = mix(g.chestYaw, 0.8, k); g.bend = mix(g.bend, 1.05, k); g.side = mix(g.side, 0.28, k); g.headPitch = mix(g.headPitch, -0.45, k); g.trail *= 1 - Math.min(1, l.rise! * 4); g.handL.lerp(P1.set(0.25, -0.3, -0.42), k); g.curlR = mix(g.curlR, 0.2, k); }
    if (l.cheer > 0.01) { const k = l.cheer; g.crouch = mix(g.crouch, 0.1, k); g.bend = mix(g.bend, -0.05, k); g.handL.lerp(P1.set(0.12, 0.52 + Math.sin(this.t * 9) * 0.05, -0.3), k); g.handR.lerp(P1.set(0.12, 0.5 + Math.sin(this.t * 9 + 1) * 0.05, 0.3), k); g.curlL = g.curlR = 1.1; }
  }

  settle(l: Look) { this.aim(l, this.g); const { handL, handR } = this.s; Object.assign(this.s, this.g, { handL: handL.copy(this.g.handL), handR: handR.copy(this.g.handR) }); this.jump = true; this.solve(l); this.jump = false; }

  update(l: Look, dt: number) {
    this.t += dt; this.dt = dt; this.land = Math.max(ease(this.land, 0, 5, dt), clamp(l.hit * 0.07, 0, 1)); this.wind.value = smooth(4, 24, l.speed) * (0.8 + 0.2 * Math.sin(this.t * 3));
    this.aim(l, this.g); const a = this.s, b = this.g, quick = l.mode === "air" || l.shove > 0 || (l.rise ?? 0) > 0 ? 15 : 9;
    // A fall ends in a pose of its own, so getting up starts there at once instead of easing down to it.
    const rise = l.rise ?? 0; if (rise > this.rose + 0.3) { this.rose = rise; this.settle(l); return; } this.rose = rise;
    for (const k of ["crouch", "hipYaw", "chestYaw", "headYaw", "bend", "side", "hipZ", "hipX", "hipUp", "curlL", "curlR", "feetUp", "feetIn", "headPitch", "trail", "rest", "hold"] as const) a[k] = ease(a[k], b[k], k === "feetUp" ? 24 : quick, dt); a.pushing = b.pushing;
    const f = 1 - Math.exp(-quick * 0.85 * dt); a.handL.lerp(b.handL, f); a.handR.lerp(b.handR, f); this.solve(l);
  }

  /** Where the joints are now, for a body that is about to fall. Rider space. */
  joints(): Vector3[] { const { p, at } = this.rig; return JOINTS.map((n) => p[at[n]].clone()); }
  /** Poses the body from joints that are moved by something else. */
  limp(j: readonly Vector3[]) {
    const R = this.rig, at = R.at, basis = (left: Vector3, right: Vector3, low: Vector3, high: Vector3, out: Quaternion) => { const x = new Vector3().subVectors(left, right).normalize(), y = new Vector3().subVectors(high, low).normalize(), z = new Vector3().crossVectors(x, y).normalize(); y.crossVectors(z, x); return out.setFromRotationMatrix(new Matrix4().makeBasis(x, y, z)); };
    const hq = basis(j[9], j[10], j[0], j[1], R.q[at.hips]), cq = basis(j[3], j[4], j[0], j[1], Q2); R.p[at.hips].copy(j[0]); R.hang("spine1", "hips", Q3.copy(hq).slerp(cq, 0.4)); R.hang("spine2", "spine1", Q3.copy(hq).slerp(cq, 0.72)); R.hang("chest", "spine2", cq); const hd = Q4.copy(cq).premultiply(Q3.setFromUnitVectors(P1.set(0, 1, 0).applyQuaternion(cq), P2.subVectors(j[2], j[1]).normalize())); R.hang("neck", "chest", Q3.copy(cq).slerp(hd, 0.5)); R.hang("head", "neck", hd); if (this.helmet) { this.helmet.position.copy(R.p[at.head]); this.helmet.quaternion.copy(R.q[at.head]); }
    for (const side of [0, 1] as const) { const n = side ? "R" : "L"; R.hang(`thigh.${n}`, "hips", hq); const hip = R.p[at[`thigh.${n}`]], a = j[13 + side], k = new Vector3().copy(j[11 + side]).sub(P1.addVectors(hip, a).multiplyScalar(0.5)), fwd = new Vector3().copy(k).normalize(), y = new Vector3().subVectors(j[11 + side], a).normalize(), x = new Vector3().crossVectors(y, fwd).normalize(); if (x.lengthSq() < 0.5) x.set(1, 0, 0).applyQuaternion(hq); fwd.crossVectors(x, y); R.leg(side, a.clone(), k, new Quaternion().setFromRotationMatrix(new Matrix4().makeBasis(x, y, fwd)));
      R.hang(`clav.${n}`, "chest", cq); R.hang(`arm.${n}`, `clav.${n}`, cq); const h = j[7 + side].clone(), e2 = new Vector3().copy(j[5 + side]).sub(P1.addVectors(R.p[at[`arm.${n}`]], h).multiplyScalar(0.5)); R.arm(side, h, e2, 0.5); }
    R.commit(); this.body.position.y = 0; this.s.crouch = 0.6; this.s.hold = 0;
  }

  private solve(l: Look) {
    const { rig, s } = this, R = rig, at = R.at;
    // The board, with its own spin and flip underneath the rider.
    const bg = this.board.group, flat = l.mode === "grind" && l.grindKind < 3; bg.rotation.set(0, 0, 0); bg.position.set(0, 0, 0);
    const pitch = l.manual || (flat && l.grindKind === 1) ? 0.2 : flat && l.grindKind === 2 ? -0.18 : l.mode === "air" && l.flipT <= 0 ? clamp(l.vy * 0.045, -0.12, 0.26) * (1 - l.grabIn * 0.9) : 0;
    bg.rotation.order = "YXZ"; bg.rotation.set(pitch, l.flipYaw * Math.PI * 2 * l.flipT, l.flipRoll * Math.PI * 2 * l.flipT); if (l.flipT > 0) { bg.position.y = DECK * (1 - Math.cos(bg.rotation.z)) * 0.5 + 0.05 * Math.sin(l.flipT * Math.PI); }
    if (pitch) bg.position.y += Math.abs(Math.sin(pitch)) * 0.335; const tipped = bg.position.y;
    // Leaning tips the board about its middle, so all of it comes up until the low wheels stand on the road.
    const road = l.mode === "ground" ? 1 : 0; this.down = this.jump ? road : ease(this.down, road, 12, this.dt); this.body.position.y = 0.122 * this.down * Math.abs(Math.sin(l.lean * Math.cos(l.slip)));

    const turn = (yaw: number, bend: number, side: number, out: Quaternion) => out.setFromAxisAngle(Yaxis, Math.PI / 2 + yaw).multiply(Q1.setFromEuler(e.set(bend, 0, side, "XYZ")));
    const hq = R.q[at.hips], tall = R.hipY, low = mix(0.985, 0.5, clamp(s.crouch, 0, 1.05)), rest = R.rest("hips");
    turn(s.hipYaw, s.bend * 0.42, s.side * 0.5, hq); const cq = turn(s.chestYaw, s.bend, s.side, Q2);
    // Balance: as the back folds forwards the hips go back.
    R.p[at.hips].set(s.hipX - Math.sin(s.bend) * 0.13 * Math.cos(s.chestYaw), DECK * (1 - smooth(0.35, 0.95, s.hold)) + tall * low + s.hipUp + (rest.y - R.hipY), s.hipZ + Math.sin(s.bend) * 0.13 * Math.sin(s.chestYaw));
    R.hang("spine1", "hips", Q3.copy(hq).slerp(cq, 0.4)); R.hang("spine2", "spine1", Q3.copy(hq).slerp(cq, 0.72)); R.hang("chest", "spine2", cq);
    const look = turn(s.headYaw, s.headPitch + Math.max(0, s.bend - 0.35) * 0.32, 0, Q4); R.hang("neck", "chest", Q3.copy(cq).slerp(look, 0.42)); R.hang("head", "neck", look);
    if (this.helmet) { this.helmet.position.copy(R.p[at.head]); this.helmet.quaternion.copy(R.q[at.head]); }

    const held = s.hold > 0.001, down = held ? this.carry(s.hold) : 0, k = l.grabIn, grab = k > 0.02 ? this.reachDown(l) : null;

    for (const side of [0, 1] as const) {
      const n = side ? "R" : "L", front = side === 0; R.hang(`thigh.${n}`, "hips", hq);
      // Front foot angled towards the nose, back foot square across the board.
      const z = front ? -0.215 + s.feetIn : 0.235 - s.feetIn, up = s.feetUp + (front ? 0.02 : 0) * smooth(0, 0.1, s.feetUp), foot = P1.set(-0.012, DECK + 0.004 + up, z), fq = Q5; let yaw = front ? 0.42 : 0.06, heel = 0; const knee = P3.set(0.85, 0.25, front ? -0.42 : 0.12);
      if (pitch) foot.y += tipped - Math.sin(pitch) * z * 0.98;
      if (!front && s.pushing > 0) { // The back foot lifts off sideways, sweeps the ground from front to back, and comes back over the edge.
        const t = s.pushing, out = smooth(0, 0.12, t) * smooth(0.97, 0.82, t), turned = smooth(0, 0.22, t) * smooth(0.99, 0.78, t), down = smooth(0.11, 0.23, t) * smooth(0.78, 0.6, t);
        foot.set(mix(foot.x, 0.25, out), mix(foot.y + 0.075 * smooth(0, 0.07, t) * smooth(1, 0.92, t), 0.004, down), t < 0.24 ? mix(z, -0.27, smooth(0.02, 0.24, t)) : t < 0.62 ? mix(-0.27, 0.36, (t - 0.24) / 0.38) : mix(0.36 + 0.04 * Math.sin(smooth(0.62, 0.95, t) * Math.PI), z, smooth(0.66, 0.92, t)));
        yaw = mix(yaw, Math.PI / 2, turned); heel = 0.75 * smooth(0.4, 0.62, t) * smooth(0.95, 0.68, t); foot.y += 0.045 * Math.sin(heel); knee.lerp(P2.set(0.4, 0.1, -0.9), turned);
      }
      if (held) { // A small hop down, with the board already on its way out from underneath.
        const h = s.hold, t = smooth(0.12, 0.95, h); foot.set(mix(foot.x, front ? -0.19 : 0.05, t), DECK * (1 - down) + 0.004 + 0.09 * Math.sin(smooth(0.05, 0.95, h) * Math.PI), mix(foot.z, front ? -0.06 : 0.02, t)); yaw = mix(yaw, front ? 1.62 : 1.02, t); knee.lerp(P2.set(front ? -0.1 : 0.5, 0.2, -0.9), t);
      }
      fq.setFromAxisAngle(Yaxis, Math.PI / 2 + yaw); if (heel) fq.multiply(Q1.setFromAxisAngle(X1, heel)); if (pitch) fq.premultiply(Q1.setFromAxisAngle(X1, pitch));
      if (grab) { foot.sub(PIVOT).applyQuaternion(this.tilt).add(PIVOT).add(this.raise); fq.premultiply(this.tilt); if (l.grabTo === "toe") knee.z = mix(knee.z, front ? -0.5 : 0.4, k); }
      foot.sub(P2.set(0, -R.ankleUp, 0.055).applyQuaternion(fq)); if (grab || (s.pushing <= 0 && !held && l.mode !== "idle")) this.part(side, foot, knee, fq); R.leg(side, foot, knee, fq, heel * 0.8);
    }
    for (const side of [0, 1] as const) {
      const n = side ? "R" : "L", d = side ? 1 : -1; const cl = Q6.copy(cq); R.hang(`clav.${n}`, "chest", cl); R.hang(`arm.${n}`, `clav.${n}`, cl);
      const h = side ? s.handR : s.handL, tuck = l.tuck; // Hands are given with the body side-on and turned with the chest.
      const w = P1.set(h.x, h.y, h.z); w.applyAxisAngle(Yaxis, (s.chestYaw - 0.72) * mix(0.8, 1, tuck) * (1 - s.rest)); if (tuck > 0.01) { P2.set(-h.z, h.y, h.x).applyQuaternion(cq); w.lerp(P2, tuck); }
      const shoulders = P4.copy(R.p[at["arm.L"]]).add(side ? R.p[at["arm.R"]] : P2.copy(R.p[at["chest"]]).multiplyScalar(2).sub(R.p[at["arm.L"]])).multiplyScalar(0.5); if (side) shoulders.copy(R.p[at["arm.R"]]).add(R.p[at["arm.L"]]).multiplyScalar(0.5); else shoulders.copy(R.p[at["chest"]]).addScaledVector(P2.set(0, 1, 0).applyQuaternion(cq), 0.2);
      w.add(shoulders); let turned: Quaternion | undefined, much = 1;
      const back = s.trail * (1 - k); if (back > 0.01) w.lerp(P2.set(d * 0.36, 0.2 + 0.018 * Math.sin(this.t * 11 + side * 2), 1).normalize().multiplyScalar(R.reach(side) * 1.12).add(R.p[at[`arm.${n}`]]), back);
      const elbow = P3.set(side ? -0.3 : -0.25, -0.35, side ? 0.75 : -0.7); if (tuck > 0.4) elbow.set(side ? 0.6 : -0.6, 0.55, -0.45).applyQuaternion(cq); if (back > 0.4) elbow.set(side ? 0.5 : -0.5, 0.6, 0);
      // Hanging hands turn their palms to the thighs.
      if (s.rest > 0.01) { turned = R.hold(side, P2.set(-d * 0.06, -1, 0.2).applyQuaternion(cq), P5.set(d, 0, -0.3).applyQuaternion(cq), this.hand); much = s.rest * 0.85; elbow.set(-d * 0.35, 0, -1).applyQuaternion(cq); }
      if (grab && l.grabHand === n) { w.lerp(this.wrist, k); turned = this.hand.copy(this.grip); much = k; elbow.lerp(P2.set(l.grabTo === "heel" ? -0.6 : 0.3, 0.1, d * 0.8), k); }
      if (held && side) { const t = smooth(0.45, 1, s.hold); this.holdOf(1, P2.set(-0.015, DECK - 0.011 + lift(0, NOSE), -NOSE), P5.set(0, 0, 1)); w.lerp(this.wrist, t); turned!.slerp(this.grip, t); much = 1; elbow.lerp(P2.set(0.7, -0.2, 0.7), t); }
      const rise = side ? smooth(0, 0.8, l.rise ?? 0) : 0; if (rise > 0) { w.lerp(P2.set(0.4, 0.13, 0.3), rise); turned = R.hold(1, P2.set(0.5, -0.8, 0.3), P5.set(-0.4, -0.6, -0.3), this.hand); much = rise; }
      if (Math.abs(l.slide) > 0.5 && side) w.y = Math.max(w.y, 0.03);
      R.arm(side, w, elbow, side ? mix(s.curlR, 0.74, smooth(0.6, 1, s.hold)) : s.curlL, turned, much);
    }
    R.commit();
  }

  private readonly tilt = new Quaternion(); private readonly raise = new Vector3(); private readonly wrist = new Vector3(); private readonly grip = new Quaternion(); private readonly hand = new Quaternion();
  /** Where wrist and hand go to close round the deck's edge at a point of the board, with `inward` pointing from the edge into the deck. Fingers underneath, thumb on top. */
  private holdOf(side: 0 | 1, edge: Vector3, inward: Vector3) {
    const R = this.rig, g = this.board.group, along = new Vector3(0, 1, 0).cross(inward).applyQuaternion(g.quaternion), dir = new Vector3(0, -1, 0).applyQuaternion(g.quaternion), palm = inward.applyQuaternion(g.quaternion); edge.applyQuaternion(g.quaternion).add(g.position);
    // The hand slants along the edge with the arm, so the wrist isn't bent more than it must be.
    dir.addScaledVector(along, clamp(new Vector3().subVectors(edge, R.p[R.at[side ? "arm.R" : "arm.L"]]).normalize().dot(along) * 0.9, -0.6, 0.6)); R.hold(side, dir, palm, this.grip); this.wrist.copy(edge).sub(R.crook(side, this.grip, 0.016, along));
  }
  /** Tips the board and brings it up, feet and all, until the hand closes round its edge. */
  private reachDown(l: Look) {
    const R = this.rig, g = this.board.group, k = l.grabIn, side = l.grabHand === "R" ? 1 : 0, to = l.grabTo, end = to === "nose" ? -1 : to === "tail" ? 1 : 0, across = to === "toe" ? 1 : to === "heel" ? -1 : 0, z = side ? 0.06 : -0.04, was = g.position.clone();
    this.tilt.setFromEuler(e.set(end * -0.32 * k, 0, across * 0.3 * k, "XYZ")); g.quaternion.premultiply(this.tilt); this.raise.set(0, 0.04, 0); const cq = Q2, n = side ? "R" : "L"; R.hang(`clav.${n}`, "chest", cq); R.hang(`arm.${n}`, `clav.${n}`, cq);
    const place = () => {
      g.position.copy(was).sub(PIVOT).applyQuaternion(this.tilt).add(PIVOT).add(this.raise);
      if (end) this.holdOf(side, P2.set(0, DECK - 0.011 + lift(0, NOSE), end * (NOSE - 0.004)), P5.set(0, 0, -end)); else this.holdOf(side, P2.set(across * outline(z), DECK - 0.011 + lift(outline(z), z), z), P5.set(-across, 0, 0));
    };
    for (let i = 0; i < 4; i++) { place(); const gap = P4.subVectors(R.p[R.at[`arm.${n}`]], this.wrist), far = gap.length() - R.reach(side) * 0.965; if (far <= 0) break; this.raise.addScaledVector(gap.normalize(), far); }
    // Early on the body is still upright, so the board only comes up as the crouch gets there.
    this.raise.multiplyScalar(k * k); place();
    return this.tilt;
  }
  /** How far each knee is swung about the line from hip to ankle. */
  private readonly swung = [0, 0]; private jump = true; private dt = 0; private down = 0;
  /** Folded this deep a knee can end up inside the chest, so it swings aside just as far as it must. */
  private part(side: 0 | 1, ankle: Vector3, knee: Vector3, foot: Quaternion) {
    const { p, at } = this.rig, n = side ? "R" : "L", hip = p[at[`thigh.${n}`]], end = p[at[`shin.${n}`]], low = p[at.spine1], up = new Vector3().subVectors(p[at.neck], low), line = new Vector3().subVectors(ankle, hip).normalize(), pole = new Vector3(), q = new Vector3(), out = side ? -1 : 1, need = 0.19 * this.size, across = new Vector3(1, 0, 0).applyQuaternion(this.rig.q[at.chest]), slim = 1 - need / (this.rig.rest("arm.L").x + 0.085);
    const room = (a: number) => { this.rig.leg(side, ankle.clone(), pole.copy(knee).applyAxisAngle(line, a), foot); let m = 9; for (const f of [0.55, 0.7, 0.85, 1]) { q.copy(hip).lerp(end, f).sub(low); q.addScaledVector(up, -clamp(q.dot(up) / up.lengthSq(), 0, 1)); m = Math.min(m, q.addScaledVector(across, -q.dot(across) * slim).length()); } return m; }; // A chest is wider than it is deep.
    // One side at a time, the one it is on already first: the other only counts if there is no way past here.
    const none = room(0), now = this.swung[side], first = Math.abs(now) > 0.02 ? Math.sign(now) : out; let want = 0, best = none;
    for (const d of [first, -first]) { if (best >= need) break; for (let i = 1, was = none; i <= 14; i++) { const m = room(i * 0.13 * d); if (m > best + (d === first ? 1e-4 : 0.03)) { best = m; want = d * 0.13 * (m >= need ? i - (m - need) / Math.max(1e-6, m - was) : i); } if (m >= need) break; was = m; } }
    this.swung[side] = this.jump ? want : now + clamp(want - now, -5 * this.dt, 5 * this.dt); knee.applyAxisAngle(line, this.swung[side]);
  }
  /** The board on its way from under the feet to standing on its tail at the rider's side. Returns how far the rider has stepped down. */
  private carry(h: number) {
    const g = this.board.group, up = (smooth(0.32, 0.95, h) * Math.PI) / 2; g.rotation.set(up, 0, 0); g.position.set(0.37 * smooth(0.08, 0.6, h), NOSE * Math.sin(up) + 0.012 * smooth(0.3, 0.9, h), -0.1 * smooth(0.3, 1, h)); return smooth(0.35, 0.95, h);
  }
}
/** How the trunk turns for every grab: hips, chest, bend, sideways lean (minus is towards the nose), hips along the board. */
const HOLDS: Record<string, [number, number, number, number, number]> = { Rtoe: [0.55, 0.95, 1.3, 0.16, 0.0], Lheel: [0.8, 1.3, 1.42, -0.04, -0.13], Rheel: [0.1, -0.25, 1.25, 0.16, 0.0], Lnose: [0.6, 0.8, 0.95, -0.42, -0.02], Rtail: [0.4, 0.4, 1.1, 0.42, -0.02] };
export const JOINTS = ["hips", "chest", "head", "arm.L", "arm.R", "fore.L", "fore.R", "hand.L", "hand.R", "thigh.L", "thigh.R", "shin.L", "shin.R", "foot.L", "foot.R"];
const PIVOT = new Vector3(0, DECK, 0), P1 = new Vector3(), P2 = new Vector3(), P3 = new Vector3(), P4 = new Vector3(), P5 = new Vector3(), X1 = new Vector3(1, 0, 0), Q1 = new Quaternion(), Q2 = new Quaternion(), Q3 = new Quaternion(), Q4 = new Quaternion(), Q5 = new Quaternion(), Q6 = new Quaternion();
