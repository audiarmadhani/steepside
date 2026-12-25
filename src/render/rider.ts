import { BackSide, Color, DoubleSide, Euler, Group, type Material, Matrix4, Mesh, MeshPhysicalMaterial, MeshStandardMaterial, Quaternion, RepeatWrapping, SkinnedMesh, SphereGeometry, SRGBColorSpace, type Texture, TextureLoader, TorusGeometry, Vector2, Vector3, Vector4 } from "three";
import { clamp, ease, mix, smooth } from "../sim/math";
import { Board, DECK, lift, NOSE, outline, WHEEL } from "./board";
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

/** What makes a rider recognisable from far away. */
export interface Style {
  /** Half the distance between the feet, how much deeper than others they crouch, how far their arms swing. */
  wide: number; deep: number; loose: number;
  /** How the board is pushed about in a grab: nose up or down, and turned. */
  poke: number; twist: number;
  /** Which way of waiting, winning and losing is theirs. */
  mood: number; seed: number;
}
const STYLES: Record<string, Style> = {
  juno: { wide: 0.205, deep: 0.06, loose: 1.15, poke: 0.1, twist: 0.35, mood: 0, seed: 1.3 }, teo: { wide: 0.235, deep: 0, loose: 0.9, poke: -0.22, twist: -0.15, mood: 1, seed: 4.1 }, marlow: { wide: 0.27, deep: 0.1, loose: 0.75, poke: 0.05, twist: 0, mood: 2, seed: 7.7 },
  ines: { wide: 0.2, deep: -0.04, loose: 1.3, poke: 0.3, twist: 0.2, mood: 3, seed: 11.9 }, dov: { wide: 0.225, deep: -0.09, loose: 0.55, poke: -0.1, twist: -0.4, mood: 4, seed: 16.2 },
};

/** What the body should be doing. Everything here is blended over time, so poses flow into one another. */
export interface Stance {
  crouch: number; hipYaw: number; chestYaw: number; headYaw: number; bend: number; side: number; hipZ: number; hipX: number; hipUp: number;
  handL: Vector3; handR: Vector3; curlL: number; curlR: number; headPitch: number; headTilt: number;
  /** The board: nose up, and which wheels it stands on (-1 front, 1 back). */
  pitch: number; pivot: number;
  /** Both arms thrown straight back, like a cartoon ninja running. */
  trail: number;
  /** Hands given from the chest instead of from the body side-on. */
  near: number;
  /** Elbows hanging down and out, for arms that balance in the air. */
  wing: number;
  /** Standing at ease, arms hanging; and standing beside the board with a hand on it. */
  rest: number; hold: number;
}
const stance = (): Stance => ({ crouch: 0.25, hipYaw: 0.45, chestYaw: 0.75, headYaw: 1.35, bend: 0.25, side: 0, hipZ: 0, hipX: 0, hipUp: 0, handL: new Vector3(), handR: new Vector3(), curlL: 0.35, curlR: 0.35, headPitch: 0, headTilt: 0, pitch: 0, pivot: 0, trail: 0, near: 0, wing: 0, rest: 0, hold: 0 });
const EASED = ["crouch", "hipYaw", "chestYaw", "headYaw", "bend", "side", "hipZ", "hipX", "hipUp", "curlL", "curlR", "headPitch", "headTilt", "pitch", "pivot", "trail", "near", "wing", "rest", "hold"] as const;

/** The part of a skater the picture needs. The game, the ghost and the replay all provide this. */
export interface Look {
  mode: "ground" | "air" | "grind" | "bail" | "idle"; speed: number; steer: number; lean: number; crouch: number; tuck: number; slide: number; slip: number; spin: number; flipRoll: number; flipYaw: number; flipT: number;
  grab: string; grabTo: string; grabHand: string; grabIn: number; balance: number; manual: boolean; vy: number; air: number; push: number; shove: number; shoveSide: number; stagger: number; staggerSide: number; grindKind: number; bob: number; hit: number;
  /** 0 to 1: celebrating, in the rider's own way. `done` is the small gesture of somebody who came in later. */
  cheer: number; done?: number;
  /** 0 to 1: standing beside the board, which is held upright with its painted side to the front. */
  hold?: number;
  /** 1 fading to 0: getting up again after a fall. */
  rise?: number;
  /** Seconds until the wheels touch something. */
  land?: number;
  /** How far the wheels are above where the body still thinks they are, metres; how rough the ground is; how hard they brake. */
  bump?: number; rough?: number; brake?: number;
  /** Where a shove goes to, in the body's space. All zero: at nobody. */
  reachX?: number; reachY?: number; reachZ?: number;
}
export const idleLook = (): Look => ({ mode: "idle", speed: 0, steer: 0, lean: 0, crouch: 0.2, tuck: 0, slide: 0, slip: 0, spin: 0, flipRoll: 0, flipYaw: 0, flipT: 0, grab: "", grabTo: "", grabHand: "", grabIn: 0, balance: 0, manual: false, vy: 0, air: 0, push: 0, shove: 0, shoveSide: 0, stagger: 0, staggerSide: 0, grindKind: 0, bob: 0, hit: 0, cheer: 0, done: 0, hold: 0, rise: 0, land: 9, bump: 0, rough: 0, brake: 0, reachX: 0, reachY: 0, reachZ: 0 });

const Yaxis = new Vector3(0, 1, 0), e = new Euler();
export class Rider {
  /** Moves with the ground. `body` leans inside it. */
  readonly group = new Group(); readonly body = new Group(); readonly board: Board; readonly rig: Rig; readonly meshes: Mesh[] = [];
  private s = stance(); private g = stance(); private t = 0; private wind = { value: 0 }; private dye = { value: new Vector4() }; readonly style: Style;
  readonly helmetMesh: Mesh | null = null; private helmet: Group | null = null; private readonly size: number;

  private constructor(data: RigData, mats: Map<string, Material>, readonly outfit: Outfit, wind: { value: number }, id = "teo", private readonly mid = { value: new Vector3() }) {
    this.wind = wind; this.group.userData.mid = this.lastAt = mid.value; this.style = STYLES[id] ?? STYLES.teo; this.rig = new Rig(data); this.size = data.heads[this.rig.at.head].y / 1.5; this.board = new Board(outfit.board, outfit.wheels, this.style.mood, mid); this.group.add(this.body); this.body.add(this.board.group); this.board.group.userData.whole = true;
    for (const b of this.rig.skeleton.bones) this.body.add(b);
    for (const [name, g] of data.parts) { const m = new SkinnedMesh(g, mats.get(name)!); m.bind(this.rig.skeleton, new Matrix4()); m.frustumCulled = false; m.castShadow = !/eye/.test(name); m.receiveShadow = true; m.userData.tiny = /^(eye|low-poly)/.test(name); this.body.add(m); this.meshes.push(m); }
    if (outfit.helmet) { this.helmet = this.makeHelmet(outfit.helmet); this.helmet.userData.whole = true; this.body.add(this.helmet); }
    this.settle(idleLook());
  }

