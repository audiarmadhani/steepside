import { AddEquation, GLSL3, RGFormat, CustomBlending, DepthTexture, FloatType, LinearFilter, LinearMipmapLinearFilter, Matrix4, NearestFilter, NoBlending, NoToneMapping, OneFactor, HalfFloatType, Mesh, type PerspectiveCamera, PlaneGeometry, RedFormat, RGBFormat, type Scene, ShaderMaterial, UnsignedByteType, UnsignedInt101111Type, UnsignedIntType, Vector2, Vector3, Vector4, type WebGLRenderer, WebGLRenderTarget } from "three";
import { FullScreenQuad } from "three/examples/jsm/postprocessing/Pass.js";
import { Flow } from "./flow";
import { eye, now, shared, STANDINS, SUN } from "./light";

const VERTEX = `varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }`;
const BRIGHT = { type: UnsignedInt101111Type, format: RGBFormat } as const, LEVELS = 5;
const shader = (uniforms: Record<string, unknown>, fragmentShader: string, extra = {}) => new ShaderMaterial({ depthTest: false, depthWrite: false, blending: NoBlending, toneMapped: false, uniforms: Object.fromEntries(Object.entries(uniforms).map(([k, value]) => [k, { value }])), vertexShader: VERTEX, fragmentShader: `varying vec2 vUv;\n${fragmentShader}`, ...extra });

/** From the scene to the finished picture: contact shadows, sun shafts, glow, speed blur, grading and smooth edges. */
export class Pipeline {
  private picture = new WebGLRenderTarget(4, 4, BRIGHT); private past = new WebGLRenderTarget(4, 4, { ...BRIGHT, depthBuffer: false, generateMipmaps: true, minFilter: LinearMipmapLinearFilter, magFilter: LinearFilter });
  /** How far away everything is, in this picture and in the last one. */
  private fars = [0, 1].map(() => new WebGLRenderTarget(4, 4, { format: RedFormat, type: FloatType, depthBuffer: false, minFilter: NearestFilter, magFilter: NearestFilter }));
  private rough: WebGLRenderTarget; private open: WebGLRenderTarget; private shaftA = new WebGLRenderTarget(4, 4, { ...BRIGHT, depthBuffer: false }); private shaftB = new WebGLRenderTarget(4, 4, { ...BRIGHT, depthBuffer: false });
  private glow = Array.from({ length: LEVELS }, () => new WebGLRenderTarget(4, 4, { ...BRIGHT, depthBuffer: false })); private quad = new FullScreenQuad();
  /** The sharp picture, built up over several frames at the full size of the screen. */
  private carry; private sum = [0, 1].map(() => { const t = new WebGLRenderTarget(4, 4, { count: 2, type: HalfFloatType, depthBuffer: false, minFilter: LinearFilter, magFilter: LinearFilter }); t.textures[1].format = RGFormat; return t; });
  private movers = new Map<string, { now: Vector4; was: Vector3; tall: number; seen: number; before: Vector3 }>(); private near8 = Array.from({ length: 8 }, () => new Vector4()); private gone8 = Array.from({ length: 8 }, () => new Vector4()); private turn = 0; private n = 0; private phases = 16; private gather; private size = new Vector2(1, 1); private wide = new Vector2(1, 1);
  private before = new Matrix4(); private now = new Matrix4(); private inv = new Matrix4(); private fresh = true; private t = new Vector2(); private sunAt = new Vector3();
  /** 0 to 1: how strongly things smear, and extra effects while boosting. */
  blur = 0.6; boost = 0; fade = 0; exposure = 0.8; /** How much colour there is, for a photograph. */ tone = 1; /** Slow motion; wind rushing past the edges; something passing closely on the left and on the right. All 0 to 1. */ slow = 0; wind = 0; readonly brush = new Vector2(); focus = new Vector4(0.5, 0.4, 0.2, 0);
  readonly flow: Flow; private copyDepth; private ao; private soften; private copy; private shrink; private grow; private mask; private shafts; private final;

