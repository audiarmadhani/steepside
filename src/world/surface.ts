import { CanvasTexture, DataArrayTexture, LinearFilter, LinearMipmapLinearFilter, MeshStandardMaterial, NoColorSpace, RepeatWrapping, RGBAFormat, SRGBColorSpace, type Texture, UnsignedByteType, Vector4 } from "three";
import { lit } from "../render/lit";
import { LAYERS } from "./mesher";

/** Metres one scan covers. */
const SIZE = [3.2, 3, 2.6, 2.4, 2.6, 3.2, 4, 2.1, 2.2, 2.4, 2.2, 2.6, 3.4, 9, 3.2, 9];
/** How far a scan gives up its own colour for the tint: painted walls fully, stone and brick partly. */
const DYE = [0, 0, 0.3, 0.2, 1, 1, 1, 0.25, 0.25, 0.75, 0.15, 0.2, 0.6, 0, 0, 0];

export const SIGNS = ["Morrow Bakery", "Tidewater Books", "Salt & Ember", "Nine Lanterns", "Copperline Records", "Juniper Tailors", "Low Tide Bar", "Fern & Vine", "Lantern Hotel", "Ferro Hardware", "Bluebell Laundry", "Quay St Pharmacy", "Pellucid Optics", "Kestrel Coffee", "The Long Step", "Old Hill Noodles", "Anchor & Twine", "Moth Cinema", "Seven Stairs", "Dry Dock Gym", "Paper Heron", "Gull & Sons", "Rainmaker", "Upstairs Dance", "STEEPSIDE", "HARBOUR", "FINISH", "START", "SLOW", "Stairs", "Rooftops", "Canal"];
/** Column, row and whether it's lit, for a sign's place on the sheet. */
export const signAt = (i: number): [number, number, number, number] => { const c = i % 4, r = Math.floor(i / 4); return [c / 4 + 0.002, 1 - (r + 1) / 8 + 0.004, (c + 1) / 4 - 0.002, 1 - r / 8 - 0.004]; };

async function sheet(suffix: string): Promise<{ data: Uint8Array; mean: number[][] }> {
  const S = 1024, data = new Uint8Array(S * S * 4 * LAYERS.length), mean: number[][] = [];
  await Promise.all(LAYERS.map(async (name, i) => {
    const bmp = await createImageBitmap(await (await fetch(`${import.meta.env.BASE_URL}tex/${name}${suffix}.webp`)).blob(), { colorSpaceConversion: "none", imageOrientation: "flipY" });
    const c = new OffscreenCanvas(S, S), x = c.getContext("2d", { willReadFrequently: true })!; x.drawImage(bmp, 0, 0, S, S); const px = x.getImageData(0, 0, S, S).data; data.set(px, i * S * S * 4);
    const m = [0, 0, 0]; let n = 0; for (let k = 0; k < px.length; k += 4 * 97) { for (let j = 0; j < 3; j++) m[j] += (px[k + j] / 255) ** 2.2; n++; } mean[i] = m.map((v) => v / n); bmp.close();
  }));
  return { data, mean };
}
function array(data: Uint8Array, colour: boolean): DataArrayTexture {
  const t = new DataArrayTexture(data as Uint8Array<ArrayBuffer>, 1024, 1024, LAYERS.length); t.format = RGBAFormat; t.type = UnsignedByteType; t.colorSpace = colour ? SRGBColorSpace : NoColorSpace; t.wrapS = t.wrapT = RepeatWrapping; t.minFilter = LinearMipmapLinearFilter; t.magFilter = LinearFilter; t.generateMipmaps = true; t.anisotropy = 8; t.needsUpdate = true;
  t.onUpdate = () => { (t.image as { data: unknown }).data = null; t.onUpdate = null; }; return t;
}
function signs(): Texture {
  const c = document.createElement("canvas"); c.width = 2048; c.height = 1024; const x = c.getContext("2d")!;
  const looks: [string, string, string][] = [["#1f2a2e", "#f0dfb8", "600 52px Georgia"], ["#7c2f25", "#f7e9cf", "700 50px 'Gill Sans', 'Trebuchet MS'"], ["#efe3c8", "#24333a", "700 48px 'Avenir Next Condensed', 'Arial Narrow'"], ["#24483f", "#f1e2b4", "italic 600 52px Georgia"], ["#c9892f", "#231a12", "800 50px 'Futura', 'Trebuchet MS'"], ["#2a3550", "#f3d9b0", "500 50px 'Didot', Georgia"]];
  SIGNS.forEach((s, i) => {
    const X = (i % 4) * 512, Y = Math.floor(i / 4) * 128, [bg, ink, font] = i >= 24 ? (i === 26 || i === 27 ? ["#14181c", "#ffd9a0", "800 84px 'Futura', 'Trebuchet MS'"] : ["#1d2a33", "#f6e7c6", "700 62px 'Futura', 'Trebuchet MS'"]) : looks[(i * 5) % looks.length];
    x.fillStyle = bg; x.fillRect(X, Y, 512, 128); x.strokeStyle = ink; x.globalAlpha = 0.55; x.lineWidth = 3; x.strokeRect(X + 9, Y + 9, 494, 110); x.globalAlpha = 1; x.fillStyle = ink; x.font = font; x.textAlign = "center"; x.textBaseline = "middle"; x.fillText(s, X + 256, Y + 67, 450);
  });
  const t = new CanvasTexture(c); t.colorSpace = SRGBColorSpace; t.anisotropy = 8; return t;
}

