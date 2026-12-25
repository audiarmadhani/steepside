/** Snow and ice for any shader that has `h2`, `vn` and `fb` (see `surface.ts`). Used by the city's material and by a course's own mountains, so that both look the same where they meet. */
export const SNOW_GLSL = /* glsl */ `
  /** Set to "uSunDir" first, which isn't known up here yet. */
  vec3 gToSun;
  /** Where on a wall or a track beside a route a point lies, along it from 5000 m on and up or across it, for snow that somebody has worked on. Tracks count from 100 in the middle. */
  vec2 gCut = vec2(0.0);
/* Fallen or ploughed snow at a point, seen from dist metres. steep is 1 on a cut wall, trod 1 where many have walked. */
  void snowy(vec3 p, vec3 n, float dist, float steep, float trod, float dirt, vec3 tint, inout vec3 c, inout float rough, inout vec3 tilt) {
    vec2 side = abs(n.x) > abs(n.z) ? p.zy : p.xy, g = p.xz; float close = smoothstep(26.0, 5.0, dist), mid = smoothstep(150.0, 30.0, dist);
    float soft = fb(g * 0.31 + p.y * 0.2), broad = fb(g * 0.055 + 3.0);
    c = vec3(0.77, 0.8, 0.855) * (0.9 + 0.12 * soft + 0.08 * (broad - 0.5)); rough = 0.9; tilt = vec3(0.0);
    if (mid > 0.0) {
      // The wind has combed flat snow into low ridges, all lying the same way.
      vec2 w = mat2(0.86, 0.5, -0.5, 0.86) * g, e = vec2(0.16, 0.0); w += 0.9 * vec2(vn(g * 0.35), vn(g * 0.35 + 9.0)); vec2 k = vec2(1.15, 0.33); float a = fb(w * k), dx = a - fb((w + e.xy) * k), dy = a - fb((w + e.yx) * k); vec2 t = mat2(0.86, -0.5, 0.5, 0.86) * vec2(dx, dy);
      tilt += vec3(t.x, 0.0, t.y) * 1.5 * mid * (1.0 - steep) * (1.0 - 0.6 * trod) * smoothstep(0.35, 0.62, broad + 0.1); c *= 1.0 - 0.05 * (1.0 - a) * mid;
      if (gCut.x > 4000.0 && gCut.y > 50.0) {
        // Where boards have gone the same way all winter the snow is polished, scratched and a little blue.
        float s = gCut.x - 5000.0, l = gCut.y - 100.0, worn = 0.0, rim = 0.0; for (int i = 0; i < 3; i++) { float k = float(i), at = (k - 1.0) * 1.75 + 1.3 * (vn(vec2(s * 0.035, k * 9.0)) - 0.5) + 0.25 * vn(vec2(s * 0.3, k * 5.0)), d = l - at, there = smoothstep(0.24, 0.42, vn(vec2(s * 0.05 + 3.0, k * 7.0))); worn = max(worn, smoothstep(0.42, 0.24, abs(d)) * there); rim += (smoothstep(0.22, 0.36, abs(d)) - smoothstep(0.4, 0.62, abs(d))) * sign(d) * there; }
        float scratch = vn(vec2(l * 31.0, s * 0.8)), pack = smoothstep(0.5, 0.66, vn(vec2(s * 0.11, l * 0.5 + 4.0))); c = mix(c, vec3(0.42, 0.52, 0.64) * (0.8 + 0.4 * scratch), worn * 0.78 * mid); c *= 1.0 - 0.17 * pack * (1.0 - worn) * mid; rough = mix(rough, 0.42, worn * 0.8 * mid); tilt += vec3(rim * 0.22, 0.0, rim * 0.22) * mid; trod *= 1.0 - 0.8 * worn; }
      if (trod > 0.02) { vec2 q = g * 2.6, i = floor(q), f = fract(q) - 0.5 - 0.3 * (vec2(h2(i), h2(i + 7.0)) - 0.5); float r = length(f * vec2(1.0, 1.0 + h2(i + 3.0))), on = step(0.35, h2(i + 21.0)) * smoothstep(0.45, 0.7, vn(g * 0.45 + 31.0)), hole = smoothstep(0.42, 0.2, r) * on; tilt += vec3(f.x, 0.0, f.y) * smoothstep(0.46, 0.36, r) * smoothstep(0.12, 0.3, r) * 1.1 * trod * mid * on; c *= 1.0 - 0.13 * hole * trod; float lumps = vn(g * 9.0); tilt += vec3(lumps - vn(g * 9.0 + vec2(0.3, 0.0)), 0.0, lumps - vn(g * 9.0 + vec2(0.0, 0.3))) * 0.7 * trod * mid; }
    }
    if (steep > 0.01) {
      // A wall the plough has cut: one long level pass above the other, each a little further out than the last, scored by the blade. In places it has broken away in lumps.
      vec2 w = gCut.x > 4000.0 ? vec2(gCut.x - 5000.0, gCut.y) : side; float y = (w.y + 0.16 * vn(vec2(w.x * 0.13, 3.0)) + 0.03 * vn(vec2(w.x * 1.9, 8.0))) / 0.54, i = floor(y), f = fract(y), h = h2(vec2(i, 3.0)), hold = vn(vec2(w.x * 0.42 + i * 7.3, i)), broke = smoothstep(0.56, 0.74, vn(w * vec2(0.42, 0.8) + 21.0) + 0.3 * smoothstep(0.7, 0.0, w.y) * step(4000.0, gCut.x)), keen = smoothstep(60.0, 14.0, dist);
      float line = smoothstep(0.1, 0.02, f) * smoothstep(0.22, 0.4, hold) * (1.0 - broke), lit_ = smoothstep(0.84, 0.97, f) * (1.0 - broke);
      vec2 e = vec2(0.09, 0.0), q = w * vec2(1.9, 2.6); float a = vn(q), b = vn(q + e.xy * 1.9), d = vn(q + e.yx * 2.6), A = vn(w * vec2(0.5, 0.9) + 4.0), B = vn((w + e * 5.0) * vec2(0.5, 0.9) + 4.0);
      vec2 s = vec2(w.x * 0.5, w.y * 13.0); float score = vn(s) - vn(s + vec2(0.0, 0.5)), crumb = vn(w * vec2(17.0, 19.0));
      vec3 l = c * mix(vec3(0.95, 0.975, 1.0), vec3(1.0), h); l *= 1.0 - 0.07 * smoothstep(0.75, 0.1, f); l = mix(l, l * vec3(0.62, 0.72, 0.84), line * mix(0.5, 1.0, keen)); l *= 1.0 + 0.05 * lit_; l *= 1.0 - broke * (0.07 - 0.1 * a); l *= 0.94 + 0.12 * crumb; c = mix(c, l, steep); rough = mix(rough, 0.84 - 0.1 * lit_, steep);
      vec3 across = abs(n.x) > abs(n.z) ? vec3(0.0, 0.0, 1.0) : vec3(1.0, 0.0, 0.0);
      tilt += (across * ((a - b) * mix(0.3, 1.25, broke) + (A - B) * 1.1) + vec3(0.0, 1.0, 0.0) * ((a - d) * mix(0.3, 1.25, broke) + score * 0.75 * (1.0 - broke) * keen + lit_ * 0.55 - line * 0.7 - 0.06)) * steep * mid; }
    c = mix(c, tint * (0.55 + 0.3 * soft), clamp(dirt * (0.25 + 1.3 * smoothstep(0.35, 0.7, soft + 0.2 * (vn(g * 3.0 + p.y * 2.0) - 0.5))), 0.0, 0.92));
    if (close > 0.0) {
      vec2 f = steep > 0.5 ? side : g; float grit = vn(f * 38.0) * 0.6 + vn(f * 91.0) * 0.4; c *= 1.0 + (grit - 0.5) * 0.13 * close; tilt += vec3(vn(f * 47.0) - 0.5, 0.0, vn(f.yx * 47.0 + 5.0) - 0.5) * 0.2 * close;
      // Single crystals that happen to face the light.
      vec2 q = f * 95.0, i = floor(q); float r = h2(i), spark = step(0.988, r) * smoothstep(0.34, 0.1, length(fract(q) - 0.5)) * smoothstep(14.0, 3.0, dist); vec3 v = normalize(cameraPosition - p), m = normalize(v + gToSun), facet = normalize(n + 1.1 * (vec3(h2(i + 5.0), h2(i + 11.0), h2(i + 17.0)) - 0.5)); gGlow += vec3(1.0, 0.86, 0.66) * spark * pow(max(dot(facet, m), 0.0), 24.0) * 9.0 * stillSun(p, n); }
  }`;