  constructor(readonly renderer: WebGLRenderer, readonly scene: Scene, readonly camera: PerspectiveCamera, private steps = 24) {
    renderer.toneMapping = NoToneMapping; const depth = new DepthTexture(4, 4, UnsignedIntType); this.picture.depthTexture = depth; this.flow = new Flow(depth);
    const grey = { format: RedFormat, type: UnsignedByteType, depthBuffer: false } as const; this.rough = new WebGLRenderTarget(4, 4, grey); this.open = new WebGLRenderTarget(4, 4, grey);
    this.copyDepth = shader({ uDepth: depth, uNear: 1, uFar: 1 }, `uniform sampler2D uDepth; uniform float uNear, uFar; void main() { gl_FragColor = vec4(uNear * uFar / (uFar - texelFetch(uDepth, ivec2(gl_FragCoord.xy) * 2, 0).r * (uFar - uNear)), 0.0, 0.0, 1.0); }`);
    this.ao = shader({ uFar: null, uSpread: new Vector2(), uTexel: new Vector2() }, /* glsl */ `uniform sampler2D uFar; uniform vec2 uSpread, uTexel;
      vec3 at(vec2 uv) { uv = (floor(uv / uTexel) + 0.5) * uTexel; return vec3((uv * 2.0 - 1.0) * uSpread, -1.0) * texture2D(uFar, uv).r; }
      void main() { vec3 p = at(vUv); if (-p.z > 120.0) { gl_FragColor = vec4(1.0); return; }
        vec3 r = at(vUv + vec2(uTexel.x, 0.0)) - p, l = p - at(vUv - vec2(uTexel.x, 0.0)), u = at(vUv + vec2(0.0, uTexel.y)) - p, d = p - at(vUv - vec2(0.0, uTexel.y));
        vec3 n = normalize(cross(abs(r.z) < abs(l.z) ? r : l, abs(u.z) < abs(d.z) ? u : d)); vec2 tile = mod(floor(gl_FragCoord.xy), 4.0);
        float turn = mod(tile.x * 5.0 + tile.y * 11.0 + floor(tile.y * 0.5) * 2.0, 16.0) / 16.0 * 6.2832, sum = 0.0; const float R = 1.3;
        for (int i = 0; i < 8; i++) { float a = turn + float(i) * 2.3999632; vec2 o = vec2(cos(a), sin(a)) / uSpread * (float(i) + 0.4) / 8.0 * R * 0.5 / -p.z; vec3 g = at(vUv + o) - p; float q = dot(g, g); sum += max(dot(g, n) - 0.02 - 0.002 * -p.z, 0.0) / sqrt(q + 1e-4) * smoothstep(R * R * 1.6, 0.0, q); }
        gl_FragColor = vec4(mix(clamp(1.0 - sum * 2.9 / 8.0, 0.0, 1.0), 1.0, smoothstep(70.0, 120.0, -p.z)), 0.0, 0.0, 1.0); }`);
    this.soften = shader({ uSource: this.rough.texture, uTexel: new Vector2() }, `uniform sampler2D uSource; uniform vec2 uTexel; float at(float x, float y) { return texture2D(uSource, vUv + vec2(x, y) * uTexel).r; } void main() { gl_FragColor = vec4((at(-1.5, -1.5) + at(0.5, -1.5) + at(-1.5, 0.5) + at(0.5, 0.5)) * 0.25, 0.0, 0.0, 1.0); }`);
    this.copy = shader({ uSource: this.picture.texture }, `uniform sampler2D uSource; void main() { vec2 o = 0.25 * vec2(dFdx(vUv.x), dFdy(vUv.y)); vec3 c = vec3(0.0); for (int i = 0; i < 4; i++) c += min(texture2D(uSource, vUv + o * vec2(i < 2 ? -1.0 : 1.0, i % 2 == 0 ? -1.0 : 1.0)).rgb, vec3(14.0)); gl_FragColor = vec4(c * 0.25, 1.0); }`);
    this.shrink = shader({ uSource: null, uTexel: new Vector2(), uFirst: 0 }, /* glsl */ `uniform sampler2D uSource; uniform vec2 uTexel; uniform float uFirst;
      vec3 at(float x, float y) { return min(texture2D(uSource, vUv + vec2(x, y) * uTexel).rgb, vec3(30.0)); } vec4 calm(vec3 c) { float w = 1.0 / (1.0 + max(c.r, max(c.g, c.b))); return vec4(c * w, w); }
      void main() { vec3 a = at(-2., -2.), b = at(0., -2.), c = at(2., -2.), d = at(-2., 0.), e = at(0., 0.), f = at(2., 0.), g = at(-2., 2.), h = at(0., 2.), i = at(2., 2.), j = at(-1., -1.), k = at(1., -1.), l = at(-1., 1.), m = at(1., 1.), o;
        if (uFirst > 0.5) { vec4 s = calm((j + k + l + m) * .25) * .5 + calm((a + b + d + e) * .25) * .125 + calm((b + c + e + f) * .25) * .125 + calm((d + e + g + h) * .25) * .125 + calm((e + f + h + i) * .25) * .125; o = s.rgb / s.a; float p = max(o.r, max(o.g, o.b)), v = clamp(p - 1.5, 0.0, 1.2); o *= max(v * v / 2.4, p - 2.1) / max(p, 1e-4); o = max(o, vec3(0.0)); }
        else o = e * .125 + (a + c + g + i) * .03125 + (b + d + f + h) * .0625 + (j + k + l + m) * .125; gl_FragColor = vec4(o, 1.0); }`);
    this.grow = shader({ uSource: null, uTexel: new Vector2() }, `uniform sampler2D uSource; uniform vec2 uTexel; vec3 at(float x, float y) { return texture2D(uSource, vUv + vec2(x, y) * uTexel).rgb; } void main() { gl_FragColor = vec4((at(0., 0.) * 4. + (at(-1., 0.) + at(1., 0.) + at(0., -1.) + at(0., 1.)) * 2. + at(-1., -1.) + at(1., -1.) + at(-1., 1.) + at(1., 1.)) / 16. * .85, 1.0); }`, { transparent: true, blending: CustomBlending, blendEquation: AddEquation, blendSrc: OneFactor, blendDst: OneFactor });
    // Every frame is drawn a fraction of a pixel to the side of the last. Put back in place and added up, small frames make one large sharp picture.
    this.gather = shader({ uPicture: this.picture.texture, uDepth: depth, uFlow: this.flow.target.texture, uLast: null, uFarWas: null, uWentWas: null, uSize: this.size, uWide: this.wide, uShift: new Vector2(), uBack: new Matrix4(), uBefore: new Matrix4(), uEye: new Vector3(), uNear: 1, uFar: 1, uFresh: 1, uMovers: this.near8, uWent: this.gone8, uCount: 0 }, /* glsl */ `
      uniform sampler2D uPicture, uDepth, uFlow, uLast, uFarWas, uWentWas; uniform vec2 uSize, uWide, uShift; uniform mat4 uBack, uBefore; uniform vec3 uEye; uniform float uNear, uFar, uFresh; uniform vec4 uMovers[8], uWent[8]; uniform int uCount;
      layout(location = 0) out vec4 oPicture; layout(location = 1) out vec2 oMotion;
      vec2 before(vec3 p) { vec4 q = uBefore * vec4(p, 1.0); return q.w > 0.0 ? q.xy / q.w * 0.5 + 0.5 : vec2(-9.0); }
      vec3 low(vec3 c) { return c / (1.0 + max(c.r, max(c.g, c.b))); } vec3 high(vec3 c) { return c / max(1.0 - max(c.r, max(c.g, c.b)), 0.02); }
      vec3 ycc(vec3 c) { return vec3(dot(c, vec3(0.25, 0.5, 0.25)), dot(c, vec3(0.5, 0.0, -0.5)), dot(c, vec3(-0.25, 0.5, -0.25))); } vec3 rgb(vec3 c) { float t = c.x - c.z; return vec3(t + c.y, c.x + c.z, t - c.y); }
      vec4 last(vec2 uv) { // Sharp cubic filter in five reads.
        vec2 p = uv * uWide, c = floor(p - 0.5) + 0.5, f = p - c, w0 = f * (-0.5 + f * (1.0 - 0.5 * f)), w1 = 1.0 + f * f * (-2.5 + 1.5 * f), w2 = f * (0.5 + f * (2.0 - 1.5 * f)), w3 = f * f * (-0.5 + 0.5 * f), w12 = w1 + w2, t0 = (c - 1.0) / uWide, t12 = (c + w2 / w12) / uWide, t3 = (c + 2.0) / uWide;
        float a = w12.x * w0.y, b = w0.x * w12.y, m = w12.x * w12.y, d = w3.x * w12.y, e = w12.x * w3.y; vec4 r = texture2D(uLast, vec2(t12.x, t0.y)) * a + texture2D(uLast, vec2(t0.x, t12.y)) * b + texture2D(uLast, t12) * m + texture2D(uLast, vec2(t3.x, t12.y)) * d + texture2D(uLast, vec2(t12.x, t3.y)) * e; return max(r / (a + b + m + d + e), 0.0); }
      void main() {
        vec2 p = vUv * uSize - uShift; ivec2 c = ivec2(floor(p)), top = ivec2(uSize) - 1; vec3 sum = vec3(0.0), loose = vec3(0.0), m1 = vec3(0.0), m2 = vec3(0.0), lo = vec3(9.0), hi = vec3(-9.0); ivec2 closest = clamp(c, ivec2(0), top); float all = 0.0, some = 0.0, best = 0.0, near = 1.0, zoom = uWide.x / uSize.x;
        for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) { ivec2 q = clamp(c + ivec2(x, y), ivec2(0), top); vec3 k = ycc(low(texelFetch(uPicture, q, 0).rgb)); vec2 d = vec2(c + ivec2(x, y)) + 0.5 - p; float r = dot(d, d), w = exp(-2.2 * r); sum += k * w; all += w; w = exp(-0.95 * r); loose += k * w; some += w; m1 += k; m2 += k * k; lo = min(lo, k); hi = max(hi, k); best = max(best, exp(-0.55 * r * zoom * zoom)); float e = texelFetch(uDepth, q, 0).r; if (e < near) { near = e; closest = q; } }
        vec3 now = sum / all, mean = m1 / 9.0, wide = sqrt(max(m2 / 9.0 - mean * mean, 0.0)) * 1.3; lo = max(lo, mean - wide); hi = min(hi, mean + wide); float z = uNear * uFar / (uFar - near * (uFar - uNear));
        vec4 ray = uBack * vec4(vUv * 2.0 - 1.0, 1.0, 1.0), mid = uBack * vec4(0.0, 0.0, 1.0, 1.0); vec3 dir = ray.xyz / ray.w - uEye, axis = normalize(mid.xyz / mid.w - uEye); vec3 at = uEye + dir / dot(dir, axis) * z; vec2 was = before(at), other = vec2(-9.0); float own = 0.0;
        // Riders and cars don't move like the street does. Near one of them, its own movement is taken off as well.
        vec4 flow = texelFetch(uFlow, closest, 0); if (flow.a > 0.5) was = vUv - flow.xy; else if (z < 45.0) for (int i = 0; i < uCount; i++) { vec3 d = at - uMovers[i].xyz; if (d.y > -0.35 && d.y < uWent[i].w && dot(d.xz, d.xz) < uMovers[i].w * uMovers[i].w) { other = before(at - uWent[i].xyz); own = smoothstep(0.12, 0.3, d.y); break; } }
        // Something nearer that moved differently was in front of this place a moment ago: what is remembered here belongs to that.
        float bare = 0.0; if (uFresh < 0.5 && flow.a <= 0.5 && min(was.x, was.y) > 0.0 && max(was.x, was.y) < 1.0) {
          vec2 slip = (texture(uWentWas, was).xy - (vUv - was)) * uWide; if (dot(slip, slip) > 4.0) { float then = (uBefore * vec4(at, 1.0)).w, lim = then * 0.93 - 0.12; vec2 g = was * vec2(textureSize(uFarWas, 0)) - 0.5, f = fract(g); ivec2 i = ivec2(floor(g)), e = textureSize(uFarWas, 0) - 1;
            vec4 d = vec4(texelFetch(uFarWas, clamp(i, ivec2(0), e), 0).r, texelFetch(uFarWas, clamp(i + ivec2(1, 0), ivec2(0), e), 0).r, texelFetch(uFarWas, clamp(i + ivec2(0, 1), ivec2(0), e), 0).r, texelFetch(uFarWas, clamp(i + 1, ivec2(0), e), 0).r), n = step(d, vec4(lim)); bare = smoothstep(0.2, 0.7, mix(mix(n.x, n.y, f.x), mix(n.z, n.w, f.x), f.y)) * smoothstep(2.0, 4.0, length(slip)); } }
        if (own > 0.99) { was = other; other = vec2(-9.0); }
        float kept = 0.0, off = 0.0; vec3 old = now;
        if (uFresh < 0.5) {
          if (min(was.x, was.y) > 0.0 && max(was.x, was.y) < 1.0) { vec4 a = last(was); vec3 k = ycc(low(a.rgb)); old = clamp(k, lo, hi); off = length(k - old); kept = a.a; } else off = 9.0;
          if (other.x > -1.0 && off > 0.01) { vec4 b = texture(uLast, other); vec3 k = ycc(low(b.rgb)), t = clamp(k, lo, hi); float o = length(k - t); if (o < off) { off = o; old = t; kept = b.a; was = other; } }
          kept *= (1.0 - 0.7 * smoothstep(0.03, 0.3, off)) * (1.0 - bare);
        }
        now = mix(loose / some, now, smoothstep(0.3, 2.5, kept)); best = max(best, 0.08); vec3 o = mix(old, now, best / (kept + best)); oPicture = vec4(high(clamp(rgb(o), 0.0, 0.985)), min(kept + best, 7.0)); oMotion = was.x > -1.0 ? vUv - was : vec2(0.0);
      }`, { glslVersion: GLSL3 });
    this.carry = shader({ uOne: null, uTwo: null }, `uniform sampler2D uOne, uTwo; layout(location = 0) out vec4 a; layout(location = 1) out vec2 b; void main() { a = texture(uOne, vUv); a.a = min(a.a, 2.0); b = texture(uTwo, vUv).xy; }`, { glslVersion: GLSL3 });
    this.mask = shader({ uSource: this.picture.texture, uFar: null }, `uniform sampler2D uSource, uFar; void main() { float sky = smoothstep(1200.0, 3000.0, texture2D(uFar, vUv).r); gl_FragColor = vec4(min(texture2D(uSource, vUv).rgb, vec3(9.0)) * sky, 1.0); }`);
    this.shafts = shader({ uSource: null, uSun: new Vector2(), uReach: 1 }, `uniform sampler2D uSource; uniform vec2 uSun; uniform float uReach; void main() { vec2 way = (uSun - vUv) * uReach / 12.0; vec3 s = vec3(0.0); float w = 0.0, k = 1.0; vec2 p = vUv + way * fract(52.98 * fract(dot(gl_FragCoord.xy, vec2(0.0671, 0.00584)))); for (int i = 0; i < 12; i++) { s += texture2D(uSource, clamp(p, 0.0, 1.0)).rgb * k; w += k; k *= 0.93; p += way; } gl_FragColor = vec4(s / w, 1.0); }`);
    this.final = shader({ uPicture: this.sum[0].texture, uGlow: this.glow[0].texture, uOpen: this.open.texture, uMotion: this.sum[0].textures[1], uShaft: this.shaftB.texture, uTexel: new Vector2(), uBlur: 0, uBoost: 0, uFade: 0, uExposure: 1, uShaftOn: 0, uFocus: this.focus, uGrade: new Vector4(), uGlowK: 0, uCool: new Vector3(), uWarm: new Vector3(), uRush: new Vector4(), uTime: 0 }, /* glsl */ `
      uniform sampler2D uPicture, uGlow, uOpen, uMotion, uShaft; uniform vec2 uTexel; uniform float uBlur, uBoost, uFade, uExposure, uShaftOn, uGlowK; uniform vec4 uFocus, uGrade, uRush; uniform float uTime; uniform vec3 uCool, uWarm;
      float dice(vec2 p) { return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
      vec3 filmic(vec3 c) { const mat3 a = mat3(0.59719, 0.07600, 0.02840, 0.35458, 0.90834, 0.13383, 0.04823, 0.01566, 0.83777), b = mat3(1.60475, -0.10208, -0.00327, -0.53108, 1.10813, -0.07276, -0.07367, -0.00605, 1.07602); c = a * (c / 0.6); c = (c * (c + 0.0245786) - 0.000090537) / (c * (0.983729 * c + 0.4329510) + 0.238081); return clamp(b * c, 0.0, 1.0); }
      vec3 at(vec2 o) { return texture2D(uPicture, vUv + o * uTexel).rgb; } 
      // A little crispness back, without rings round bright edges.
      vec3 crisp() { vec3 c = at(vec2(0.0)), a = at(vec2(-1.0, 0.0)), b = at(vec2(1.0, 0.0)), d = at(vec2(0.0, -1.0)), e = at(vec2(0.0, 1.0)), lo = min(c, min(min(a, b), min(d, e))), hi = max(c, max(max(a, b), max(d, e))); return clamp(c + (c - (a + b + d + e) * 0.25) * 0.42, lo, hi); }
      void main() {
        vec3 colour = crisp();
        if (uBlur > 0.01) {
          vec2 v = texture2D(uMotion, vUv).xy * uBlur;
          // The rider moves with the camera, so they stay sharp.
          vec2 e = (vUv - uFocus.xy) / vec2(uFocus.z * uTexel.x / uTexel.y, uFocus.z * 1.5); v *= mix(1.0, smoothstep(0.55, 1.15, length(e)), uFocus.w);
          float l = length(v / uTexel); v *= min(1.0, 46.0 / max(l, 1e-3)); l = min(l, 46.0);
          if (l > 1.5) { float j = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715)))) - 0.5; vec3 s = colour; float w = 1.0; for (int i = 0; i < 6; i++) { vec2 u = vUv + v * ((float(i) + 0.5 + j) / 6.0 - 0.5); vec2 g = (u - uFocus.xy) / vec2(uFocus.z * uTexel.x / uTexel.y, uFocus.z * 1.5); float k = mix(1.0, smoothstep(0.5, 0.9, length(g)), uFocus.w) + 1e-3; s += min(texture2D(uPicture, u).rgb, vec3(12.0)) * k; w += k; } colour = mix(colour, s / w, smoothstep(1.5, 4.0, l)); }
        }
        colour *= mix(texture2D(uOpen, vUv).r, 1.0, smoothstep(1.0, 3.5, max(colour.r, max(colour.g, colour.b))));
        colour += texture2D(uShaft, vUv).rgb * uShaftOn * uGrade.w; colour += texture2D(uGlow, vUv).rgb * (uGlowK + uBoost * 0.15);
        vec2 o = (vUv - 0.5) * vec2(1.0, 0.86); float edge = dot(o, o);
        if (uBoost > 0.01) { vec2 s = o * edge * 0.012 * uBoost; float k = 0.35 * uBoost; vec3 m = texture2D(uPicture, vUv).rgb; colour.r = max(0.0, colour.r + (texture2D(uPicture, vUv - s).r - m.r) * k); colour.b = max(0.0, colour.b + (texture2D(uPicture, vUv + s).b - m.b) * k); }
        // Air rushing past in thin streaks that run outwards, only in the outer part of the picture.
        if (uRush.x + uRush.y + uRush.z > 0.01) { vec2 d = vUv - vec2(0.5, 0.52); float out_ = length(d * vec2(1.0, 0.72)); float side = d.x < 0.0 ? uRush.y : uRush.z, k = uRush.x * smoothstep(0.3, 0.5, out_) + side * smoothstep(0.24, 0.42, abs(d.x)) * 1.6;
          if (k > 0.01) { float a = atan(d.y, d.x * 1.7) * 38.0, cell = floor(a), run = dice(vec2(cell, 3.0)), t = uTime * (1.6 + run * 1.7) + run * 9.0, p = fract(t) * 1.3 - 0.15, on = step(0.62 - 0.3 * side, dice(vec2(cell, floor(t)))), thin = smoothstep(0.5, 0.12, abs(fract(a) - 0.5)); colour += vec3(0.8, 0.86, 1.0) * thin * on * smoothstep(0.16, 0.0, abs((out_ - 0.28) * 2.6 - p)) * k * 0.2 / max(uExposure, 0.2); } }
        colour *= 1.0 - uRush.w * smoothstep(0.08, 0.42, edge) * 0.62;
        colour *= (1.0 - edge * uGrade.z) * uExposure; float l = dot(colour, vec3(0.2126, 0.7152, 0.0722)); colour = max(mix(vec3(l), colour, uGrade.x), 0.0); colour *= mix(uCool, uWarm, smoothstep(0.02, 0.55, l));
        colour = filmic(colour); colour = mix(colour, colour * colour * (3.0 - 2.0 * colour), uGrade.y);
        colour = mix(colour * 12.92, 1.055 * pow(max(colour, 0.0), vec3(1.0 / 2.4)) - 0.055, step(0.0031308, colour)); colour += (fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715)))) - 0.5) / 200.0;
        gl_FragColor = vec4(colour * (1.0 - uFade), 1.0); }`); this.grade();
  }
  private set(m: ShaderMaterial, n: string, v: unknown) { m.uniforms[n].value = v; }
  private pass(m: ShaderMaterial, to: WebGLRenderTarget | null) { this.quad.material = m; this.renderer.setRenderTarget(to); this.quad.render(this.renderer); }
  /** Takes over the colours of the mood in use. */
  grade() { const g = now.grade, u = this.final.uniforms; (u.uGrade.value as Vector4).set(g.colour, g.contrast, g.edge, g.shafts); u.uGlowK.value = g.glow; (u.uCool.value as Vector3).set(...g.cool); (u.uWarm.value as Vector3).set(...g.warm); }
  /** Forget the last picture after a cut. */
  cut() { this.fresh = true; }

