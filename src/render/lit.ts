import type { MeshStandardMaterial, Vector3 } from "three";
import { shared, SUN_GLSL } from "./light";

/** Coloured light from signs and screens, which `World` has drawn into a picture of the ground. */
const POOLS_GLSL = /* glsl */ `
  uniform sampler2D uPools; uniform vec4 uPoolsAt; uniform float uPoolsOn;
  vec3 pools(vec3 p, vec3 n) { vec2 uv = (p.xz - uPoolsAt.xy) * uPoolsAt.zw; if (uv.x < 0.0 || uv.y < 0.0 || uv.x > 1.0 || uv.y > 1.0) return vec3(0.0); vec4 c = textureLod(uPools, uv, 0.0); float k = c.r + c.g + c.b; if (k < 1e-4) return vec3(0.0);
    float off = p.y - c.a / k; return c.rgb * smoothstep(-9.0, -5.0, off) * smoothstep(16.0, 2.0, off) * (0.45 + 0.55 * clamp(n.y, 0.0, 1.0)); }`;

export const MIRROR_GLSL = /* glsl */ `
  uniform sampler2D uPast; uniform highp sampler2D uPastDepth; uniform mat4 uPastCamera; uniform int uPastSteps; uniform float uTwist; uniform vec3 uOwn;
  /** What lies far off in the last picture, sky or a skyline, for rays that meet nothing near. */
  vec4 skyward(vec3 dir, float blur) {
    vec4 c = uPastCamera * vec4(dir * 3000.0 + cameraPosition, 1.0); vec2 uv = c.xy / max(c.w, 0.01) * 0.5 + 0.5; if (c.w < 1.0) return vec4(0.0); vec2 rim = min(uv, 1.0 - uv); float e = min(rim.x, rim.y); if (e <= 0.0) return vec4(0.0);
    float open = 0.0; for (int i = 0; i < 4; i++) { vec2 o = vec2(i < 2 ? -1.0 : 1.0, i % 2 == 0 ? -1.0 : 1.0) * 0.012; open += smoothstep(38.0, 52.0, textureLod(uPastDepth, uv + o, 0.0).r) * 0.25; }
    return vec4(textureLod(uPast, uv, blur + 1.0).rgb, smoothstep(0.0, 0.1, e) * open);
  }
  bool outside(vec4 c, vec2 uv) { return c.w < 0.3 || uv.x < 0.0 || uv.x > 1.0 || uv.y < 0.0 || uv.y > 1.0; }
  /** Follows a reflected ray through the last picture. Colour, and in alpha how sure that is. */
  vec4 mirrored(vec3 from, vec3 dir, float blur, float shake) {
    float start = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715))) + uTwist), stride = pow(240.0, 1.0 / float(max(uPastSteps - 1, 1))), before = 0.0, front = 1.0, at = 0.22 + shake * start; vec4 slip = vec4(0.0);
    for (int i = 0; i < 28; i++) {
      if (i >= uPastSteps) break;
      vec4 c = uPastCamera * vec4(from + dir * at, 1.0); vec2 uv = c.xy / max(c.w, 0.01) * 0.5 + 0.5;
      // The step that leaves the picture is cut short at its edge, or whatever it meets on the way out would come and go from pixel to pixel.
      bool out_ = outside(c, uv); if (out_) { if (i == 0) break; float a = before, b = at; for (int k = 0; k < 5; k++) { float m = (a + b) * 0.5; vec4 e = uPastCamera * vec4(from + dir * m, 1.0); if (outside(e, e.xy / max(e.w, 0.01) * 0.5 + 0.5)) b = m; else a = m; } at = a; c = uPastCamera * vec4(from + dir * at, 1.0); uv = c.xy / max(c.w, 0.01) * 0.5 + 0.5; }
      float gap = c.w - textureLod(uPastDepth, uv, 0.0).r;
      bool close = gap < 0.22 + at * 0.4, under = gap > 0.03 + c.w * 0.004;
      // Long steps can land deep behind a wall the ray did meet, so a fresh crossing is always looked into.
      if (under && (close || front > 0.5)) {
        float a = before, b = at; vec2 hit = uv;
        for (int k = 0; k < 5; k++) { float m = (a + b) * 0.5; vec4 e = uPastCamera * vec4(from + dir * m, 1.0); vec2 u = e.xy / max(e.w, 0.01) * 0.5 + 0.5; if (e.w - textureLod(uPastDepth, u, 0.0).r > 0.02 + e.w * 0.002) { b = m; hit = u; } else a = m; }
        // A ray that only slipped behind something hasn't really met it, so it counts for less the further behind it went.
        vec4 f = uPastCamera * vec4(from + dir * b, 1.0); float there = textureLod(uPastDepth, hit, 0.0).r, past = f.w - there; vec2 o = (cameraPosition + (from + dir * b - cameraPosition) * there / f.w - uOwn).xz; bool rider = dot(o, o) < 1.6; float sure = 1.0 - smoothstep(0.12 + b * 0.05, 0.3 + b * 0.22, past);
        if (!close && sure < 0.3) { if (slip.a == 0.0 && !rider) { vec2 rim = min(hit, 1.0 - hit); slip = vec4(textureLod(uPast, hit, blur + 2.0).rgb, 0.85 * smoothstep(0.0, 0.08, min(rim.x, rim.y))); } if (out_) break; front = 0.0; before = at; at *= stride; continue; }
        vec2 rim = min(hit, 1.0 - hit); vec4 sky = skyward(dir, blur), met = vec4(textureLod(uPast, hit, blur + min(b * 0.09, 2.2)).rgb, smoothstep(0.0, 0.08, min(rim.x, rim.y)) * smoothstep(260.0, 120.0, b)); if (!rider) sure = max(sure, 0.9 * (1.0 - sky.a)); // The rider stands before the road, not in what it shows.
        float a2 = mix(sky.a, met.a, sure); return vec4(mix(sky.rgb * sky.a, met.rgb * met.a, sure) / max(a2, 1e-3), a2);
      }
      if (out_) break; front = under ? 0.0 : 1.0; before = at; at *= stride;
    }
    // Behind something, and never seen to come out again: the edge it went behind is a better guess than none.
    vec4 sky = skyward(dir, blur); if (slip.a == 0.0 && sky.a < 1.0) { vec4 c = uPastCamera * vec4(dir * 3000.0 + cameraPosition, 1.0); if (c.w > 1.0) { vec2 uv = c.xy / c.w * 0.5 + 0.5, rim = min(uv, 1.0 - uv), o = (cameraPosition + dir * 3000.0 * textureLod(uPastDepth, uv, 0.0).r / c.w - uOwn).xz; slip = vec4(textureLod(uPast, uv, blur + 2.0).rgb, 0.85 * smoothstep(0.0, 0.08, min(rim.x, rim.y)) * step(1.6, dot(o, o))); } }
    float a = mix(slip.a, 1.0, sky.a); return vec4(mix(slip.rgb * slip.a, sky.rgb, sky.a) / max(a, 1e-3), a);
  }`;