  static async load(id: string): Promise<Rider> {
    const o = OUTFITS[id]; let r = rigs.get(id); if (!r) { r = loadRig(`${import.meta.env.BASE_URL}riders/${id}.bin`); rigs.set(id, r); }
    const [data, skin, wear, wearN, shoe, hair, brow, lash, eye] = await Promise.all([r, tex(`skin_${id}`), tex(o.wear), tex(`${o.wear}_n`, false), tex(o.shoes), tex(`hair_${o.hair}`), tex("eyebrow"), tex("eyelash"), tex("eye")]);
    const wind = { value: 0 }, dye = { value: new Vector4(1, 1, 1, 0) }, mid = { value: new Vector3() }, mats = new Map<string, Material>();
    for (const n of data.parts.keys()) {
      if (n === "body") mats.set(n, lit(new MeshPhysicalMaterial({ map: skin, roughness: 0.52, sheen: 0.25, sheenRoughness: 0.5, sheenColor: new Color(0.9, 0.45, 0.3) }), { key: "skin", mid, surface: `
        // Light bleeding through thin skin, seen when the sun is behind.
        float back = pow(clamp(dot(normalize(gWorld - cameraPosition), uSunDir), 0.0, 1.0), 3.0); gGlow += diffuseColor.rgb * vec3(0.5, 0.13, 0.05) * back * 0.35 * stillSun(gWorld, vec3(0.0, 1.0, 0.0)); gRough = 0.46;` }));
      // A base layer under the clothes, so bending never bares a back.
      else if (n === "base") mats.set(n, lit(new MeshStandardMaterial({ color: 0x1b1d22, roughness: 0.92 }), { key: "plain", mid }));
      else if (n.startsWith("shoes")) mats.set(n, lit(new MeshStandardMaterial({ map: shoe, roughness: 0.72, side: DoubleSide }), { key: "shoe", mid }));
      else if (n === o.hair) mats.set(n, lit(new MeshPhysicalMaterial({ map: hair, roughness: 0.48, alphaTest: 0.42, side: DoubleSide, sheen: 0.6, sheenRoughness: 0.35, sheenColor: new Color(0.7, 0.5, 0.35) }), { key: "hair", mid }));
      else if (n === "low-poly") mats.set(n, lit(new MeshPhysicalMaterial({ map: eye, roughness: 0.08, clearcoat: 1, clearcoatRoughness: 0.02 }), { key: "eye", mid }));
      else if (n.startsWith("eye")) mats.set(n, lit(new MeshStandardMaterial({ map: n.startsWith("eyebrow") ? brow : lash, transparent: true, roughness: 0.9, depthWrite: false, side: DoubleSide, polygonOffset: true, polygonOffsetFactor: -2 }), { key: "lash", mid }));
      else mats.set(n, lit(new MeshPhysicalMaterial({ map: wear, normalMap: wearN, normalScale: new Vector2(1.25, 1.25), roughness: 0.88, side: DoubleSide, sheen: 0.5, sheenRoughness: 0.8, sheenColor: new Color(0.45, 0.43, 0.4) }), { key: "cloth", mid, uniforms: { uWind: wind, uDye: dye }, vertexHead: "uniform float uWind; varying vec2 vCloth;",
        // Loose cloth flutters in the wind of your own speed: most over the back and hem, not at all at cuffs and knees.
        vertexBody: `vCloth = uv; { float loose = smoothstep(0.86, 1.05, position.y) * smoothstep(1.42, 1.2, position.y) * smoothstep(0.36, 0.2, abs(position.x)); float f = sin(position.y * 31.0 + position.x * 13.0 + uTime * 27.0) + 0.6 * sin(position.x * 41.0 - position.y * 19.0 - uTime * 39.0); transformed += objectNormal * loose * uWind * (0.0045 * f + 0.012 * smoothstep(0.02, -0.08, position.z)); }`,
        // The tilt at the end: cloth pulled askew in an armpit has normals that point away from the eye, where the sheen turns white.
        head: "varying vec2 vCloth; uniform vec4 uDye;", surface: `float ink = dot(diffuseColor.rgb, vec3(0.3, 0.59, 0.11)); diffuseColor.rgb = mix(diffuseColor.rgb, uDye.rgb * (0.28 + 1.5 * sqrt(ink)), uDye.w); vec2 w = vCloth * 620.0; float weave = sin(w.x * 6.2832) * sin(w.y * 6.2832); float near = smoothstep(5.0, 1.2, length(vViewPosition)); diffuseColor.rgb *= 1.0 + weave * 0.09 * near; gRough = 0.86 + weave * 0.05; { vec3 v = normalize(vViewPosition); gTilt += transpose(mat3(viewMatrix)) * v * max(0.0, 0.12 - dot(normalize(vNormal) * (gl_FrontFacing ? 1.0 : -1.0), v)) * 1.6; }` }));
    }
    const rider = new Rider(data, mats, o, wind, id, mid); rider.dye = dye; return rider;
  }

  /** Other colours for the clothes (null keeps their own) and the board. */
  dress(kit: string | null, deck: string | null, wheels: string | null) { const c = new Color(kit ?? "#ffffff"); this.dye.value.set(c.r, c.g, c.b, kit ? 0.86 : 0); this.board.paint(deck ?? this.outfit.board, wheels ?? this.outfit.wheels); }

  private makeHelmet(colour: string): Group {
    const h = new Group(), shell = new SphereGeometry(1, 40, 28), p = shell.attributes.position; const v = new Vector3();
    for (let i = 0; i < p.count; i++) { v.fromBufferAttribute(p, i); const ridge = Math.abs(v.x) < 0.75 && v.y > 0.1 ? 0.03 * (Math.cos(v.x * 14) * 0.5 + 0.5) * smooth(0.1, 0.5, v.y) : 0; v.multiplyScalar(1 + ridge); const cut = -0.18 - 0.22 * smooth(0.2, -0.7, v.z) + 0.24 * smooth(0.35, 0.95, v.z); if (v.y < cut) { v.x *= 0.985; v.z *= 0.985; v.y = cut; } p.setXYZ(i, v.x, v.y, v.z); }
    shell.computeVertexNormals(); const m = new Mesh(shell, lit(new MeshPhysicalMaterial({ color: colour, roughness: 0.34, clearcoat: 1, clearcoatRoughness: 0.08 }), { key: "helmet", mid: this.mid, vertexHead: "varying vec3 vB;", vertexBody: "vB = position;", head: "varying vec3 vB;", surface: `for (int i = -1; i <= 1; i++) { vec2 c = vec2(float(i) * 0.36, 0.0); vec2 q = vec2(vB.x - c.x, abs(vB.z + 0.06) - 0.32); if (vB.y > 0.3 && length(vec2(q.x * 2.4, max(q.y, 0.0) * 1.0 + min(q.y + 0.2, 0.0))) < 0.13) { diffuseColor.rgb = vec3(0.012); gRough = 0.9; } } if (abs(vB.x) < 0.045 && vB.y > -0.1) diffuseColor.rgb *= 0.35;` }));
    m.scale.set(0.094, 0.106, 0.117).multiplyScalar(this.size); m.position.set(0, 0.1 * this.size, 0.016 * this.size); const inner = new Mesh(shell, lit(new MeshStandardMaterial({ color: 0x0c0c0e, roughness: 1, side: BackSide }), { key: "plain", mid: this.mid })); inner.scale.copy(m.scale).multiplyScalar(0.97); inner.position.copy(m.position);
    const strap = new Mesh(new TorusGeometry(0.083 * this.size, 0.0055, 6, 40, Math.PI), lit(new MeshStandardMaterial({ color: 0x141416, roughness: 0.8 }), { key: "plain", mid: this.mid })); strap.rotation.set(0, 0, Math.PI); strap.userData.tiny = true; strap.scale.y = 1.2; strap.position.set(0, 0.06 * this.size, 0.022 * this.size);
    for (const x of [m, inner, strap]) { x.castShadow = x.receiveShadow = true; h.add(x); } return h;
  }

  /** Moments the look only hints at, kept as clocks: since the jump and how strong it was, since a shove began, since a slide began. */
  private popT = 9; private popV = 0; shoveT = 9; private slideT = 0; private mode = "idle"; private shoved = 0;
  /** Knees and hips give and come back like a spring. */
  private squat = 0; private squatV = 0; private hitWas = 0;
  /** The board's own turn under the feet: how far, of which trick, and whether it ended up back to front. */
  private turn = 0; private roll = 0; private yaw = 0; private half = 0; private caught = 9;
  private stride = 0; private spinWas = 0; private lead = 0; grabbed = 0;
  private clocks(l: Look, dt: number) {
    // A push that is broken off still brings the foot home.
    if (l.push > 0.001) this.stride = l.push; else if (this.stride > 0 && (this.stride += dt * (l.mode === "air" ? 8 : 4.5)) >= 1) this.stride = 0;
    if (l.mode === "air" && this.mode !== "air") { this.popT = l.vy > 2.5 ? 0 : 9; this.popV = l.vy; } else this.popT += dt; if (l.mode !== "air") this.popT = 9; this.mode = l.mode;
    if (l.shove > 0 && this.shoved <= 0) this.shoveT = 0; else this.shoveT += dt; this.shoved = l.shove; this.slideT = Math.abs(l.slide) > 0.5 ? this.slideT + dt : Math.max(0, this.slideT - dt * 4);
    if (l.hit > this.hitWas + 0.8) this.squatV += W * clamp(0.12 + l.hit * 0.105, 0, 1.4); this.hitWas = l.hit;
    if (l.flipT > 0) { if (this.turn > l.flipT + 0.02 || !this.turn) { if (this.turn > 0.5) this.end(); this.turn = 0; } this.turn = l.flipT; this.roll = l.flipRoll; this.yaw = l.flipYaw; }
    // A trick cut short by the ground still comes round, only faster.
    else if (this.turn > 0) { this.turn += dt / 0.11; if (this.turn >= 1) { this.end(); this.squatV += W * 0.2; } }
    this.caught += dt; for (let left = dt; left > 0; left -= 1 / 120) { const h = Math.min(left, 1 / 120); this.squatV += (-W * W * this.squat - 0.9 * W * this.squatV) * h; this.squat += this.squatV * h; }
    const rate = dt > 0 ? clamp((l.spin - this.spinWas) / dt, -8, 8) : 0; this.spinWas = l.spin; this.lead = ease(this.lead, l.mode === "air" ? rate : 0, 12, dt); this.grabbed = ease(this.grabbed, l.grabIn, 26, dt); if (this.grabbed < 0.005) this.grabbed = 0;
  }
  private end() { if (Math.abs(this.yaw % 1) > 0.25) this.half ^= 1; this.turn = 0; this.caught = 0; }