  /** Tells where something that moves by itself is now: its feet, how wide and how tall it is. */
  mover(id: string, x: number, y: number, z: number, wide: number, tall: number) { let m = this.movers.get(id); if (!m) { m = { now: new Vector4(x, y, z, wide), was: new Vector3(x, y, z), before: new Vector3(x, y, z), tall, seen: -1 }; this.movers.set(id, m); } m.now.set(x, y, z, wide); m.tall = tall; if (m.seen !== this.n - 1 || Math.hypot(x - m.before.x, y - m.before.y, z - m.before.z) > 3) m.before.set(x, y, z); m.seen = this.n; }
  private nearest(eye: Vector3) {
    const l = [...this.movers.values()].filter((m) => m.seen === this.n - 1 && Math.hypot(m.now.x - eye.x, m.now.z - eye.z) < 48).sort((a, b) => Math.hypot(a.now.x - eye.x, a.now.z - eye.z) - Math.hypot(b.now.x - eye.x, b.now.z - eye.z)).slice(0, 8);
    l.forEach((m, i) => { this.near8[i].copy(m.now); this.gone8[i].set(m.now.x - m.before.x, m.now.y - m.before.y, m.now.z - m.before.z, m.tall); }); for (const m of this.movers.values()) m.before.set(m.now.x, m.now.y, m.now.z); return l.length;
  }