interface Extra {
  key: string;
  vertexHead?: string; vertexNormal?: string; vertexBody?: string;
  /** Declarations, then code run where the base colour is set. May change `diffuseColor`, `gRough`, `gMetal`, `gGlow`, `gTilt` and `gSun`, a shadow of its own from 0 to 1. */
  head?: string; surface?: string;
  /** Reflect what is on screen. */
  mirror?: boolean;
  /** Shade both sides of a card alike, by the normals it was given. */
  oneSided?: boolean;
  uniforms?: Record<string, { value: unknown }>;
  /** Snow settles on it where the course has snow. */
  snow?: boolean;
  /** Where this is true the scan `uBark` is shown as it is, instead of the cut-out one with its tint: trunks. */
  bark?: string;
  /** Part of a rider: where the hips are. */
  mid?: { value: Vector3 };
}
/** White on whatever faces up, more in the lee of things, thin enough here and there to show what is under it. */
const SNOW = `if (uSnow.x > 0.0) { vec3 q = transpose(mat3(viewMatrix)) * normalize(vNormal); float k = sin(gWorld.x * 7.1 + sin(gWorld.z * 5.3)) * sin(gWorld.z * 6.7 + sin(gWorld.y * 9.1)) * 0.12, on = smoothstep(0.38, 0.62, q.y + k + (uSnow.x - 1.0) * 0.6); diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.78, 0.81, 0.87), on); gRough = mix(gRough, 0.85, on); gMetal *= 1.0 - on; }`;
/** Plants that may come right up to the lens. They dissolve there, so they never hide the rider. */
const CLOSE = new Set(["pine", "broad", "tuft"]);
/** Riders fade as a whole, by where their hips (`uMid`) are: near the lens, and half when they stand between it and the player. The player stays until the lens all but touches them. */
export const VEIL_GLSL = /* glsl */ `
  uniform vec3 uMid;
  bool veiled(vec3 eye) {
    vec3 to = uMid - eye; vec2 o = uMid.xz - uOwn.xz; float d = length(to), seen;
    if (dot(o, o) < 0.6) seen = smoothstep(0.75, 1.3, d);
    else { vec3 v = uOwn + vec3(0.0, 0.8, 0.0) - eye; float l = length(v), t = dot(to, v) / l, off = sqrt(max(d * d - t * t, 0.0)); seen = smoothstep(1.35, 2.5, d) * (1.0 - 0.65 * smoothstep(0.7, 0.3, off) * step(0.0, t) * smoothstep(0.4, 1.0, l - t) * smoothstep(5.0, 4.0, d)); }
    return seen <= fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715))) + uTwist);
  }`;