  /** Works out the pose this look asks for. Local space: -Z is ahead, the rider stands side-on facing +X. */
  private aim(l: Look, g: Stance) {
    const air = l.mode === "air", grind = l.mode === "grind", S = this.style, t = this.t + S.seed, breathe = Math.sin(t * 1.7) * 0.012, wag = (f: number, p = 0) => Math.sin(t * f + p);
    g.crouch = clamp(0.1 + S.deep + l.crouch * 0.74, 0, 1); g.hipYaw = 0.5; g.chestYaw = 0.72; g.headYaw = 1.42; g.bend = 0.22 + g.crouch * 0.52; g.side = 0; g.hipZ = 0.02; g.hipX = -0.03 - g.crouch * 0.09; g.hipUp = breathe; g.curlL = g.curlR = 0.34; g.headPitch = 0.02; g.headTilt = 0; g.trail = g.wing = 0; g.near = l.tuck; g.pitch = g.pivot = 0; g.rest = l.mode === "idle" ? 1 : 0; g.hold = clamp(l.hold ?? 0, 0, 1);
    // Hands, relative to the chest: x out in front of the body, y up, z towards the tail.
    g.handL.set(0.17, -0.3 + breathe, -0.5); g.handR.set(0.1, -0.36 - breathe, 0.44);
    const s = l.steer * smooth(1, 7, l.speed), carve = Math.abs(s) * smooth(6, 20, l.speed); g.handL.y += 0.1 * Math.abs(s); g.handL.z -= 0.06 * Math.abs(s); g.handR.y += 0.16 * Math.abs(s); g.handR.z += 0.05 * Math.abs(s); g.crouch += Math.abs(s) * 0.06 + carve * 0.16; g.side += s * 0.05; g.bend += s * 0.13; g.hipX += s * 0.07;
    if (l.tuck > 0.01) { const k = l.tuck; g.crouch = mix(g.crouch, 0.8 + S.deep, k); g.hipYaw = mix(g.hipYaw, 1.0, k); g.chestYaw = mix(g.chestYaw, 1.32, k); g.bend = mix(g.bend, 1.24, k); g.hipZ = mix(g.hipZ, 0.1, k); g.handL.lerp(P1.set(-0.13, -0.33, -0.17), k); g.handR.lerp(P1.set(-0.13, -0.33, 0.17), k); g.curlL = g.curlR = mix(0.34, 0.85, k); g.headPitch = mix(g.headPitch, -0.72, k); }
    if (l.mode === "ground" && !l.manual) { const k = (g.trail = smooth(5, 10, l.speed) * (1 - Math.min(1, Math.abs(l.slide) * 1.6)) * (1 - Math.min(1, l.stagger * 1.5)) * (1 - smooth(0.1, 0.5, l.brake ?? 0)) * (this.stride > 0 || this.shoveT < SHOVE * 0.8 || l.cheer > 0.05 ? 0 : 1)); g.crouch = mix(g.crouch, Math.max(g.crouch, 0.42 + S.deep), k); g.hipYaw = mix(g.hipYaw, 0.98, k); g.chestYaw = mix(g.chestYaw, 1.44, k); g.bend = mix(g.bend, 1.13 + l.tuck * 0.2 + Math.max(0, l.crouch - 0.7) * 0.6, k); g.hipZ = mix(g.hipZ, 0.07, k); g.headPitch = mix(g.headPitch, -0.6 - l.tuck * 0.22 - Math.max(0, l.crouch - 0.7) * 0.4, k); g.curlL = g.curlR = mix(g.curlL, 0.3, k); g.near *= 1 - k * 0.5; }
    const br = l.brake ?? 0; if (br > 0.02 && l.mode === "ground") { const k = br * (1 - Math.abs(l.slide)); g.crouch = mix(g.crouch, 0.72 + S.deep + 0.02 * wag(31), k); g.hipZ += 0.15 * k; g.hipX -= 0.08 * k; g.bend = mix(g.bend, 0.5, k); g.hipYaw = mix(g.hipYaw, 0.3, k); g.chestYaw = mix(g.chestYaw, 0.5, k); g.handL.lerp(P1.set(0.12, 0.02, -0.55), k); g.handR.lerp(P1.set(0.1, 0.08, 0.55), k); }
    const sl = Math.abs(l.slide); if (sl > 0.02) { // Leaning into the slide, with the near hand on the way down to the road.
      const toes = l.slide > 0, low = smooth(0.1, 0.45, this.slideT); g.crouch = mix(g.crouch, 0.84 + 0.12 * low, sl); g.near *= 1 - sl; g.hipX += (toes ? 0.1 : -0.22) * sl; g.hipYaw = mix(g.hipYaw, toes ? 0.75 : 0.25, sl); g.chestYaw = mix(g.chestYaw, toes ? 0.7 : 0.35, sl); g.headYaw = mix(g.headYaw, toes ? 2.0 : 0.35, sl); g.bend = mix(g.bend, toes ? 1.0 : 0.62, sl); g.side += (toes ? 0.12 : 0.3) * sl;
      if (toes) { g.handR.lerp(P1.set(0.42, -0.6, 0.3), sl); g.handL.lerp(P1.set(0.05, 0.34, -0.55), sl); g.curlR = mix(g.curlR, 0.12, sl); }
      // The other way round the chest opens to the inside of the bend, and the front hand goes down there while the back one points out over the road.
      else { g.hipYaw = mix(g.hipYaw, 1.15, sl); g.chestYaw = mix(g.chestYaw, 1.95, sl); g.headYaw = mix(g.headYaw, 0.9, sl); g.bend = mix(g.bend, 0.95, sl); g.side -= 0.2 * sl; g.hipX += 0.06 * sl; g.handL.lerp(P1.set(-0.5, -0.6, -0.1), sl); g.handR.lerp(P1.set(-0.06, 0.12, 0.56), sl); g.curlL = mix(g.curlL, 0.12, sl); } }
    if (l.mode === "ground" && l.crouch > 0.7 && l.tuck < 0.4 && !g.trail) { const k = smooth(0.7, 1, l.crouch); g.handL.lerp(P1.set(0.05, -0.42, -0.3), k); g.handR.lerp(P1.set(-0.12, -0.34, 0.42), k); }
    if (air) {
      // Up off the tail with the back leg straight, knees to the chest on the way to the top, and long legs again to meet the ground.
      const popped = this.popT < 8, p = popped ? this.popT : 9, big = popped ? 0.55 + 0.45 * smooth(3.5, 8, this.popV) : 0.4, soon = l.land ?? 9, reach = smooth(0.3, 0.07, soon) * smooth(0.12, 0.25, l.air), snap = popped ? smooth(-0.02, 0.055, p) * smooth(0.2, 0.09, p) : 0, fold = (popped ? smooth(0.08, 0.3, p) : smooth(0.02, 0.3, l.air)) * (1 - reach), up = smooth(3, -4, l.vy), L = S.loose;
      g.crouch = mix(0.3 + S.deep * 0.5 + 0.68 * big * fold, 0.05, reach); g.crouch = mix(g.crouch, 0, snap); g.bend = 0.3 + 0.5 * fold * big + 0.1 * reach - 0.12 * snap; g.hipYaw = 0.6; g.chestYaw = 1.2 - 0.2 * snap; g.hipX = -0.02 - 0.07 * fold; g.hipZ = 0.02 - 0.05 * snap; g.headPitch = 0.1 * fold + 0.16 * reach; g.near = 1;
      g.pitch = popped ? 0.62 * smooth(-0.02, 0.045, p) * smooth(0.27, 0.1, p) - 0.07 * smooth(0.2, 0.32, p) * (1 - reach) : 0; g.pivot = 0;
      // Hands between hips and chest with soft elbows: thrown up with the jump, sinking on the way over, spread again to meet the ground.
      g.wing = 1; g.handL.set(0.16 - 0.06 * reach, -0.27 + (0.17 * snap + 0.09 * up * fold + 0.1 * reach) * L, -0.44 - 0.06 * reach); g.handR.set(0.08 + 0.06 * snap, -0.24 + (0.11 * snap + 0.05 * up * fold + 0.12 * reach) * L, 0.45 + 0.05 * reach);
      if (this.turn > 0) { const k = this.lifted(); g.crouch = mix(g.crouch, 0.72, k); g.bend = mix(g.bend, 0.62, k); g.pitch *= 1 - k; g.headPitch = mix(g.headPitch, 0.5, k); g.handL.lerp(P1.set(0.2, -0.22 + 0.05 * L, -0.46), k); g.handR.lerp(P1.set(0.1, -0.16 + 0.05 * L, 0.47), k); }
      // Into a spin the far arm comes across the chest and the near one is drawn in behind.
      const turn = this.lead * 0.085, round = smooth(0.8, 5, Math.abs(this.lead)) * (1 - reach); g.chestYaw -= turn; g.headYaw -= turn * 1.9; g.hipYaw -= turn * 0.3; if (round > 0) { const w = Math.sign(this.lead); (w > 0 ? g.handL : g.handR).lerp(P1.set(0.36, -0.14, -0.1 * w), round); (w > 0 ? g.handR : g.handL).lerp(P1.set(-0.1, -0.24, 0.36 * w), round); }
    }
    if (l.mode === "ground" && l.crouch > 0.75 && Math.abs(l.steer) > 0.4 && l.tuck < 0.3) g.chestYaw += l.steer * 0.3 * smooth(0.75, 1, l.crouch);
    if (this.grabbed > 0.02) { const k = this.grabbed, up = 0.12 * (S.loose - 1); g.near *= 1 - k; g.wing *= 1 - k; g.crouch = mix(g.crouch, 0.72, k); if (l.grabHand === "R") g.handL.lerp(l.grabTo === "tail" ? P1.set(-0.34, 0.2 + up, -0.42) : P1.set(0.1, 0.32 + up, -0.5), k); else g.handR.lerp(l.grabTo === "nose" ? P1.set(-0.16, 0.2 + up, 0.46) : P1.set(-0.02, 0.36 + up, 0.46), k);
      const [hipYaw, chestYaw, bend, side, hipZ] = HOLDS[`${l.grabHand}${l.grabTo}`] ?? HOLDS.Rtoe; g.hipYaw = mix(g.hipYaw, hipYaw, k); g.chestYaw = mix(g.chestYaw, chestYaw, k); g.bend = mix(g.bend, bend, k); g.side = mix(g.side, side, k); g.hipZ = mix(g.hipZ, hipZ, k); g.pitch *= 1 - k; if (l.grabHand === "R") g.curlR = mix(g.curlR, 0.74, k); else g.curlL = mix(g.curlL, 0.74, k); }
    if (grind || l.manual) { // Hips over whichever truck carries them, arms and hips working against the balance.
      const kind = l.manual ? 1 : l.grindKind, b = l.balance, edge = smooth(0.45, 1, Math.abs(b)), end = kind === 1 ? 1 : kind === 2 ? -1 : 0, L = 0.6 + S.loose * 0.4, shake = edge * 0.1;
      g.trail = g.near = 0; g.pivot = end; g.pitch = end ? end * (0.36 - b * 0.07 + edge * wag(15) * 0.05) : 0; g.crouch = (end ? 0.46 : 0.52) + S.deep + 0.18 * edge + 0.04 * wag(5.1) + (grind && l.crouch > 0.6 ? (l.crouch - 0.6) * 0.9 : 0); g.hipZ = end * 0.2; g.bend = 0.34 + b * 0.34 + edge * wag(13, 1) * 0.08; g.hipX = -0.05 - b * 0.13; g.hipYaw = 0.75; g.chestYaw = 1.28 + b * 0.2; g.side = -end * 0.1; g.headPitch = 0.12;
      g.handL.set(0.12 + b * 0.16, 0.02 + (b * 0.42 + wag(14) * shake) * L, -0.57); g.handR.set(0.02 - b * 0.2, 0.04 - (b * 0.42 + wag(14, 2) * shake) * L, 0.56); g.curlL = g.curlR = 0.2;
      if (l.manual) { g.near = 1; g.wing = 0.6; g.pitch = 0.5 - b * 0.08 + edge * wag(15) * 0.05; g.bend = 0.12 + b * 0.32 + edge * wag(13, 1) * 0.08; g.chestYaw = 1.4 + b * 0.2; g.handL.set(0.1 + b * 0.12, -0.2 + (b * 0.34 + wag(14) * shake) * L, -0.53); g.handR.set(0.04 - b * 0.12, -0.18 - (b * 0.34 + wag(14, 2) * shake) * L, 0.53); }
      if (kind === 3 && grind) { g.crouch += 0.06; g.hipYaw = 0.05; g.chestYaw = 0.02; g.headYaw = 0.05; g.bend = 0.42 + b * 0.1; g.side = b * 0.34; g.hipZ = -b * 0.1; g.hipX = -0.07; g.handL.set(0.2, 0.06 + (b * 0.4 + wag(14) * shake) * L, -0.56); g.handR.set(0.2, 0.06 - (b * 0.4 + wag(14, 2) * shake) * L, 0.56); } }
    if (this.stride > 0) { const p = this.stride, k = Math.sin(p * Math.PI); g.crouch = mix(g.crouch, 0.52, k); g.hipYaw = mix(g.hipYaw, 1.2, k); g.chestYaw = mix(g.chestYaw, 1.3, k); g.bend = mix(g.bend, 0.62, k); g.headPitch = mix(g.headPitch, -0.16, k); g.hipZ -= 0.13 * k; const a = Math.sin(smooth(0.1, 0.9, p) * Math.PI * 2 - 0.6) * k; g.handL.lerp(P1.set(0.2 - a * 0.3, -0.34, -0.12), k); g.handR.lerp(P1.set(0.16 + a * 0.36, -0.3, 0.2), k); }
    if (this.shoveT < SHOVE) { const x = this.shoveT, k = smooth(-0.03, 0.065, x) * smooth(SHOVE, 0.17, x), right = l.shoveSide > 0; g.crouch = mix(g.crouch, 0.42, k); g.near *= 1 - k; g.side *= 1 - k; if (right) { g.hipX += 0.24 * k; g.hipYaw = mix(g.hipYaw, 0.35, k); g.chestYaw = mix(g.chestYaw, 0.55, k); g.bend = mix(g.bend, 0.72, k); g.headYaw = mix(g.headYaw, 0.5, k); g.handL.lerp(P1.set(-0.1, -0.1, -0.5), k); } else { g.hipX -= 0.1 * k; g.hipYaw = mix(g.hipYaw, 1.55, k); g.chestYaw = mix(g.chestYaw, 2.5, k); g.bend = mix(g.bend, 0.42, k); g.side = mix(g.side, 0, k); g.headYaw = mix(g.headYaw, 2.4, k); g.handR.lerp(P1.set(0.25, -0.2, 0.4), k); } g.headPitch = mix(g.headPitch, 0, k); if (right) g.curlR = mix(g.curlR, 0.08, k); else g.curlL = mix(g.curlL, 0.08, k); }
    if (l.stagger > 0.01) { // The chest is thrown first, the head comes after it, and the arms go out.
      const k = l.stagger, x = 1 - k, d = l.staggerSide, whip = smooth(0, 0.16, x) * smooth(0.75, 0.2, x), back = Math.sin(clamp((x - 0.3) / 0.7, 0, 1) * Math.PI) * 0.35, w = Math.min(1, k * 2.2); g.bend += d > 0 ? 0.95 * whip - back : back - 0.45 * whip; g.hipX -= d * 0.13 * whip; g.side += 0.16 * whip; g.chestYaw += d > 0 ? -0.5 * whip : 0.95 * whip; g.headTilt += -0.5 * d * whip; g.crouch = mix(g.crouch, 0.52, w * 0.8); g.near *= 1 - w;
      g.handL.lerp(P1.set(0.2 * d, 0.24 + 0.2 * wag(17) * k, -0.6), w * 0.9); g.handR.lerp(P1.set(0.16 * d, 0.3 - 0.2 * wag(17, 0.7) * k, 0.58), w * 0.9); g.curlL = g.curlR = 0.1; }
    if (l.mode === "idle") this.wait(g, breathe);
    if (g.hold > 0) { const k = g.hold; g.crouch = mix(g.crouch, 0.03, k); g.bend = mix(g.bend, 0.04, k); g.hipYaw = mix(g.hipYaw, 1.2, k); g.chestYaw = mix(g.chestYaw, 1.3, k); g.headYaw = mix(g.headYaw, 1.42 + Math.sin(this.t * 0.4) * 0.12, k); g.hipZ = mix(g.hipZ, 0, k); g.hipX = mix(g.hipX, -0.05, k); g.near *= 1 - k; g.handR.lerp(P1.set(0.02, -0.5, 0.33), k); g.headPitch *= 1 - k; g.headTilt *= 1 - k; g.side *= 1 - k; g.rest = Math.max(g.rest, k); g.handL.lerp(P1.set(-0.33, -0.5 + breathe, -0.02), k); const mid = Math.sin(k * Math.PI); g.crouch += 0.24 * mid; g.handL.x -= 0.16 * mid; g.handL.z -= 0.22 * mid; g.handL.y += 0.1 * mid; g.handR.z += 0.08 * mid; }
    if ((l.rise ?? 0) > 0) { const k = smooth(0, 0.85, l.rise!); g.crouch = mix(g.crouch, 1, k); g.hipUp -= 0.1 * k; g.hipYaw = mix(g.hipYaw, 0.55, k); g.chestYaw = mix(g.chestYaw, 0.8, k); g.bend = mix(g.bend, 1.05, k); g.side = mix(g.side, 0.28, k); g.headPitch = mix(g.headPitch, -0.45, k); g.trail *= 1 - Math.min(1, l.rise! * 4); g.handL.lerp(P1.set(0.25, -0.3, -0.42), k); g.curlR = mix(g.curlR, 0.2, k); }
    this.spent = (l.done ?? 0) > 0.01 ? this.spent + this.dt : 0; if (l.cheer > 0.01) this.cheer(g, l.cheer); else if ((l.done ?? 0) > 0.01) this.nod(g, l.done!);
  }
  /** Waiting at the line, everybody in their own way. */
  private wait(g: Stance, breathe: number) {
    const m = this.style.mood, t = this.t + this.style.seed, w = (f: number, p = 0) => Math.sin(t * f + p), now = (every: number, long: number, p = 0) => { const x = (t + p) % every; return smooth(0, 0.45, x) * smooth(long, long - 0.45, x); };
    const shift = smooth(-0.35, 0.35, w(0.55)) * 2 - 1, about = smooth(-0.5, 0.5, w(0.37, 1)) - smooth(-0.3, 0.6, w(0.23, 2.4));
    g.crouch = 0.07; g.bend = 0.07; g.curlL = g.curlR = 0.2; g.hipYaw = 0.25; g.chestYaw = 0.4 + about * 0.14; g.headYaw = 0.95 + about * 0.55; g.headPitch = 0.03 + 0.05 * w(0.31); g.hipZ = 0.02 + shift * 0.055; g.side = shift * 0.05; g.handL.set(0.12, -0.5 + breathe, -0.31); g.handR.set(0.02, -0.5 + breathe, 0.33);
    if (m === 0) { const k = now(7, 3); g.crouch += k * (0.09 + 0.09 * w(9.5)); g.handL.y += k * 0.05 * w(19); g.handR.y += k * 0.05 * w(19, 1.5); g.bend += 0.05 * k; } // Bounces and shakes out the hands.
    else if (m === 1) { const k = 1 - now(9, 2.4); g.near = k; g.rest *= 1 - k; g.handL.lerp(P1.set(0.02, -0.34 + breathe, -0.27), k); g.handR.lerp(P1.set(0.02, -0.34 + breathe, 0.27), k); g.bend = 0.02; g.curlL = g.curlR = 0.7; } // Hands on the hips.
    else if (m === 2) { const k = now(8, 3.2); g.headTilt = k * 0.42 * w(2.2); g.side += k * 0.05 * w(2.2, 1); g.near = k; g.rest *= 1 - k; g.handL.lerp(P1.set(0.3, -0.18, -0.06), k); g.handR.lerp(P1.set(0.26, -0.2, 0.04), k); g.curlL = g.curlR = mix(0.25, 1.1, k); g.crouch = 0.09; } // Rolls the neck, fist in hand.
    else if (m === 3) { const k = now(8, 3.6, 2); g.crouch = 0.07 + 0.5 * k; g.bend = 0.07 + 0.5 * k; g.hipZ += 0.12 * k * w(2.4); g.handL.lerp(P1.set(0.3, -0.3, -0.35), k); g.handR.lerp(P1.set(0.2, -0.3, 0.35), k); g.rest *= 1 - k; } // Loosens the knees from side to side.
    else { const k = now(11, 2.6, 3); g.crouch = 0.05; g.bend = 0.03 - 0.12 * k; g.chestYaw -= 0.25; g.near = k; g.rest *= 1 - k; g.handR.lerp(P1.set(0.2, 0.3, 0.1), k); g.headPitch -= 0.1 * k; g.headYaw = 0.75 + about * 0.4; } // Hardly moves, and yawns.
  }
  private cheer(g: Stance, k: number) {
    const m = this.style.mood, t = this.t, w = (f: number, p = 0) => Math.sin(t * f + p), beat = Math.abs(w(4.6)), a = P1, b = P5; g.near = mix(g.near, 1, k); g.rest *= 1 - k; g.trail *= 1 - k; g.crouch = mix(g.crouch, 0.08, k); g.headPitch = mix(g.headPitch, -0.25, k); g.curlL = g.curlR = 1.15; g.hipYaw = mix(g.hipYaw, 0.3, k); g.chestYaw = mix(g.chestYaw, 0.25, k); g.headYaw = mix(g.headYaw, 0.3, k); g.side *= 1 - k;
    if (m === 0) { a.set(0.1, 0.62 + 0.1 * beat, -0.2); b.set(0.1, 0.62 + 0.1 * beat, 0.2); g.crouch += 0.2 * (1 - beat) * k; g.bend = mix(g.bend, -0.08, k); }
    else if (m === 1) { a.set(0.12, -0.34, -0.26); b.set(0.2, 0.42 + 0.26 * w(7), 0.18); g.bend = mix(g.bend, 0.05 - 0.1 * w(7), k); g.chestYaw += 0.2 * w(7) * k; }
    else if (m === 2) { a.set(0.14, 0.2, -0.62); b.set(0.14, 0.2, 0.62); a.y += 0.12 * w(3); b.y += 0.12 * w(3); g.bend = mix(g.bend, -0.2, k); g.headPitch = mix(g.headPitch, -0.45, k); g.crouch += 0.08 * k; }
    else if (m === 3) { a.set(0.02, 0.6, -0.36 - 0.05 * w(5)); b.set(0.02, 0.6, 0.36 + 0.05 * w(5)); g.chestYaw += 0.35 * w(2.5) * k; g.bend = mix(g.bend, -0.12, k); g.curlL = g.curlR = 0.1; }
    else { a.set(0.05, -0.48, -0.26); b.set(0.18, 0.5, 0.26 + 0.1 * w(6)); g.bend = mix(g.bend, 0, k); g.curlR = 0.12; g.curlL = 0.3; g.headTilt = 0.12 * k; }
    g.handL.lerp(a, k); g.handR.lerp(b, k);
  }
  private spent = 0;
  private nod(g: Stance, k: number) {
    const m = this.style.mood, w = (f: number, p = 0) => Math.sin(this.t * f + p), a = P1, b = P5; g.near = mix(g.near, 1, k); g.rest *= 1 - k; g.trail *= 1 - k; g.crouch = mix(g.crouch, 0.1, k); g.bend = mix(g.bend, 0.1, k); g.hipYaw = mix(g.hipYaw, 0.3, k); g.chestYaw = mix(g.chestYaw, 0.25, k); g.headYaw = mix(g.headYaw, 0.3, k); g.side *= 1 - k;
    if (m === 0) { const d = smooth(2.6, 1.7, this.spent); a.set(0.02, -0.34, -0.27).lerp(P2.set(0.34, -0.38, -0.17), d); b.set(0.02, -0.34, 0.27).lerp(P2.set(0.34, -0.38, 0.17), d); g.crouch = mix(g.crouch, 0.42, k * d); g.bend = mix(g.bend, 0.95 + 0.05 * w(4), k * d); g.headPitch = mix(g.headPitch, 0.35, k * d); g.curlL = g.curlR = mix(0.7, 0.35, d); } // Hands on the knees, out of breath, then up again with hands on the hips.
    else if (m === 1) { a.set(0.02, -0.34, -0.27); b.set(0.02, 0.42, 0.14); g.headPitch = mix(g.headPitch, 0.3, k); g.headTilt = 0.1 * w(2) * k; } // A hand on the head.
    else if (m === 2) { const c = 0.05 + 0.09 * Math.abs(w(8)); a.set(0.34, 0, -c); b.set(0.34, 0, c); g.curlL = g.curlR = 0.1; } // Claps for the winner.
    else if (m === 3) { const c = smooth(0.2, 0.9, w(1.6)); a.set(0.2, -0.26 + 0.16 * c, -0.42); b.set(0.2, -0.26 + 0.16 * c, 0.42); g.headTilt = 0.22 * c * k; g.curlL = g.curlR = 0.05; } // Shrugs.
    else { a.set(0.05, -0.48, -0.26); b.set(0.2, 0.32 + 0.03 * w(9), 0.3 + 0.12 * w(9)); g.headPitch = mix(g.headPitch, 0.1 + 0.18 * Math.max(0, w(3)), k); g.curlR = 0.1; } // A small wave and a nod.
    g.handL.lerp(a, k); g.handR.lerp(b, k);
  }

