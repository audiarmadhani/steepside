import { readFileSync } from "node:fs";
import { HDRLoader } from "three/examples/jsm/loaders/HDRLoader.js";
import { FloatType } from "three";
for (const n of ["belfast_sunset_puresky", "industrial_sunset_puresky"]) {
  const b = readFileSync(`public/sky/${n}_1k.hdr`), t = new HDRLoader().setDataType(FloatType).parse(b.buffer.slice(b.byteOffset, b.byteOffset + b.length)) as { width: number; height: number; data: Float32Array };
  let m = 0, at = 0; for (let i = 0; i < t.width * t.height; i++) { const l = t.data[i * 4] + t.data[i * 4 + 1] + t.data[i * 4 + 2]; if (l > m) { m = l; at = i; } }
  const row = (v: number) => { let s = [0, 0, 0]; const y = Math.floor(v * t.height); for (let x = 0; x < t.width; x++) for (let k = 0; k < 3; k++) s[k] += t.data[(y * t.width + x) * 4 + k] / t.width; return s.map((q) => q.toFixed(2)).join(","); };
  console.log(n, t.width, t.height, "sun u", ((at % t.width) / t.width).toFixed(4), "elev", (90 - (Math.floor(at / t.width) / t.height) * 180).toFixed(1), "peak", m.toFixed(0), "zenith", row(0.05), "mid", row(0.3), "horizon", row(0.49), "below", row(0.6));
}
