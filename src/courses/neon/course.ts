import { assemble, type Course, fitter, type Fork, type Gap, level, type Lid } from "../../sim/course";
import { mix, smooth } from "../../sim/math";
import { drawRoute, threadRoute } from "../../sim/route";

export const ROOFS = 1, METRO = 2, ARCADE = 3;
/** Metres along the metro where the stairs begin, where the platform begins and ends, and where the way is back at the street. */
export const STATION = (n: number): [number, number, number, number] => [33, 80, n - 120, n - 30];
/** Up to here the station is high enough to jump in. */
export const TALL = 162;
/** Where the flyover is broken off, and where the avenue ends in the air. */
export const BREAK = 732, LEAP = 2224;

type Size = [number, number, number, boolean];
export function buildCourse(): Course {
  const main = drawRoute("road", 0, [
    { len: 96, grade: 0.05, half: 5, walk: 1.6, zone: "deck" }, { len: 220, turn: 450, grade: 0.07, bank: 9, half: 5, walk: 0.5, zone: "spiral" }, { len: 96, grade: 0.07, half: 4.8, walk: 1.6, zone: "lower" },
    { len: 60, grade: 0.09, half: 6, walk: 0.9, zone: "express" }, { len: 200, turn: -100, grade: 0.085, bank: 4 }, { len: 60, grade: 0.09 }, { len: 12, grade: 0.2 }, { len: 60, grade: 0.09 }, { len: 130, turn: 62, grade: 0.085, bank: 4 }, { len: 70, grade: 0.08 },
    { len: 70, grade: 0.15, half: 3.8, walk: 1.5, zone: "lanes" }, { len: 46, turn: -75, grade: 0.09 }, { len: 76, grade: 0.16 }, { len: 42, turn: 60, grade: 0.09 }, { len: 78, grade: 0.165 }, { len: 48, turn: -80, grade: 0.09 }, { len: 70, grade: 0.155 }, { len: 40, turn: 45, grade: 0.1 }, { len: 60, grade: 0.12 },
    { len: 140, grade: 0.085, half: 8, walk: 3.4, zone: "avenue" }, { len: 110, turn: 40, grade: 0.08 }, { len: 160, grade: 0.09 }, { len: 110, turn: -50, grade: 0.08 }, { len: 130, grade: 0.085 },
    { len: 40, grade: 0.05, half: 6.5, walk: 2, zone: "dive" }, { len: 14, grade: 0.25 }, { len: 110, grade: 0.17 }, { len: 80, turn: -60, grade: 0.1 },
    { len: 290, grade: 0.05, half: 8, walk: 3, zone: "plaza" }, { len: 70, grade: 0.002 },
  ]);
  level(main, main.length, 3);
  const at = (s: number, lat: number) => main.point(s, lat, { x: 0, y: 0, z: 0 }), Y = (s: number) => main.height(s), forks: Fork[] = [], gaps: Gap[] = [{ route: 0, from: BREAK, to: BREAK + 12, drop: 7 }, { route: 0, from: LEAP, to: LEAP + 14, drop: 8 }];
  /** Rail ends, places and slopes as pairs of metres and height, joined by straight lines. */
  const through = (k: [number, number][]) => (s: number) => { let i = 1; while (i < k.length - 1 && k[i][0] < s) i++; const [a, b] = [k[i - 1], k[i]]; return mix(a[1], b[1], (s - a[0]) / (b[0] - a[0])); };

  // Over the roofs, cutting straight across the bends of the lanes below.
  const r0 = 948, r1 = 1492, holes = [[92, 10], [178, 10], [262, 13.5], [346, 10]] as const, P = (x: number, z: number) => ({ x, z });
  const roof = threadRoute("roofs", [at(r0, -3.4), at(r0 + 24, -6.6), at(r0 + 54, -14), P(431, -636), P(443, -690), P(441, -738), P(426, -790), P(408, -840), at(r1 - 74, -15.5), at(r1 - 42, -9), at(r1 - 20, -4.6), at(r1, -2)],
    (_, s, n) => { const k: [number, number][] = [[0, Y(r0)], [24, Y(r0 + 24)]], falls = [2.4, 2.7, 2.7, 2.7], slopes = [0.06, 0.1, 0.138, 0.165]; let y = k[1][1], from = 24; holes.forEach(([h, wide], i) => { y -= (h - from) * slopes[i]; k.push([h, y]); y -= falls[i]; k.push([h + wide, y]); from = h + wide; }); k.push([n - 62, Y(r1 - 57) + 0.36], [n - 48, Y(r1 - 45) + 0.32], [n - 34, Y(r1 - 32) + 0.24], [n - 14, Y(r1 - 14)], [n, Y(r1)]); return through(k)(s); },
    (t) => mix(2.8, 4.6, smooth(0.03, 0.13, t) * smooth(0.99, 0.88, t)), "roofs");
  for (const [h, wide] of holes) gaps.push({ route: ROOFS, from: h, to: h + wide, drop: 7 });
  forks.push({ route: ROOFS, from: r0, to: r1, label: "Rooftops", call: "The Rooftops" });

  // Down into the metro under the pavement, along the platform, and up a long open cut back to the avenue.
  const m0 = 1552, m1 = 1908;
  const metro = threadRoute("metro", [at(m0, 5.8), at(m0 + 20, 8.4), at(m0 + 44, 13.2), at(m0 + 74, 15.4), at(m0 + 110, 15.4), at(m0 + 180, 15), at(m0 + 240, 15), at(m1 - 68, 15), at(m1 - 42, 13), at(m1 - 20, 8.8), at(m1, 5.8)],
    (_, s, n) => { const y = (q: number) => Y(m0 + (q * (m1 - m0)) / n), [a, b, c, d] = STATION(n); return through([[0, Y(m0)], [a, y(a)], [b, y(b) - 7.8], [c, y(c) - 5.1], [d, y(d)], [n, Y(m1)]])(s); }, (t) => mix(2.6, 4.2, smooth(0.17, 0.25, t) * smooth(0.92, 0.8, t)), "metro");
  forks.push({ route: METRO, from: m0, to: m1, label: "Metro", call: "The Metro" });

  // Through a covered arcade to the river.
  const a0 = 2296, a1 = 2560;
  const arcade = threadRoute("arcade", [at(a0, -4), at(a0 + 24, -7.4), at(a0 + 52, -15.6), at(a0 + 88, -25), at(a0 + 132, -29), at(a1 - 86, -27), at(a1 - 44, -17), at(a1 - 20, -9), at(a1, -5)], (_, s, n) => through([[0, Y(a0)], [20, Y(a0 + 20)], [n - 20, Y(a1 - 20)], [n, Y(a1)]])(s), (t) => mix(2.4, 5, smooth(0.05, 0.2, t) * smooth(0.97, 0.82, t)), "arcade");
  forks.push({ route: ARCADE, from: a0, to: a1, label: "Arcade", call: "The Arcade" });

  const lids: Lid[] = [{ route: 0, from: 106, to: 316, h: 4.1 }, { route: 0, from: 316, to: 411, h: 3.4 }, { route: METRO, from: STATION(metro.length)[1] - 2, to: TALL, h: 5.4 }, { route: METRO, from: TALL, to: STATION(metro.length)[2], h: 3.75 }, { route: ARCADE, from: 34, to: arcade.length - 32, h: 6 }];
  const { rails, ramps, blocks, rail, ramp, block } = fitter(), stall: Size = [1.1, 0.75, 2.1, false], tram: Size = [9, 1.3, 3.3, false], cone: Size = [0.25, 0.25, 0.6, true], cart: Size = [0.9, 0.5, 1.25, false];
  // Rails start about 50 m after a ramp and close to its line: a popped jump lands 38 to 46 m on, and nobody steers in the air.
  // The car park: a kicker on the top deck, then the outer and the inner wall of the spiral in turn.
  rail("ledge", 44, 64, -5.7, 0.48); block("car", 56, 4.3); ramp(74, 2, 1.7, 3.6, 0.8, 0, "steel");
  rail("rail", 126, 152, 4.2, 0.62); rail("ledge", 174, 196, -4.3, 0.48); block("barrier", 210, -1.6); rail("rail", 222, 248, 4.2, 0.62); ramp(262, 0.8, 1.7, 3.4, 0.7);
  rail("bench", 312, 332, -2.4, 0.5); block("covered", 338, 4); ramp(346, -1.4, 1.7, 3.6, 0.85); block("car", 372, 4.2); rail("ledge", 384, 407, -2.4, 0.48); block("bin", 398, 5.4);
  // The flyover: guard rails outside, road works in the lanes, and the end of the road.
  for (const [a, b, e] of [[424, 468, 1], [500, 590, 1], [640, 700, -1], [764, 806, 1], [822, 892, -1], [918, 1000, 1]] as const) rail("guard", a, b, e * 6.95, 0.72);
  for (const [i, lat] of [-5.4, -4.7, -4].entries()) block("cone", 450 + i * 6, lat, 0, 0, cone); block("barrier", 470, -3.2); ramp(486, 1.6); rail("pipe", 541, 569, 2, 0.55); block("barrier", 548, -3.2);
  ramp(604, -1.8); rail("pipe", 655, 688, -1.2, 0.55); for (const [i, lat] of [5.6, 4.8, 4].entries()) block("cone", 646 + i * 6, lat, 0, 0, cone); block("barrier", 666, 3.2); block("barrier", 669, 4.8); for (const lat of [-3.1, 0, 3.1]) ramp(BREAK - 4.2, lat, 1.6, 4, 0.8, 0, "steel");
  rail("rail", 784, 814, 0.4, 0.62); block("barrier", 832, -3.4); ramp(842, 2, 1.7, 3.8, 0.95); block("barrier", 884, 5.3); rail("rail", 896, 926, 0.2, 0.62); rail("pipe", 962, 992, 2.2, 0.55);
  // The lanes: rails along the kerb at the outside of every bend, a kicker off every flat, food stalls between.
  ramp(1018, 1.4, 1.5, 3.2, 0.7); block("stall", 1046, -4.6, 0, 0, stall); block("crate", 1056, 4.4); block("crate", 1057.2, 4.7); rail("rail", 1072, 1100, 3, 0.62); block("scooter", 1122, -4.5, 0, 0, [0.95, 0.4, 1.1, false]);
  ramp(1130, -1.4, 1.5, 3.2, 0.7); block("stall", 1160, 4.5, 0, 0, stall); rail("rail", 1182, 1210, -3, 0.62); block("bin", 1222, 4.6); block("table", 1230, -4.5);
  rail("ledge", 1240, 1264, 2.7, 0.48); ramp(1286, 0.6, 1.5, 3.2, 0.7); block("stall", 1290, -4.4, 0, 0, stall); block("crate", 1312, 4.5); block("crate", 1313, 4.8); rail("rail", 1338, 1362, 2.6, 0.62);
  block("scooter", 1366, -4.5, 0, 0, [0.95, 0.4, 1.1, false]); ramp(1376, -0.6, 1.5, 3.2, 0.7); block("stall", 1398, 4.5, 0, 0, stall); rail("rail", 1428, 1454, -2.7, 0.62); block("table", 1444, 4.5); ramp(1466, 2, 1.5, 3.2, 0.7); rail("bench", 1512, 1532, -2.7, 0.5);
  // The avenue: taxis, trams at their stops, and long ledges by the kerb.
  rail("ledge", 1556, 1586, -7.2, 0.48); ramp(1588, 5.4, 1.8, 4, 0.9); block("tram", 1640, -5.6, 0, 0, tram); rail("rail", 1639, 1665, 7.2, 0.62); block("car", 1692, 6.8); rail("ledge", 1688, 1720, -7.2, 0.48);
  ramp(1738, -5.2, 1.8, 4, 0.9); block("car", 1750, 6.8); rail("rail", 1790, 1816, -7.2, 0.62); block("tram", 1814, 5.6, 0, 0, tram); rail("ledge", 1840, 1866, 7.2, 0.48); ramp(1868, -5.4, 1.8, 4, 0.9);
  rail("rail", 1928, 1958, -7.2, 0.62); rail("ledge", 1932, 1966, 7.2, 0.48); ramp(1986, -6, 1.8, 4, 0.9); rail("rail", 2036, 2062, -6.6, 0.62); ramp(2084, 5.2, 1.8, 4, 0.9); block("tram", 2124, -5.8, 0, 0, tram); rail("ledge", 2136, 2166, 7, 0.48); block("bin", 2150, -9.6);
  // The leap, the dive and the riverside.
  rail("pipe", 2188, 2210, 3.2, 0.55); for (const lat of [-3.2, 0, 3.2]) ramp(LEAP - 4.2, lat, 1.6, 4, 0.8, 0, "steel");
  rail("guard", 2262, 2290, 7.6, 0.72); rail("rail", 2302, 2336, 5.4, 0.62); ramp(2360, -2, 1.8, 3.8, 0.9); rail("ledge", 2412, 2442, 1.6, 0.48);
  ramp(2458, -3, 1.8, 4, 0.95); block("planter", 2492, 3.4, Math.PI / 2); rail("pipe", 2509, 2543, -2, 0.55); ramp(2556, 3.2, 1.8, 4, 0.95); rail("ledge", 2582, 2614, -7, 0.5); rail("ledge", 2607, 2636, 5, 0.5); ramp(2644, 0, 2, 4, 0.95); rail("ledge", 2694, 2712, 1.6, 0.5);

  for (const [i, [h]] of holes.entries()) { const e = i % 2 ? -1 : 1; rail("pipe", h + 47, h + 75, e * 1.6 - 0.6, 0.5, ROOFS); rail("rail", h + 50, h + 70, -e * 3.4, 0.62, ROOFS); }
  for (const [i, [h]] of holes.entries()) ramp(h - 4.4, [-1.4, 1.4, -1.4, 0][i], 2.2, 4.2, 1, ROOFS, "steel");
  rail("ledge", 46, 76, -2.9, 0.48, ROOFS); rail("rail", 44, 72, 2.6, 0.62, ROOFS); rail("pipe", 428, 462, 0.8, 0.5, ROOFS);
  const [, m3, m4] = STATION(metro.length); rail("rail", 36, m3 - 4, 1.6, 0.66, METRO); ramp(m3 + 12, 0.8, 1.6, 3.4, 0.8, METRO, "steel"); block("cart", m3 + 34, -2.6, 0, METRO, cart); rail("ledge", m3 + 62, m3 + 92, -0.4, 0.48, METRO); block("vending", m3 + 78, 3.6, 0, METRO, [0.45, 0.6, 1.9, false]); block("cart", m3 + 104, 1.6, 0, METRO, cart);
  rail("rail", m4 - 34, m4 + 16, -1.2, 0.62, METRO); ramp(m4 + 32, 0, 1.8, 3.6, 0.95, METRO, "steel"); rail("ledge", m4 + 78, m4 + 102, 1.2, 0.48, METRO);
  rail("ledge", 34, 58, 3.4, 0.48, ARCADE); rail("bench", 40, 66, -0.6, 0.5, ARCADE); ramp(74, 0.6, 2, 3.8, 1.05, ARCADE); block("planter", 84, 3.9, 0, ARCADE); block("wet", 110, -3.4, 0, ARCADE, cone); rail("bench", 124, 146, 1.6, 0.5, ARCADE); rail("rail", 122, 146, -2.4, 0.62, ARCADE); ramp(152, -0.4, 2, 3.8, 1.05, ARCADE); block("planter", 176, 3.2, 0, ARCADE); rail("ledge", 203, 236, -1.6, 0.48, ARCADE);
  return assemble({ field: [1.085, 1.065, 1.08], lids, routes: [main, roof, metro, arcade], forks, gaps, rails, ramps, blocks, finish: main.length - 70, crosses: [1668, 1910, 1992].map((s) => ({ s, len: 15 })),
    styles: { deck: { ground: "road", kerb: 0 }, lower: { ground: "road", kerb: 0 }, express: { ground: "road", run: 18 }, dive: { ground: "road", run: 18 }, roofs: { ground: "roof", run: 18.5, top: 0.85 }, metro: { ground: "stone", run: 29 }, arcade: { ground: "stone", grip: 0.94, run: 24 } },
    roles: { [ROOFS]: { lip: true }, [METRO]: { under: true } },
    traffic: { from: 1682.5, to: 1992.5, count: 6, streets: true }, air: (s) => ({ sea: 0.6 * smooth(2300, 2500, s), tunnel: smooth(92, 106, s) * smooth(414, 404, s) }) });
}
