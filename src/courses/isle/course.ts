import { assemble, type Course, fitter, type Fork, type Gap, level } from "../../sim/course";
import { clamp, mix, smooth } from "../../sim/math";
import { drawRoute, type Leg, type Route, threadRoute } from "../../sim/route";

export const ROOFS = 1, STAIRS = 2, WATER = 3;
const LEGS: Leg[] = [
  // Along the ridge, with the sea on both sides.
  { len: 60, grade: 0.07, half: 4.4, walk: 0.9, zone: "ridge" }, { len: 80, turn: 78, grade: 0.1 }, { len: 60, grade: 0.12 }, { len: 125, turn: -142, grade: 0.095 }, { len: 90, grade: 0.12 }, { len: 100, turn: 108, grade: 0.1 }, { len: 60, grade: 0.085 },
  // White lanes, between houses.
  { len: 60, turn: -60, grade: 0.09, half: 3.7, walk: 0.9, zone: "village" }, { len: 65, grade: 0.12 }, { len: 80, turn: -86, grade: 0.11 }, { len: 65, grade: 0.12 }, { len: 64, turn: 74, grade: 0.1 }, { len: 70, grade: 0.09 },
  // Cut into the wall of the crater.
  { len: 70, turn: -64, grade: 0.09, half: 4.6, walk: 0.8, zone: "cliff" }, { len: 80, grade: 0.11 }, { len: 90, turn: 70, grade: 0.09 }, { len: 90, turn: -92, grade: 0.09 }, { len: 100, grade: 0.11 },
  // Down through the steep town.
  { len: 55, grade: 0.14, half: 4.2, walk: 1, zone: "steep" }, { len: 88, turn: 90, grade: 0.1 }, { len: 52, grade: 0.165 }, { len: 14, grade: 0.02 }, { len: 110, turn: -156, grade: 0.1 }, { len: 70, grade: 0.165 }, { len: 14, grade: 0.02 }, { len: 90, turn: 100, grade: 0.11 }, { len: 55, grade: 0.15 },
  // Fish market, harbour and the long wall out to the light.
  { len: 75, turn: -76, grade: 0.045, half: 5.4, walk: 2.2, zone: "market" }, { len: 110, grade: 0.03 }, { len: 66, turn: -60, grade: 0.02, half: 5, walk: 1.8, zone: "quay" }, { len: 60, grade: 0.01 }, { len: 70, turn: 26, grade: 0.01, half: 4.4, walk: 1.2, zone: "mole" }, { len: 235, turn: -24, grade: 0.01 },
];
/** Where every part begins, in metres along the road. The scenery uses the same numbers. */
export const AT: Record<string, number> = {}; export const LEG: number[] = [];
/** The flights of the long stair, in metres along it, one after the other with a landing between. What is ridden, what is drawn and what stands there all come from this list. */
export const flights = (n: number): [number, number][] => { const to = n - 26, share = [32, 60, 42, 66, 45], rest = [9, 15, 16, 9], sum = share.reduce((a, b) => a + b, 0), all = to - 18 - rest.reduce((a, b) => a + b, 0); let s = 18; return share.map((k, i) => { const a = s, b = a + (all * k) / sum; s = b + (rest[i] ?? 0); return [a, b]; }); };
{ let s = 0, z = ""; for (const l of LEGS) { if (l.zone && l.zone !== z) AT[(z = l.zone)] = s; LEG.push(s); s += l.len; } AT.end = s; }


