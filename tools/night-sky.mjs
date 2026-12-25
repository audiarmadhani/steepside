// node tools/night-sky.mjs [name]   Paints the sky over Night Ward: low cloud lit from below by a city, brightest to the front and left. Writes public/sky/<name>.hdr and .webp.
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'; import { tmpdir } from 'node:os'; import { join } from 'node:path'; import { hdr, packSky } from './pack-sky.mjs';
const W = 2048, H = 1024, name = process.argv[2] ?? 'night_ward', mix = (a, b, t) => a + (b - a) * t, sm = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
const hash = (x, y, z) => { let h = Math.imul(x, 374761393) ^ Math.imul(y, 668265263) ^ Math.imul(z, 1274126177); h = Math.imul(h ^ (h >>> 13), 1103515245); return ((h ^ (h >>> 16)) >>> 0) / 4294967296; };
const vn = (x, y, z) => { const i = Math.floor(x), j = Math.floor(y), k = Math.floor(z), f = (t) => t * t * t * (t * (t * 6 - 15) + 10), u = f(x - i), v = f(y - j), w = f(z - k), g = (a, b, c) => hash(i + a, j + b, k + c); return mix(mix(mix(g(0, 0, 0), g(1, 0, 0), u), mix(g(0, 1, 0), g(1, 1, 0), u), v), mix(mix(g(0, 0, 1), g(1, 0, 1), u), mix(g(0, 1, 1), g(1, 1, 1), u), v), w); };
const fb = (x, y, z, n) => { let s = 0, a = 0.5, t = 0; for (let i = 0; i < n; i++) { s += vn(x, y, z) * a; t += a; a *= 0.52; x = x * 2.03 + 11; y = y * 2.03 + 5; z = z * 2.03 + 7; } return s / t; };
const px = new Float32Array(W * H * 3);
for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
  const el = Math.PI * (0.5 - (y + 0.5) / H), a = ((x + 0.5) / W - 0.5) * Math.PI * 2, dx = Math.cos(el) * Math.cos(a), dz = Math.cos(el) * Math.sin(a), dy = Math.sin(el), up = Math.max(0, dy);
  // Cloud lies in a flat sheet, so it is seen from below and draws together towards the horizon.
  const k = 1 / (up + 0.16), cx = dx * k, cz = dz * k, warp = fb(cx * 0.7 + 3, 2, cz * 0.7, 3) - 0.5, d = fb(cx * 0.95 + warp * 1.6, 9, cz * 0.95 - warp * 1.3, 6), cloud = sm(0.4, 0.68, d), edge = sm(0.36, 0.5, d) * (1 - sm(0.52, 0.72, d));
  const front = 0.62 + 0.38 * Math.cos(a - 0.5), low = Math.exp(-up * 7.5), mid = Math.exp(-up * 2.4), out = [0, 0, 0], glow = [0.34, 0.2, 0.135], teal = [0.03, 0.062, 0.078], deep = [0.0065, 0.0125, 0.026], blue = [0.02, 0.036, 0.062];
  for (let c = 0; c < 3; c++) { const clear = mix(deep[c], blue[c], mid) + glow[c] * low * 0.42 * front, lit = blue[c] * 0.55 + glow[c] * (0.24 * mid + 0.55 * low) * front * (0.45 + 1.1 * d) + teal[c] * 0.55 * (1 - front) * mid; out[c] = mix(clear, lit * (0.62 + 0.9 * edge), cloud); }
  // A few stars where it is open.
  const s = hash(x, y, 5); if (s > 0.9994 && dy > 0.12) { const b = (s - 0.9994) / 0.0006 * 0.5 * (1 - cloud) ** 3 * sm(0.12, 0.4, dy); out[0] += b; out[1] += b; out[2] += b * 1.15; }
  if (dy < 0) for (let c = 0; c < 3; c++) out[c] *= mix(1, 0.25, sm(0, -0.25, dy));
  px.set(out, (y * W + x) * 3);
}
const dir = mkdtempSync(join(tmpdir(), 'sky-')), f = join(dir, 'sky.hdr'); try { writeFileSync(f, hdr(px, W, H)); await packSky(f, name); } finally { rmSync(dir, { recursive: true, force: true }); }
