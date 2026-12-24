import { Color, DirectionalLight, HalfFloatType, type IUniform, LinearFilter, LinearMipmapLinearFilter, Matrix4, Mesh, BackSide, ShaderChunk, ShaderMaterial, SphereGeometry, type Texture, Vector3, RepeatWrapping, ClampToEdgeWrapping, EquirectangularReflectionMapping } from "three";
import { HDRLoader } from "three/examples/jsm/loaders/HDRLoader.js";

const deg = Math.PI / 180;
/** The street runs towards the sun, so wet ground lights up ahead of you. */
const AZ = 13 * deg, EL = 14.5 * deg;
export const SUN = new Vector3(Math.sin(AZ) * Math.cos(EL), Math.sin(EL), -Math.cos(AZ) * Math.cos(EL));
export const SUN_COLOUR = new Color(1, 0.69, 0.42), SUN_POWER = 8.2;
export const HAZE = new Color(0.62, 0.6, 0.68), HAZE_SUN = new Color(1.75, 0.98, 0.48);
const f = (n: number) => n.toFixed(5), v3 = (v: Vector3) => `vec3(${f(v.x)},${f(v.y)},${f(v.z)})`, c3 = (c: Color) => `vec3(${f(c.r)},${f(c.g)},${f(c.b)})`;

/** Uniforms every lit surface shares: the still shadows of the city and the last picture, for reflections. */
export const shared: Record<string, IUniform> = {
  /** Changes every frame, so that noise differs from frame to frame and averages out. */
  uTwist: { value: 0 },
  /** Where the watched rider is. Everybody else fades out sooner when they come up to the lens. */
  uOwn: { value: new Vector3() },
  uSunMap: { value: null }, uSunMatrix: { value: new Matrix4() }, uSunOn: { value: 0 }, uTime: { value: 0 },
  uPast: { value: null }, uPastDepth: { value: null }, uPastCamera: { value: new Matrix4() }, uPastSteps: { value: 0 },
};

export const HAZE_GLSL = /* glsl */ `
  /** Air between here and there: thicker low down and glowing towards the sun. */
  vec3 throughAir(vec3 colour, vec3 from, vec3 at) {
    vec3 way = at - from; float d = length(way); vec3 dir = way / max(d, 1e-3);
    float low = exp(-max(min(from.y, at.y), 0.0) / 95.0);
    float thick = 1.0 - exp(-d * mix(0.00016, 0.00105, low) - pow(d * 0.00042, 2.0));
    float sun = max(dot(dir, ${v3(SUN)}), 0.0);
    vec3 air = mix(${c3(HAZE)}, ${c3(HAZE_SUN)}, pow(sun, 5.0) * 0.62 + pow(sun, 40.0) * 0.38);
    return mix(colour, air * mix(0.72, 1.0, smoothstep(0.0, 900.0, d)), clamp(thick, 0.0, 0.97));
  }`;

let patched = false;
/** Teaches three's own materials about the haze. Must run before the first material is compiled. */
export function patchChunks() {
  if (patched) return; patched = true;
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

export async function loadSky(url: string): Promise<Texture> {
  const t = await new HDRLoader().setDataType(HalfFloatType).loadAsync(url); t.mapping = EquirectangularReflectionMapping; t.wrapS = RepeatWrapping; t.wrapT = ClampToEdgeWrapping; t.minFilter = LinearMipmapLinearFilter; t.magFilter = LinearFilter; t.generateMipmaps = true; t.needsUpdate = true; return t;
}
/** The photographed sky, turned so its sun is where the light comes from. */
export function skyDome(map: Texture): Mesh {
  const mat = new ShaderMaterial({
    side: BackSide, depthWrite: false, fog: false, uniforms: { uMap: { value: map }, uDisc: { value: 1 } },
    vertexShader: `varying vec3 vDir; void main() { vDir = position; vec4 p = projectionMatrix * mat4(mat3(viewMatrix)) * vec4(position, 1.0); gl_Position = p.xyww; }`,
    fragmentShader: /* glsl */ `varying vec3 vDir; uniform sampler2D uMap; uniform float uDisc;
      void main() {
        vec3 d = normalize(vDir); float el = degrees(asin(clamp(d.y, -1.0, 1.0)));
        // The photo's sun sits right on the horizon. The lowest part is stretched upwards to lift it clear of the sea.
        float s = el > 0.0 ? el * mix(0.26, 1.0, smoothstep(3.0, 46.0, el)) : 0.3;
        float a = atan(d.z, d.x) + ${f(0.1045 * Math.PI * 2 - Math.atan2(SUN.z, SUN.x))};
        vec2 uv = vec2(a / 6.2831853 + 0.5, s / 180.0 + 0.5); vec2 dx = dFdx(uv), dy = dFdy(uv); dx.x = fract(dx.x + 0.5) - 0.5; dy.x = fract(dy.x + 0.5) - 0.5;
        vec3 c = textureGrad(uMap, uv, dx, dy).rgb;
        // Keeps the clouds' detail around the sun, which would otherwise be one white patch.
        float peak = max(c.r, max(c.g, c.b)); c *= 0.8 / (1.0 + max(peak - 0.9, 0.0) * 0.32);
        float sun = max(dot(d, normalize(vec3(${f(SUN.x)}, 0.125, ${f(SUN.z)}))), 0.0);
        c += vec3(1.0, 0.62, 0.3) * (pow(sun, 1800.0) * 26.0 * uDisc + pow(sun, 90.0) * 0.35);
        c = mix(c, ${c3(HAZE)} * 0.9 + ${c3(HAZE_SUN)} * pow(sun, 6.0) * 0.5, smoothstep(5.0, -1.0, el) * 0.55);
        gl_FragColor = vec4(min(c, vec3(60.0)), 1.0);
      }`,
  });
  const m = new Mesh(new SphereGeometry(1, 48, 32), mat); m.frustumCulled = false; m.renderOrder = -10; return m;
}

/** Sunlight, with sharp shadows only for things that move. The city's shadows are in `stillSun`. */
export class Sun {
  readonly light = new DirectionalLight(SUN_COLOUR, SUN_POWER);
  private right = new Vector3().crossVectors(new Vector3(0, 1, 0), SUN).normalize(); private up = new Vector3().crossVectors(SUN, this.right);
  constructor(private reach = 15, private size = 2048) {
    const { shadow } = this.light; this.light.castShadow = true; shadow.mapSize.set(size, size); shadow.camera.left = shadow.camera.bottom = -reach; shadow.camera.right = shadow.camera.top = reach; shadow.camera.near = 1; shadow.camera.far = 130; shadow.bias = -0.0006; shadow.normalBias = 0.02; shadow.radius = 2.2;
  }
  follow(p: Vector3) {
    const t = (this.reach * 2) / this.size, a = p.dot(this.right), b = p.dot(this.up); const c = this.light.target.position.copy(p).addScaledVector(this.right, Math.round(a / t) * t - a).addScaledVector(this.up, Math.round(b / t) * t - b);
    this.light.position.copy(c).addScaledVector(SUN, 65); this.light.target.updateMatrixWorld();
  }
}
