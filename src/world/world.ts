import { AdditiveBlending, CubeCamera, DepthTexture, DoubleSide, type BufferGeometry, Group, HalfFloatType, InstancedMesh, LessEqualCompare, LinearFilter, LOD, type Material, Matrix4, Mesh, MeshBasicMaterial, type MeshStandardMaterial, Object3D, OrthographicCamera, PlaneGeometry, PMREMGenerator, RedFormat, Scene, ShaderMaterial, type Texture, UnsignedShortType, Vector3, Vector4, WebGLCubeRenderTarget, type WebGLRenderer, WebGLRenderTarget } from "three";
import { now, shared, SUN } from "../render/light";
import { given } from "../render/lit";
import type { RGB } from "../render/mood";
import { clamp, rng } from "../sim/math";
import { type Course, Terrain } from "../sim/course";
import { Cars, type CarSpot } from "./cars";
import type { Land } from "./land";
import { Mesher } from "./mesher";
import { greens, type Greens, Grove } from "./plants";
import { keepOnly, Props } from "./props";
import { type Covers, type Sign, Surface } from "./surface";
import { type Marks, type Placed, type Thing, THINGS, things } from "./works";

const PIECE = 110;
/** What a course looks like. Its default export from `src/courses/<id>/scenery.ts`, loaded only when the course is opened. */
export interface Scenery<L extends Land = Land> {
  /** Scans to load from public/props, besides those its blocks need. */
  props?: readonly string[];
  /** Other scans, sizes or dyes for some of the sixteen surfaces, and the words on the sign sheet. */
  covers?: Covers; signs?: Sign[];
  /** Colour of the marks on everything you can trick on, and the look of the signs before the side ways. Hand the same object to `rails`, `ramps`, `arrows` and `guides`. */
  marks?: Marks;
  /** Scans for block kinds of its own. */
  things?: Record<string, Thing>;
  land(course: Course): L;
  /** Puts everything in its place. Works in one go, so keep it under a second. */
  build(site: Site<L>): void;
  /** Size of the picture that holds the still shadows, in pixels: across the sun's view and along it. 4096 by 5120 unless given. */
  shadows?: [number, number];
  /** How many metres of street ahead are worth drawing from a place. Meshes in `site.add` count too when `userData.from` says where along the road they begin. */
  sight?: (s: number) => number;
}
interface Cell { mesher: Mesher; at: Vector3; reach: number }
interface Pool { x: number; y: number; z: number; reach: number; colour: RGB }

/** What a course builds with. Everything given to it here is thrown away again when another course is opened. */
export class Site<L extends Land = Land> {
  readonly meshers: { near: Mesher[]; far: Map<string, Mesher>; wide: Mesher; cells: Cell[] }; readonly placed: Placed[] = []; readonly extra: Object3D[] = []; readonly pools: Pool[] = []; readonly spots: CarSpot[] = [];
  readonly grove = new Grove(rng(77)); readonly mouths: { side: number }[];
  constructor(readonly course: Course, readonly land: L, private surface: Surface) { const w = now.night.windows, n = Math.ceil(course.main.length / PIECE); this.meshers = { near: Array.from({ length: n }, () => new Mesher(w)), far: new Map(), wide: new Mesher(w), cells: [] }; this.mouths = new Terrain(course).mouths; }
  /** The mesher for a place: things near the course go into pieces of 110 m along the main road. Give `s` when it is known, as looking it up is slow. */
  pick = (x: number, z: number, s?: number): Mesher => this.road(s ?? this.course.main.locate(x, z).s);
  road = (s: number): Mesher => { const { near } = this.meshers; return near[clamp(Math.floor(s / PIECE), 0, near.length - 1)]; };
  /** For things further off, in bands of 200 m. Give `x` too on a course that is wide rather than long. These reflect only the sky. */
  back = (z: number, x?: number): Mesher => { const { far } = this.meshers, k = `${Math.floor(z / 200)}|${x === undefined ? "" : Math.floor(x / 300)}`; let m = far.get(k); if (!m) { m = new Mesher(now.night.windows); far.set(k, m); } return m; };
  /** One piece for what is seen from everywhere, like a far shore. */
  get wide() { return this.meshers.wide; }
  /** A mesher with reflections and shade of its own, taken at a point: a tunnel, a station, a hall. Riders within `reach` metres of that point are lit by it too. */
  cell(x: number, y: number, z: number, reach = 30): Mesher { const mesher = new Mesher(now.night.windows); this.meshers.cells.push({ mesher, at: new Vector3(x, y, z), reach }); return mesher; }
  /** Copies of scans. */
  put(...p: Placed[]) { for (const q of p) this.placed.push(q); }
  /** Parked cars that nobody can hit. Those that can be hit are blocks of kind "car" and appear by themselves. */
  park(...c: CarSpot[]) { this.spots.push(...c); }
  /** Coloured light on the ground and on whatever stands in it, from a sign or a lamp `reach` metres wide. 1 is as bright as a lit shop window. `y` is the height of the light. */
  light(x: number, y: number, z: number, reach: number, colour: RGB) { this.pools.push({ x, y, z, reach, colour }); }
  /** Any other object. */
  add(o: Object3D) { this.extra.push(o); }
  /** Where the first string of bulbs hangs over the main road, for the light under them. The rest follow every 13 m. */
  bulbs(s: number) { this.surface.uniforms.uMarket.value.x = s; }
  /** No puddles on the main road between these places: there is a roof over it. */
  roofed(from: number, to: number) { this.surface.uniforms.uRoof.value.set(from, to); }
  /** Finishes walls that had to wait until all houses were up. */
  settle() { const { later } = this.land.plan; for (const f of later) f(); later.length = 0; }
}

