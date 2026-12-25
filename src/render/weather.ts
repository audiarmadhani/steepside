import { BufferAttribute, InstancedBufferAttribute, InstancedBufferGeometry, Mesh, ShaderMaterial, Vector3 } from "three";
import { rng } from "../sim/math";
import { shared } from "./light";
import type { Mood } from "./mood";

/** Rain or snow in a box that travels with the camera. Everything happens on the graphics chip, so it costs next to nothing. */
export class Weather {
  readonly mesh: Mesh; private mat: ShaderMaterial;
  constructor(w: NonNullable<Mood["weather"]>) {
    const snow = w.kind === "snow", n = Math.round((snow ? 5200 : 4200) * w.amount), r = rng(9), g = new InstancedBufferGeometry(); g.setAttribute("position", new BufferAttribute(new Float32Array([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0]), 3)); g.setIndex([0, 1, 2, 0, 2, 3]); g.setAttribute("aAt", new InstancedBufferAttribute(Float32Array.from({ length: n * 4 }, r), 4)); g.instanceCount = n;
    this.mat = new ShaderMaterial({ transparent: true, depthWrite: false, uniforms: { uTime: shared.uTime, uColour: { value: new Vector3(...w.colour) }, uWind: { value: w.wind }, uCover: { value: 0 }, uPixel: { value: 0.001 } },
      vertexShader: `attribute vec4 aAt; uniform float uTime, uWind, uPixel; varying vec2 vC; varying float vA;
        void main() { vec3 box = ${snow ? "vec3(26.0, 13.0, 26.0)" : "vec3(30.0, 18.0, 30.0)"}, go = vec3(uWind, ${snow ? "-1.5 - aAt.w" : "-17.0 - 4.0 * aAt.w"}, uWind * 0.4), ahead = -vec3(viewMatrix[0][2], viewMatrix[1][2], viewMatrix[2][2]), mid = cameraPosition + ahead * 8.0;
          vec3 p = aAt.xyz * box + go * uTime; ${snow ? "p.xz += vec2(sin(uTime * 1.3 + aAt.w * 40.0), cos(uTime * 1.1 + aAt.w * 70.0)) * 0.35;" : ""} vec3 rel = mod(p - mid, box) - box * 0.5; p = mid + rel; vec3 c = (viewMatrix * vec4(p, 1.0)).xyz; float d = max(-c.z, 0.01); vC = position.xy;
          ${snow ? "float s = max(0.007 + 0.011 * aAt.w, d * uPixel * 0.8); vec2 o = position.xy * s; float real = 0.007 + 0.011 * aAt.w; vA = min(1.0, real * real / (s * s));" : "vec2 dir = normalize((mat3(viewMatrix) * go).xy + vec2(1e-4)); float s = max(0.0022, d * uPixel * 0.6); vec2 o = dir * position.y * 0.24 + vec2(dir.y, -dir.x) * position.x * s; vA = min(1.0, 0.0022 / s) * 0.6;"}
          vec3 e = abs(rel) / (box * 0.5); vA *= smoothstep(1.0, 0.75, max(e.x, max(e.y, e.z))) * smoothstep(0.5, 1.6, d); gl_Position = projectionMatrix * vec4(c + vec3(o, 0.0), 1.0); }`,
      fragmentShader: `varying vec2 vC; varying float vA; uniform vec3 uColour; uniform float uCover; void main() { float a = ${snow ? "smoothstep(1.0, 0.3, length(vC))" : "(1.0 - abs(vC.x)) * (1.0 - vC.y * vC.y)"} * vA * (1.0 - uCover); if (a < 0.004) discard; gl_FragColor = vec4(uColour, a); }` });
    this.mesh = new Mesh(g, this.mat); this.mesh.frustumCulled = false; this.mesh.renderOrder = 19; this.mesh.userData.moving = true;
  }
  /** `cover` is 1 under a roof. `pixel` is how wide one pixel is at a metre's distance. */
  update(cover: number, pixel: number) { this.mat.uniforms.uCover.value = cover; this.mat.uniforms.uPixel.value = pixel; this.mesh.visible = cover < 0.99; }
  dispose() { this.mesh.removeFromParent(); this.mesh.geometry.dispose(); this.mat.dispose(); }
}
