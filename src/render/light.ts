import { DirectionalLight, HalfFloatType, type IUniform, type Layers, Material, LinearFilter, LinearMipmapLinearFilter, Matrix4, Mesh, BackSide, ShaderChunk, ShaderMaterial, SphereGeometry, Texture, Vector2, Vector3, Vector4, RepeatWrapping, ClampToEdgeWrapping, NoColorSpace, type WebGLRenderer } from "three";
import { HDRLoader } from "three/examples/jsm/loaders/HDRLoader.js";
import { EVENING, type Mood, type RGB } from "./mood";

/** Where the light comes from. Set by `setMood`. */
export const SUN = new Vector3();
const vec = (c: RGB) => new Vector3(...c);

/** Uniforms every material can use without asking: the mood of the course, the still shadows of the city and the last picture, for reflections. */
export const shared: Record<string, IUniform> = {
  /** Changes every frame, so that noise differs from frame to frame and averages out. */
  uTwist: { value: 0 },
  /** Where the watched rider is. Everybody else fades out sooner when they come up to the lens. */
  uOwn: { value: new Vector3() },
  uSunMap: { value: null }, uSunMatrix: { value: new Matrix4() }, uSunOn: { value: 0 }, uTime: { value: 0 },
  uPast: { value: null }, uPastDepth: { value: null }, uPastCamera: { value: new Matrix4() }, uPastSteps: { value: 0 },
  uSunDir: { value: SUN }, uAir: { value: new Vector3() }, uAirSun: { value: new Vector3() }, uAirThick: { value: new Vector4() }, uAirBack: { value: 0 },
  uWet: { value: 1 }, uSnow: { value: new Vector2() }, /** Lamps, signs, share of lit windows, rooms. */ uNight: { value: new Vector4() }, uGrass: { value: new Vector3() }, uFloor: { value: new Vector3() }, uRock: { value: new Vector3() },
  /** Coloured light lying on the ground, seen from above: a picture, where it lies, and whether there is any. */
  uPools: { value: null }, uPoolsAt: { value: new Vector4() }, uPoolsOn: { value: 0 },
  uSpray: { value: new Vector4() }, uSpraySun: { value: new Vector3() }, uDust: { value: new Vector4() }, uDustSun: { value: new Vector3() }, uSea: { value: new Vector3() }, uSeaLight: { value: new Vector3() },
};
/** The mood in use. */
export let now: Mood = EVENING;
/** Changes the light, air and weather of everything at once. */
export function setMood(m: Mood) {
  now = m; const a = (m.sun.turn * Math.PI) / 180, e = (m.sun.height * Math.PI) / 180, set = (k: string, v: RGB, w?: number) => { const u = shared[k].value; if (w === undefined) (u as Vector3).set(...v); else (u as Vector4).set(...v, w); };
  SUN.set(Math.sin(a) * Math.cos(e), Math.sin(e), -Math.cos(a) * Math.cos(e)); set("uAir", m.air.colour); set("uAirSun", m.air.sun); (shared.uAirThick.value as Vector4).set(m.air.high, m.air.low, m.air.far, m.air.depth); shared.uAirBack.value = m.air.back ?? 0;
  shared.uWet.value = m.wet; (shared.uSnow.value as Vector2).set(m.snow.all, m.snow.road); (shared.uNight.value as Vector4).set(m.night.lamps, m.night.signs, m.night.windows, m.night.rooms); set("uGrass", m.land.grass); set("uFloor", m.land.floor); set("uRock", m.land.rock);
  set("uSpray", m.spray.shade, m.spray.thick); set("uSpraySun", m.spray.sun); set("uDust", m.dust.shade, m.dust.thick); set("uDustSun", m.dust.sun); set("uSea", m.sea.deep); set("uSeaLight", m.sea.light);
}
setMood(EVENING);

export const HAZE_GLSL = /* glsl */ `
  uniform vec3 uSunDir, uAir, uAirSun; uniform vec4 uAirThick; uniform float uAirBack;
  /** Air between here and there: thicker low down and glowing towards the sun. */
  vec3 throughAir(vec3 colour, vec3 from, vec3 at) {
    vec3 way = at - from; float d = length(way); vec3 dir = way / max(d, 1e-3);
    float low = exp(-max(min(from.y, at.y), 0.0) / uAirThick.w);
    float thick = 1.0 - exp(-d * mix(uAirThick.x, uAirThick.y, low) - pow(d * uAirThick.z, 2.0));
    float sun = max(dot(dir, uSunDir), 0.0);
    vec3 air = mix(uAir, uAirSun, pow(sun, 5.0) * 0.62 + pow(sun, 40.0) * 0.38) * (1.0 - uAirBack * smoothstep(0.3, -0.7, dot(dir, uSunDir)));
    return mix(colour, air * mix(0.72, 1.0, smoothstep(0.0, 900.0, d)), clamp(thick, 0.0, 0.97));
  }`;