const surface = new Surface();
export class World {
  readonly group = new Group(); readonly props = new Props(); land!: Land; private chunks: { material: MeshStandardMaterial; at: Vector3; reach: number }[] = []; private probes: (WebGLRenderTarget | undefined)[] = []; readonly stats = { triangles: 0, build: 0 };
  private depth = new Map<Material, Material>(); private far: MeshStandardMaterial[] = []; private grassy: InstancedMesh[] = []; private cars: Cars[] = []; private spans: Object3D[] = []; private still: WebGLRenderTarget | null = null; private pools: WebGLRenderTarget | null = null; private glows: Pool[] = []; private sharp: [number, number] = [4096, 5120];
  constructor(readonly course: Course, readonly scenery: Scenery) {}

  private green!: Greens;
  /** Fetches the files. */
  async load(renderer: WebGLRenderer) {
    const { course: c, scenery } = this, all: Record<string, Thing> = { ...THINGS, ...scenery.things }, names = [...new Set([...(scenery.props ?? []), ...c.blocks.flatMap((b) => (b.kind !== "car" && all[b.kind] ? [all[b.kind].name] : []))])]; this.sharp = scenery.shadows ?? this.sharp;
    [, this.green] = await Promise.all([surface.fit(renderer, scenery.covers, scenery.signs, scenery.marks, c.forks.map((f) => f.label)), greens(), this.props.load(names), keepOnly(names)]);
  }
  private site: Site | null = null;
  /** Works out where everything goes and what shape it has. Needs none of the files. */
  shape() { const t = performance.now(), { course, scenery } = this, land = (this.land = scenery.land(course)), site = (this.site = new Site(course, land, surface)); scenery.build(site); site.settle(); this.stats.build = Math.round(performance.now() - t); }
  /** Turns that into meshes. */
  build() {
    const { course: c, scenery, green } = this, site = this.site!; this.site = null;

    const { near, far, wide, cells } = site.meshers; near.forEach((m, i) => { if (!m.n) return; const p = c.main.near(i * PIECE + PIECE / 2); this.piece(m, new Vector3(p.x, p.y + 3.4, p.z), i); }); let n = near.length; for (const k of cells) if (k.mesher.n) this.piece(k.mesher, k.at, n++, k.reach);
    const plain = surface.make(); this.far.push(plain); for (const m of [...far.values(), wide]) if (m.n) this.mesh(m, plain);
    this.props.add([...things(c, scenery.things), ...site.placed]); this.group.add(this.props.group); const g = site.grove.build(green); this.grassy = g.grass; this.depth = green.depth; this.group.add(...g.trees, ...g.grass, ...site.extra); this.glows = site.pools;
    const parked: CarSpot[] = [...c.blocks.filter((b) => b.kind === "car").map((b) => { const r = c.routes[b.route], p = r.near(b.s), o = { x: 0, y: 0, z: 0 }; r.point(b.s, b.lat, o); return { ...o, y: o.y + p.tilt * b.lat, yaw: p.heading + b.turn + (b.lat < 0 ? Math.PI : 0), pitch: Math.atan(p.slope) * (b.lat < 0 ? -1 : 1), style: b.id * 7 + 1, paint: b.id * 5 + 2, roll: 0 }; }), ...site.spots];
    const rows = new Map<string, CarSpot[]>(), block = now.night.windows ? 110 : 50; /* at night fewer, larger groups were quicker */ for (const p of parked) { const k = `${Math.floor(p.x / block)} ${Math.floor(p.z / block)}`; (rows.get(k) ?? rows.set(k, []).get(k)!).push(p); } for (const r of rows.values()) { const k = new Cars(r, false); this.cars.push(k); this.group.add(k.group); }
    this.group.traverse((o) => { if (o.userData.span) this.spans.push(o); if (o instanceof Mesh) this.stats.triangles += ((o.geometry.index?.count ?? o.geometry.attributes.position.count) / 3) * (o instanceof InstancedMesh ? o.count : 1); });
  }
  private mesh(m: Mesher, mat: MeshStandardMaterial) { const mesh = new Mesh(m.geometry(), mat); mesh.receiveShadow = true; mesh.matrixAutoUpdate = false; this.group.add(mesh); }
  private piece(m: Mesher, at: Vector3, i: number, reach = 0) { const material = surface.make(); this.mesh(m, material); if (!reach) this.group.children[this.group.children.length - 1].userData.from = i * PIECE; this.chunks[i] = { material, at, reach }; if (m.trim.n) this.trim(m.trim, material); }
  private trim(m: Mesher, mat: MeshStandardMaterial) { const g = m.geometry(), c = g.boundingSphere!.center.clone(), mesh = new Mesh(g.translate(-c.x, -c.y, -c.z), mat), lod = new LOD(); mesh.receiveShadow = true; lod.position.copy(c); lod.addLevel(mesh, 0).addLevel(new Object3D(), 280); this.group.add(lod); }