  settle(l: Look) { this.aim(l, this.g); const { handL, handR } = this.s; Object.assign(this.s, this.g, { handL: handL.copy(this.g.handL), handR: handR.copy(this.g.handR) }); this.jump = true; this.solve(l); this.jump = false; }

  update(l: Look, dt: number) {
    this.t += dt; this.dt = dt; this.clocks(l, dt); this.wind.value = smooth(4, 24, l.speed) * (0.8 + 0.2 * Math.sin(this.t * 3));
    // A fall ends in a pose of its own. The new one starts from it, bone by bone.
    if (this.lying) { this.lying = false; this.squat = this.squatV = this.turn = 0; this.popT = this.shoveT = 9; this.fade = 0; this.keep(); this.settle(l); this.fade = 1; this.fadeFor = 0.22; this.solve(l); return; }
    this.aim(l, this.g); const a = this.s, b = this.g, quick = this.popT < 0.2 ? 34 : l.mode === "air" ? 20 : this.shoveT < SHOVE ? 32 : l.stagger > 0.3 ? 22 : l.hit > 1 ? 15 : (l.rise ?? 0) > 0 ? 14 : 10;
    for (const k of EASED) { const d = ease(a[k], b[k], quick, dt) - a[k], most = (FASTEST[k] ?? 13) * dt; a[k] += clamp(d, -most, most); }
    const f = 1 - Math.exp(-quick * 0.85 * dt); a.handL.lerp(b.handL, f); a.handR.lerp(b.handR, f); this.solve(l);
  }

