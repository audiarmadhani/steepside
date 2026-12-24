import { CubeCamera, Fog, HalfFloatType, PCFShadowMap, PerspectiveCamera, PMREMGenerator, Scene, type Texture, Vector3, WebGLCubeRenderTarget, WebGLRenderer } from "three";
import { loadSky, patchChunks, shared, skyDome, Sun } from "../render/light";
import { Pipeline } from "../render/pipeline";
import { Rider } from "../render/rider";
import { buildCourse } from "../sim/course";
import { PEOPLE } from "../sim/race";
import { World } from "../world/world";
import type { Settings } from "./save";

/** Pixels drawn, and pixels shown, per point of the window. The upscaler fills in the difference. */
const SHARP: [number, number][] = [[0.7, 1.4], [0.8, 1.5], [0.9, 1.6], [1, 1.75], [1.1, 2], [1.25, 2], [1.5, 2]];
/** The renderer, the town and the riders: everything that is loaded once. */
export class Stage {
  readonly renderer: WebGLRenderer; readonly scene = new Scene(); readonly camera = new PerspectiveCamera(62, 1, 0.1, 6000); readonly course = buildCourse(); readonly world = new World(this.course); readonly sun = new Sun(); pipe!: Pipeline; readonly riders = new Map<string, Rider>();
  private level = 3; private from = 0; private fixed = false; private top = SHARP.length - 1; private sharp: Settings["sharp"] = "auto"; private slow = 0; private good = 0; private mean = 16; private uneven = 0; private tried = 0; private tries = 0; ratio = 1;
  constructor(canvas: HTMLCanvasElement) { patchChunks(); this.renderer = new WebGLRenderer({ canvas, powerPreference: "high-performance", antialias: false, alpha: false, depth: false, stencil: false }); this.renderer.shadowMap.enabled = true; this.renderer.shadowMap.type = PCFShadowMap; this.renderer.info.autoReset = false; this.scene.fog = new Fog(0, 1, 2); }

  async load(note: (t: string, k: number) => void) {
    const { renderer, scene, world } = this; note("Sky after rain", 0.05); const people = Promise.all(PEOPLE.map(async (p) => { this.riders.set(p.id, await Rider.load(p.id)); })); const sky = skyDome(await loadSky(import.meta.env.BASE_URL + "sky/belfast_sunset_puresky_4k.hdr")); sky.userData.sky = true; scene.add(sky); note("Sky after rain", 0.2);
    const cube = new WebGLCubeRenderTarget(256, { type: HalfFloatType }), cc = new CubeCamera(0.1, 5000, cube); scene.add(cc); cc.position.y = 200; cc.update(renderer, scene); const env: Texture = new PMREMGenerator(renderer).fromCubemap(cube.texture).texture; scene.environment = env; scene.remove(cc);
    await world.build((t, k) => note(t, 0.2 + k * 0.5)); scene.add(world.group, this.sun.light, this.sun.light.target); note("Long shadows", 0.72); await breath(); world.bakeSun(renderer, scene); note("Reflections", 0.78); await breath(); world.bakeProbes(renderer, scene, env); note("Riders", 0.86); await people; for (const r of this.riders.values()) scene.add(r.group);
    this.pipe = new Pipeline(renderer, scene, this.camera);
  }
  /** Draws the whole course once, small, so nothing has to be sent to the graphics chip in the middle of a run. */
  async warm(note: (t: string, k: number) => void) {
    const { camera, course, pipe } = this, o = { x: 0, y: 0, z: 0 }; this.camera.far = 6000; pipe.setSize(320, 200, 1); const views: [number, number][] = []; for (let s = 10; s < course.main.length - 20; s += 160) views.push([0, s]); for (const r of [1, 2, 3]) for (const k of [0.2, 0.6]) views.push([r, course.routes[r].length * k]);
    let n = 0; for (const [r, s] of views) { const R = course.routes[r], p = R.near(s); R.point(s, 0, o); camera.position.set(o.x, R.height(s) + 1.6, o.z); camera.aspect = 1.6; camera.fov = 75; camera.updateProjectionMatrix(); camera.lookAt(o.x + p.fx * 20, R.height(s) + 1 + p.slope * 20, o.z + p.fz * 20); if (!r) { this.world.tend(s); this.scene.environment = this.world.probe(s); } this.sun.follow(camera.position); pipe.cut(); pipe.render(); if (++n % 3 === 0) { note("Rolling down once", 0.88 + (0.12 * n) / views.length); await breath(); } }
  }
  settings(s: Settings) { this.sharp = s.sharp; this.top = SHARP.length - 1; this.from = 0; this.fixed = false; this.level = s.sharp === "high" ? 5 : s.sharp === "low" ? 1 : 3; this.fit(); }
  fit() { const w = innerWidth, h = innerHeight; this.camera.aspect = w / h; this.camera.updateProjectionMatrix(); const d = devicePixelRatio || 1, [r, show] = SHARP[this.level]; this.ratio = Math.min(d, r); this.pipe.setSize(w, h, this.ratio, Math.min(d, show)); }
  /** Keeps the pace up by drawing fewer pixels when frames come late, and tries more again after a long good spell. */
  pace(ms: number) {
    if (this.sharp !== "auto" || this.fixed || ms > 120) return; this.uneven += (Math.abs(ms - this.mean) - this.uneven) * 0.06; this.mean += (ms - this.mean) * 0.06; this.tried += ms;
    if (this.mean > 19.2) { this.good = 0; this.slow += ms;
      // A screen that only shows 30 or 50 pictures a second is never faster, however little is drawn. Then sharpness is worth more.
      if (this.slow > 700) { if (this.level > 0) this.from ||= this.mean; else if (this.from && this.mean > this.from * 0.95 && this.uneven < 1.2) { this.level = 3; this.fixed = true; this.fit(); return; } }
      if (this.slow > 700 && this.level > 0) { if (this.tried < 9000 && this.tries) this.top = Math.max(0, this.level - 1); this.level--; this.slow = 0; this.mean = 16; this.fit(); } } else { this.slow = Math.max(0, this.slow - ms); this.good += ms; if (this.good > 7000 && this.level < this.top && SHARP[this.level][0] < (devicePixelRatio || 1)) { this.from = 0; this.level++; this.tries++; this.tried = 0; this.good = 0; this.mean = 16; this.fit(); } }
  }
  /** Lights and reflections for wherever the picture is taken. */
  draw(at: Vector3, s: number, time: number) { shared.uTime.value = time; this.world.tend(s); this.scene.environment = this.world.probe(s); this.sun.follow(at); this.renderer.info.reset(); this.pipe.render(); }
}
export const breath = () => new Promise<void>((r) => setTimeout(r));