  /** The city's own shadows, drawn once from the sun into one big picture. */
  bakeSun(renderer: WebGLRenderer, scene: Scene) {
    const [width, height] = this.sharp, right = new Vector3().crossVectors(new Vector3(0, 1, 0), SUN).normalize(), up = new Vector3().crossVectors(SUN, right), box = { a0: 1e9, a1: -1e9, b0: 1e9, b1: -1e9, d0: 1e9, d1: -1e9 }; for (const r of this.course.routes) for (let i = 0; i <= r.length; i += 10) { const p = r.samples[i], v = new Vector3(p.x, p.y, p.z), a = v.dot(right), b = v.dot(up), d = v.dot(SUN); box.a0 = Math.min(box.a0, a - 45); box.a1 = Math.max(box.a1, a + 45); box.b0 = Math.min(box.b0, b - 14); box.b1 = Math.max(box.b1, b + 24); box.d0 = Math.min(box.d0, d); box.d1 = Math.max(box.d1, d); }
    const far = 900, cam = new OrthographicCamera(-(box.a1 - box.a0) / 2, (box.a1 - box.a0) / 2, (box.b1 - box.b0) / 2, -(box.b1 - box.b0) / 2, 1, box.d1 - box.d0 + far * 2), mid = right.clone().multiplyScalar((box.a0 + box.a1) / 2).addScaledVector(up, (box.b0 + box.b1) / 2).addScaledVector(SUN, box.d1 + far); cam.position.copy(mid); cam.up.copy(up); cam.lookAt(mid.clone().sub(SUN)); cam.updateMatrixWorld();
    // Sixteen bits are steps of four centimetres over the whole hill, a twentieth of what the shadow is moved by anyway.
    const depth = new DepthTexture(width, height, UnsignedShortType); depth.compareFunction = LessEqualCompare; depth.minFilter = depth.magFilter = LinearFilter; const target = (this.still = new WebGLRenderTarget(width, height, { depthTexture: depth, generateMipmaps: false, format: RedFormat })), plain = new MeshBasicMaterial({ colorWrite: false, side: DoubleSide }), kept: [Mesh, Material | Material[]][] = [], hidden: Object3D[] = [];
    scene.traverse((o) => { if (!(o instanceof Mesh) || !o.visible) return; if (o.userData.sea || o.userData.moving || o.userData.sky || this.grassy.includes(o as InstancedMesh)) { hidden.push(o); o.visible = false; return; } kept.push([o, o.material]); o.material = this.depth.get(o.material as Material) ?? plain; });
    const fog = scene.fog; scene.fog = null; const on = renderer.shadowMap.enabled; renderer.shadowMap.enabled = false; renderer.setRenderTarget(target); renderer.clear(); renderer.render(scene, cam);
    // Nobody looks at the colours, which three.js always makes too.
    const gl = renderer.getContext(), colour = renderer.properties.get(target.texture) as { __webglTexture?: WebGLTexture }; gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, null, 0); gl.deleteTexture(colour.__webglTexture ?? null);
    renderer.setRenderTarget(null); renderer.shadowMap.enabled = on; scene.fog = fog; for (const [o, m] of kept) o.material = m; for (const o of hidden) o.visible = true; plain.dispose();
    shared.uSunMap.value = depth; (shared.uSunMatrix.value as Matrix4).set(0.5, 0, 0, 0.5, 0, 0.5, 0, 0.5, 0, 0, 0.5, 0.5, 0, 0, 0, 1).multiply(cam.projectionMatrix).multiply(cam.matrixWorldInverse); shared.uSunOn.value = 1; return { metres: [(box.a1 - box.a0) / width, (box.b1 - box.b0) / height] };
  }

  /** All coloured lights drawn from above into one picture of the ground, with their height, so a street isn't lit by the bridge above it. */
  bakePools(renderer: WebGLRenderer) {
    const all = this.glows; shared.uPoolsOn.value = all.length ? 1 : 0; if (!all.length) return; let x0 = 1e9, x1 = -1e9, z0 = 1e9, z1 = -1e9; for (const p of all) { x0 = Math.min(x0, p.x - p.reach); x1 = Math.max(x1, p.x + p.reach); z0 = Math.min(z0, p.z - p.reach); z1 = Math.max(z1, p.z + p.reach); }
    const w = x1 - x0, h = z1 - z0, k = Math.min(2, 2048 / Math.max(w, h)), target = (this.pools = new WebGLRenderTarget(Math.ceil(w * k), Math.ceil(h * k), { type: HalfFloatType, depthBuffer: false, minFilter: LinearFilter, magFilter: LinearFilter, generateMipmaps: false })), g = new PlaneGeometry(2, 2), m = new ShaderMaterial({ depthTest: false, depthWrite: false, transparent: true, blending: AdditiveBlending, premultipliedAlpha: true, toneMapped: false, vertexShader: "varying vec2 vC; varying vec4 vL; void main() { vC = position.xy; vL = vec4(instanceColor, instanceMatrix[2][2]); gl_Position = projectionMatrix * viewMatrix * vec4(instanceMatrix[3].xy + position.xy * instanceMatrix[0][0], 0.0, 1.0); }", fragmentShader: "varying vec2 vC; varying vec4 vL; void main() { float d = dot(vC, vC); if (d > 1.0) discard; float k = (1.0 - d) * (1.0 - d) / (1.0 + d * 7.0); gl_FragColor = vec4(vL.rgb * k, (vL.r + vL.g + vL.b) * k * vL.w); }" });
    const q = new InstancedMesh(g, m, all.length), c = new Vector3(); all.forEach((p, i) => { q.setMatrixAt(i, new Matrix4().makeScale(p.reach, p.reach, p.y).setPosition(p.x, -p.z, 0)); q.setColorAt(i, c.set(...p.colour) as never); }); q.frustumCulled = false; const s = new Scene(); s.add(q); const cam = new OrthographicCamera(x0, x1, -z0, -z1, -1, 1);
    const auto = renderer.autoClear, alpha = renderer.getClearAlpha(); renderer.autoClear = true; renderer.setClearColor(0, 0); renderer.setRenderTarget(target); renderer.render(s, cam); renderer.setRenderTarget(null); renderer.setClearColor(0, alpha); renderer.autoClear = auto; g.dispose(); m.dispose(); q.dispose(); shared.uPools.value = target.texture; (shared.uPoolsAt.value as Vector4).set(x0, z1, 1 / w, -1 / h);
  }

  /** Sets one reflection for all pieces of the street, and that of the whole sky for what lies far off and for water. */
  reflect(t: Texture | null, sky: Texture | null) { for (const c of this.chunks) if (c) c.material.envMap = t; for (const m of this.far) m.envMap = sky; this.group.traverse((o) => { const m = (o as Mesh).material as MeshStandardMaterial | undefined; if (m?.userData?.sky) { m.envMap = sky; m.envMapIntensity = now.fill; } }); }
  /** What the street looks like from its middle, for reflections and for light in the shade. */
  bakeProbes(renderer: WebGLRenderer, scene: Scene, sky: Texture, make: PMREMGenerator) {
    const cube = new WebGLCubeRenderTarget(128, { type: HalfFloatType }), cam = new CubeCamera(0.3, 4500, cube); shared.uPastSteps.value = 0; const domes: Mesh[] = []; scene.traverse((o) => { if (o.userData.sky) domes.push(o as Mesh); }); const disc = (v: number) => { for (const d of domes) (d.material as ShaderMaterial).uniforms.uDisc.value = v; }; disc(0.1); for (const m of this.far) m.envMapIntensity = now.fill;
    this.chunks.forEach((c, i) => { cam.position.copy(c.at); cam.update(renderer, scene); this.probes[i] = make.fromCubemap(cube.texture); });
    this.reflect(null, sky); this.chunks.forEach((c, i) => { c.material.envMap = this.probes[i]!.texture; c.material.envMapIntensity = now.fill; }); cube.dispose(); disc(1);
  }
  /** The light at a place: that of a hall somebody is in, or of the nearest piece of street. */
  probe(s: number, at?: Vector3): Texture {
    const n = Math.ceil(this.course.main.length / PIECE), k = clamp(Math.floor(s / PIECE), 0, n - 1); if (at) for (let i = n; i < this.chunks.length; i++) if (this.chunks[i].at.distanceToSquared(at) < this.chunks[i].reach ** 2) return this.probes[i]!.texture;
    for (let d = 0; d < n; d++) { const p = this.probes[k - d] ?? this.probes[k + d]; if (p) return p.texture; } throw new Error("nothing built beside the main road");
  }
  /** Grass is only worth drawing close by. Things with `userData.span` = [x, z, from, to] are drawn while the rider is between those distances. */
  tend(s: number, at?: Vector3) { const far = this.scenery.sight?.(s); if (far !== undefined) for (const m of this.group.children) if (m.userData.from !== undefined) m.visible = m.userData.from < s + far; if (at) for (let i = 0; i < this.spans.length; i++) { const o = this.spans[i], q = o.userData.span as number[], x = q[0] - at.x, z = q[1] - at.z, d = Math.sqrt(x * x + z * z); o.visible = d >= q[2] && d < q[3]; } for (const g of this.grassy) g.visible = Math.abs((g.userData.s as number) - s) < 130; }

  /** Gives everything back except what the next course can use again. */
  dispose() {
    this.group.removeFromParent(); for (const c of this.cars) c.dispose(); const seen = new Set<BufferGeometry | Material>(), ours = new Set<unknown>([...Object.values(shared), ...Object.values(surface.uniforms)]);
    // A material doesn't take its textures along. One that is needed again is sent to the graphics chip again by itself.
    const bare = (m: Material) => { const own = given.get(m) ?? (m as ShaderMaterial).uniforms ?? {}; for (const t of [(m as MeshStandardMaterial).map, ...Object.values(own).filter((u) => !ours.has(u)).map((u) => u.value as Texture)]) if (t?.isTexture && !t.isRenderTargetTexture && !(t as { isDataArrayTexture?: boolean }).isDataArrayTexture) t.dispose(); };
    this.group.traverse((o) => { if (!(o instanceof Mesh)) return; if (o instanceof InstancedMesh) o.dispose(); for (const q of [o.geometry as BufferGeometry, ...([o.material].flat() as Material[])]) if (!q.userData.keep && !seen.has(q)) { seen.add(q); q.dispose(); if ((q as Material).isMaterial) bare(q as Material); } });
    for (const p of this.probes) p?.dispose(); this.still?.dispose(); this.pools?.dispose(); shared.uSunMap.value = shared.uPools.value = null; shared.uSunOn.value = shared.uPoolsOn.value = 0;
  }
}
