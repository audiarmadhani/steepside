import { Color, DataTexture, type DepthTexture, FloatType, HalfFloatType, Matrix4, type Mesh, NearestFilter, NoBlending, type Object3D, type PerspectiveCamera, RGBAFormat, type Scene, ShaderMaterial, type SkinnedMesh, type WebGLRenderer, WebGLRenderTarget } from "three";
import { shared } from "./light";

const LAYER = 5, NONE = new Color(0, 0, 0);
interface Part { mesh: Mesh; was: Matrix4; bones: DataTexture | null }
interface Body { root: Object3D; parts: Part[]; bones: Map<object, DataTexture>; seen: number }

/** How far every point of a rider has moved on screen since the last picture, down to the hands and the wheels. */
export class Flow {
  readonly target: WebGLRenderTarget; private bodies: Body[] = []; private n = 0; private skin: ShaderMaterial; private stiff: ShaderMaterial; private hues = new Color();
  constructor(depth: DepthTexture) {
    // Shares the depth of the finished scene, so whatever stands in front of a rider hides them here too.
    this.target = new WebGLRenderTarget(4, 4, { type: HalfFloatType, format: RGBAFormat, minFilter: NearestFilter, magFilter: NearestFilter, generateMipmaps: false }); this.target.depthTexture = depth;
    const make = (skinned: boolean) => new ShaderMaterial({ depthWrite: false, blending: NoBlending, toneMapped: false, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -4, uniforms: { uNow: { value: new Matrix4() }, uThen: { value: new Matrix4() }, uWas: { value: new Matrix4() }, uBones: { value: null }, uTwist: shared.uTwist, uOwn: shared.uOwn },
      vertexShader: /* glsl */ `#include <common>
        #include <skinning_pars_vertex>
        uniform mat4 uNow, uThen, uWas; varying vec4 vNow, vThen; varying vec3 vAt, vEye;
        ${skinned ? "uniform highp sampler2D uBones; mat4 bone(float i) { int s = textureSize(uBones, 0).x, j = int(i) * 4, x = j % s, y = j / s; return mat4(texelFetch(uBones, ivec2(x, y), 0), texelFetch(uBones, ivec2(x + 1, y), 0), texelFetch(uBones, ivec2(x + 2, y), 0), texelFetch(uBones, ivec2(x + 3, y), 0)); }" : ""}
        void main() {
          #include <skinbase_vertex>
          #include <begin_vertex>
          #include <skinning_vertex>
          #include <project_vertex>
          vec4 at = modelMatrix * vec4(transformed, 1.0); vNow = uNow * at; vAt = at.xyz; vEye = cameraPosition;
          ${skinned ? "vec4 p = vec4(position, 1.0); vThen = uThen * (bone(skinIndex.x) * p * skinWeight.x + bone(skinIndex.y) * p * skinWeight.y + bone(skinIndex.z) * p * skinWeight.z + bone(skinIndex.w) * p * skinWeight.w);" : "vThen = uThen * uWas * vec4(position, 1.0);"}
        }`,
      // The same holes as in the picture, where somebody fades out close to the lens.
      fragmentShader: "varying vec4 vNow, vThen; varying vec3 vAt, vEye; uniform float uTwist; uniform vec3 uOwn; void main() { vec2 o = vAt.xz - uOwn.xz; float k = step(1.0, dot(o, o)); if (distance(vAt, vEye) < mix(0.9, 1.7, k) + mix(0.7, 1.2, k) * fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715))) + uTwist)) discard; gl_FragColor = vec4((vNow.xy / vNow.w - vThen.xy / vThen.w) * 0.5, 0.0, 1.0); }" });
    this.skin = make(true); this.stiff = make(false);
  }
  /** Follows everything under this object from now on. */
  follow(root: Object3D) {
    const b: Body = { root, parts: [], bones: new Map(), seen: -9 };
    root.traverse((o) => { const mesh = o as Mesh; if (!mesh.isMesh) return; mesh.layers.enable(LAYER); const sk = (mesh as SkinnedMesh).isSkinnedMesh ? (mesh as SkinnedMesh).skeleton : null; let bones: DataTexture | null = null;
      if (sk) { bones = b.bones.get(sk) ?? null; if (!bones) { if (!sk.boneTexture) sk.computeBoneTexture(); const t = sk.boneTexture!, w = (t.image as { width: number }).width; bones = new DataTexture(new Float32Array(w * w * 4), w, w, RGBAFormat, FloatType); b.bones.set(sk, bones); } }
      const part: Part = { mesh, was: new Matrix4(), bones }; b.parts.push(part);
      mesh.onBeforeRender = (_r, _s, _c, _g, m) => { const f = m as ShaderMaterial; if (f !== this.skin && f !== this.stiff) return; f.uniforms.uWas.value = part.was; f.uniforms.uBones.value = part.bones; f.uniformsNeedUpdate = true; }; });
    this.bodies.push(b);
  }
  /** Call straight after the scene has been drawn, with the camera exactly as it was. */
  render(r: WebGLRenderer, scene: Scene, camera: PerspectiveCamera, now: Matrix4, then: Matrix4) {
    this.n++; const worn: [Mesh, Mesh["material"]][] = [], hidden: Object3D[] = [];
    for (const b of this.bodies) {
      let on = b.root.visible; if (on) { const e = b.root.matrixWorld.elements, c = camera.matrixWorld.elements; on = Math.hypot(e[12] - c[12], e[14] - c[14]) < 45; } if (!on) { for (const p of b.parts) if (p.mesh.layers.isEnabled(LAYER)) { p.mesh.layers.disable(LAYER); hidden.push(p.mesh); } continue; }
      if (b.seen !== this.n - 1) this.remember(b); b.seen = this.n;
      for (const p of b.parts) { worn.push([p.mesh, p.mesh.material]); p.mesh.material = p.bones ? this.skin : this.stiff; }
    }
    for (const m of [this.skin, this.stiff]) { m.uniforms.uNow.value = now; m.uniforms.uThen.value = then; }
    const mask = camera.layers.mask, back = scene.background, auto = scene.matrixWorldAutoUpdate, shade = r.shadowMap.enabled, own = camera.matrixWorldAutoUpdate, alpha = r.getClearAlpha(); r.getClearColor(this.hues);
    camera.layers.set(LAYER); scene.background = null; scene.matrixWorldAutoUpdate = false; camera.matrixWorldAutoUpdate = false; r.shadowMap.enabled = false; r.setRenderTarget(this.target); r.setClearColor(NONE, 0); r.clear(true, false, false); if (worn.length) r.render(scene, camera);
    r.setClearColor(this.hues, alpha); r.shadowMap.enabled = shade; camera.matrixWorldAutoUpdate = own; scene.matrixWorldAutoUpdate = auto; scene.background = back; camera.layers.mask = mask;
    for (const [m, k] of worn) m.material = k; for (const o of hidden) o.layers.enable(LAYER); for (const b of this.bodies) if (b.seen === this.n) this.remember(b);
  }
  private remember(b: Body) { for (const p of b.parts) p.was.copy(p.mesh.matrixWorld); for (const [sk, t] of b.bones) { (t.image.data as unknown as Float32Array).set((sk as SkinnedMesh["skeleton"]).boneMatrices!); t.needsUpdate = true; } }
}