const xz = (r: Route, s: number): [number, number] => [r.near(s).x, r.near(s).z];
const at = (r: Route, s: number, lat: number) => r.point(s, lat, { x: 0, y: 0, z: 0 });
/** Places beside a straight line from a to b: how far along it, 0 to 1, and how many metres to the right. */
const beside = (a: { x: number; z: number }, b: { x: number; z: number }, k: [number, number][]) => { const dx = b.x - a.x, dz = b.z - a.z, d = Math.hypot(dx, dz); return k.map(([t, l]) => ({ x: a.x + dx * t - (dz / d) * l, y: 0, z: a.z + dz * t + (dx / d) * l })); };
/** Rounds off a bent line: points every 3 m, each the mean of those within `R` metres. Both ends stay where they are and keep their direction. */
const round = (p: { x: number; z: number }[], R: number) => {
  const q: { x: number; y: number; z: number }[] = []; p.forEach((a, i) => { const b = p[i + 1]; if (!b) { q.push({ x: a.x, y: 0, z: a.z }); return; } const n = Math.max(1, Math.round(Math.hypot(b.x - a.x, b.z - a.z) / 3)); for (let k = 0; k < n; k++) q.push({ x: mix(a.x, b.x, k / n), y: 0, z: mix(a.z, b.z, k / n) }); });
  const e = q.length - 1, w = Math.round(R / 3), get = (i: number) => { const m = i < 0 ? 0 : i > e ? e : -1; if (m < 0) return q[i]; const c = q[m], o = q[clamp(2 * m - i, 0, e)]; return { x: 2 * c.x - o.x, z: 2 * c.z - o.z }; };
  return q.map((_, i) => { let x = 0, z = 0, sum = 0; for (let k = -w; k <= w; k++) { const u = 1 - Math.abs(k) / (w + 1), v = get(i + k); x += v.x * u; z += v.z * u; sum += u; } return { x: x / sum, y: 0, z: z / sum }; });
};
/** A height for every metre through given places, straight in between. Two places at the same metre make a step. */
const line = (k: [number, number][]) => (s: number) => { let i = 0; while (i < k.length - 2 && s >= k[i + 1][0]) i++; const [a, b] = [k[i], k[i + 1]]; return b[0] === a[0] ? b[1] : mix(a[1], b[1], clamp((s - a[0]) / (b[0] - a[0]), 0, 1)); };

/** How the stair and the channel swing away from the straight line between their ends: how far along it and how far to the right. */
const STAIR: [number, number][] = [[0.24, -62], [0.4, -80], [0.55, -62], [0.68, -52]], COVE: [number, number][] = [[0.18, -23], [0.34, -29], [0.5, -23], [0.64, -10]];