let patched = false;
/** Teaches three's own materials about the haze. Must run before the first material is compiled. */
export function patchChunks() {
  if (patched) return; patched = true;
  // Materials that aren't made by `lit` have haze too, so every one of them gets the shared uniforms.
  Material.prototype.onBeforeCompile = function (s) { for (const k in shared) if (!(k in s.uniforms)) s.uniforms[k] = shared[k]; };
  ShaderChunk.fog_pars_fragment = `#ifdef USE_FOG\n uniform vec3 fogColor;\n#ifdef FOG_EXP2\n uniform float fogDensity;\n#else\n uniform float fogNear; uniform float fogFar;\n#endif\n varying float vFogDepth;\n varying vec3 vAirWorld;\n ${HAZE_GLSL}\n#endif`;
  ShaderChunk.fog_pars_vertex = `#ifdef USE_FOG\n varying float vFogDepth;\n varying vec3 vAirWorld;\n#endif`;
  ShaderChunk.fog_vertex = `#ifdef USE_FOG\n vFogDepth = -mvPosition.z;\n vAirWorld = transpose(mat3(viewMatrix)) * mvPosition.xyz + cameraPosition;\n#endif`;
  ShaderChunk.fog_fragment = `#ifdef USE_FOG\n gl_FragColor.rgb = throughAir(gl_FragColor.rgb, cameraPosition, vAirWorld);\n#endif`;
}

/** Shadow of the still city on any lit surface, worked out once when the course loads. */
export const SUN_GLSL = /* glsl */ `
  uniform highp sampler2DShadow uSunMap; uniform mat4 uSunMatrix; uniform float uSunOn;
  float stillSun(vec3 p, vec3 n) {
    if (uSunOn < 0.5) return 1.0;
    vec3 q = (uSunMatrix * vec4(p + n * 0.09, 1.0)).xyz;
    if (q.x < 0.0 || q.y < 0.0 || q.x > 1.0 || q.y > 1.0) return 1.0;
    vec2 t = 1.15 / vec2(textureSize(uSunMap, 0)); float z = q.z - 0.00035, s = 0.0;
    s += texture(uSunMap, vec3(q.xy + t * vec2(-0.6, -1.3), z)); s += texture(uSunMap, vec3(q.xy + t * vec2(1.3, -0.5), z));
    s += texture(uSunMap, vec3(q.xy + t * vec2(0.5, 1.3), z)); s += texture(uSunMap, vec3(q.xy + t * vec2(-1.3, 0.6), z)); s += texture(uSunMap, vec3(q.xy, z));
    return s * 0.2;
  }`;

