import { BackSide, BufferGeometry, Color, DataTexture, type DepthTexture, DoubleSide, FloatType, HalfFloatType, Matrix4, Mesh, MeshBasicMaterial, MeshDepthMaterial, type MeshStandardMaterial, NearestFilter, NoBlending, type Object3D, type PerspectiveCamera, RGBAFormat, type Scene, ShaderMaterial, type Skeleton, SkinnedMesh, type WebGLRenderer, WebGLRenderTarget } from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { shared, STANDINS } from "./light";
import { VEIL_GLSL } from "./lit";

const LAYER = STANDINS, NONE = new Color(0, 0, 0), ONE = new MeshBasicMaterial(), BOTH = new MeshBasicMaterial({ side: DoubleSide }), /** three.js looks a material's program up again each time it goes from a skinned mesh to another kind. */ BONES = new MeshDepthMaterial(), STIFF = new MeshDepthMaterial();
interface Part { mesh: Mesh; was: Matrix4; bones: DataTexture | null }
interface Body { root: Object3D; parts: Part[]; /** Eyes, bolts, straps: less than a dot from afar. */ tiny: Object3D[]; bones: Map<object, DataTexture>; seen: number }

/** How far every point of a rider has moved on screen since the last picture, down to the hands and the wheels. */
export class Flow {
  readonly target: WebGLRenderTarget; private bodies: Body[] = []; private n = 0; private skin: ShaderMaterial; private stiff: ShaderMaterial; private hues = new Color();
  constructor(depth: DepthTexture) {
    // Shares the depth of the finished scene, so whatever stands in front of a rider hides them here too.
    this.target = new WebGLRenderTarget(4, 4, { type: HalfFloatType, format: RGBAFormat, minFilter: NearestFilter, magFilter: NearestFilter, generateMipmaps: false }); this.target.depthTexture = depth;
    const make = (skinned: boolean) => new ShaderMaterial({ depthWrite: false, blending: NoBlending, toneMapped: false, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -4, uniforms: { uNow: { value: new Matrix4() }, uThen: { value: new Matrix4() }, uWas: { value: new Matrix4() }, uBones: { value: null }, uTwist: shared.uTwist, uOwn: shared.uOwn, uMid: { value: null } },
      vertexShader: /* glsl */ `#include <common>
        #include <skinning_pars_vertex>
        uniform mat4 uNow, uThen, uWas; varying vec4 vNow, vThen;
        ${skinned ? "uniform highp sampler2D uBones; mat4 bone(float i) { int s = textureSize(uBones, 0).x, j = int(i) * 4, x = j % s, y = j / s; return mat4(texelFetch(uBones, ivec2(x, y), 0), texelFetch(uBones, ivec2(x + 1, y), 0), texelFetch(uBones, ivec2(x + 2, y), 0), texelFetch(uBones, ivec2(x + 3, y), 0)); }" : ""}
        void main() {
          #include <skinbase_vertex>
          #include <begin_vertex>
          #include <skinning_vertex>
          #include <project_vertex>
          vec4 at = modelMatrix * vec4(transformed, 1.0); vNow = uNow * at;
          ${skinned ? "vec4 p = vec4(position, 1.0); vThen = uThen * (bone(skinIndex.x) * p * skinWeight.x + bone(skinIndex.y) * p * skinWeight.y + bone(skinIndex.z) * p * skinWeight.z + bone(skinIndex.w) * p * skinWeight.w);" : "vThen = uThen * uWas * vec4(position, 1.0);"}
        }`,
      // The same holes as in the picture, where somebody fades out close to the lens.
      fragmentShader: "varying vec4 vNow, vThen; uniform float uTwist; uniform vec3 uOwn;" + VEIL_GLSL + "\nvoid main() { if (veiled(cameraPosition)) discard; gl_FragColor = vec4((vNow.xy / vNow.w - vThen.xy / vThen.w) * 0.5, 0.0, 1.0); }" });
    this.skin = make(true); this.stiff = make(false);
  }
  /** Follows everything under this object from now on, and draws its shadow. A rider is about twenty meshes, which neither needs: here the skinned ones become two, and helmet and board (`userData.whole`) one each. */
  follow(root: Object3D) {
    const b: Body = { root, parts: [], tiny: [], bones: new Map(), seen: -9 }, sets = new Map<string, { on: Object3D; skeleton: Skeleton | null; both: boolean; solid: BufferGeometry[]; holes: BufferGeometry[] }>(); root.updateMatrixWorld(true);
    root.traverse((o) => {
      const mesh = o as Mesh, m = mesh.material as MeshStandardMaterial; if (mesh.userData.tiny) b.tiny.push(mesh); if (!mesh.isMesh || m.side === BackSide) return; const skeleton = (mesh as SkinnedMesh).isSkinnedMesh ? (mesh as SkinnedMesh).skeleton : null, both = m.side === DoubleSide; let on: Object3D = mesh.parent!; if (!skeleton) for (let p: Object3D | null = mesh.parent; p && p !== root; p = p.parent) if (p.userData.whole) on = p;
      const k = `${on.id} ${both}`, set = sets.get(k) ?? { on, skeleton, both, solid: [], holes: [] }, g = new BufferGeometry(), from = mesh.geometry; sets.set(k, set); for (const a of skeleton ? ["position", "skinIndex", "skinWeight"] : ["position"]) g.setAttribute(a, from.attributes[a].clone()); g.setIndex(from.index ? Array.from(from.index.array) : Array.from({ length: from.attributes.position.count }, (_, i) => i)); if (!skeleton) g.applyMatrix4(new Matrix4().copy(on.matrixWorld).invert().multiply(mesh.matrixWorld));
      // Hair keeps a shadow of its own, with its holes.
      const own = m.alphaTest > 0; (mesh.castShadow && !own ? set.solid : set.holes).push(g); if (!own) mesh.castShadow = false;
    });
    for (const { on, skeleton: sk, both, solid, holes } of sets.values()) {
      const g = mergeGeometries([...solid, ...holes])!, n = solid.reduce((a, x) => a + x.index!.count, 0), look = both ? BOTH : ONE, mesh = sk ? new SkinnedMesh(g, look) : new Mesh(g, look); let bones: DataTexture | null = null; mesh.userData.standin = true; mesh.layers.set(LAYER); mesh.castShadow = n > 0; mesh.customDepthMaterial = sk ? BONES : STIFF; on.add(mesh); mesh.onBeforeShadow = () => { g.setDrawRange(0, n); }; mesh.onAfterShadow = () => { g.setDrawRange(0, Infinity); };
      if (sk) { mesh.frustumCulled = false; (mesh as Mesh as SkinnedMesh).bind(sk, new Matrix4()); bones = b.bones.get(sk) ?? null; if (!bones) { if (!sk.boneTexture) sk.computeBoneTexture(); const t = sk.boneTexture!, w = (t.image as { width: number }).width; bones = new DataTexture(new Float32Array(w * w * 4), w, w, RGBAFormat, FloatType); b.bones.set(sk, bones); } }
      const part: Part = { mesh, was: new Matrix4(), bones }; b.parts.push(part);
      mesh.onBeforeRender = (_r, _s, _c, _g, m) => { const f = m as ShaderMaterial; if (f !== this.skin && f !== this.stiff) return; f.uniforms.uWas.value = part.was; f.uniforms.uBones.value = part.bones; f.uniforms.uMid.value = root.userData.mid; f.uniformsNeedUpdate = true; };
    }
    this.bodies.push(b);
  }
  /** Call straight after the scene has been drawn, with the camera exactly as it was. */
  render(r: WebGLRenderer, scene: Scene, camera: PerspectiveCamera, now: Matrix4, then: Matrix4) {
    this.n++; const worn: [Mesh, Mesh["material"]][] = [], hidden: Object3D[] = [];
    for (const b of this.bodies) {
      let on = b.root.visible, far = 0; if (on) { const e = b.root.matrixWorld.elements, c = camera.matrixWorld.elements; far = Math.hypot(e[12] - c[12], e[14] - c[14]); on = far < 45; const seen = far * camera.projectionMatrix.elements[5] ** -1 < 16; if (b.tiny[0]?.visible !== seen) for (const o of b.tiny) o.visible = seen; } if (!on) { for (const p of b.parts) if (p.mesh.layers.isEnabled(LAYER)) { p.mesh.layers.disable(LAYER); hidden.push(p.mesh); } continue; }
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