  /** Asks for everything a frame needs at once, instead of one thing after another while the first ones are drawn. */
  compile() { const { renderer: r, camera } = this, q = new Mesh(new PlaneGeometry(2, 2).deleteAttribute("normal")); r.setRenderTarget(this.picture); r.compile(this.scene, camera); for (const m of [this.copyDepth, this.ao, this.soften, this.copy, this.shrink, this.grow, this.gather, this.carry, this.mask, this.shafts, this.final]) { q.material = m; r.setRenderTarget(m === this.final ? null : this.picture); r.compile(q, camera); } r.setRenderTarget(null); q.geometry.dispose(); }
  render() {
    const { renderer: r, camera: c } = this; c.updateMatrixWorld(); this.now.multiplyMatrices(c.projectionMatrix, c.matrixWorldInverse); if (this.fresh) { this.before.copy(this.now); shared.uPastSteps.value = 0; }
    shared.uTwist.value = (this.n * 0.618034) % 1; const jump = (i: number, b: number) => { let f = 1, v = 0; for (; i > 0; i = Math.floor(i / b)) { f /= b; v += f * (i % b); } return v - 0.5; }, k = (this.n++ % this.phases) + 1, jx = jump(k, 2), jy = jump(k, 3), P = c.projectionMatrix.elements;
    P[8] += (jx * 2) / this.size.x; P[9] += (jy * 2) / this.size.y; c.projectionMatrixInverse.copy(c.projectionMatrix).invert(); r.setRenderTarget(this.picture); r.autoClear = true; eye.layers = c.layers; r.render(this.scene, c); eye.layers = null; c.layers.disable(STANDINS); r.autoClear = false; this.flow.render(r, this.scene, c, this.now, this.before); P[8] -= (jx * 2) / this.size.x; P[9] -= (jy * 2) / this.size.y; c.projectionMatrixInverse.copy(c.projectionMatrix).invert();
    const e = c.projectionMatrix.elements; this.set(this.copyDepth, "uNear", c.near); this.set(this.copyDepth, "uFar", c.far); const far = this.fars[this.n & 1], farWas = this.fars[~this.n & 1]; this.set(this.ao, "uFar", far.texture); this.set(this.mask, "uFar", far.texture); this.set(this.gather, "uFarWas", farWas.texture); this.pass(this.copyDepth, far); (this.ao.uniforms.uSpread.value as Vector2).set(1 / e[0], 1 / e[5]); this.pass(this.ao, this.rough); this.pass(this.soften, this.open);
    shared.uPast.value = this.past.texture; shared.uPastDepth.value = far.texture; (shared.uPastCamera.value as Matrix4).copy(this.now); shared.uPastSteps.value = this.steps;
    let from = this.picture; this.glow.forEach((g, i) => { this.set(this.shrink, "uSource", from.texture); (this.shrink.uniforms.uTexel.value as Vector2).set(1 / from.width, 1 / from.height); this.set(this.shrink, "uFirst", i ? 0 : 1); this.pass(this.shrink, g); from = g; });
    for (let i = LEVELS - 1; i > 0; i--) { this.set(this.grow, "uSource", this.glow[i].texture); (this.grow.uniforms.uTexel.value as Vector2).set(1 / this.glow[i].width, 1 / this.glow[i].height); this.pass(this.grow, this.glow[i - 1]); }
    const s = this.sunAt.set(SUN.x, now.sky.high, SUN.z).normalize().multiplyScalar(3000).add(c.position).project(c), ahead = s.z < 1 && Math.abs(s.x) < 1.7 && Math.abs(s.y) < 1.7, on = ahead ? Math.min(1, (1.7 - Math.max(Math.abs(s.x), Math.abs(s.y))) * 1.6) : 0;
    if (on > 0 && now.grade.shafts > 0) { this.pass(this.mask, this.shaftA); this.set(this.shafts, "uSource", this.shaftA.texture); (this.shafts.uniforms.uSun.value as Vector2).set(s.x * 0.5 + 0.5, s.y * 0.5 + 0.5); this.set(this.shafts, "uReach", 0.8); this.pass(this.shafts, this.shaftB); this.set(this.shafts, "uSource", this.shaftB.texture); this.set(this.shafts, "uReach", 0.12); this.pass(this.shafts, this.shaftA); }
    const f = this.final; this.set(f, "uShaft", this.shaftA.texture); this.set(f, "uShaftOn", on); this.inv.copy(this.now).invert(); this.set(f, "uBlur", this.fresh ? 0 : this.blur); this.set(f, "uBoost", this.boost); this.set(f, "uFade", this.fade); this.set(f, "uExposure", this.exposure); (f.uniforms.uRush.value as Vector4).set(this.blur > 0.01 ? this.wind : 0, this.blur > 0.01 ? this.brush.x : 0, this.blur > 0.01 ? this.brush.y : 0, this.slow); this.set(f, "uTime", shared.uTime.value); (f.uniforms.uGrade.value as Vector4).x = now.grade.colour * this.tone * (1 - 0.22 * this.slow);
    const g = this.gather, into = this.sum[(this.turn ^= 1)]; this.set(g, "uLast", this.sum[this.turn ^ 1].textures[0]); this.set(g, "uWentWas", this.sum[this.turn ^ 1].textures[1]); (g.uniforms.uShift.value as Vector2).set(jx, jy); this.set(g, "uBack", this.inv); this.set(g, "uBefore", this.before); (g.uniforms.uEye.value as Vector3).copy(c.position); this.set(g, "uNear", c.near); this.set(g, "uFar", c.far); this.set(g, "uFresh", this.fresh ? 1 : 0); this.set(g, "uCount", this.nearest(c.position)); this.pass(g, into); this.set(this.copy, "uSource", into.textures[0]); this.pass(this.copy, this.past); // The settled picture, not the raw one: its edges don't crawl.
    this.set(f, "uPicture", into.textures[0]); this.set(f, "uMotion", into.textures[1]);
    this.pass(f, null); this.before.copy(this.now); this.fresh = false; r.autoClear = true;
  }
  /** A picture that is remembered, in another size. Starting over would show as a moment of rough edges and no reflections. */
  private resized(was: WebGLRenderTarget, w: number, h: number) { if (this.fresh || (was.width === w && was.height === h)) { was.setSize(w, h); return was; } const t = was.clone(); t.setSize(w, h); this.set(this.carry, "uOne", was.textures[0]); this.set(this.carry, "uTwo", was.textures[1] ?? was.textures[0]); this.pass(this.carry, t); was.dispose(); return t; }
  /** `ratio` is how many pixels are drawn per point of the window, `show` how many the finished picture has. */
  setSize(w: number, h: number, ratio: number, show = ratio) {
    show = Math.max(show, ratio); this.renderer.setPixelRatio(show); this.renderer.setSize(w, h, false); const W = Math.max(2, Math.floor(w * ratio)), H = Math.max(2, Math.floor(h * ratio)), hw = W >> 1, hh = H >> 1, OW = Math.max(2, Math.floor(w * show)), OH = Math.max(2, Math.floor(h * show));
    this.picture.setSize(W, H); this.flow.target.setSize(W, H); this.size.set(W, H); if (this.wide.x !== OW || this.wide.y !== OH) { this.wide.set(OW, OH); this.sum = this.sum.map((t) => this.resized(t, OW, OH)); } this.phases = Math.min(32, Math.max(8, Math.round(8 * (show / ratio) ** 2)));
    this.past = this.resized(this.past, hw, hh); this.fars = this.fars.map((t) => this.resized(t, hw, hh)); for (const t of [this.rough, this.open]) t.setSize(hw, hh); this.shaftA.setSize(W >> 2, H >> 2); this.shaftB.setSize(W >> 2, H >> 2); this.glow.forEach((g, i) => g.setSize(Math.max(1, W >> (i + 1)), Math.max(1, H >> (i + 1))));
    this.t.set(1 / hw, 1 / hh); (this.ao.uniforms.uTexel.value as Vector2).copy(this.t); (this.soften.uniforms.uTexel.value as Vector2).copy(this.t); (this.final.uniforms.uTexel.value as Vector2).set(1 / OW, 1 / OH); if (this.fresh) shared.uPastSteps.value = 0; else { shared.uPast.value = this.past.texture; shared.uPastDepth.value = this.fars[this.n & 1].texture; }
  }
}