  /** The pose of the last picture in the world's own space, for going over from it into another way of moving. */
  private lying = false; private fade = 0; private fadeFor = 0.2; private last: Quaternion[] = []; private readonly lastAt: Vector3; private wasQ: Quaternion[] = []; private wasAt: Vector3 | null = null; private readonly off = new Vector3(); private readonly turned: Quaternion[] = [];
  private keep() { const { q } = this.rig; this.wasQ = q.map((x, i) => (this.wasQ[i] ?? new Quaternion()).copy(this.last[i] ?? x)); this.wasAt = this.lastAt.clone(); }
  /** Hands the bones to the screen, still partly in the pose that is being left. */
  private show() {
    const R = this.rig, here = Q1.copy(this.group.quaternion).multiply(this.body.quaternion), un = Q3.copy(here).invert(), hips = P1.copy(R.p[0]).add(this.body.position).applyQuaternion(here).add(this.group.position);
    if (this.fade > 0) { if (this.wasAt) { this.off.copy(this.wasAt).sub(hips).clampLength(0, 0.7); this.wasAt = null; } else this.fade = Math.max(0, this.fade - this.dt / this.fadeFor); const k = smooth(0, 1, this.fade); this.wasQ.forEach((x, i) => (this.turned[i] ??= new Quaternion()).copy(un).multiply(x)); hips.addScaledVector(this.off, k); R.p[0].addScaledVector(P3.copy(this.off).applyQuaternion(un), k); R.blend(this.turned, k); if (this.helmet) { this.helmet.position.copy(R.p[R.at.head]); this.helmet.quaternion.copy(R.q[R.at.head]); } }
    R.commit(); for (let i = 0; i < R.q.length; i++) (this.last[i] ??= new Quaternion()).copy(here).multiply(R.q[i]); this.lastAt.copy(hips);
  }