/** Adds the city's shadows, haze-aware lighting and, where asked, reflections to a standard material. */
/** What each material was given of its own, so that its textures can go when it does. */
export const given = new WeakMap<object, Record<string, { value: unknown }>>();
export function lit<T extends MeshStandardMaterial>(m: T, x: Extra): T {
  m.customProgramCacheKey = () => x.key + (x.mirror ? "+m" : "") + (x.oneSided ? "+o" : "") + (x.snow ? "+s" : "") + (x.mid ? "+v" : "");
  if (x.uniforms) given.set(m, x.uniforms);
  m.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, shared, x.uniforms, x.mid && { uMid: x.mid });
    s.vertexShader = s.vertexShader.replace("#include <common>", `#include <common>\nuniform float uTime;\n${x.vertexHead ?? ""}`).replace("#include <beginnormal_vertex>", `#include <beginnormal_vertex>\n${x.vertexNormal ?? ""}`).replace("#include <begin_vertex>", `#include <begin_vertex>\n${x.vertexBody ?? ""}`);
    s.fragmentShader = s.fragmentShader
      .replace("#include <common>", `#include <common>\nuniform float uTime;\n${x.mirror ? "" : "uniform float uTwist; uniform vec3 uOwn;"}\n#ifndef USE_FOG\n uniform vec3 uSunDir;\n#endif\nuniform vec2 uSnow; uniform float uWet; uniform vec4 uNight;\n${SUN_GLSL}${POOLS_GLSL}\n${x.mirror ? MIRROR_GLSL : ""}\nvec3 gWorld; float gRough; float gMetal; float gMirror = 0.0; float gCalm = 0.0; vec3 gGlow = vec3(0.0); vec3 gTilt = vec3(0.0); float gSun = 1.0;\n${x.mid ? VEIL_GLSL : ""}\n${x.bark ? "uniform sampler2D uBark;" : ""}${x.head ?? ""}`)
      .replace("#include <map_fragment>", `#include <map_fragment>\n ${x.bark ? `if (${x.bark}) diffuseColor = vec4(texture2D(uBark, vMapUv).rgb, 1.0);` : ""} gWorld = transpose(mat3(viewMatrix)) * (-vViewPosition) + cameraPosition;\n gRough = roughness; gMetal = metalness; ${x.mid ? "if (veiled(cameraPosition)) discard;" : ""} ${CLOSE.has(x.key) && !x.mirror ? "{ if (length(vViewPosition) < 1.7 + 1.2 * fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715))) + uTwist)) discard; }" : ""}`)
      .replace("#include <roughnessmap_fragment>", `#include <roughnessmap_fragment>\n { gRough = roughnessFactor; ${x.surface ?? ""} ${x.snow ? SNOW : ""} roughnessFactor = gRough; }`)
      .replace("#include <metalnessmap_fragment>", `#include <metalnessmap_fragment>\n metalnessFactor = mix(metalnessFactor, gMetal, step(0.0, gMetal - metalness - 1e-4) + step(1e-4, metalness - gMetal));`)
      .replace("#include <normal_fragment_maps>", `#include <normal_fragment_maps>\n ${x.oneSided ? "normal *= faceDirection;" : ""} normal = normalize(normal + mat3(viewMatrix) * gTilt);`)
      .replace("#include <emissivemap_fragment>", `#include <emissivemap_fragment>\n totalEmissiveRadiance += gGlow; if (uPoolsOn > 0.5) totalEmissiveRadiance += diffuseColor.rgb * (1.0 - metalnessFactor * 0.6) * pools(gWorld, transpose(mat3(viewMatrix)) * normal);`)
      .replace("#include <lights_fragment_begin>", (/* the still shadows go on every sunbeam */ `#define getDirectionalLightInfo(a, b) getStillSun(a, b, gStill)\n float gStill = stillSun(gWorld, transpose(mat3(viewMatrix)) * nonPerturbedNormal) * gSun;\n #include <lights_fragment_begin>\n #undef getDirectionalLightInfo`))
      .replace("#include <opaque_fragment>", `outgoingLight = clamp(outgoingLight, vec3(0.0), vec3(48.0)); if (outgoingLight.r != outgoingLight.r || outgoingLight.g != outgoingLight.g || outgoingLight.b != outgoingLight.b) outgoingLight = vec3(0.0);\n#include <opaque_fragment>`)
      .replace("#include <lights_fragment_end>", `#include <lights_fragment_end>\n { float glare = max(reflectedLight.directSpecular.r, 0.0); reflectedLight.directSpecular *= 1.0 / (1.0 + glare * 0.75); }`)
      .replace("#include <lights_pars_begin>", `#include <lights_pars_begin>\n#if NUM_DIR_LIGHTS > 0\n void getStillSun(const in DirectionalLight l, out IncidentLight i, float k) { getDirectionalLightInfo(l, i); i.color *= k; }\n#endif`)
      .replace("#include <lights_fragment_maps>", `#include <lights_fragment_maps>\n ${x.mirror ? `#if defined(USE_ENVMAP) && defined(RE_IndirectSpecular)
        if (gMirror > 0.01 && uPastSteps > 0) {
          // Grit is left to the blur: followed pixel by pixel it breaks edges in the reflection into dots.
          vec3 n = transpose(mat3(viewMatrix)) * normalize(mix(normal, nonPerturbedNormal, gCalm)), look = normalize(gWorld - cameraPosition), way = reflect(look, n); way.y = max(way.y, 0.012); way = normalize(way);
          vec4 seen = mirrored(gWorld + n * 0.03, way, gRough * 7.0, 0.3); radiance = mix(radiance, min(seen.rgb, vec3(9.0)), seen.a * gMirror);
        }
      #endif` : ""}`);
  };
  return m;
}