export const ICE_GLSL = /* glsl */ `
  /** How far a point is from the nearest edge between cells, in cells: cracks that meet in corners like real ones. */
  float rifts(vec2 p) { vec2 i = floor(p), f = fract(p), near = vec2(0.0), at = vec2(0.0); float d = 9.0; for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) { vec2 g = vec2(x, y), r = g + vec2(h2(i + g), h2(i + g + 37.0)) - f; float k = dot(r, r); if (k < d) { d = k; near = r; at = g; } }
    d = 9.0; for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) { vec2 g = at + vec2(x, y), r = g + vec2(h2(i + g), h2(i + g + 37.0)) - f, q = r - near; if (dot(q, q) > 1e-4) d = min(d, dot(0.5 * (near + r), normalize(q))); } return d; }
  /** Ice: 0 is black and clear like a lake, 1 white and worn like a bob run. inner is light coming through it. */
  void icy(vec3 p, vec3 n, float dist, float pale, float inner, vec3 tint, vec2 foot, inout vec3 c, inout float rough, inout vec3 tilt, inout float mirror) {
    vec3 v = normalize(p - cameraPosition); bool flat_ = abs(n.y) > 0.55; vec2 g = flat_ ? p.xz : abs(n.x) > abs(n.z) ? p.zy : p.xy, down = flat_ ? v.xz / max(-v.y, 0.12) : vec2(0.0); float px = max(max(foot.x, foot.y), dist * 0.0012), near = smoothstep(90.0, 20.0, dist);
    vec2 bent = g + (vec2(fb(g * 0.35), fb(g * 0.35 + 17.0)) - 0.5) * 1.5 + (vec2(vn(g * 2.3), vn(g * 2.3 + 9.0)) - 0.5) * 0.22; float cloud = fb(g * vec2(0.16, 0.11) + 3.0), deep = fb(g * 0.05 + 11.0);
    vec3 body = mix(mix(vec3(0.012, 0.025, 0.032), vec3(0.035, 0.066, 0.078), deep), mix(vec3(0.25, 0.34, 0.4), vec3(0.46, 0.54, 0.6), cloud), pale);
    if (!flat_ && pale > 0.35 && inner > 0.1 && inner < 0.35) {
      // Water that froze as it fell: pillars and curtains side by side, white where they stand out, green and blue in the folds.
      float sway = 0.5 * vn(vec2(g.y * 0.45, 3.0)) + 0.16 * vn(g * vec2(0.9, 1.7)), x = g.x + sway, near2 = smoothstep(26.0, 6.0, dist); vec2 q = vec2(x * 1.7, g.y * 0.11), r = vec2(x * 5.3, g.y * 0.34 + 4.0), e = vec2(0.25, 0.0); float a = vn(q), b = vn(r), da = a - vn(q + e), db = b - vn(r + e), rib = clamp(a * 0.65 + b * 0.5, 0.0, 1.0), lip = smoothstep(0.62, 0.8, vn(g * vec2(1.3, 0.55) + 17.0)), fine = vn(vec2(x * 23.0, g.y * 1.4));
      c = mix(vec3(0.1, 0.2, 0.25), vec3(0.62, 0.71, 0.77), smoothstep(0.28, 0.78, rib)); c = mix(c, vec3(0.76, 0.8, 0.85), lip * 0.7); c *= mix(1.0, 0.86 + 0.28 * fine, near2); c *= tint; float t = da * 1.9 + db * 1.2; tilt = (abs(n.x) > abs(n.z) ? vec3(0.0, 0.0, t) : vec3(t, 0.0, 0.0)) * smoothstep(120.0, 30.0, dist) + vec3(0.0, 0.25 * (vn(g * vec2(1.5, 2.6)) - 0.5), 0.0); rough = mix(0.16, 0.6, lip); mirror = 0.55 * (1.0 - lip); gGlow += vec3(0.05, 0.22, 0.3) * tint * inner * (1.0 - rib) * (1.0 - lip); return; }
    if ((!flat_ || n.y < 0.0) && pale < 0.35) {
      // Walls and roofs of old ice: the wind has hollowed them into scallops with sharp ridges between, dark and blue where they are deep, white where they are thin.
      vec2 q = g * 1.25 + 0.5 * vec2(vn(g * 0.7), vn(g * 0.7 + 9.0)), i = floor(q), f = fract(q), to = vec2(0.0), at = vec2(0.0); float d = 9.0, edge = 9.0; for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) { vec2 o = vec2(x, y), r = o + 0.15 + 0.7 * vec2(h2(i + o), h2(i + o + 37.0)) - f; float k = dot(r, r); if (k < d) { edge = d; d = k; to = r; at = o; } else edge = min(edge, k); }
      edge = sqrt(edge) - sqrt(d); float id = h2(i + at + 5.0), fade = smoothstep(70.0, 18.0, dist), calm_ = smoothstep(0.34, 0.6, vn(g * vec2(0.19, 0.31) + 41.0)), ridge = smoothstep(max(0.085, px * 1.4), 0.0, edge) * mix(1.0, 0.25, calm_) * mix(1.0, 0.6, pale), pit = smoothstep(0.05, 0.75, edge), big = vn(g * 0.33 + 5.0), w = max(0.012, px * 0.9);
      float crack = smoothstep(w, w * 0.3, abs(vn(g * vec2(0.55, 0.8) + 0.35 * vn(g * 2.7) + 13.0) - 0.5) * 1.5) * smoothstep(0.45, 0.6, vn(g * 0.4 + 31.0)) * fade, dots = smoothstep(0.2, 0.08, length(fract(g * vec2(5.0, 3.1)) - 0.5)) * step(0.72, h2(floor(g * vec2(5.0, 3.1)))) * smoothstep(16.0, 5.0, dist);
      c = mix(vec3(0.33, 0.47, 0.56), vec3(0.055, 0.17, 0.26), pit * (0.55 + 0.45 * id)) * (0.75 + 0.5 * big); c = mix(c, vec3(0.5, 0.62, 0.7), ridge * 0.5 * fade); c = mix(c, vec3(0.8, 0.87, 0.92), crack * 0.8); c += vec3(0.1, 0.15, 0.17) * dots; c *= tint * 0.62;
      vec2 lean = to * (1.0 - 0.4 * id) * fade + (vec2(id, h2(i + at + 11.0)) - 0.5) * 0.5 * fade; lean *= mix(1.0, 0.55, calm_); tilt = flat_ ? vec3(lean.x, 0.0, lean.y) : abs(n.x) > abs(n.z) ? vec3(0.0, lean.y, lean.x) : vec3(lean.x, lean.y, 0.0); tilt *= 0.85; rough = mix(0.1, 0.45, max(ridge * 0.6, crack)); mirror = 0.8 * (1.0 - 0.5 * ridge);
      gGlow += vec3(0.045, 0.165, 0.25) * tint * inner * (0.08 + 1.0 * big * big * (1.0 - 0.6 * pit) + 0.13 * ridge * fade + 0.25 * crack); return; }
    // Cracks go down like curtains. Each is looked for a few times on the way in, paler and wider the deeper it is.
    float seam = 0.0, veil = 0.0; if (near > 0.0) { float jig = h2(gl_FragCoord.xy); for (int i = 0; i < 4; i++) { float z = i == 0 ? 0.0 : (float(i) - jig) * 0.075, w = max(0.006 + z * 0.3, px * 0.7); vec2 q = bent + down * z * 0.75; float a = rifts(q * 0.115) / 0.115, k = smoothstep(w, w * 0.25, a) * min(1.0, (0.006 + z * 0.16) / w * 1.6); if (i == 0) { seam = k; } else veil = max(veil, k * (1.0 - z * 2.6)); if (i < 2) { float b = rifts(q * 0.43 + 5.0) / 0.43, m = smoothstep(w * 0.7, w * 0.15, b) * step(0.46, vn(q * 0.21 + 3.0)); if (i == 0) seam = max(seam, m * 0.55); else veil = max(veil, m * 0.35); } }
      // Air that froze on its way up.
      for (int i = 1; i < 4; i++) { vec2 q = (g + down * float(i) * 0.06) * 7.0, k = floor(q), f = fract(q) - 0.5 - 0.5 * (vec2(h2(k + float(i)), h2(k + 13.0)) - 0.5); float r = 0.05 + 0.16 * h2(k + 29.0), on = step(0.8, h2(k + 41.0)) * smoothstep(0.52, 0.66, vn(g * 0.4 + float(i) * 3.0)); veil = max(veil, on * smoothstep(r, r * 0.6, length(f)) * 0.5 * smoothstep(24.0, 7.0, dist)); } }
    c = body + vec3(0.24, 0.33, 0.37) * veil * near * (1.0 - 0.5 * pale); c = mix(c, vec3(0.62, 0.7, 0.76), seam * 0.6 * near);
    // Snow dust that the wind has drawn out into long tongues, and a bloom of frost at their edges.
    vec2 w = mat2(0.9, 0.436, -0.436, 0.9) * g; float drift = fb(vec2(w.x * 0.5, w.y * 0.09) + 0.5 * fb(w * 0.4)) + 0.13 * (vn(w * vec2(6.0, 1.3)) - 0.5), dust = smoothstep(0.58, 0.7, drift), bloom = smoothstep(0.42, 0.62, drift);
    float scratch = 0.0; { vec2 s = mat2(0.97, 0.24, -0.24, 0.97) * g; float a = vn(vec2(s.x * 34.0, s.y * 0.7)), b = vn(vec2(s.x * 21.0 + s.y * 4.0, s.y * 0.9 + 4.0)); scratch = (smoothstep(0.86, 0.97, a) + smoothstep(0.88, 0.97, b)) * smoothstep(30.0, 6.0, dist) * mix(0.25, 0.8, pale); }
    c = mix(c, c * 1.3 + 0.03, bloom * 0.5); c = mix(c, vec3(0.6, 0.66, 0.72), scratch * 0.35); c = mix(c, vec3(0.74, 0.78, 0.84), dust * mix(0.75, 0.55, pale)); c *= tint;
    rough = mix(mix(0.035, 0.12, bloom), 0.75, dust) + 0.1 * scratch + 0.12 * pale; vec2 e = vec2(0.3, 0.0); float a = fb(g * 0.6); tilt = (flat_ ? vec3(a - fb((g + e) * 0.6), 0.0, a - fb((g + e.yx) * 0.6)) : vec3(a - fb((g + e) * 0.6), a - fb((g + e.yx) * 0.6), a - fb((g - e) * 0.6))) * mix(0.05, 0.5, max(pale * 0.35, flat_ ? 0.0 : 1.0)); tilt += vec3(vn(g * 31.0) - 0.5, 0.0, vn(g.yx * 31.0) - 0.5) * 0.05 * (dust + scratch) * near;
    mirror = (1.0 - 0.9 * dust) * mix(1.0, 0.7, pale); gGlow += vec3(0.05, 0.27, 0.42) * tint * inner * (0.35 + 0.9 * cloud + 0.5 * veil) * (1.0 - 0.5 * dust);
  }`;