const list = (a: number[]) => a.map((v) => v.toFixed(3)).join(",");
export interface Surface { uniforms: Record<string, { value: unknown }>; make(): MeshStandardMaterial }

export async function loadSurface(): Promise<Surface> {
  const [col, nrm] = await Promise.all([sheet("_c"), sheet("_n")]);
  const means = col.mean.map((m) => (m[0] * 0.3 + m[1] * 0.59 + m[2] * 0.11).toFixed(4)).join(",");
  const uniforms = { uCol: { value: array(col.data, true) }, uNrm: { value: array(nrm.data, false) }, uSigns: { value: signs() }, uMarket: { value: new Vector4() } };
  const make = () => lit(new MeshStandardMaterial({ roughness: 0.8 }), {
    key: "city", mirror: true, uniforms,
    vertexHead: `attribute vec4 aTint; attribute vec4 aData; varying vec2 vM; varying vec4 vTint; flat varying vec4 vKind; varying vec3 vN;`,
    vertexBody: `vM = uv; vTint = vec4(aTint.rgb * aTint.rgb, aTint.a); vKind = aData; vN = objectNormal;
      if (aData.y > 11.5) transformed += vec3(0.35, 0.0, 1.0) * sin(uTime * 2.1 + position.x * 0.9 + position.z * 0.7) * 0.05 * aData.z / 255.0;`,
    head: /* glsl */ `varying vec2 vM; varying vec4 vTint; flat varying vec4 vKind; varying vec3 vN; uniform mediump sampler2DArray uCol, uNrm; uniform sampler2D uSigns; uniform vec4 uMarket;
      const float SIZE[16] = float[16](${list(SIZE)}); const float DYE[16] = float[16](${list(DYE)}); const float MEAN[16] = float[16](${means});
      float h1(float n) { return fract(sin(n * 127.1) * 43758.5453); } float h2(vec2 p) { vec3 q = fract(vec3(p.xyx) * 0.1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
      float vn(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(h2(i), h2(i + vec2(1, 0)), f.x), mix(h2(i + vec2(0, 1)), h2(i + vec2(1, 1)), f.x), f.y); }
      float fb(vec2 p) { return vn(p) * 0.52 + vn(p * 2.13 + 7.1) * 0.29 + vn(p * 4.37 + 3.7) * 0.19; }
      mat2 gFrameT; vec3 gT, gB;
      void grain(vec2 m, int l, float k, inout vec3 c, inout float rough, inout vec3 tilt) { vec3 at = vec3(m / SIZE[l], float(l)); c = texture(uCol, at).rgb; vec3 n = texture(uNrm, at).rgb; rough = n.b; tilt = (gT * (n.r * 2.0 - 1.0) + gB * (n.g * 2.0 - 1.0)) * k; }
      vec3 dyed(vec3 c, vec3 tint, int l) { float g = dot(c, vec3(0.3, 0.59, 0.11)) / MEAN[l]; return mix(c * tint, tint * mix(1.0, g, 0.85), DYE[l]); }
      /** A room behind the glass, found by following the eye's ray to its walls. */
      vec3 room(vec2 uv, vec2 size, vec3 n, float id, float lit, float shop) {
        vec3 v = normalize(gWorld - cameraPosition), r = normalize(cross(vec3(0.0, 1.0, 0.0), n)), d = vec3(dot(v, r), v.y, max(dot(v, -n), 0.02)); vec3 box = vec3(size.x + 0.7, size.y + 0.75, shop > 0.5 ? 5.0 : 3.6), p = vec3(uv * size + vec2(0.35, shop > 0.5 ? 0.1 : 0.55), 0.0);
        vec3 t = vec3((d.x > 0.0 ? box.x - p.x : -p.x) / (abs(d.x) < 1e-3 ? (d.x < 0.0 ? -1e-3 : 1e-3) : d.x), (d.y > 0.0 ? box.y - p.y : -p.y) / (abs(d.y) < 1e-3 ? (d.y < 0.0 ? -1e-3 : 1e-3) : d.y), (box.z - p.z) / d.z); float k = min(t.x, min(t.y, t.z)); vec3 q = p + d * k;
        vec3 paint = mix(vec3(0.55, 0.42, 0.3), mix(vec3(0.3, 0.42, 0.42), vec3(0.6, 0.55, 0.45), h1(id + 3.0)), h1(id + 1.0)), c = paint;
        if (k != t.y) { bool far = k == t.z; vec2 f = far ? q.xy / box.xy : vec2(q.z / box.z, q.y / box.y); if (shop > 0.5 && (far || h1(id + 21.0) < 0.5) && q.y < 2.15) { vec2 g = vec2(f.x * (far ? 13.0 : 21.0), q.y * 2.3), i = floor(g), e = fract(g); float s = h2(i + id), full = step(0.22, h2(i + id + 2.0)); c = e.y < 0.07 ? vec3(0.2, 0.13, 0.08) : e.y < 0.07 + full * (0.2 + 0.5 * s) && abs(e.x - 0.5) < 0.22 + 0.24 * h2(i + id + 6.0) ? mix(vec3(0.6, 0.2, 0.12), mix(vec3(0.2, 0.35, 0.38), vec3(0.75, 0.6, 0.35), h2(i + id + 9.0)), h2(i + id + 4.0)) : vec3(0.16, 0.11, 0.08); }
          else if (shop > 0.5) { vec2 g = vec2(fract(f.x * 3.0) - 0.5, q.y - 1.75); c *= 0.75; if (q.y < 1.05) c = vec3(0.17, 0.1, 0.07) * (q.y > 0.98 ? 1.8 : 0.8 + 0.3 * step(0.08, fract(f.x * 14.0))); else if (abs(g.x) < 0.2 && abs(g.y) < 0.36) c = abs(g.x) < 0.17 && abs(g.y) < 0.31 ? mix(vec3(0.5, 0.3, 0.2), vec3(0.2, 0.33, 0.36), h1(id + floor(f.x * 3.0))) : vec3(0.08, 0.06, 0.05); }
          else { vec2 e = abs(f - vec2(0.3 + 0.4 * h1(id + 5.0), 0.58)); if (e.x < 0.13 && e.y < 0.12) c = e.x < 0.11 && e.y < 0.095 ? mix(vec3(0.7, 0.5, 0.3), vec3(0.2, 0.35, 0.45), h1(id + 6.0)) : vec3(0.1, 0.07, 0.05); if (f.y < 0.055) c *= 0.5; } if (!far) c *= 0.8; }
        else c = d.y > 0.0 ? vec3(0.75) : vec3(0.22, 0.13, 0.08);
        // One layer of things standing in the room.
        float z = box.z * 0.45, a = z / d.z; if (a < k) { vec3 m = p + d * a; vec2 g = vec2(m.x, m.y); float w = h1(id + 7.0) * (box.x - 1.0) + 0.5; if (abs(g.x - w) < 0.45 && g.y < 0.8 && (g.y > 0.7 || abs(abs(g.x - w) - 0.4) < 0.04)) c = vec3(0.1, 0.06, 0.04); if (length((g - vec2(w + 0.25, 1.02)) * vec2(1.0, 1.2)) < 0.17) c = lit > 0.5 ? vec3(5.0, 3.0, 1.4) : vec3(0.3); }
        if (shop > 0.5) { // Goods on show just behind the glass.
          float near = 0.45 / d.z; if (near < k) { vec3 m = p + d * near; float i = floor(m.x * 2.4), e = abs(fract(m.x * 2.4) - 0.5), s = h1(i + id * 3.0); if (m.y < 0.12 || (s > 0.3 && m.y < 0.2 + 0.62 * h1(i + id) && e < 0.22 + 0.16 * s - 0.1 * m.y)) { q = m; c = m.y < 0.12 ? vec3(0.24, 0.15, 0.09) : mix(vec3(0.5, 0.18, 0.12), mix(vec3(0.16, 0.3, 0.33), vec3(0.72, 0.6, 0.42), h1(i + id + 4.0)), h1(i + id + 8.0)); } } }
        vec3 lamp = vec3(box.x * 0.5, box.y - 0.35, box.z * 0.45); float fall = 1.0 / (0.6 + dot(q - lamp, q - lamp) * 0.32); vec3 warm = mix(vec3(1.0, 0.62, 0.3), vec3(1.0, 0.8, 0.56), h1(id + 2.0));
        return c * (lit > 0.5 ? warm * fall * (shop > 0.5 ? 2.5 : 2.1) : vec3(0.05, 0.06, 0.075) * (0.35 + 1.2 * exp(-q.z * 0.9)));
      }`,
    surface: /* glsl */ `
      int kind = int(vKind.y + 0.5), lay = int(vKind.x + 0.5); vec2 m = vM; vec3 N = normalize(vN), tint = vTint.rgb, c = vec3(0.5), tilt = vec3(0.0); float rough = 0.8, dist = length(vViewPosition), up = N.y; vec2 foot = abs(dFdx(m)) + abs(dFdy(m));
      { vec3 q0 = dFdx(gWorld), q1 = dFdy(gWorld); vec2 s0 = dFdx(m), s1 = dFdy(m); vec3 a = cross(q1, N), b = cross(N, q0); gT = a * s0.x + b * s1.x; gB = a * s0.y + b * s1.y; float det = max(dot(gT, gT), dot(gB, gB)), k = det < 1e-14 ? 0.0 : inversesqrt(det); gT *= k; gB *= k; }
      float big = fb(gWorld.xz * 0.045 + gWorld.y * 0.03);
      if (kind == 2) {
        float id = vKind.z + floor(tint.b * 97.0), lit = mod(vKind.w, 2.0), shop = step(1.5, vKind.w); vec2 size = tint.rg * 10.0; vec3 v = normalize(gWorld - cameraPosition);
        vec3 inside = dist < 90.0 ? room(m, size, N, id, lit, shop) : (lit > 0.5 ? vec3(0.62, 0.36, 0.17) : vec3(0.02, 0.024, 0.03));
        if (shop < 0.5) { float drape = h1(id + 11.0) * 0.36, edge = min(m.x, 1.0 - m.x), fold = 0.75 + 0.25 * sin(m.x * size.x * 34.0); vec3 cloth = mix(vec3(0.7, 0.62, 0.5), vec3(0.45, 0.2, 0.16), step(0.7, h1(id + 12.0))) * fold * (lit > 0.5 ? vec3(0.55, 0.36, 0.2) : vec3(0.05)); if (h1(id + 13.0) > 0.35) inside = mix(cloth, inside, smoothstep(drape - 0.01, drape + 0.01, edge)); else { float b = step(1.0 - h1(id + 14.0) * 0.8, m.y); inside = mix(inside, cloth * (0.6 + 0.5 * step(0.3, fract(m.y * size.y * 16.0))), b); } }
        float f = pow(1.0 - clamp(dot(-v, N), 0.0, 1.0), 5.0); gGlow += inside * (1.0 - f) * 0.9; c = vec3(0.07); gMetal = 1.0; float drops = smoothstep(0.62, 0.7, vn(gWorld.xz * 60.0 + gWorld.y * vec2(47.0, 31.0))) * smoothstep(14.0, 4.0, dist); rough = 0.1 + 0.035 * drops; tilt = (gT * (vn(m * 2.0 + id) - 0.5) + gB * (vn(m * 2.0 + id + 9.0) - 0.5)) * 0.035;
      } else if (kind == 3) { c = tint; gGlow += tint * vKind.z * 0.1; rough = 0.4; }
      else if (kind == 8) { vec4 s = texture2D(uSigns, m); c = s.rgb * 0.8; gGlow += s.rgb * s.rgb * vKind.z * 0.012; rough = 0.35; }
      else if (kind == 1) {
        float lat = m.x, s = m.y, half_ = vKind.z / 20.0, a = abs(lat), style = vKind.w; vec3 c2; float r2; vec3 t2;
        grain(gWorld.xz, lay, 0.75, c, rough, tilt); grain(gWorld.xz * 0.37 + 4.0, 1, 0.5, c2, r2, t2); c = mix(c, c2, 0.35) * 0.95; tilt += t2 * 0.3;
        // Repairs, sealed cracks and the lanes where tyres run.
        float patch_ = smoothstep(0.6, 0.605, vn(vec2(lat * 0.33, s * 0.11) + 31.0)); c *= mix(1.0, 0.66, patch_); float crack = smoothstep(0.012, 0.004, abs(fb(vec2(lat * 0.5, s * 0.22)) - 0.5)) * step(0.45, vn(gWorld.xz * 0.05)); c *= 1.0 - crack * 0.7;
        float tyre = smoothstep(0.55, 0.0, abs(abs(a - half_ * 0.42) - 0.75)); c *= 1.0 - tyre * 0.16;
        float worn = smoothstep(0.28, 0.6, fb(gWorld.xz * 2.7)) * (1.0 - 0.5 * tyre), line = 0.0;
        if (style < 1.5) { line = step(abs(a - 0.11), 0.045) * step(style < 0.5 ? fract(s / 9.0) : 0.0, 0.62); line = max(line, step(abs(a - half_ + 0.32), 0.055)); }
        else if (style < 2.5) line = max(step(fract(lat / 1.15), 0.52) * step(abs(min(s, 15.0 - s) - 1.7), 1.3) * step(a, half_), step(fract(s / 1.15), 0.52) * step(abs(a - half_ - 2.0), 1.3) * step(abs(s - 7.5), 4.4));
        vec3 ink = style < 1.5 && a < 0.4 ? vec3(0.75, 0.5, 0.16) : vec3(0.72, 0.7, 0.64); float paint = line * worn; c = mix(c, ink, paint * 0.88); tilt *= 1.0 - paint * 0.5;
        float hole = length(vec2(lat - half_ * 0.42, mod(s, 41.0) - 20.0)); if (hole < 0.36 && style < 1.5) { vec2 g = abs(fract(vec2(lat, s) * 9.0) - 0.5); c = vec3(0.09) * (hole > 0.32 ? 0.3 : 0.7 + 0.8 * step(0.24, max(g.x, g.y))); gMetal = 0.9; rough = 0.38; tilt = vec3(0.0); }
        // Water stands in dips and along the kerb, and everything else is damp.
        float dip = fb(gWorld.xz * 0.21) + 0.12 * vn(gWorld.xz * 1.7) + 0.24 * smoothstep(1.5, 0.1, half_ - a) * step(0.5, style) + 0.05 * tyre, pool = smoothstep(0.64, 0.69, dip), damp = smoothstep(0.25, 0.6, dip);
        c *= mix(0.72, 0.42, damp); rough = mix(mix(rough * 0.66, 0.31, damp), 0.02, pool); tilt *= mix(mix(0.8, 0.42, damp), 0.0, pool); gMirror = mix(0.74, 1.0, pool); gCalm = 0.92 * (1.0 - pool); c *= 1.0 + 1.3 * vTint.a;
        vec2 rip = gWorld.xz * 3.1 + uTime * vec2(0.5, 0.35); tilt += vec3(vn(rip) - 0.5, 0.0, vn(rip + 19.0) - 0.5) * 0.018 * pool;
      } else if (kind == 6) {
        // Walls with painted-on windows. Party walls (the last number is 1) have only a few, and 2 has none.
        grain(m, lay, 0.7, c, rough, tilt); c = dyed(c, tint, lay); vec2 cell = vec2(2.7, 3.1), g = m / cell, i = floor(g), e = fract(g); float seed = vKind.z, party = step(0.5, vKind.w), wide = mix(0.19 + 0.08 * h1(seed), 0.17, party), some = vKind.w > 1.5 ? 0.0 : mix(1.0, step(0.42, h1(seed + i.x * 3.1)) * step(0.2, h2(i + seed)), party);
        vec2 w = abs(e - vec2(0.5, 0.52)) - vec2(wide, 0.29); float wall_ = step(0.5, m.y) * step(abs(up), 0.3) * some, in_ = step(max(w.x, w.y), 0.0) * wall_, rim = step(max(w.x - 0.045, w.y - 0.04), 0.0) * wall_ - in_;
        c *= 0.8 + 0.38 * big; float streak = fb(vec2(m.x * 2.6, m.y * 0.16 + big * 4.0)); c *= 1.0 - 0.17 * smoothstep(0.42, 0.85, streak); c *= mix(0.55, 1.0, smoothstep(0.0, 1.5, m.y + 0.8 * (vn(m * 1.7) - 0.5)));
        if (party > 0.5) { float h = m.y - 3.1; c = mix(c, c * 1.25 + 0.03, step(abs(h), 0.11)); c *= 1.0 - 0.4 * smoothstep(-0.3, -0.11, h) * step(h, -0.11); }
        c = mix(c, c * 1.35 + 0.05, rim * 0.7); c *= 1.0 - 0.35 * rim * step(e.y, 0.225); float id = h2(i + seed * 7.0);
        if (in_ > 0.5) { float bar = max(step(abs(e.y - 0.54), 0.012), max(step(-0.022, w.x), step(-0.016, w.y))), shade = smoothstep(0.0, -0.05, w.y) * smoothstep(0.0, -0.05, w.x), blind = step(1.0 - 0.7 * h1(id * 31.0), (e.y - 0.23) / 0.58);
          c = mix(vec3(0.07), tint * 0.7 + 0.12, bar); gMetal = 1.0 - bar; rough = 0.08; tilt = vec3(0.0); gGlow += mix(vec3(1.0, 0.56, 0.25), vec3(0.95, 0.66, 0.4), h1(id * 77.0)) * step(0.74, id) * (0.25 + 0.6 * h1(id * 50.0)) * (0.35 + 0.65 * shade) * (1.0 - 0.45 * blind) * (1.0 - bar); }
      } else if (kind == 13) { // An old advertisement, painted straight on the wall and half washed off.
        vec2 q = vec2(dot(gWorld.xz, vec2(N.z, -N.x)), gWorld.y); grain(q, lay, 0.7, c, rough, tilt); c = dyed(c, tint, lay); vec3 s = texture2D(uSigns, m).rgb; float left_ = smoothstep(0.3, 0.62, fb(q * 0.8 + vKind.z)) * 0.35 + 0.4 * smoothstep(0.35, 0.5, vn(q * vec2(5.0, 1.1))); c = mix(c, s * (0.6 + 0.5 * dot(c, vec3(0.33)) / max(dot(tint, vec3(0.33)), 0.05)), left_ * 0.85) * (0.8 + 0.38 * big);
      } else if (kind == 11) { c = vec3(0.02, 0.035, 0.035); rough = 0.03; vec2 w = gWorld.xz * 2.3; tilt = vec3(vn(w + uTime * vec2(0.6, 1.4)) - 0.5, 0.0, vn(w * 1.3 - uTime * vec2(1.1, 0.4)) - 0.5) * 0.09; gMirror = 1.0; }
      else if (kind == 7) {
        float w = max(vKind.z, 4.0) / 100.0, i = floor(m.x / w), e = fract(m.x / w), l = (m.y + h1(i) * 7.0) / 3.4, j = floor(l), id = h2(vec2(i, j)), fine = 1.0 - smoothstep(0.25, 0.9, foot.x / w), fibre = mix(0.5, vn(vec2(m.x * 46.0 + id * 40.0, m.y * 1.7)), 1.0 - smoothstep(0.4, 1.2, foot.x * 46.0)); id = mix(0.5, id, fine); c = tint * mix(0.62, 1.15, id) * (0.72 + 0.5 * fibre); rough = 0.6 + 0.25 * fibre; /* a gap thinner than a pixel is drawn wider and paler */ float W = max(0.045, foot.x / w * 1.2), J = max(0.006, foot.y / 3.4 * 1.2), gap = max(mix(0.06, smoothstep(W, W * 0.33, min(e, 1.0 - e)) * 0.045 / W, fine), smoothstep(J, J * 0.33, min(fract(l), 1.0 - fract(l))) * 0.006 / J * fine); c *= 1.0 - 0.85 * gap; tilt = gT * (smoothstep(0.1, 0.0, 1.0 - e) - smoothstep(0.1, 0.0, e)) * 0.3 * (1.0 - smoothstep(0.03, 0.16, foot.x / w)) + gT * (fibre - 0.5) * 0.1;
        if (up > 0.6) { float pool = smoothstep(0.58, 0.66, fb(gWorld.xz * 0.45)) * (1.0 - gap) * smoothstep(0.975, 0.995, up); c *= mix(0.62, 0.45, pool); rough = mix(rough * 0.55, 0.05, pool); tilt *= 1.0 - 0.85 * pool; gMirror = pool; gCalm = 0.8 * (1.0 - pool); }
      } else if (kind == 9) {
        // Open ground: rock where it is steep, grass and fallen needles elsewhere.
        vec3 a, b; float ra, rb; vec3 ta, tb; vec2 g = gWorld.xz; grain(g, 15, 0.9, a, ra, ta); grain(g, 14, 0.9, b, rb, tb); float woods = smoothstep(0.42, 0.58, fb(g * 0.03) + 0.12 * (vn(g * 0.9) - 0.5)); c = mix(a * vec3(0.17, 0.27, 0.075), b * vec3(0.5, 0.52, 0.4), woods); rough = mix(ra, rb, woods); tilt = mix(ta, tb, woods);
        float cliff = smoothstep(0.8, 0.66, up + 0.12 * (vn(g * 0.8) - 0.5)); if (cliff > 0.01) { vec2 f = abs(N.x) > abs(N.z) ? gWorld.zy : gWorld.xy; vec3 r; float rr; vec3 tr; grain(f, 13, 1.1, r, rr, tr); c = mix(c, r * vec3(0.95, 0.9, 0.85), cliff); rough = mix(rough, rr, cliff); tilt = mix(tilt, tr, cliff); }
        if (vKind.z > 0.5) { vec3 p; float rp; vec3 tp; grain(g, 3, 0.8, p, rp, tp); c = p * 0.7; rough = rp; tilt = tp; }
        c *= (0.75 + 0.5 * big) * (0.55 + 0.5 * vn(g * 0.7) + 0.35 * vn(g * 3.1)); rough = max(rough, 0.75);
      } else if (kind == 12) { float s = step(0.5, fract(m.x / max(vKind.w / 100.0, 0.02))); c = vKind.w > 0.5 ? mix(tint, vec3(0.78, 0.72, 0.62), s) : tint; c *= 0.85 + 0.2 * vn(m * 40.0); rough = 0.85; vec3 v = normalize(gWorld - cameraPosition); gGlow += c * vec3(1.0, 0.66, 0.4) * pow(max(dot(v, vec3(0.2178, 0.2504, -0.9433)), 0.0), 2.0) * 0.7 * stillSun(gWorld + v * 0.4, N); }
      else {
        grain(m, lay, kind == 4 || kind == 5 ? 0.25 : 1.0, c, rough, tilt); c = kind == 4 || kind == 5 ? tint * (0.8 + 0.4 * dot(c, vec3(0.33)) / MEAN[lay]) : dyed(c, tint, lay);
        if (kind == 4) { gMetal = vKind.z / 255.0; rough = vKind.w / 255.0 + 0.12 * (big - 0.5); } else if (kind == 5) { rough = max(vKind.w / 255.0, 0.08); float chip = smoothstep(0.7, 0.74, fb(m * 3.1)); c = mix(c, vec3(0.12, 0.08, 0.06), chip * 0.7); }
        float felt = kind == 0 ? step(0.5, vKind.w) : 0.0;
        if (felt > 0.5) { // Rolls of roofing felt: lapped seams, sheets of different ages, and squares of silver paint.
          vec2 g = vec2(m.y / 1.05, m.x / 7.0 + h1(floor(m.y / 1.05)) * 5.0), i = floor(g), e = fract(g); float age = h2(i + 3.0), W = max(0.045, foot.y / 1.05), V = max(0.008, foot.x / 7.0), seam = max(smoothstep(W, W * 0.4, e.x) * 0.045 / W, smoothstep(V, V * 0.4, e.y) * 0.008 / V), silver = step(0.8, h2(floor(m / vec2(3.7, 2.1)) + 17.0)) * smoothstep(0.3, 0.55, fb(m * 1.3 + 5.0));
          c = c * vec3(1.55, 1.45, 1.35) * mix(0.72, 1.25, age) + 0.012; c = mix(c, vec3(0.3, 0.3, 0.29) * (0.7 + 0.5 * vn(m * 9.0)), silver * 0.6); c *= 1.0 - 0.7 * seam; tilt += gB * smoothstep(W * 3.0, 0.0, e.x) * 0.045 / W * 0.25; }
        c *= 0.8 + 0.38 * big;
        if (kind == 10) { // Rain streaks and splashed feet of walls. The second coordinate starts at the ground.
          float streak = fb(vec2(m.x * 2.6, m.y * 0.16 + big * 4.0)); c *= 1.0 - 0.17 * smoothstep(0.42, 0.85, streak); c *= mix(0.55, 1.0, smoothstep(0.0, 1.5, m.y + 0.8 * (vn(m * 1.7) - 0.5))); }
        if (up > 0.7) { float flat_ = smoothstep(0.9, 0.96, up), dip = fb(gWorld.xz * 0.33) + 0.1 * vn(gWorld.xz * 2.1) - 0.05 * felt, pool = smoothstep(0.62, 0.68, dip) * flat_, damp = smoothstep(0.2, 0.6, dip); if (kind == 0) { c *= mix(0.78, 0.5, damp); rough = mix(mix(rough * 0.74, 0.4, damp), 0.03, pool); c *= 1.0 + 0.5 * vTint.a; tilt *= mix(mix(0.9, 0.55, damp), 0.05, pool); gMirror = flat_ * mix(0.5, 1.0, pool); gCalm = 0.7 * (1.0 - pool); } }
      }
      // Lamplight that was worked out by hand: under the strings of bulbs on streets, near the shop windows on walls, by the lamps in the tunnel.
      if (vTint.a > 0.002 && kind != 2 && kind != 3) { float near = kind == 1 ? 0.7 + 0.3 * cos((vM.y - uMarket.x) * 0.48332) : kind == 10 || kind == 6 ? exp(-abs(vM.y - 2.4) * 0.3) : up > 0.9 ? 0.5 : 0.55 + 0.45 * sin(vM.y * 0.785); gGlow += (c + (kind == 1 || up > 0.9 ? 0.028 : 0.0)) * vTint.a * near * vec3(1.0, 0.72, 0.42) * 1.6; }
      diffuseColor.rgb = c; gRough = clamp(rough, 0.02, 1.0); gTilt = tilt * smoothstep(160.0, 40.0, dist);`,
  });
  return { uniforms, make };
}
