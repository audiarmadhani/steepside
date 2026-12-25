import { assemble, type Course, type Cross, fitter, type Fork, type Gap, level, zonesOf } from "../../sim/course";
import { clamp, mix, rng, smooth } from "../../sim/math";
import { drawRoute, threadRoute } from "../../sim/route";

/** Lengths of the steep street's blocks and the level crossings between them. */
export const STAIRS = 1, ROOF = 2, CANAL = 3;
const BLOCK = 72, CROSSING = 15, BLOCKS = 6;

export function buildCourse(): Course {
  const steep = Array.from({ length: BLOCKS }, () => [{ len: CROSSING, grade: 0.012, half: 5.4, walk: 2.6, zone: "steep" }, { len: BLOCK, grade: 0.165 }]).flat();
  const main = drawRoute("road", 0, [
    { len: 90, grade: 0.09, half: 5, walk: 1.2, zone: "hill" }, { len: 115, turn: 62, grade: 0.1 }, { len: 95, grade: 0.11 }, { len: 125, turn: -118, grade: 0.085 },
    { len: 150, grade: 0.11 }, { len: 115, turn: 105, grade: 0.09 }, { len: 90, grade: 0.1 }, { len: 100, turn: -49, grade: 0.09 },
    { len: 90, grade: 0.07, half: 4.4, walk: 2.4, zone: "town" }, { len: 48, turn: 70, grade: 0.07 }, { len: 80, grade: 0.09 }, { len: 60, turn: -98, grade: 0.07 },
    { len: 90, grade: 0.09 }, { len: 50, turn: 63, grade: 0.07 }, { len: 55, grade: 0.07 }, { len: 50, turn: -35, grade: 0.05 },
    ...steep,
    { len: 80, grade: 0.06, half: 6, walk: 3, zone: "market" }, { len: 62, turn: -80, grade: 0.05 }, { len: 165, grade: 0.045 }, { len: 62, turn: 80, grade: 0.045 }, { len: 90, grade: 0.05 },
    { len: 150, grade: 0.05, half: 5.6, walk: 1.4, zone: "tunnel" }, { len: 60, turn: 42, grade: 0.035, half: 6.5, walk: 3, zone: "pier" }, { len: 60, turn: -42, grade: 0.02 }, { len: 330, grade: 0.004 },
  ]);
  // Sea level is fixed, so everything is lifted until the pier stands just above it.
  level(main, main.length, 3.2);

  const zones = zonesOf(main);
  const steep0 = zones.steep[0], crosses: Cross[] = Array.from({ length: BLOCKS }, (_, i) => ({ s: steep0 + i * (BLOCK + CROSSING), len: CROSSING }));
  const at = (s: number, lat: number) => { const p = { x: 0, y: 0, z: 0 }; return main.point(s, lat, p); };

  // Crossings are open to both sides. After the last roof the right side is a square that narrows back into the street.
  const ROOF_FROM = 1, ROOFS = 3, landing = crosses[ROOF_FROM + ROOFS].s;
  for (const c of crosses) for (let i = c.s; i < c.s + c.len; i++) { main.samples[i].walkL = 15; main.samples[i].walkR = 15; }
  for (let i = landing; i < landing + CROSSING + BLOCK; i++) main.samples[i].walkR = mix(15, 2.6, smooth(landing + 24, landing + CROSSING + BLOCK - 6, i));

  const town0 = zones.town[0];
  const stairsFrom = town0 + 84, stairsTo = town0 + 382;
  const a = at(stairsFrom, -2.2), a2 = at(stairsFrom + 20, -5), b = at(stairsTo, -1.5), b0 = at(stairsTo - 14, -5.5);
  const lerp = (p: typeof a, q: typeof a, t: number, dx = 0) => ({ x: mix(p.x, q.x, t) + dx, z: mix(p.z, q.z, t) });
  const stairs = threadRoute("stairs", [a, a2, lerp(a2, b0, 0.34, -7), lerp(a2, b0, 0.68, -8), b0, b],
    (_, s, n) => {
      const y0 = main.height(stairsFrom), y1 = main.height(stairsTo), u = smooth(0, 1, clamp((s - 16) / (n - 34), 0, 1));
      return mix(y0 - 0.075 * Math.min(s, 16), y1 + 0.07 * Math.min(n - s, 18), u);
    }, (t) => mix(2.4, 3.4, smooth(0, 0.2, t) * smooth(1, 0.85, t)), "stairs");

  const c0 = crosses[ROOF_FROM], gaps: Gap[] = [];
  const LANE = 14.1, LIP = 2.5, roofPoints = [at(c0.s - 6, 3.4), at(c0.s + 4, 7.5), at(c0.s + 14, 13), ...Array.from({ length: 9 }, (_, i) => at(mix(c0.s + 24, landing, i / 8), LANE))];
  /** Swinging out to the roofs takes this much longer than staying on the street; after that both run side by side. */
  const SWING = 8.2;
  const roof = threadRoute("roof", roofPoints, (_, s) => {
    const m = Math.max(-6, s - SWING), k = Math.floor(m / (BLOCK + CROSSING)), into = m - k * (BLOCK + CROSSING);
    const top = (n: number, d: number) => main.height(crosses[ROOF_FROM + Math.max(0, n)].s + CROSSING) + (n === 0 ? 1.9 : 1.4) - Math.max(0, d) * 0.105;
    if (m < CROSSING) return mix(main.height(c0.s + Math.min(m, 4)), top(0, 0), smooth(2, CROSSING, m));
    // Each roof reaches a little way out over the crossing, to meet the jump.
    return into < CROSSING - LIP ? top(k - 1, BLOCK) : top(k, into - CROSSING);
  }, (t) => mix(2.6, 6, smooth(0.02, 0.075, t)), "roof");
  for (let i = 1; i < ROOFS; i++) { const from = crosses[ROOF_FROM + i].s - c0.s + SWING; gaps.push({ route: ROOF, from, to: from + CROSSING - LIP + 0.4 }); }

  const mk = zones.market[0], canalFrom = mk + 26, canalTo = zones.market[1] - 40;
  const p0 = at(canalFrom, -2), p1 = at(canalFrom + 24, -7), q0 = at(canalTo - 26, -8), q1 = at(canalTo, -2);
  const canal = threadRoute("canal", [p0, p1, lerp(p1, q0, 0.33, 9), lerp(p1, q0, 0.68, -9), q0, q1], (_, s, n) => {
    const line = mix(main.height(canalFrom), main.height(canalTo), s / n);
    return line - 4.2 * smooth(10, 42, s) * smooth(n - 8, n - 44, s);
  }, (t) => mix(2.8, 5.6, smooth(0.02, 0.14, t) * smooth(0.98, 0.86, t)), "canal");

  const routes = [main, stairs, roof, canal];
  const forks: Fork[] = [{ route: STAIRS, from: stairsFrom, to: stairsTo, label: "Stairs", call: "The Stairs" }, { route: ROOF, from: c0.s - 6, to: landing, label: "Rooftops", call: "The Rooftops" }, { route: CANAL, from: canalFrom, to: canalTo, label: "Canal", call: "The Canal" }];

  const { rails, ramps, blocks, rail, ramp, block } = fitter(), r = rng(7);

  // Guardrail along the whole valley side of the hill road, broken where the road swings the other way.
  const hill = zones.hill;
  let from = -1, side = 0;
  for (let i = 30; i <= hill[1] - 14; i++) {
    const p = main.samples[i], open = Math.abs(p.heading) < 0.12 ? side || 1 : p.heading > 0 ? -1 : 1;
    if (open !== side || i === hill[1] - 14) { if (from >= 0 && i - from > 20) rail("guard", from, i - 5, side * (p.half + 0.95), 0.72); from = i + 5; side = open; }
  }
  ramp(150, 2); ramp(330, -2); ramp(505, 1.8); ramp(690, -1.6); ramp(790, 1.4);
  for (const [s, lat] of [[214, 1.8], [447, -2.4], [612, 2.2], [742, -2.2]] as const) block("barrier", s, lat, 0);

  for (const s of [town0 + 20, town0 + 150, town0 + 245, town0 + 385]) { rail("ledge", s, s + 16, 5.5, 0.48); }
  rail("rail", town0 + 52, town0 + 78, -5.3, 0.62); rail("rail", town0 + 262, town0 + 292, -5.4, 0.62); rail("rail", town0 + 400, town0 + 432, -5.4, 0.62);
  for (const s of [town0 + 108, town0 + 205, town0 + 330, town0 + 455]) block("table", s, 5.8 * (r() < 0.5 ? 1 : -1));
  block("bin", town0 + 60, 6); block("hydrant", town0 + 140, -5.6); block("crate", town0 + 232, -5.6); block("crate", town0 + 234, -5.9); block("planter", town0 + 320, 5.6);
  for (const s of [town0 + 33, town0 + 172, town0 + 178, town0 + 300]) block(r() < 0.3 ? "covered" : "car", s, -3.35);

  for (const f of [0.14, 0.42, 0.7]) rail("rail", stairs.length * f, stairs.length * f + 26, f === 0.42 ? 1.5 : -1.5, 0.66, 1);

  crosses.forEach((c, i) => {
    // The crossing's far edge is the lip that throws you off when you're fast.
    if (i !== ROOF_FROM) ramp(c.s + c.len - 5, i % 2 ? -2.4 : 2.4, 1.5, 4, 0.7);
    const b0 = c.s + c.len;
    rail(i % 2 ? "ledge" : "rail", b0 + 14, b0 + 40, -6.4, i % 2 ? 0.48 : 0.62);
    rail(i % 2 ? "rail" : "ledge", b0 + 34, b0 + 58, 6.4, i % 2 ? 0.62 : 0.48);
    for (let k = 0; k < 6; k++) if (r() < 0.62) block(r() < 0.12 ? "covered" : "car", b0 + 12 + k * 10, 4.35);
    if (r() < 0.7) block("car", b0 + 48, -4.35);
    if (r() < 0.6) block("bin", b0 + 62, -7.2); if (r() < 0.6) block("hydrant", b0 + 8, 6.2);
  });
  for (let i = 0; i < ROOFS; i++) { const s0 = i * (BLOCK + CROSSING) + CROSSING + SWING; rail("pipe", s0 + 14, s0 + 52, i % 2 ? 2.2 : -2.2, 0.5, 2); ramp(s0 + 63, i % 2 ? -1 : 1, 1.8, 4, 0.7, 2, "steel"); }

  for (const s of [mk + 150, mk + 200, mk + 250]) { rail("bench", s, s + 13, 7.6, 0.5); rail("ledge", s + 22, s + 40, -7.4, 0.48); }
  for (const s of [mk + 60, mk + 168, mk + 215, mk + 330, mk + 420]) block("table", s, (r() < 0.5 ? -1 : 1) * 8);
  for (const s of [mk + 176, mk + 190, mk + 232, mk + 262]) block(r() < 0.2 ? "covered" : "car", s, 5);
  ramp(mk + 185, -2); ramp(mk + 350, 2, 1.6, 3.6, 0.9);
  rail("pipe", canal.length * 0.2, canal.length * 0.2 + 34, 0, 0.55, 3); rail("pipe", canal.length * 0.55, canal.length * 0.55 + 40, 0, 0.55, 3);
  ramp(canal.length * 0.47, 0, 1.7, 3.6, 0.9, 3, "steel");

  const [t0, t1] = zones.tunnel;
  rail("rail", t0 + 16, t0 + 52, -6.3, 0.62); rail("rail", t0 + 84, t0 + 124, 6.3, 0.62);
  for (const [s, lat] of [[t0 + 40, 2.6], [t0 + 70, -2.6], [t0 + 108, 2.2]] as const) block("barrier", s, lat);
  ramp(t1 - 20, 0, 1.8, 4, 0.9, 0, "steel");
  const pier = zones.pier[0] + 118, finish = main.length - 95;
  rail("ledge", pier + 20, pier + 62, -7.6, 0.5); rail("ledge", pier + 90, pier + 140, 7.6, 0.5); rail("pipe", pier + 74, pier + 104, 0, 0.55);
  ramp(pier + 58, 1.8, 1.8, 4, 0.95); ramp(pier + 128, -2, 1.8, 4, 0.95);
  for (const [s, lat] of [[pier + 30, 3.4], [pier + 86, -4.2], [pier + 88, -4.8], [pier + 150, 4]] as const) block("crate", s, lat);
  return assemble({ field: [1.07, 1, 0.96],
    routes, forks, rails, ramps, blocks, crosses, gaps, finish, styles: { stairs: { ground: "stairs" }, roof: { ground: "roof", run: 20 }, canal: { ground: "canal", run: 20 } },
    roles: { [ROOF]: { beside: true, lip: true }, [CANAL]: { bowl: { depth: 2.1, wall: 0.45, narrow: [3.4, 5.2] }, under: true } },
    // The quay is stone, the pier after it planks.
    patches: [{ route: 0, s0: zones.pier[0] + 60, s1: main.length + 99, kind: "wood" }],
    traffic: { from: 170, to: zones.tunnel[1] - 10, count: 11 },
    lids: [{ route: 0, from: zones.tunnel[0], to: zones.tunnel[1], h: 5.4 }],
    air: (s) => ({ sea: smooth(zones.pier[0] - 160, zones.pier[0] + 60, s), tunnel: smooth(zones.tunnel[0] - 8, zones.tunnel[0] + 12, s) * smooth(zones.tunnel[1] + 8, zones.tunnel[1] - 12, s) }),
  });
}