/** Waits until the graphics chip has built every program that was asked for with `renderer.compile`. Asked for together they are built side by side, which is several times faster than one after the other. */
export async function built(renderer: WebGLRenderer) { for (const t = performance.now(); performance.now() - t < 60000;) { if (!(renderer.info.programs as unknown as { isReady(): boolean }[] | null)?.some((p) => !p.isReady())) return; await new Promise((r) => setTimeout(r, 20)); } }
/** A photographed sky: `small` holds the light and every smooth gradient, `fine` in full size how much each point differs from it, in stops. Together they are as sharp as the photo and have no steps in them, at a hundredth of its size. Made by tools/pack-sky.mjs. */
export interface Sky { small: Texture; fine: Texture; dispose(): void }
export async function loadSky(name: string): Promise<Sky> {
  const at = `${import.meta.env.BASE_URL}sky/${name}`, wrap = (t: Texture) => { t.wrapS = RepeatWrapping; t.wrapT = ClampToEdgeWrapping; t.magFilter = LinearFilter; t.needsUpdate = true; return t; };
  const [small, picture] = await Promise.all([new HDRLoader().setDataType(HalfFloatType).loadAsync(`${at}.hdr`), fetch(`${at}.webp`).then((r) => r.blob()).then((b) => createImageBitmap(b, { colorSpaceConversion: "none", premultiplyAlpha: "none", imageOrientation: "flipY" }))]);
  small.minFilter = LinearFilter; small.generateMipmaps = false; const fine = new Texture(picture); fine.flipY = false; fine.colorSpace = NoColorSpace; fine.minFilter = LinearMipmapLinearFilter; fine.generateMipmaps = true; fine.onUpdate = () => { picture.close(); fine.onUpdate = null; }; wrap(small); wrap(fine); return { small, fine, dispose() { small.dispose(); fine.dispose(); } };
}
/** The photographed sky, turned so its sun is where the light comes from. */
export function skyDome(map: Sky, m = now): Mesh {
  const { sky } = m, mat = new ShaderMaterial({
    side: BackSide, depthWrite: false, fog: false, uniforms: { uSmall: { value: map.small }, uFine: { value: map.fine }, uDisc: { value: 1 }, uTurn: { value: sky.turn * Math.PI * 2 - Math.atan2(SUN.z, SUN.x) }, uStretch: { value: vec(sky.stretch) }, uGain: { value: new Vector2(sky.gain, sky.calm) }, uAt: { value: new Vector3(SUN.x, sky.high, SUN.z).normalize() }, uSunColour: { value: vec(sky.colour) }, uSunK: { value: new Vector3(sky.disc, sky.halo, sky.haze) }, uAir: shared.uAir, uAirSun: shared.uAirSun, uAirBack: shared.uAirBack },
    vertexShader: `varying vec3 vDir; void main() { vDir = position; vec4 p = projectionMatrix * mat4(mat3(viewMatrix)) * vec4(position, 1.0); gl_Position = p.xyww; }`,
    fragmentShader: /* glsl */ `varying vec3 vDir; uniform sampler2D uSmall, uFine; uniform float uDisc, uTurn, uAirBack; uniform vec2 uGain; uniform vec3 uStretch, uAt, uSunColour, uSunK, uAir, uAirSun;
      void main() {
        vec3 d = normalize(vDir); float el = degrees(asin(clamp(d.y, -1.0, 1.0)));
        // A photo's sun may sit right on the horizon. The lowest part is stretched upwards to lift it clear.
        float s = el > 0.0 ? el * mix(uStretch.x, 1.0, smoothstep(uStretch.y, uStretch.z, el)) : 0.3;
        float a = atan(d.z, d.x) + uTurn;
        /* The photo ends 4 degrees below the horizon. */ vec2 uv = vec2(a / 6.2831853 + 0.5, (s + 4.0) / 94.0); vec2 dx = dFdx(uv), dy = dFdy(uv); dx.x = fract(dx.x + 0.5) - 0.5; dy.x = fract(dy.x + 0.5) - 0.5;
        vec3 k = textureGrad(uFine, uv, dx, dy).rgb * 2.0 - 1.0, c = textureLod(uSmall, uv, 0.0).rgb * exp2(k * sqrt(abs(k)) * 3.0);
        // Keeps the clouds' detail around the sun, which would otherwise be one white patch.
        float peak = max(c.r, max(c.g, c.b)); c *= uGain.x / (1.0 + max(peak - 0.9, 0.0) * uGain.y);
        float sun = max(dot(d, uAt), 0.0);
        c += uSunColour * ((pow(sun, 5200.0) * 0.8 + pow(sun, 520.0) * 0.045 * uSunColour * uSunColour) * uSunK.x * uDisc + pow(sun, 90.0) * uSunK.y);
        c = mix(c, uAir * 0.9 * (1.0 - uAirBack * smoothstep(0.3, -0.7, dot(d, uAt))) + uAirSun * pow(sun, 6.0) * 0.5, smoothstep(5.0, -1.0, el) * uSunK.z);
        gl_FragColor = vec4(min(c, vec3(60.0)), 1.0);
      }`,
  });
  const mesh = new Mesh(new SphereGeometry(1, 48, 32), mat); mesh.frustumCulled = false; mesh.renderOrder = -10; mesh.userData.sky = true; return mesh;
}

/** Simple stand-ins of the riders, for their shadows and for how they move. The camera only sees this layer while one of the two is drawn. */
export const STANDINS = 5; export const eye: { layers: Layers | null } = { layers: null };
/** Sunlight, with sharp shadows only for things that move. The city's shadows are in `stillSun`. */
export class Sun {
  readonly light = new DirectionalLight(); private right = new Vector3(); private up = new Vector3();
  constructor(private reach = 15, private size = 2048) {
    this.aim();
    const { shadow } = this.light; this.light.castShadow = true; shadow.mapSize.set(size, size); shadow.camera.left = shadow.camera.bottom = -reach; shadow.camera.right = shadow.camera.top = reach; shadow.camera.near = 1; shadow.camera.far = 130; shadow.bias = -0.0006; shadow.normalBias = 0.02; shadow.radius = 2.2;
    // Seen in every layer: with a light that comes and goes three.js looks up every program again. And three.js has picked what is in the picture by the time it asks for this, so only the shadow gets the stand-ins.
    this.light.layers.enableAll(); const own = shadow.updateMatrices; shadow.updateMatrices = function (l) { eye.layers?.enable(STANDINS); own.call(this, l); };
  }
  /** Call after the mood has changed. */
  aim() { this.light.color.setRGB(...now.sun.colour); this.light.intensity = now.sun.power; this.right.crossVectors(new Vector3(0, 1, 0), SUN).normalize(); this.up.crossVectors(SUN, this.right); }
  follow(p: Vector3) {
    const t = (this.reach * 2) / this.size, a = p.dot(this.right), b = p.dot(this.up); const c = this.light.target.position.copy(p).addScaledVector(this.right, Math.round(a / t) * t - a).addScaledVector(this.up, Math.round(b / t) * t - b);
    this.light.position.copy(c).addScaledVector(SUN, 65); this.light.target.updateMatrixWorld();
  }
}
