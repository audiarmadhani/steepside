import { Fog, PCFShadowMap, PerspectiveCamera, Scene, type Vector3, WebGLRenderer } from "three";
import { type CourseInfo, infoOf } from "../courses";
import { built, patchChunks, shared, Sun } from "../render/light";
import { Pipeline } from "../render/pipeline";
import { Rider } from "../render/rider";
import { PEOPLE } from "../sim/race";
import { breath, Place } from "../world/place";
import "./loading";
import { Pace, SHARP } from "./pace";
import type { Settings } from "./save";

/** The renderer, the riders and the course in use. */
export class Stage {
  readonly renderer: WebGLRenderer; readonly scene = new Scene(); readonly camera = new PerspectiveCamera(62, 1, 0.1, 6000); readonly sun = new Sun(); readonly pipe: Pipeline; place!: Place; readonly riders = new Map<string, Rider>();
  private sharp: Settings["sharp"] = "auto"; private readonly tempo = new Pace(() => devicePixelRatio || 1); private later = 0; ratio = 1; /** Extra light on the riders, for a big moment. */ lift = 0;
  /** The graphics chip has given up on this page; and the machine can't keep up even with a coarse picture. */
  onLost: () => void = () => {}; set onSlow(f: () => void) { this.tempo.onSlow = f; }
  constructor(canvas: HTMLCanvasElement) { patchChunks(); this.renderer = new WebGLRenderer({ canvas, powerPreference: "high-performance", antialias: false, alpha: false, depth: false, stencil: false }); this.renderer.shadowMap.enabled = true; this.renderer.shadowMap.type = PCFShadowMap; this.renderer.info.autoReset = false; this.scene.fog = new Fog(0, 1, 2); this.scene.add(this.sun.light, this.sun.light.target); this.pipe = new Pipeline(this.renderer, this.scene, this.camera); canvas.addEventListener("webglcontextlost", (e) => { e.preventDefault(); this.onLost(); }); }
  get course() { return this.place.course; } get world() { return this.place.world; } get info(): CourseInfo { return this.place.info; }

  private people: Promise<unknown> | null = null;
  /** Takes the course in use down and puts another one up. Riders, plants and whatever both courses share stay loaded. */
  async open(id: string, note: (t: string, k: number) => void) {
    this.people ??= Promise.all(PEOPLE.map(async (p) => { this.riders.set(p.id, await Rider.load(p.id)); })).then(() => { for (const r of this.riders.values()) this.scene.add(r.group); });
    this.place?.close(); const place = new Place(infoOf(id), this.renderer, this.scene, this.sun); await place.open(note, this.people); this.place = place; this.pipe.grade();
  }
  /** Draws the whole course once, small, so nothing has to be sent to the graphics chip in the middle of a run. */
  async warm(note: (t: string, k: number) => void) {
    this.scene.environment = this.world.probe(0); this.pipe.compile(); await built(this.renderer);
    const { camera, course, pipe } = this, t0 = performance.now(), o = { x: 0, y: 0, z: 0 }; this.camera.far = 6000; pipe.setSize(320, 200, 1); const views: [number, number][] = []; for (let s = 10; s < course.main.length - 20; s += 160) views.push([0, s]); course.routes.forEach((r, i) => { if (i) for (const k of [0.2, 0.6]) views.push([i, r.length * k]); });
    let n = 0; for (const [r, s] of views) { const R = course.routes[r], p = R.near(s); R.point(s, 0, o); camera.position.set(o.x, R.height(s) + 1.6, o.z); camera.aspect = 1.6; camera.fov = 75; camera.updateProjectionMatrix(); camera.lookAt(o.x + p.fx * 20, R.height(s) + 1 + p.slope * 20, o.z + p.fz * 20); this.place.look(camera.position, r ? this.course.forks[r - 1].from : s, 75, 200); pipe.cut(); pipe.render(); if (++n % 3 === 0) { note("Rolling down once", 0.88 + (0.12 * n) / views.length); await breath(); } }
    this.place.times.warm = Math.round(performance.now() - t0);
  }
  settings(s: Settings) { this.sharp = s.sharp; this.tempo.set(s.sharp === "high" ? 5 : s.sharp === "low" ? 1 : 3); this.fit(); }
  private shape() { this.camera.aspect = innerWidth / innerHeight; this.camera.updateProjectionMatrix(); }
  fit() { clearTimeout(this.later); this.shape(); const d = devicePixelRatio || 1, [r, show] = SHARP[this.tempo.level]; this.ratio = Math.min(d, r); this.pipe.setSize(innerWidth, innerHeight, this.ratio, Math.min(d, show)); }
  /** The window is being dragged: the old picture is stretched until it rests. New ones at every step would take hundreds of megabytes each time. */
  resized() { this.shape(); clearTimeout(this.later); this.later = window.setTimeout(() => this.fit(), 120); }
  /** Keeps the pace up by drawing fewer pixels when frames come late. */
  pace(ms: number) { if (this.sharp === "auto" && this.tempo.step(ms)) this.fit(); }
  /** Lights and reflections for wherever the picture is taken. */
  draw(at: Vector3, s: number, time: number) { shared.uTime.value = time; this.scene.environmentIntensity = this.info.mood.fill * (this.info.mood.people ?? 1) * (1 + this.lift); this.place.look(at, s, this.camera.fov, innerHeight * this.ratio); this.renderer.info.reset(); this.pipe.render(); }
}
