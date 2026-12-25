import { CubeCamera, HalfFloatType, type Material, type Mesh, type PerspectiveCamera, PMREMGenerator, type Scene, type Vector3, WebGLCubeRenderTarget, type WebGLRenderer, type WebGLRenderTarget } from "three";
import type { CourseInfo } from "../courses";
import { built, loadSky, setMood, type Sky, skyDome, type Sun } from "../render/light";
import { Weather } from "../render/weather";
import type { Course } from "../sim/course";
import { World } from "./world";

/** Reflections of the street are taken at 128 points a side. three.js would blow them up to 256, four times the memory for the same picture, and there are thirty of them. */
class Small extends PMREMGenerator { constructor(r: WebGLRenderer) { super(r); (this as unknown as { _setSize(): void })._setSize = function (this: { _cubeSize: number }) { this._cubeSize = 128; }; } }
export const breath = () => new Promise<void>((r) => setTimeout(r));
/** One course standing in the scene: its sky, light, weather and world. */
export class Place {
  readonly course: Course; world!: World; readonly times: Record<string, number> = {}; private dome!: Mesh; private photo!: Sky; private sky!: WebGLRenderTarget; private weather: Weather | null = null;
  constructor(readonly info: CourseInfo, private renderer: WebGLRenderer, private scene: Scene, private sun: Sun) { this.course = info.make(); }

  async open(note: (t: string, k: number) => void, guests: Promise<unknown> = Promise.resolve()) {
    const { renderer, scene, info, times } = this; let t = performance.now(); const lap = (n: string) => { times[n] = Math.round(performance.now() - t); t = performance.now(); };
    setMood(info.mood); this.sun.aim(); note("Sky", 0.05); const sky = loadSky(info.mood.sky.file); sky.catch(() => {}); const world = (this.world = new World(this.course, await info.scenery())); lap("code");
    // While the files are on their way there is time to build.
    const files = Promise.all([sky, world.load(renderer), guests]); files.catch(() => {}); await breath(); world.shape(); lap("shape"); const [photo] = await files; lap("files");
    note("Streets", 0.4); await breath(); this.photo = photo; scene.add((this.dome = skyDome(photo))); const cube = new WebGLCubeRenderTarget(256, { type: HalfFloatType }), cam = new CubeCamera(0.1, 5000, cube), make = new PMREMGenerator(renderer), less = new Small(renderer); cam.position.y = 200; const others = scene.children.filter((o) => o !== this.dome && o.visible); for (const o of others) o.visible = false; cam.update(renderer, scene); for (const o of others) o.visible = true; this.sky = make.fromCubemap(cube.texture); const dim = less.fromCubemap(cube.texture); make.dispose(); scene.environment = dim.texture; scene.environmentIntensity = info.mood.fill * (info.mood.people ?? 1); lap("sky");
    world.build(); lap("world"); scene.add(world.group); if (info.mood.weather) { this.weather = new Weather(info.mood.weather); scene.add(this.weather.mesh); }
    // Every surface is drawn twice in what follows: under the sky for the reflections, and then with the reflections.
    note("Paint", 0.5); await breath(); const small = new WebGLCubeRenderTarget(128, { type: HalfFloatType }), blank = less.fromCubemap(small.texture); renderer.setRenderTarget(cube); renderer.compile(scene, cam.children[0] as PerspectiveCamera); scene.environment = blank.texture; world.reflect(blank.texture, this.sky.texture); renderer.compile(scene, cam.children[0] as PerspectiveCamera); renderer.setRenderTarget(null); await built(renderer); world.reflect(null, null); scene.environment = dim.texture; blank.dispose(); small.dispose(); cube.dispose(); lap("paint"); note("Long shadows", 0.65); await breath(); const hidden = scene.children.filter((o) => o !== world.group && o !== this.dome && o.visible); for (const o of hidden) if (!("isLight" in o)) o.visible = false; world.bakeSun(renderer, scene); world.bakePools(renderer); lap("sun");
    note("Reflections", 0.72); await breath(); world.bakeProbes(renderer, scene, this.sky.texture, less); scene.environment = world.probe(0); less.dispose(); dim.dispose(); for (const o of hidden) o.visible = true; lap("probes");
  }
  /** Lights and reflections for a picture of whatever is at a place, `s` metres along the main road. */
  /** No rain falls in the halls of a side way. */
  private roofed(at: Vector3) { return (this.course.lids ?? []).some((l) => { if (!l.route) return false; const r = this.course.routes[l.route], q = r.locate(at.x, at.z), y = at.y - r.height(q.s); return q.s > l.from && q.s < l.to && Math.abs(q.lat) < r.near(q.s).half + 1 && y > -1 && y < l.h + 1; }); }
  look(at: Vector3, s: number, fov: number, high: number, light: Vector3 = at) { this.world.tend(s, at); this.scene.environment = this.world.probe(s, light); this.sun.follow(at); this.weather?.update(this.roofed(at) ? 1 : (this.course.air?.(s).tunnel ?? 0), (2 * Math.tan((fov * Math.PI) / 360)) / Math.max(1, high)); }
  close() { this.world.dispose(); this.weather?.dispose(); this.dome.removeFromParent(); this.dome.geometry.dispose(); (this.dome.material as Material).dispose(); this.photo.dispose(); this.sky.dispose(); this.scene.environment = null; }
}