export function buildCourse(): Course {
  const main = drawRoute("road", 0, LEGS); level(main, main.length, 2.1);
  const { rails, ramps, blocks, rail, ramp, block } = fitter(), { village, cliff, steep, market, quay, mole } = AT, S = (i: number, d = 0) => LEG[i] + d;
  /** Opens a square beside the road. */
  const open = (from: number, to: number, side: 1 | -1, w: number, ease = 9, last = ease) => { for (let i = Math.ceil(from); i <= to; i++) { const k = smooth(from, from + ease, i) * smooth(to, to - last, i), p = main.samples[i]; if (side > 0) p.walkR = mix(p.walkR, w, k); else p.walkL = mix(p.walkL, w, k); } };

  // Flat roofs inside the first bend of the village, over the lane, and down into a square.
  const r0 = village + 60, r1 = village + 352;
  open(village + 22, village + 112, 1, 9, 34); open(r1 - 30, r1 + 70, 1, 13, 30);
  open(r0 - 16, r0 + 44, -1, 4.6, 12);
  // It turns before the second gap, then runs dead straight over the lane until well after the landing: nobody can steer in the air.
  const roofAt = (k: [number, number][]) => k.map(([d, lat]) => at(main, r0 + d, lat)), A = at(main, r0 + 100, -16.6), B = at(main, r0 + 182, 15.6);
  const rp = round([...roofAt([[0, -3.4], [11, -5.8], [25, -9.2], [46, -13.4], [72, -16]]), A, ...beside(A, B, [[0.3, 0], [0.62, 0]]), B, ...roofAt([[206, 17], [230, 16.4], [250, 13.4], [272, 11], [r1 - r0, 8.6]])], 15); let roof = threadRoute("roofs", rp, () => 0, () => 3, "roofs");
  const L1 = roof.length, y0 = main.height(r0), end = main.height(r1) + 5.4, G = [72, 80, 122, 130, 194, 202], fall = 0.1;
  const flat = (y: number, a: number, b: number): [number, number][] => [[a, y], [b, y - (b - a) * fall]], t0 = y0 + 0.9, need = t0 - end - fall * (G[0] - 50 + G[2] - G[1] + G[4] - G[3] + L1 - G[5]), steps = [0.36, 0.3, 0.34].map((k) => k * need);
  let y = t0; const hs: [number, number][] = [[0, y0], [10, main.height(r0 + 9.6) + 0.04], [27, main.height(r0 + 24.8) + 0.2], [50, y]]; for (const [a, b] of [[50, G[0]], [G[1], G[2]], [G[3], G[4]], [G[5], L1]]) { if (a > 50) y -= steps.shift()!; hs.push(...flat(y, a, b)); y -= (b - a) * fall; }
  const roofY = line(hs); roof = threadRoute("roofs", rp, (_, s) => roofY(s), (t) => mix(2.6, 4.4, smooth(0.02, 0.1, t)) + 2 * smooth(0.22, 0.3, t) * smooth(0.95, 0.84, t), "roofs");
  // From where the way up is a wall, the lane ends at its foot.
  for (let i = 8; i < 60; i += 0.4) { const v = roof.point(i, roof.near(i).half, { x: 0, y: 0, z: 0 }), q = main.locate(v.x, v.z); if (v.y - main.height(q.s) > 0.6) for (const p of [main.samples[Math.floor(q.s)], main.samples[Math.ceil(q.s)]]) p.walkL = clamp(-q.lat - p.half - 0.05, 0, 0.9); }
  const gaps: Gap[] = [[G[0], G[1]], [G[2], G[3]], [G[4], G[5]]].map(([from, to]) => ({ route: ROOFS, from, to }));

  // Whoever misses a jump lands in a court beside the lane.
  for (const g of gaps) { const a = main.locate(...xz(roof, g.from)), b = main.locate(...xz(roof, g.to)), side = a.lat + b.lat > 0 ? 1 : -1, far = Math.max(Math.abs(a.lat), Math.abs(b.lat)); if (far > 13) open(a.s - 12, b.s + 36, side, far + 4.5, 12, 32); else for (const k of [1, -1] as const) open(a.s - 14, b.s + 22, k, k * a.lat > 0 ? Math.abs(a.lat) + 4 : 5.5, 10); }

  // The long stair: straight on where the street swings away to the right.
  const s0 = steep + 28, s1 = S(26, 34);
  const sp = round([...[[0, -3], [16, -5.9], [36, -10.8]].map(([d, l]) => at(main, s0 + d, l)), ...beside(at(main, s0, 0), at(main, s1, 0), STAIR), ...[[-64, -30], [-40, -14.5], [-20, -6.6], [0, -3]].map(([d, l]) => at(main, s1 + d, l))], 21);
  let stairs = threadRoute("stairs", sp, () => 0, () => 3, "stairs"); const n = stairs.length, F = flights(n), sum = F.reduce((q, [a, b]) => q + b - a, 0), ease = 0.02, top = F[0][0], foot = F[4][1], y2 = main.height(s0 + top - 1.5) + 0.03, y3 = main.height(s1 - n + foot) + 0.05, steepness = (y2 - y3 - ease * (foot - top - sum)) / sum;
  const sh: [number, number][] = [[0, main.height(s0)], [7, main.height(s0 + 6.6) + 0.03]]; { let h = y2; for (const [i, [a, b]] of F.entries()) { sh.push([a, h]); h -= (b - a) * steepness; sh.push([b, h]); if (F[i + 1]) h -= (F[i + 1][0] - b) * ease; } }
  const stairLine = line(sh), stairY = (s: number) => (s > foot ? mix(y3, main.height(s1 - n + s), smooth(foot, foot + 8, s)) : stairLine(s)); stairs = threadRoute("stairs", sp, (_, s) => stairY(s), (t) => mix(2.4, 3.3, smooth(0, 0.12, t) * smooth(1, 0.9, t)) + 1.5 * smooth(F[2][1] - 5, F[2][1] + 3, t * n) * smooth(F[3][0] + 5, F[3][0] - 3, t * n), "stairs");
  // An alley cuts through its second landing.
  const alley = F[1][1] + 3; gaps.push({ route: STAIRS, from: alley, to: alley + 8, drop: 3.2 });

  // An old water channel, on arches across the cove and through the rock on its far side.
  const w0 = cliff + 78, w1 = cliff + 384, wp = round([...[[0, -3.4], [20, -8.4]].map(([d, l]) => at(main, w0 + d, l)), ...beside(at(main, w0, 0), at(main, w1, 0), COVE), ...[[-52, -13], [-38, -9.6], [-20, -6], [0, -3]].map(([d, l]) => at(main, w1 + d, l))], 24);
  const wn = threadRoute("w", wp, () => 0, () => 3, "").length, wa = main.height(w0), beam = (d: number) => main.height(w1 - d), waterY = line([[0, wa], [10, wa - 1], [66, wa - 14.5], [wn - 52, beam(52) - 1.3], [wn - 26, beam(26) - 0.7], [wn - 4, beam(4)], [wn, beam(0)]]), water = threadRoute("water", wp, (_, s) => waterY(s), (t) => mix(2.4, 2.9, smooth(0.02, 0.12, t) * smooth(0.98, 0.88, t)), "water");

  const routes = [main, roof, stairs, water];
  const forks: Fork[] = [{ route: ROOFS, from: r0, to: r1, label: "Roofs", call: "The Roofs", side: -1 }, { route: STAIRS, from: s0, to: s1, label: "Long stair", call: "The Long Stair", side: -1 }, { route: WATER, from: w0, to: w1, label: "Water channel", call: "The Water Channel", side: -1 }];

  // The ridge. Walls to grind stand on the outside of its bends.
  const donkey: [number, number, number, boolean] = [0.95, 0.42, 1.35, false], scooter: typeof donkey = [0.85, 0.35, 1.05, false], pot: typeof donkey = [0.36, 0.36, 0.7, true], barrel: typeof donkey = [0.36, 0.36, 0.9, false], fish: typeof donkey = [0.45, 0.6, 0.55, true];
  rail("ledge", S(1, 30), S(1, 58), -4.9, 0.5); ramp(S(2, 6), 1.8); block("donkey", S(2, 44), -2.7, 0.35, 0, donkey); rail("ledge", S(3, 34), S(3, 64), 4.9, 0.5); block("pot", S(3, 90), -3.6, 0, 0, pot);
  ramp(S(4, 8), -1.6); block("donkey", S(4, 48), 3.7, -0.3, 0, donkey); rail("rail", S(4, 56), S(4, 84), -4.8, 0.62); rail("ledge", S(5, 30), S(5, 62), -4.9, 0.5); ramp(S(5, 88), 0.4, 2, 4, 0.9); rail("ledge", S(6, 28), S(6, 56), 4.9, 0.5);
  // The village. Nothing throws you up where the lane goes under an arch or under the roofs.
  block("fountain", village + 51, 8.6, 0, 0, [1.7, 1.7, 0.85, false]); rail("bench", village + 14, village + 29, -4.1, 0.5); rail("ledge", S(8, 38), S(8, 60), 4.1, 0.48); block("pot", S(8, 20), 4, 0, 0, pot); block("table", S(9, 16), 3.4); block("pot", S(9, 30), 3.9, 0, 0, pot); rail("rail", S(9, 48), S(9, 72), -4.1, 0.62);
  block("scooter", S(10, 12), 3.9, 0.2, 0, scooter); ramp(S(10, 52), -1.3); rail("ledge", S(11, 20), S(11, 44), -4.1, 0.48); block("table", S(12, 0), -3.7); rail("ledge", S(12, 24), S(12, 52), -4.2, 0.5); block("pot", S(12, 38), 9, 0, 0, pot);
  // The road in the rock, with a sea wall on its open side.
  rail("ledge", S(13, 12), S(13, 44), -4.95, 0.52); ramp(S(14, 14), 2); rail("ledge", S(14, 82), S(15, 14), -4.95, 0.52); block("boulder", S(15, 14), 4.5, 0, 0, [0.8, 0.8, 0.9, false]); ramp(S(15, 40), -1.4); rail("ledge", S(15, 66), S(16, 10), -4.95, 0.52); rail("rail", S(16, 32), S(16, 60), 4.95, 0.62);
  ramp(S(17, 74), 0.6, 2, 4, 0.9);
  // Room to run wide where the channel comes back in, and where the street swings round into the town.
  open(S(17, 4), S(17, 62), 1, 2.6, 16); open(S(18, 48), S(19, 44), -1, 2.8, 12);
  open(S(12, 44), S(13, 16), -1, 2.5, 10); open(S(17, 86), S(18, 32), -1, 2.6, 14);
  // Down through the town: level crossings are lips.
  open(S(21, -6), S(21, 20), 1, 8); open(S(24, -6), S(24, 20), -1, 7);
  rail("ledge", S(19, 40), S(19, 68), 4.6, 0.48); rail("ledge", S(20, 6), S(20, 32), -4.6, 0.48); block("pot", S(20, 40), 4.2, 0, 0, pot); ramp(S(21, 6), -1.2, 1.5, 4, 0.7); rail("rail", S(22, 30), S(22, 58), 4.7, 0.62); block("table", S(22, 74), -4.4); rail("ledge", S(22, 84), S(22, 106), 4.7, 0.48);
  rail("rail", S(23, 10), S(23, 36), -4.7, 0.62); block("scooter", S(23, 40), 3.4, -0.1, 0, scooter); ramp(S(24, 5), 1, 1.5, 4, 0.7); rail("ledge", S(25, 22), S(25, 46), -4.7, 0.48); block("pot", S(26, 4), 4.3, 0, 0, pot); rail("ledge", S(26, 18), S(26, 42), 4.7, 0.48);
  // Fish market.
  rail("bench", S(27, 20), S(27, 34), 6.9, 0.5); block("fish", S(27, 42), 6.4, 0, 0, fish); block("fish", S(27, 44), 5.6, 0.4, 0, fish); ramp(S(28, 4), -1.8); rail("ledge", S(28, 22), S(28, 46), -6.8, 0.5); block("table", S(28, 40), 6.6); block("fish", S(28, 54), 4.4, 0.2, 0, fish); block("barrel", S(28, 66), -5, 0, 0, barrel); rail("bench", S(28, 72), S(28, 88), 6.8, 0.5); ramp(S(28, 88), 1.6);
  // Harbour and mole. The boats' way through the wall is jumped by everybody.
  const cut = mole + 132; rail("ledge", S(29, 14), S(29, 42), -6.1, 0.5); block("fish", S(29, 56), 4.6, 0, 0, fish); block("barrel", S(30, 4), 4.2, 0, 0, barrel); rail("pipe", S(30, 14), S(30, 42), -1.4, 0.55); rail("ledge", S(31, 10), S(31, 46), -5.1, 0.5); block("fish", S(31, 58), 3.4, 0.3, 0, fish); rail("ledge", S(32, 12), S(32, 40), 5.1, 0.5);
  // A broad ramp carries everybody over on the right. On the left a narrow one throws higher, onto a long boom; between them there is only the edge, and the boat's deck below it.
  ramps.push({ route: 0, s: cut - 5, lat: 2, half: 2.6, len: 5, h: 0.95, kind: "wood" }, { route: 0, s: cut - 6.5, lat: -3, half: 1.15, len: 6.5, h: 1.5, kind: "wood" }); gaps.push({ route: 0, from: cut, to: cut + 10, drop: 2.1 }); rail("pipe", cut + 12, cut + 48, -3, 1.15); rail("ledge", cut + 40, cut + 68, 5.1, 0.5); block("fish", cut + 62, 3.4, 0, 0, fish); void quay; void market;

  // Where a roof reaches over a wide court it stands on piers along the edge of the lane.
  for (let s = Math.ceil(r0 + 70); s < r1; s += 4.4) for (const side of [-1, 1] as const) { const p = main.near(s), wide = side < 0 ? p.walkL : p.walkR, lat = side * (p.half + 1.75), v = at(main, s, lat), q = roof.locate(v.x, v.z); if (wide > 3.4 && Math.abs(q.lat) < roof.near(q.s).half - 0.5 && q.s > 50 && !gaps.some((g) => g.route === ROOFS && q.s > g.from - 0.6 && q.s < g.to + 0.6)) block("pier", s, lat, 0, 0, [0.45, 0.45, 5, false]); }
  // The roofs: low walls to grind and planks before two of the gaps.
  rail("ledge", 51, 66, -2.4, 0.42, ROOFS); rail("pipe", G[1] + 10, G[1] + 28, 0, 0.5, ROOFS); rail("ledge", G[3] + 3, G[4] - 7, -6, 0.42, ROOFS); rail("ledge", G[5] + 3, G[5] + 18, -6, 0.42, ROOFS); rail("ledge", G[5] + 26, G[5] + 48, 2.9, 0.42, ROOFS); ramp(L1 - 6.2, 0.6, 1.7, 4, 0.7, ROOFS);
  // The stair: every flight has a play of its own. A handrail, a jump over the alley, tables on the landing, rails on both sides, a last ledge.
  rail("rail", F[0][0] + 6, F[0][1] - 1, 1.55, 0.66, STAIRS); rail("rail", F[1][0] + 5, F[1][0] + 34, -1.55, 0.66, STAIRS); ramp(alley - 4.2, 0, 3, 4, 0.75, STAIRS);
  for (const [s, l] of [[2, -3.3], [7, 3.4], [12, -3.4]] as const) block("table", F[2][1] + s, l, 0, STAIRS); rail("bench", F[2][0] + 6, F[2][0] + 26, 2.5, 0.5, STAIRS);
  for (const k of [-1, 1]) rail("rail", F[3][0] + 8, F[3][1] - 8, k * 1.6, 0.66, STAIRS); rail("ledge", F[4][0] + 8, F[4][1] - 8, -2.5, 0.46, STAIRS); block("pot", F[4][0] - 4, 2.7, 0, STAIRS, pot);
  // The channel.
  rail("pipe", 36, 60, 0, 0.5, WATER); rail("pipe", 84, 112, 0, 0.5, WATER); ramp(138, 0, 1.5, 3.4, 0.75, WATER); rail("pipe", 186, 214, 0, 0.5, WATER); ramp(236, 0, 1.5, 3.4, 0.7, WATER);
  const strip = [{ route: STAIRS, s0: top, s1: foot, lat: 0, half: 0.95, kind: "stone" as const }];
  return assemble({ field: [1.1, 1.13, 1.145],
    routes, forks, rails, ramps, blocks, gaps, patches: strip, finish: main.length - 62, traffic: { from: 110, to: cliff - 14, count: 3, along: 5, against: 3.5, small: true },
    styles: { ridge: { ground: "road", kerb: 0 }, village: { ground: "stone" }, cliff: { ground: "road", kerb: 0 }, steep: { ground: "stone" }, market: { ground: "stone" }, quay: { ground: "stone", run: 18 }, mole: { ground: "stone", run: 20 }, roofs: { ground: "roof", run: 20, top: 0.91 }, stairs: { ground: "stairs", top: 0.625 }, water: { ground: "canal", run: 60 } },
    roles: { [ROOFS]: { lip: true, beside: true }, [WATER]: { bowl: { depth: 1.3, wall: 0.5, narrow: [2.45, 2.8] } } },
    lids: [{ route: WATER, from: 71, to: 125, h: 3.7 }],
    air: (s) => ({ sea: mix(0.25, 1, smooth(steep + 300, quay, s)), tunnel: 0 }),
  });
}
