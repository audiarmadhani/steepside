/** Sound as numbers, so that it can be made away from the page. */
export interface Made { rate: number; data: Float32Array<ArrayBuffer> }
/** A stretch of noise shaped by `f` that ends exactly where it begins: the shaping first runs over the last third of a second, so it starts in the state it will end in. All come out equally strong. Dull sounds need only half the samples. */
function round(rate: number, seconds: number, f: (white: number, at: number, i: number) => number): Made {
  const n = Math.round(rate * seconds), d = new Float32Array(n), w = new Float32Array(n); for (let i = 0; i < n; i++) w[i] = Math.random() * 2 - 1;
  for (let i = n - Math.round(rate / 3); i < n; i++) f(w[i], i / n, i); for (let i = 0; i < n; i++) d[i] = f(w[i], i / n, i);
  let m = 0, p = 0; for (const v of d) m += v / n; for (const v of d) p += (v - m) ** 2 / n; const g = 0.25 / Math.sqrt(p || 1); for (let i = 0; i < n; i++) d[i] = (d[i] - m) * g; return { rate, data: d };
}
/** Things that ring: each mode is a pitch, how long it rings in seconds, and how strongly. */
function ringing(rate: number, modes: [number, number, number][]) { const m = modes.map(([f, t, g]) => { const r = Math.exp(-1 / (t * rate)); return { a: 2 * r * Math.cos((2 * Math.PI * f) / rate), b: r * r, g: g * Math.sqrt(1 - r * r) * Math.sin((2 * Math.PI * f) / rate), y: 0, z: 0 }; }); return (x: number) => { let s = 0; for (const q of m) { const y = q.a * q.y - q.b * q.z + x * q.g; q.z = q.y; q.y = y; s += y; } return s; }; }
const pole = (rate: number, hz: number) => { const k = 1 - Math.exp((-2 * Math.PI * hz) / rate); let y = 0; return (x: number) => (y += (x - y) * k); }, TAU = Math.PI * 2;
/** Every noise that takes long to make. */
const R = 48000, D = 24000;
const chatter = (often: number, rough: number) => (w: number, i: number) => w * rough * (0.6 + 0.4 * Math.sin(i * 0.0061) ** 2) + (Math.abs(w) > 1 - often ? w * 9 : 0);
const bed = (seconds: number, modes: [number, number, number][], often: number, rough: number, dry: number, rate = D) => { const ring = ringing(rate, modes), c = chatter(often, rough); return round(rate, seconds, (w, _, i) => ring(c(w, i)) + w * dry); };
export const NOISES = {
  white: () => round(R, 2, (w) => w),
  // Soft wheels on asphalt: a grainy rumble without the depths, which only eat room. Wind comes in gusts. The engine is the pitch of its firing and the pipes above it.
  roll: () => { const a = pole(D, 320), b = pole(D, 70); return round(D, 2.3, (w, t) => { const y = a(w); return (y - b(y)) * (1 + 0.22 * Math.sin(TAU * 13 * t) + 0.16 * Math.sin(TAU * 29 * t)); }); },
  wind: () => { const p = pole(D, 700), p2 = pole(D, 90); return round(D, 5.3, (w, t) => { const y = p(w); return (y - p2(y)) * (1 + 0.28 * Math.sin(TAU * 2 * t) + 0.2 * Math.sin(TAU * 5 * t + 1)); }); },
  waves: () => { const sea = pole(D, 420), sub = pole(D, 60); return round(D, 7.1, (w, t) => { const y = sea(w); return (y - sub(y)) * (0.6 + 0.4 * Math.sin(TAU * t) + 0.25 * Math.sin(TAU * 3 * t + 2)); }); },
  engine: () => { const en = pole(D, 300); return round(D, 1, (w, t) => { let s = en(w) * 1.2; for (let k = 1; k < 13; k++) s += (Math.sin(TAU * 46 * k * t + k * k) * (k % 2 ? 0.7 : 1)) / k ** 0.8; return s * (1 + 0.12 * Math.sin(TAU * 11 * t)); }); },
  // Trucks on steel: a rough edge drags over it and the rail rings at pitches that belong to no chord. Stone rings far shorter and grates more.
  rail: () => { const steel = ringing(R, [[517, 0.01, 0.6], [1183, 0.016, 0.8], [1931, 0.012, 1], [2874, 0.009, 0.9], [4127, 0.006, 0.8], [5630, 0.004, 0.6]]), hard = chatter(0.0016, 0.55); return round(R, 2.9, (w, _, i) => steel(hard(w, i)) + w * 0.12); },
  ledge: () => { const stone = ringing(R, [[410, 0.006, 1], [930, 0.005, 1], [2150, 0.003, 1.1], [3700, 0.002, 0.8]]), grate = chatter(0.004, 0.8); return round(R, 2.6, (w, _, i) => stone(grate(w, i)) + w * 0.1); },
  plank: () => bed(2.1, [[92, 0.03, 1], [178, 0.024, 1], [305, 0.016, 0.8], [520, 0.01, 0.5]], 0.004, 0.35, 0.02),
  plate: () => bed(2.7, [[214, 0.05, 0.7], [437, 0.06, 1], [806, 0.045, 0.9], [1340, 0.03, 0.7], [2210, 0.02, 0.5]], 0.003, 0.3, 0.03),
  slabs: () => bed(2.5, [[240, 0.007, 1], [520, 0.006, 1], [1150, 0.004, 1], [2400, 0.002, 0.6]], 0.009, 0.5, 0.05),
  glass: () => bed(2.9, [[2350, 0.012, 0.8], [3610, 0.014, 1], [5230, 0.01, 1], [7400, 0.007, 0.7]], 0.0012, 0.4, 0.05, R),
  // Snow is a thousand little grains giving way.
  crunch: () => { const a = pole(D, 2400), b = pole(D, 260); let g = 0; return round(D, 2.3, (w) => { if (Math.random() < 0.006) g = 0.5 + Math.random(); g *= 0.9955; const y = a(w); return (y - b(y)) * (0.25 + g); }); },
  rain: () => { const a = pole(R, 1400); let g = 0; return round(R, 3.7, (w) => { if (Math.random() < 0.0016) g = 1; g *= 0.985; return (w - a(w)) * (0.5 + g * 1.6); }); },
  night: () => { const a = pole(D, 210), b = pole(D, 45), h = pole(D, 900); return round(D, 11, (w, t) => { const y = a(w), v = h(w); return (y - b(y)) * (0.7 + 0.5 * Math.sin(TAU * 2 * t) ** 2 + 0.6 * Math.max(0, Math.sin(TAU * 3 * t + 1)) ** 4) + v * 0.12 * Math.max(0, Math.sin(TAU * 3 * t + 0.8)) ** 5 + 0.05 * Math.sin(TAU * 1100 * t) + 0.03 * Math.sin(TAU * 2200 * t); }); },
  gusts: () => { const a = pole(D, 620), b = pole(D, 170), w2 = ringing(D, [[640, 0.02, 1], [910, 0.015, 0.7]]); return round(D, 13, (w, t) => { const y = a(w), k = 0.45 + 0.4 * Math.sin(TAU * 2 * t) ** 2 + 0.45 * Math.max(0, Math.sin(TAU * 3 * t + 2)) ** 2; return (y - b(y)) * k + w2(w) * 0.25 * k * k; }); },
  cicadas: () => { const a = ringing(R, [[4350, 0.0016, 1], [5150, 0.0014, 1], [6050, 0.001, 0.5]]); return round(R, 6, (w, t) => a(w) * (0.35 + 0.65 * Math.max(0, Math.sin(TAU * 252 * t))) * (0.5 + 0.5 * Math.sin(TAU * 4 * t) ** 2 + 0.4 * Math.sin(TAU * 7 * t + 1) ** 2)); },
};
export type Noise = keyof typeof NOISES;