  /** Where the joints are now, for a body that is about to fall. Rider space. */
  joints(): Vector3[] { const { p, at } = this.rig; return JOINTS.map((n) => p[at[n]].clone()); }
  /** The crouch in which somebody is back on their board after a fall: joints and board, on level ground at the origin with -Z ahead. */
  standing() { const l = { ...idleLook(), mode: "ground" as const, rise: 1, speed: 3 }, g = this.board.group, f = this.fade; this.squat = this.squatV = this.turn = this.grabbed = 0; this.popT = this.shoveT = 9; this.slideT = 0; this.fade = 0; const last = this.last, at = this.lastAt.clone(), t = this.t; this.last = []; this.settle(l); this.last = last; this.lastAt.copy(at); this.t = t; this.fade = f; return { joints: this.joints(), p: g.position.clone(), q: g.quaternion.clone() }; }
  private readonly pelvis = new Quaternion(); private readonly ribs = new Quaternion();
  /** Poses the body from joints that are moved by something else. */
  limp(j: readonly Vector3[], dt = 1 / 60) {
    const R = this.rig, at = R.at, basis = (left: Vector3, right: Vector3, low: Vector3, high: Vector3, out: Quaternion) => { const x = new Vector3().subVectors(left, right).normalize(), y = new Vector3().subVectors(high, low).normalize(), z = new Vector3().crossVectors(x, y).normalize(); y.crossVectors(z, x); return out.setFromRotationMatrix(new Matrix4().makeBasis(x, y, z)); };
    const first = !this.lying; if (first) { this.keep(); this.fade = 1; this.fadeFor = 0.14; } this.lying = true; this.dt = dt; this.t += dt; R.swing = 16 * dt;
    // A trunk rolls over, it does not turn inside out: hips and chest follow the joints only so fast, and never twist far apart.
    const hq = this.pelvis, cq = this.ribs; if (first) { basis(j[9], j[10], j[0], j[1], hq); basis(j[3], j[4], j[0], j[1], cq); } else { hq.rotateTowards(basis(j[9], j[10], j[0], j[1], Q3), 17 * dt); cq.rotateTowards(basis(j[3], j[4], j[0], j[1], Q3), 17 * dt); } if (hq.angleTo(cq) > 1.5) cq.copy(Q3.copy(hq).rotateTowards(cq, 1.5)); R.q[at.hips].copy(hq); R.p[at.hips].copy(j[0]); R.hang("spine1", "hips", Q3.copy(hq).slerp(cq, 0.4)); R.hang("spine2", "spine1", Q3.copy(hq).slerp(cq, 0.72)); R.hang("chest", "spine2", cq); const hd = Q4.copy(cq).premultiply(Q3.setFromUnitVectors(P1.set(0, 1, 0).applyQuaternion(cq), P2.subVectors(j[2], j[1]).normalize())); R.hang("neck", "chest", Q3.copy(cq).slerp(hd, 0.5)); R.hang("head", "neck", hd); if (this.helmet) { this.helmet.position.copy(R.p[at.head]); this.helmet.quaternion.copy(R.q[at.head]); }
    for (const side of [0, 1] as const) { const n = side ? "R" : "L"; R.hang(`thigh.${n}`, "hips", hq); const hip = R.p[at[`thigh.${n}`]], a = j[13 + side], k = new Vector3().copy(j[11 + side]).sub(P1.addVectors(hip, a).multiplyScalar(0.5)), fwd = new Vector3().copy(k).normalize(), y = new Vector3().subVectors(j[11 + side], a).normalize(), x = new Vector3().crossVectors(y, fwd).normalize(); if (x.lengthSq() < 0.5) x.set(1, 0, 0).applyQuaternion(hq); fwd.crossVectors(x, y);
      // Somebody who is getting up puts the sole flat on the ground.
      const fq = new Quaternion().setFromRotationMatrix(new Matrix4().makeBasis(x, y, fwd)), flat = smooth(0.2, 0.42, j[0].y - a.y) * smooth(0.1, 0.3, j[11 + side].y - a.y); if (flat > 0 && Math.hypot(fwd.x, fwd.z) > 0.05) fq.slerp(Q5.setFromAxisAngle(Yaxis, Math.atan2(fwd.x, fwd.z)), flat); R.leg(side, a.clone(), k, fq);
      R.hang(`clav.${n}`, "chest", cq); R.hang(`arm.${n}`, `clav.${n}`, cq); const h = j[7 + side].clone(), e2 = new Vector3().copy(j[5 + side]).sub(P1.addVectors(R.p[at[`arm.${n}`]], h).multiplyScalar(0.5)); R.arm(side, h, e2, 0.5); }
    this.body.position.y = 0; this.board.flat(0); this.s.hold = 0; this.show();
  }

