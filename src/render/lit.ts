import type { MeshStandardMaterial } from "three";
import { shared, SUN_GLSL } from "./light";

export const MIRROR_GLSL = /* glsl */ `
  uniform sampler2D uPast; uniform highp sampler2D uPastDepth; uniform mat4 uPastCamera; uniform int uPastSteps; uniform float uTwist;
  /** Open sky in the last picture, for rays that meet nothing. */
  vec4 skyward(vec3 dir, float blur) {
    vec4 c = uPastCamera * vec4(dir * 3000.0 + cameraPosition, 1.0); vec2 uv = c.xy / max(c.w, 0.01) * 0.5 + 0.5; if (c.w < 1.0) return vec4(0.0); vec2 rim = min(uv, 1.0 - uv); float e = min(rim.x, rim.y); if (e <= 0.0) return vec4(0.0);
    float open = 0.0; for (int i = 0; i < 4; i++) { vec2 o = vec2(i < 2 ? -1.0 : 1.0, i % 2 == 0 ? -1.0 : 1.0) * 0.012; open += step(900.0, textureLod(uPastDepth, uv + o, 0.0).r) * 0.25; }
    return vec4(textureLod(uPast, uv, blur + 1.0).rgb, smoothstep(0.0, 0.1, e) * open);
  }
  /** Follows a reflected ray through the last picture. Colour, and in alpha how sure that is. */
  vec4 mirrored(vec3 from, vec3 dir, float blur, float shake) {
    float start = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715))) + uTwist), stride = pow(240.0, 1.0 / float(max(uPastSteps - 1, 1))), before = 0.0, front = 1.0, at = 0.22 + shake * start;
    for (int i = 0; i < 28; i++) {
      if (i >= uPastSteps) break;
      vec4 c = uPastCamera * vec4(from + dir * at, 1.0); vec2 uv = c.xy / max(c.w, 0.01) * 0.5 + 0.5;
      if (c.w < 0.3 || uv.x < 0.0 || uv.x > 1.0 || uv.y < 0.0 || uv.y > 1.0) break;
      float gap = c.w - textureLod(uPastDepth, uv, 0.0).r;
      bool close = gap < 0.22 + at * 0.4, under = gap > 0.03 + c.w * 0.004;
      // Long steps can land deep behind a wall the ray did meet, so a fresh crossing is always looked into.
      if (under && (close || front > 0.5)) {
        float a = before, b = at; vec2 hit = uv;
        for (int k = 0; k < 5; k++) { float m = (a + b) * 0.5; vec4 e = uPastCamera * vec4(from + dir * m, 1.0); vec2 u = e.xy / max(e.w, 0.01) * 0.5 + 0.5; if (e.w - textureLod(uPastDepth, u, 0.0).r > 0.02 + e.w * 0.002) { b = m; hit = u; } else a = m; }
        // A ray that only slipped behind something hasn't really met it, so it counts for less the further behind it went.
        vec4 f = uPastCamera * vec4(from + dir * b, 1.0); float past = f.w - textureLod(uPastDepth, hit, 0.0).r, sure = 1.0 - smoothstep(0.12 + b * 0.05, 0.3 + b * 0.22, past);
        if (!close && sure < 0.3) { front = 0.0; before = at; at *= stride; continue; }
        vec2 rim = min(hit, 1.0 - hit); vec4 sky = skyward(dir, blur), met = vec4(textureLod(uPast, hit, blur + min(b * 0.04, 1.5)).rgb, smoothstep(0.0, 0.08, min(rim.x, rim.y)) * smoothstep(260.0, 120.0, b)); float a2 = mix(sky.a, met.a, sure); return vec4(mix(sky.rgb * sky.a, met.rgb * met.a, sure) / max(a2, 1e-3), a2);
      }
      front = under ? 0.0 : 1.0; before = at; at *= stride;
    }
    return skyward(dir, blur);
  }`;

interface Extra {
  key: string;
  vertexHead?: string; vertexNormal?: string; vertexBody?: string;
  /** Declarations, then code run where the base colour is set. May change `diffuseColor`, `gRough`, `gMetal`, `gGlow` and `gTilt`. */
  head?: string; surface?: string;
  /** Reflect what is on screen. */
  mirror?: boolean;
  /** Shade both sides of a card alike, by the normals it was given. */
  oneSided?: boolean;
  uniforms?: Record<string, { value: unknown }>;
}
/** Things that may come right up to the lens. They dissolve there, so they never hide the rider. */
const CLOSE = new Set(["skin", "cloth", "shoe", "hair", "eye", "helmet", "grip", "under", "ply", "metal", "wheel", "pine", "broad", "tuft"]);
/** Adds the city's shadows, haze-aware lighting and, where asked, reflections to a standard material. */
export function lit<T extends MeshStandardMaterial>(m: T, x: Extra): T {
  m.customProgramCacheKey = () => x.key + (x.mirror ? "+m" : "") + (x.oneSided ? "+o" : "");
  m.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, shared, x.uniforms);
    s.vertexShader = s.vertexShader.replace("#include <common>", `#include <common>\nuniform float uTime;\n${x.vertexHead ?? ""}`).replace("#include <beginnormal_vertex>", `#include <beginnormal_vertex>\n${x.vertexNormal ?? ""}`).replace("#include <begin_vertex>", `#include <begin_vertex>\n${x.vertexBody ?? ""}`);
    s.fragmentShader = s.fragmentShader
      .replace("#include <common>", `#include <common>\nuniform float uTime;\n${x.mirror ? "" : "uniform float uTwist; uniform vec3 uOwn;"}\n${SUN_GLSL}\n${x.mirror ? MIRROR_GLSL : ""}\nvec3 gWorld; float gRough; float gMetal; float gMirror = 0.0; float gCalm = 0.0; vec3 gGlow = vec3(0.0); vec3 gTilt = vec3(0.0);\n${x.head ?? ""}`)
      .replace("#include <map_fragment>", `#include <map_fragment>\n gWorld = transpose(mat3(viewMatrix)) * (-vViewPosition) + cameraPosition;\n gRough = roughness; gMetal = metalness; ${CLOSE.has(x.key) && !x.mirror ? "{ vec2 o = gWorld.xz - uOwn.xz; float k = step(1.0, dot(o, o)); if (length(vViewPosition) < mix(0.9, 1.7, k) + mix(0.7, 1.2, k) * fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715))) + uTwist)) discard; }" : ""}`)
      .replace("#include <roughnessmap_fragment>", `#include <roughnessmap_fragment>\n { gRough = roughnessFactor; ${x.surface ?? ""} roughnessFactor = gRough; }`)
      .replace("#include <metalnessmap_fragment>", `#include <metalnessmap_fragment>\n metalnessFactor = mix(metalnessFactor, gMetal, step(0.0, gMetal - metalness - 1e-4) + step(1e-4, metalness - gMetal));`)
      .replace("#include <normal_fragment_maps>", `#include <normal_fragment_maps>\n ${x.oneSided ? "normal *= faceDirection;" : ""} normal = normalize(normal + mat3(viewMatrix) * gTilt);`)
      .replace("#include <emissivemap_fragment>", `#include <emissivemap_fragment>\n totalEmissiveRadiance += gGlow;`)
      .replace("#include <lights_fragment_begin>", (/* the still shadows go on every sunbeam */ `#define getDirectionalLightInfo(a, b) getStillSun(a, b, gStill)\n float gStill = stillSun(gWorld, transpose(mat3(viewMatrix)) * nonPerturbedNormal);\n #include <lights_fragment_begin>\n #undef getDirectionalLightInfo`))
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
