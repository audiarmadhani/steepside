import { Fog, PCFShadowMap, PerspectiveCamera, Scene, Vector3, WebGLRenderer } from "three";
import { infoOf } from "./courses"; import { now, patchChunks, shared, Sun } from "./render/light"; import { Pipeline } from "./render/pipeline"; import { Place } from "./world/place";
patchChunks();
const renderer = new WebGLRenderer({ canvas: document.querySelector("canvas")!, powerPreference: "high-performance" }); renderer.shadowMap.enabled = true; renderer.shadowMap.type = PCFShadowMap; renderer.info.autoReset = false;
const scene = new Scene(); scene.fog = new Fog(0, 1, 2); const camera = new PerspectiveCamera(62, innerWidth / innerHeight, 0.1, 6000), sun = new Sun(); scene.add(sun.light, sun.light.target);
const place = new Place(infoOf(new URLSearchParams(location.search).get("course")), renderer, scene, sun); await place.open(() => {}); const { course, world } = place;
const pipe = new Pipeline(renderer, scene, camera); pipe.blur = 0; pipe.setSize(innerWidth, innerHeight, 1);
/** `r` is the route, `s` metres along it; or a free place `at` with `to` where to look. `turn` and `pitch` in degrees. `time` moves water, flags and weather on. */
interface View { r?: number; s?: number; lat?: number; up?: number; turn?: number; pitch?: number; fov?: number; ex?: number; frames?: number; time?: number; at?: [number, number, number]; to?: [number, number, number] }
(window as unknown as Record<string, unknown>).__view = (v: View) => {
  const o = { x: 0, y: 0, z: 0 }, s = v.s ?? 0; let along = s; if (v.at) { camera.position.set(...v.at); camera.lookAt(new Vector3(...(v.to ?? [v.at[0], v.at[1], v.at[2] - 1]))); [o.x, o.y, o.z] = v.at; along = course.main.locate(o.x, o.z).s; }
  else { const R = course.routes[v.r ?? 0], p = R.near(s); R.point(s, v.lat ?? 0, o); camera.position.set(o.x, R.deck(s, v.lat ?? 0) + (v.up ?? 1.8), o.z); const h = p.heading + ((v.turn ?? 0) * Math.PI) / 180, k = p.slope + Math.tan(((v.pitch ?? 0) * Math.PI) / 180); camera.lookAt(camera.position.clone().add(new Vector3(Math.sin(h), k, -Math.cos(h)))); if (v.r) along = course.main.locate(o.x, o.z).s; }
  camera.fov = v.fov ?? 62; camera.updateProjectionMatrix(); shared.uTime.value = v.time ?? 3; place.look(new Vector3(o.x, o.y, o.z), along, camera.fov, innerHeight); pipe.exposure = v.ex ?? now.exposure.race; pipe.cut(); renderer.info.reset(); const t0 = performance.now(), n = v.frames ?? 4; for (let i = 0; i < n; i++) { if (i === n - 1) renderer.info.reset(); pipe.render(); } renderer.getContext().finish(); const px = new Uint8Array(4); renderer.getContext().readPixels(0, 0, 1, 1, 6408, 5121, px); return { ms: +((performance.now() - t0) / n).toFixed(1), tris: renderer.info.render.triangles, calls: renderer.info.render.calls };
};
(window as unknown as Record<string, unknown>).__stats = { ...world.stats, times: place.times, tex: renderer.info.memory }; (window as unknown as Record<string, unknown>).__ready = true;