  /** The board as the feet feel it: tipped, wobbling and lifted, but without its turn in a flip. */
  private readonly base = new Quaternion(); private readonly baseAt = new Vector3(); private readonly ankles = [new Vector3(), new Vector3()]; private readonly soles = [new Quaternion(), new Quaternion()]; private readonly knees = [new Vector3(), new Vector3()];
  private lifted() { return smooth(0, 0.17, this.turn) * smooth(0.99, 0.8, this.turn); }
  private solve(l: Look) {
    const { rig, s, style: S, base, baseAt } = this, R = rig, at = R.at, t = this.t, bg = this.board.group; R.swing = this.jump ? Infinity : 15 * this.dt;
    const rough = l.rough ?? 0, sway = l.stagger * l.stagger, x = 1 - l.stagger, squat = this.squat, P = P1.set(0, mix(DECK * 0.8, WHEEL, Math.abs(s.pivot)), 0.335 * s.pivot), rock = Math.sin(x * 24) * 0.26 * sway * l.staggerSide + rough * 0.028 * Math.sin(t * 71);
    base.setFromEuler(e.set(s.pitch + rough * 0.02 * Math.sin(t * 57 + 1), Math.sin(x * 19) * 0.3 * sway * (1 - s.hold), rock, "XYZ")); baseAt.copy(P).sub(P2.copy(P).applyQuaternion(base)); baseAt.y += 0.11 * Math.abs(Math.sin(rock)) + rough * 0.005 * (1 + Math.sin(t * 83)); bg.quaternion.copy(base); bg.position.copy(baseAt);
    // What the trucks cannot take of a lean lifts the wheels on one side, so all of it comes up until the low ones stand on the road.
    const road = l.mode === "ground" ? 1 : 0; this.down = this.jump ? road : ease(this.down, road, 12, this.dt); const tip = l.lean * Math.cos(l.slip), left = this.board.flat(tip * this.down); this.body.position.y = this.down * (0.122 * Math.abs(Math.sin(left)) + WHEEL * (1 - Math.cos(tip)));

    const turn = (yaw: number, bend: number, side: number, out: Quaternion) => out.setFromAxisAngle(Yaxis, Math.PI / 2 + yaw).multiply(Q1.setFromEuler(e.set(bend, 0, side, "XYZ")));
    const bend = s.bend + squat * 0.42, hq = R.q[at.hips], tall = R.hipY, low = mix(0.985, 0.5, clamp(s.crouch + squat, -0.03, 1.08)), rest = R.rest("hips");
    turn(s.hipYaw, bend * 0.42, s.side * 0.5, hq); const cq = turn(s.chestYaw, bend, s.side, Q2);
    // Balance: as the back folds forwards the hips go back. Bumps are taken up by the legs.
    const over = P3.set(0, DECK, s.hipZ).applyQuaternion(base).add(baseAt).y - DECK;
    R.p[at.hips].set(s.hipX - Math.sin(bend) * 0.13 * Math.cos(s.chestYaw), DECK * (1 - smooth(0.35, 0.95, s.hold)) + tall * low + s.hipUp + (rest.y - R.hipY) + over * (1 - s.hold) - (l.bump ?? 0) - rough * 0.018 * (1 + Math.sin(t * 43)), s.hipZ + Math.sin(bend) * 0.13 * Math.sin(s.chestYaw));
    R.hang("spine1", "hips", Q3.copy(hq).slerp(cq, 0.4)); R.hang("spine2", "spine1", Q3.copy(hq).slerp(cq, 0.72)); R.hang("chest", "spine2", cq);
    const look = turn(s.headYaw, s.headPitch + Math.max(0, bend - 0.35) * 0.32, s.headTilt, Q4); R.hang("neck", "chest", Q3.copy(cq).slerp(look, 0.42)); R.hang("head", "neck", look);

    const held = s.hold > 0.001, down = held ? this.carry(s.hold) : 0, k = this.grabbed, grab = k > 0.02 && !held; if (grab) this.reachDown(l); if (!held) this.spun();
    // Feet: on the deck wherever it is, except when pushing, stepping down or flicking it round.
    const f = this.turn, lifted = f > 0 ? this.lifted() : 0, out = f > 0 ? smooth(0, 0.13, f) * smooth(0.66, 0.3, f) : 0, pushing = this.stride;
    for (const side of [0, 1] as const) {
      // Front foot angled towards the nose, back foot square across the board.
      const front = side === 0, z = front ? -S.wide : S.wide + 0.02, foot = this.ankles[side].set(-0.012, DECK + 0.004, z), fq = this.soles[side], knee = this.knees[side].set(0.85, 0.25, front ? -0.42 : 0.12); let yaw = front ? 0.42 : 0.06, heel = 0, roll = 0;
      if (f > 0) { const way = front ? -Math.sign(this.roll) * 0.34 : this.yaw ? 0.24 : 0; foot.x += way * out; foot.z += (front ? -0.1 : 0.05) * out; foot.y += (front ? 0.29 : 0.25) * lifted + (front ? 0.02 : -0.05) * out; roll = way * out * 1.9; knee.z += (front ? -0.35 : 0.35) * lifted; yaw += front ? 0.35 * out : -0.2 * out; }
      foot.applyQuaternion(base).add(baseAt);
      if (!front && pushing > 0) { // The back foot lifts off sideways, sweeps the ground from front to back, and comes back over the edge.
        const t = pushing, out = smooth(0, 0.12, t) * smooth(0.97, 0.82, t), turned = smooth(0, 0.22, t) * smooth(0.99, 0.78, t), down = smooth(0.11, 0.23, t) * smooth(0.78, 0.6, t);
        foot.set(mix(foot.x, 0.25, out), mix(foot.y + 0.075 * smooth(0, 0.07, t) * smooth(1, 0.92, t), 0.004, down), t < 0.24 ? mix(z, -0.27, smooth(0.02, 0.24, t)) : t < 0.62 ? mix(-0.27, 0.36, (t - 0.24) / 0.38) : mix(0.36 + 0.04 * Math.sin(smooth(0.62, 0.95, t) * Math.PI), z, smooth(0.66, 0.92, t)));
        yaw = mix(yaw, Math.PI / 2, turned); heel = 0.75 * smooth(0.4, 0.62, t) * smooth(0.95, 0.68, t); foot.y += 0.045 * Math.sin(heel); knee.lerp(P2.set(0.4, 0.1, -0.9), turned);
      }
      if (held) { // A small hop down, with the board already on its way out from underneath.
        const h = s.hold, t = smooth(0.12, 0.95, h); foot.set(mix(foot.x, front ? -0.19 : 0.05, t), DECK * (1 - down) + 0.004 + 0.09 * Math.sin(smooth(0.05, 0.95, h) * Math.PI), mix(z, front ? -0.06 : 0.02, t)); yaw = mix(yaw, front ? 1.62 : 1.02, t); knee.lerp(P2.set(front ? -0.1 : 0.5, 0.2, -0.9), t);
      }
      fq.setFromAxisAngle(Yaxis, Math.PI / 2 + yaw); if (heel) fq.multiply(Q1.setFromAxisAngle(X1, heel)); if (roll) fq.premultiply(Q1.setFromAxisAngle(Z1, -roll)); if (!held) fq.premultiply(base);
      if (grab && l.grabTo === "toe") knee.z = mix(knee.z, front ? -0.5 : 0.4, k); foot.sub(P2.set(0, -R.ankleUp, 0.055).applyQuaternion(fq)); this.heels[side] = heel;
    }
    // No higher than both legs reach, so that the shoes stay on the board.
    let sink = 0; for (const side of [0, 1] as const) { const n = side ? "R" : "L", a = this.ankles[side], o = P2.copy(R.rest(`thigh.${n}`)).sub(rest).applyQuaternion(hq), dx = R.p[0].x + o.x - a.x, dz = R.p[0].z + o.z - a.z, L = R.legLength * 0.992; sink = Math.max(sink, R.p[0].y + o.y - a.y - Math.sqrt(Math.max(0.01, L * L - dx * dx - dz * dz))); }
    if (sink > 0) for (const n of TRUNK) R.p[at[n]].y -= sink; if (this.helmet) { this.helmet.position.copy(R.p[at.head]); this.helmet.quaternion.copy(R.q[at.head]); }
    for (const side of [0, 1] as const) { const foot = this.ankles[side], knee = this.knees[side]; R.hang(side ? "thigh.R" : "thigh.L", "hips", hq); if (grab || (!(side && pushing > 0) && !held && l.mode !== "idle")) this.part(side, foot, knee); else this.swung[side] = 0; R.leg(side, foot, knee, this.soles[side], this.heels[side] * 0.8); }

    const shoulders = P4.copy(R.p[at.chest]).addScaledVector(P2.set(0, 1, 0).applyQuaternion(cq), 0.2), shove = this.shoveT < SHOVE ? smooth(-0.02, 0.062, this.shoveT) * smooth(SHOVE * 0.95, 0.15, this.shoveT) : 0, sliding = smooth(0.55, 0.95, Math.abs(l.slide)) * smooth(0.12, 0.4, this.slideT);
    for (const side of [0, 1] as const) {
      const n = side ? "R" : "L", d = side ? 1 : -1; const cl = Q6.copy(cq); R.hang(`clav.${n}`, "chest", cl); R.hang(`arm.${n}`, `clav.${n}`, cl);
      const h = side ? s.handR : s.handL, near = s.near; // Hands are given with the body side-on and turned with the chest.
      const w = P1.set(h.x, h.y - squat * 0.22 + rough * 0.024 * Math.sin(t * 43 + 1.2 + side), h.z); w.applyAxisAngle(Yaxis, (s.chestYaw - 0.72) * mix(0.8, 1, near) * (1 - s.rest)); if (near > 0.01) { P2.set(-h.z, h.y - squat * 0.15, h.x).applyQuaternion(cq); w.lerp(P2, near); }
      w.add(shoulders); let turned: Quaternion | undefined, much = 1; const back = s.trail * (1 - k); if (back > 0.01) w.lerp(P2.set(d * 0.1, -0.18 + 0.018 * Math.sin(t * 11 + side * 2) + squat * 0.35, 1).normalize().multiplyScalar(R.reach(side) * 1.12).add(R.p[at[`arm.${n}`]]), back);
      const elbow = P3.set(side ? -0.3 : -0.25, -0.35, side ? 0.75 : -0.7); if (near > 0.01) elbow.lerp(P2.set(side ? 0.6 : -0.6, mix(0.55, -0.15, smooth(-0.24, -0.04, h.y)), -0.45).applyQuaternion(cq), smooth(0.1, 0.7, near)); if (s.wing > 0.01) elbow.lerp(P2.set(-d * 0.5, -0.7, -0.6).applyQuaternion(cq), s.wing); if (back > 0.01) elbow.lerp(P2.set(side ? 0.5 : -0.5, 0.6, 0), smooth(0.1, 0.7, back));
      // Hanging hands turn their palms to the thighs.
      if (s.rest > 0.01) { turned = R.hold(side, P2.set(-d * 0.06, -1, 0.2).applyQuaternion(cq), P5.set(d, 0, -0.3).applyQuaternion(cq), this.hand); much = s.rest * 0.85; elbow.lerp(P2.set(-d * 0.35, 0, -1).applyQuaternion(cq), smooth(0, 0.6, s.rest)); }
      if (grab && l.grabHand === n) { w.lerp(this.wrist, k); turned = this.hand.copy(this.grip); much = k; elbow.lerp(P2.set(l.grabTo === "heel" ? -0.6 : 0.3, 0.1, d * 0.8), k); }
      if (held && side) { const t = smooth(0.45, 1, s.hold); this.holdOf(1, P2.set(-0.015, DECK - 0.011 + lift(0, NOSE), -NOSE), P5.set(0, 0, 1), bg.quaternion, bg.position); w.lerp(this.wrist, t); turned = turned ? turned.slerp(this.grip, t) : this.hand.copy(this.grip); much = Math.max(much, t); elbow.lerp(P2.set(0.7, -0.2, 0.7), t); }
      const rise = side ? smooth(0, 0.8, l.rise ?? 0) : 0; if (rise > 0) { w.lerp(P2.set(0.4, 0.13, 0.3), rise); turned = R.hold(1, P2.set(0.5, -0.8, 0.3), P5.set(-0.4, -0.6, -0.3), this.hand); much = rise; }
      if (shove > 0 && (l.shoveSide > 0 ? 1 : 0) === side) { // The flat of the hand against the other one's shoulder.
        const o = R.p[at[`arm.${n}`]], some = l.reachX || l.reachY || l.reachZ, to = some ? P2.set(l.reachX!, l.reachY!, l.reachZ!) : P2.set(o.x + d * 0.6, o.y + 0.02, o.z - 0.1), dir = P5.copy(to).sub(o).normalize(); this.gap = to.distanceTo(o) - R.reach(side); to.addScaledVector(dir, -0.09); w.lerp(to, shove); turned = R.hold(side, new Vector3(0, 1, 0).addScaledVector(dir, 0.25), dir, this.hand); much = shove; elbow.lerp(P2.set(0, -1, d * 0.3), shove); }
      if (sliding > 0 && side === (l.slide > 0 ? 1 : 0)) { const gx = side ? 0.6 : -0.56, gz = side ? 0.24 : -0.3; w.lerp(P2.set(gx, 0.1 + gx * Math.tan(tip) - this.body.position.y, gz), sliding); elbow.lerp(P2.set(side ? 0.2 : -0.3, 0.3, side ? 0.8 : -0.8), sliding); }
      // Hands are quick, but they do not jump.
      const from = this.reached[side], most = (shove > 0 ? 17 : 10) * this.dt; w.sub(shoulders); if (!this.jump && !grab) { const far = w.distanceTo(from); if (far > most) w.lerpVectors(from, w, most / far); } from.copy(w); w.add(shoulders);
      R.arm(side, w, elbow, side ? mix(s.curlR, 0.74, smooth(0.6, 1, s.hold)) : s.curlL, turned, much);
    }
    this.show();
  }
  private readonly heels = [0, 0]; private readonly reached = [new Vector3(), new Vector3()];
  /** How much further away the shoulder is than the arm can reach. For checks. */
  gap = 0;

