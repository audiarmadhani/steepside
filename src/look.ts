import { CubeCamera, Fog, HalfFloatType, PCFShadowMap, PerspectiveCamera, PMREMGenerator, Scene, Vector3, WebGLCubeRenderTarget, WebGLRenderer } from "three";
import { loadSky, patchChunks, skyDome, Sun } from "./render/light"; import { Pipeline } from "./render/pipeline"; import { shared } from "./render/light"; import { buildCourse } from "./sim/course"; import { World } from "./world/world";
patchChunks();
const renderer = new WebGLRenderer({ canvas: document.querySelector("canvas")!, powerPreference: "high-performance" }); renderer.shadowMap.enabled = true; renderer.shadowMap.type = PCFShadowMap; renderer.info.autoReset = false;
const scene = new Scene(); scene.fog = new Fog(0, 1, 2); const camera = new PerspectiveCamera(62, innerWidth / innerHeight, 0.1, 6000), sky = skyDome(await loadSky("/sky/belfast_sunset_puresky_4k.hdr")); sky.userData.sky = true; scene.add(sky);
const times: Record<string, number> = {}; let t = performance.now(); const lap = (n: string) => { times[n] = Math.round(performance.now() - t); t = performance.now(); };
const cube = new WebGLCubeRenderTarget(256, { type: HalfFloatType }), cc = new CubeCamera(0.1, 5000, cube); scene.add(cc); cc.position.y = 200; cc.update(renderer, scene); const skyEnv = new PMREMGenerator(renderer).fromCubemap(cube.texture).texture; scene.environment = skyEnv;
const course = buildCourse(), world = new World(course); lap("sky"); await world.build(() => {}); lap("world"); scene.add(world.group); const sun = new Sun(); scene.add(sun.light, sun.light.target);
const baked = world.bakeSun(renderer, scene); lap("sun"); world.bakeProbes(renderer, scene, skyEnv); lap("probes");
const pipe = new Pipeline(renderer, scene, camera); pipe.blur = 0; pipe.setSize(innerWidth, innerHeight, 1);
interface View { r?: number; s: number; lat?: number; up?: number; turn?: number; pitch?: number; fov?: number; ex?: number; frames?: number }
(window as unknown as Record<string, unknown>).__view = (v: View) => {
  const R = course.routes[v.r ?? 0], o = { x: 0, y: 0, z: 0 }, p = R.near(v.s); R.point(v.s, v.lat ?? 0, o); camera.position.set(o.x, R.height(v.s) + (v.up ?? 1.8), o.z); const h = p.heading + ((v.turn ?? 0) * Math.PI) / 180, k = p.slope + Math.tan(((v.pitch ?? 0) * Math.PI) / 180); camera.lookAt(camera.position.clone().add(new Vector3(Math.sin(h), k, -Math.cos(h)))); camera.fov = v.fov ?? 62; camera.updateProjectionMatrix();
  shared.uTime.value = 3; if (!v.r) { world.tend(v.s); scene.environment = world.probe(v.s); } sun.follow(new Vector3(o.x, o.y, o.z)); pipe.exposure = v.ex ?? 0.8; pipe.cut(); renderer.info.reset(); const t0 = performance.now(); const n = v.frames ?? 4; for (let i = 0; i < n; i++) { if (i === n - 1) renderer.info.reset(); pipe.render(); } renderer.getContext().finish(); const px = new Uint8Array(4); renderer.getContext().readPixels(0, 0, 1, 1, 6408, 5121, px); return { ms: +((performance.now() - t0) / n).toFixed(1), tris: renderer.info.render.triangles, calls: renderer.info.render.calls };
};
(window as unknown as Record<string, unknown>).__stats = { ...world.stats, times, baked, tex: renderer.info.memory }; (window as unknown as Record<string, unknown>).__ready = true;