  /** The board's turn under the feet, about its own middle. */
  private spun() {
    const g = this.board.group, u = clamp((this.turn - 0.05) / 0.82, 0, 1), p = mix(u, u * u * (3 - 2 * u), 0.55), full = Math.PI * 2, q = Q5.setFromEuler(e.set(0, this.half * Math.PI + this.yaw * full * (this.turn > 0 ? p : 0), this.turn > 0 ? this.roll * full * p : 0, "XYZ")), c = P5.set(0, 0.085, 0);
    g.position.copy(c).sub(P2.copy(c).applyQuaternion(q)); if (this.turn > 0) g.position.y += 0.12 * this.lifted(); g.position.applyQuaternion(this.base).add(this.baseAt); g.quaternion.copy(this.base).multiply(q);
  }

  private readonly tilt = new Quaternion(); private readonly raise = new Vector3(); readonly wrist = new Vector3(); private readonly grip = new Quaternion(); private readonly hand = new Quaternion();
  /** Where wrist and hand go to close round the deck's edge at a point of the board, with `inward` pointing from the edge into the deck. Fingers underneath, thumb on top. */
  private holdOf(side: 0 | 1, edge: Vector3, inward: Vector3, q: Quaternion, p: Vector3) {
    const R = this.rig, along = new Vector3(0, 1, 0).cross(inward).applyQuaternion(q), dir = new Vector3(0, -1, 0).applyQuaternion(q), palm = inward.applyQuaternion(q); edge.applyQuaternion(q).add(p);
    // The hand slants along the edge with the arm, so the wrist isn't bent more than it must be.
    dir.addScaledVector(along, clamp(new Vector3().subVectors(edge, R.p[R.at[side ? "arm.R" : "arm.L"]]).normalize().dot(along) * 0.9, -0.6, 0.6)); R.hold(side, dir, palm, this.grip); this.wrist.copy(edge).sub(R.crook(side, this.grip, 0.016, along));
  }
  /** Tips the board and brings it up, feet and all, until the hand closes round its edge. */
  private reachDown(l: Look) {
    const R = this.rig, { base, baseAt } = this, k = this.grabbed, side = l.grabHand === "R" ? 1 : 0, to = l.grabTo, end = to === "nose" ? -1 : to === "tail" ? 1 : 0, across = to === "toe" ? 1 : to === "heel" ? -1 : 0, z = side ? 0.06 : -0.04, was = baseAt.clone(), S = this.style;
    this.tilt.setFromEuler(e.set((end * -0.32 + (end ? 0 : S.poke)) * k, // Nose and tail swing out on the side the rider faces, or the grabbing hand would be hidden behind them.
      end ? ((end < 0 ? -1 : 0.62) + S.twist * 0.2) * k : S.twist * k, across * 0.3 * k, "XYZ")); base.premultiply(this.tilt); this.raise.set(0, 0.04, 0); const cq = Q2, n = side ? "R" : "L"; R.hang(`clav.${n}`, "chest", cq); R.hang(`arm.${n}`, `clav.${n}`, cq);
    const place = () => {
      baseAt.copy(was).sub(PIVOT).applyQuaternion(this.tilt).add(PIVOT).add(this.raise);
      if (end) this.holdOf(side, P2.set(0, DECK - 0.011 + lift(0, NOSE), end * (NOSE - 0.004)), P5.set(0, 0, -end), base, baseAt); else this.holdOf(side, P2.set(across * outline(z), DECK - 0.011 + lift(outline(z), z), z), P5.set(-across, 0, 0), base, baseAt);
    };
    for (let i = 0; i < 4; i++) { place(); const gap = P4.subVectors(R.p[R.at[`arm.${n}`]], this.wrist), far = gap.length() - R.reach(side) * 0.965; if (far <= 0) break; this.raise.addScaledVector(gap.normalize(), far); }
    // Early on the body is still upright, so the board only comes up as the crouch gets there.
    this.raise.multiplyScalar(k * k); place();
  }
  /** How far each knee is swung about the line from hip to ankle. */
  private readonly swung = [0, 0]; private jump = true; private dt = 0; private down = 0;
  /** Folded this deep a knee can end up inside the chest, so it swings aside just as far as it must. */
  private part(side: 0 | 1, ankle: Vector3, knee: Vector3) {
    const { p, at } = this.rig, hip = p[at[side ? "thigh.R" : "thigh.L"]], low = p[at.spine1], up = P2.subVectors(p[at.neck], low), long = up.lengthSq(), line = P3.subVectors(ankle, hip).normalize(), out = side ? -1 : 1, need = 0.19 * this.size, across = P4.set(1, 0, 0).applyQuaternion(this.rig.q[at.chest]), slim = 1 - need / (this.rig.rest("arm.L").x + 0.085), wide = this.rig.knee(side, ankle, knee, K0, K1, K2);
    // A chest is wider than it is deep.
    const room = (a: number) => { K3.copy(K0).addScaledVector(K1, Math.cos(a) * wide).addScaledVector(K2, Math.sin(a) * wide); let m = 9; for (const f of ALONG) { P1.copy(hip).lerp(K3, f).sub(low); P1.addScaledVector(up, -clamp(P1.dot(up) / long, 0, 1)); m = Math.min(m, P1.addScaledVector(across, -P1.dot(across) * slim).length()); } return m; };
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
const HOLDS: Record<string, [number, number, number, number, number]> = { Rtoe: [0.55, 0.95, 1.3, 0.16, 0.0], Lheel: [0.8, 1.3, 1.42, -0.04, -0.13], Rheel: [0.1, -0.25, 1.25, 0.16, 0.0], Lnose: [0.15, 0.3, 1.05, -0.36, -0.02], Rtail: [0.4, 0.4, 1.1, 0.42, -0.02] };
export const JOINTS = ["hips", "chest", "head", "arm.L", "arm.R", "fore.L", "fore.R", "hand.L", "hand.R", "thigh.L", "thigh.R", "shin.L", "shin.R", "foot.L", "foot.R"];
/** Nobody straightens or turns quicker than this, a second. */
const FASTEST: Partial<Record<(typeof EASED)[number], number>> = { crouch: 8.5, bend: 9, chestYaw: 12, hipYaw: 10, side: 7, hipZ: 3, hipX: 3, headYaw: 16, near: 9, wing: 9, rest: 9, trail: 9 };
const TRUNK = ["hips", "spine1", "spine2", "chest", "neck", "head"], ALONG = [0.55, 0.7, 0.85, 1];
/** How fast knees spring back after a landing, radians a second, and how long a shove takes. */
const W = 11.5, SHOVE = 0.46;
const K0 = new Vector3(), K1 = new Vector3(), K2 = new Vector3(), K3 = new Vector3();
const PIVOT = new Vector3(0, DECK, 0), P1 = new Vector3(), P2 = new Vector3(), P3 = new Vector3(), P4 = new Vector3(), P5 = new Vector3(), X1 = new Vector3(1, 0, 0), Z1 = new Vector3(0, 0, 1), Q1 = new Quaternion(), Q2 = new Quaternion(), Q3 = new Quaternion(), Q4 = new Quaternion(), Q5 = new Quaternion(), Q6 = new Quaternion();
