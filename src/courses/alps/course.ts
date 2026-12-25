import { assemble, type Course, fitter, type Fork, type Gap, level, type Patch } from "../../sim/course";
import { clamp, mix, smooth } from "../../sim/math";
import { drawRoute, type Leg, Route, threadRoute } from "../../sim/route";

export const DROP = 1, SHEDS = 2, CAVE = 3, BOB = 4;
/** Where the ice cave has its roof, in metres along it. */
export const ROOF: [number, number] = [118, 226];
/** Half length, half width, height, and whether they give way. */
const HEAP = [1.5, 0.9, 1, false] as [number, number, number, boolean], BARREL: typeof HEAP = [0.36, 0.36, 0.95, true], SLEDGE: typeof HEAP = [0.75, 0.4, 0.5, true], BUS: typeof HEAP = [4.6, 1.2, 2.9, false], MAN: typeof HEAP = [0.45, 0.45, 1.5, true];
/** Named places along the road, in metres. */
export interface Marks { [name: string]: number }
type Step = Leg & { at?: string };
const T = 150, HAIR = 62;
const LEGS: Step[] = [
  // From the hut on the saddle down between walls of snow.
  { len: 74, grade: 0.075, half: 5.4, walk: 1, zone: "pass" }, { at: "sweep1", len: 112, turn: 52, grade: 0.105, bank: 5 }, { len: 40, grade: 0.11 }, { at: "sweep2", len: 150, turn: -92, grade: 0.11, bank: 6 }, { len: 42, grade: 0.1 }, { at: "sweep3", len: 105, turn: 50, grade: 0.1, bank: 5 },
  { at: "balcony", len: 118, grade: 0.08, half: 5.6, zone: "balcony" }, { at: "turnoff", len: 82, turn: -85, grade: 0.085, bank: 5 },
  // Five legs across the slope and four hairpins between them.
  { at: "leg1", len: 84, grade: 0.1, half: 5.4, zone: "stack" }, { at: "hair1", len: HAIR, turn: T, grade: 0.075, half: 6.4, bank: 9 }, { at: "leg2", len: 90, grade: 0.1, half: 5.4 }, { at: "hair2", len: HAIR, turn: -T, grade: 0.075, half: 6.4, bank: 9 },
  { at: "leg3", len: 92, grade: 0.1, half: 5.4 }, { at: "hair3", len: HAIR, turn: T, grade: 0.075, half: 6.4, bank: 9 }, { at: "leg4", len: 88, grade: 0.1, half: 5.4 }, { at: "hair4", len: HAIR, turn: -T, grade: 0.075, half: 6.4, bank: 9 }, { at: "leg5", len: 62, grade: 0.105, half: 5.4 },
  { at: "swing", len: 62, turn: 30, grade: 0.1 }, { at: "gallery", len: 168, turn: 18, grade: 0.095, half: 5.2, walk: 0.8, zone: "gallery" }, { at: "out", len: 78, turn: 52, grade: 0.085, half: 5.2, walk: 1.2, zone: "village", bank: 4 },
  { at: "village", len: 56, grade: 0.07, walk: 2.4 }, { len: 58, turn: -52, grade: 0.06 }, { at: "square", len: 78, grade: 0.045, half: 5.6, walk: 2.6 }, { len: 60, turn: 58, grade: 0.06, half: 5, walk: 2.2 }, { len: 48, grade: 0.07 }, { len: 52, turn: -31, grade: 0.07 }, { at: "edge", len: 40, grade: 0.05, half: 5, walk: 1 },
  { at: "bridge", len: 54, grade: 0.03, half: 4.7, walk: 0.3, zone: "bridge" },
  { at: "larch", len: 60, grade: 0.09, half: 5.4, walk: 1, zone: "larch" }, { len: 124, turn: 52, grade: 0.12, bank: 6 }, { at: "mid", len: 46, grade: 0.12 }, { len: 146, turn: -98, grade: 0.12, bank: 7 }, { at: "low", len: 56, grade: 0.115 }, { len: 124, turn: 72, grade: 0.11, bank: 6 }, { at: "shore", len: 62, grade: 0.075 }, { len: 60, turn: -26, grade: 0.04, half: 7 },
  { at: "lake", len: 270, grade: 0, half: 9, walk: 0, zone: "lake" },
];
/** `portal` is where the roof of the gallery begins, exactly between two pieces of the street, as each has light of its own. */
export const MARKS: Marks = {}; { let s = 0; for (const l of LEGS) { if (l.at) MARKS[l.at] = s; s += l.len; } MARKS.portal = Math.floor(MARKS.gallery / 110) * 110; }

export function buildCourse(): Course {
  const main = drawRoute("road", 0, LEGS); level(main, main.length, 2.2);
  const M = MARKS, at = (s: number, lat: number) => main.point(s, lat, { x: 0, y: 0, z: 0 }), H = (s: number) => main.height(s);
  const wide = (a: number, b: number, n = 0.12) => (t: number) => mix(a, b, smooth(0.02, n, t) * smooth(0.98, 1 - n, t));

  // Straight down the slope inside the second hairpin, and off a lip beside the road below. It ends over a wide shoulder of snow, so that nothing of it stands on the asphalt.
  const d0 = M.hair2 - 62, d1 = M.leg3 + 62, mid = (a: { x: number; z: number }, b: typeof a, k: number) => ({ x: mix(a.x, b.x, k), z: mix(a.z, b.z, k) }), u0 = at(d0 + 42, -14), u1 = at(d1 - 40, -18), drop = threadRoute("drop", [at(d0, -3.4), at(d0 + 14, -5), at(d0 + 32, -8.4), u0, mid(u0, u1, 0.5), u1, at(d1 - 18, -13.4), at(d1, -9)],
    (_, s, n) => { const y1 = H(d1) + 4.4, k = smooth(24, n - 12, s); return mix(H(d0 + Math.min(s, 30)) + 0.22 * smooth(11, 19, s), y1 - 0.5, k) + 0.5 * smooth(n - 11, n, s); }, (t) => mix(2.4, 3.2, smooth(0.03, 0.2, t)), "drop");

  // Level along the slope while the road sinks away, over the roof of the gallery and two huts, and down into the street.
  const s0 = M.leg5 + 6, s1 = M.village + 26, g0 = M.gallery, g1 = M.out, p0 = M.portal, TOP = 6.4;
  const shedPts = [at(s0, -4.8), at(s0 + 15, -7.6), at(s0 + 34, -13.4), at(s0 + 56, -15.4), at(s0 + 80, -14.4), at(p0 - 4, -10.8), at(p0 + 16, -5), at(p0 + 36, -1.4), ...[0.2, 0.36, 0.52, 0.68, 0.84, 1].map((k) => at(mix(g0, g1, k), -0.6)), at(g1 + 18, -4), at(g1 + 38, -9), at(g1 + 60, -10.5), at(s1 - 22, -9.4), at(s1, -6.9)];
  const sheds = threadRoute("sheds", shedPts, () => 0, wide(2.4, 3.9, 0.08), "sheds"); const sn = sheds.length;
  const mainOf = sheds.samples.map((p, i) => main.locate(p.x, p.z, clamp(s0 + (i / sn) * (s1 - s0), 0, main.length)).s), shedAt = (s: number) => mainOf.findIndex((m) => m >= s), k0 = shedAt(p0 - 2), k1 = shedAt(g1);
  sheds.samples.forEach((p, i) => { const top = (j: number) => H(mainOf[clamp(j, 0, sn)]) + TOP; if (i < k0) p.y = mix(H(s0 + Math.min(i, 16)) - 0.012 * Math.max(0, i - 16), top(i), smooth(14, k0, i) ** 0.8); else if (i < k1) p.y = top(i); else p.y = top(i) - (TOP - 4.2) * smooth(k1, sn, i); });

  // Down into the gorge, under the bridge, through the ice and back up to the road. Both runs of ice begin a hand above the pavement they cross, so that whoever rides there is taken along.
  const lift = (i: number, a = 0.24) => a * smooth(8, 17, i);
  const c0 = M.edge - 62, c1 = M.larch + 128, cave = threadRoute("cave", [at(c0, 2.6), at(c0 + 23, 6.8), at(c0 + 52, 16), at(M.bridge - 6, 18.5), at(M.bridge + 17, 7), at(M.bridge + 34, -8), at(M.larch + 8, -17.5), at(M.larch + 42, -19), at(M.larch + 78, -13.8), at(c1 - 20, -6.2), at(c1, -2)],
    () => 0, wide(2.65, 3.5, 0.2), "cave"); const cn = cave.length, bed = cave.samples.findIndex((p) => main.locate(p.x, p.z, M.bridge + 26).lat < 0), yb = H(M.bridge + 27) - 8.6;
  cave.samples.forEach((p, i) => { p.y = i < bed ? mix(H(c0 + Math.min(i, 24)) + lift(i), yb, smooth(20, bed, i)) : mix(yb, H(c1 - Math.min(cn - i, 40)), smooth(bed - 4, cn - 34, i)); });

  // The old bobsleigh run, on the right of the last fast bends.
  const b0 = M.mid - 8, b1 = M.shore + 46, turns = Array.from({ length: 13 }, (_, i) => { const t = (i + 1.6) / 15, s = mix(b0, b1, t); return at(s, (21 + 6.5 * Math.sin(t * 15.7 - 0.6)) * smooth(-0.01, 0.21, t) * smooth(1.01, 0.83, t)); });
  const bob = threadRoute("bob", [at(b0, 2.8), at(b0 + 22, 6.7), ...turns, at(b1 - 18, 6.2), at(b1, 2.4)],
    (_, s, n) => mix(mix(H(b0 + Math.min(s, 40)), mix(H(b0), H(b1), s / n), smooth(24, 50, s)), H(b1 - Math.min(n - s, 40)), smooth(n - 50, n - 24, s)) + lift(s, 0.2) * smooth(40, 24, s) - 2.2 * smooth(20, 62, s) * smooth(n - 8, n - 60, s), wide(2.5, 3.5, 0.12), "bob");
  for (const p of bob.samples) p.tilt = clamp(-p.curve * 7, -0.32, 0.32); { const t = bob.samples.map((p) => p.tilt), n = bob.length; bob.samples.forEach((p, i) => { let s = 0; for (let k = -6; k <= 6; k++) s += t[clamp(i + k, 0, n)]; p.tilt = (s / 13) * smooth(20, 45, i) * smooth(n - 20, n - 45, i); }); }

  // Where a side way draws away from the road the shoulder goes with it, and then leads whoever missed it gently back.
  const shoulder = (r: Route, i0: number, dir: 1 | -1, hint: number, side: -1 | 1) => { const key = side < 0 ? "walkL" : "walkR", w = new Map<number, number>(); for (let i = 0; i < 46; i++) { const p = r.near(i0 + dir * i), q = main.locate(p.x, p.z, hint + dir * i), m = main.near(q.s), /** Where the side way lies lower, the shoulder ends before it. */ low = 0.7 * smooth(0.3, 0.55, H(q.s) - p.y), out = side * q.lat - p.half - 0.12 - low - m.half; if (out > 6.5 || Math.abs(p.y - H(q.s)) > 1.5) break; if (out > m[key]) w.set(Math.round(q.s), out); } if (!w.size) return;
    const e = [...w.keys()], far = dir > 0 ? Math.max(...e) : Math.min(...e), last = w.get(far)!; for (const [s, v] of w) main.near(s)[key] = Math.max(main.near(s)[key], v); for (let k = 1; k < 26; k++) { const m = main.near(far + dir * k), v = mix(last, m[key], smooth(0, 26, k)); m[key] = Math.max(m[key], v); } };
  shoulder(drop, 0, 1, d0, -1); shoulder(sheds, 0, 1, s0, -1); shoulder(cave, 0, 1, c0, 1); shoulder(cave, cn, -1, c1, -1); shoulder(bob, 0, 1, b0, 1); shoulder(bob, bob.length, -1, b1, 1);
  // And under the two lips there is room to land.
  for (const [s, a, b, w] of [[d1, 5, 30, 5.2], [s1, 6, 18, 3.8]]) for (let k = -a; k <= b; k++) { const m = main.near(s + k); m.walkL = Math.max(m.walkL, mix(m.walkL, w, smooth(-a, 0, k) * smooth(b, b - 16, k))); }

  // Heights have changed since they were drawn, so slopes are worked out again.
  const routes = [main, drop, ...[sheds, cave, bob].map((r) => new Route(r.name, r.samples))];
  const forks: Fork[] = [{ route: DROP, from: d0, to: d1, label: "Steep cut", call: "The Steep Cut" }, { route: SHEDS, from: s0, to: s1, label: "Shed tops", call: "The Shed Tops" }, { route: CAVE, from: c0, to: c1, label: "Ice cave", call: "The Ice Cave" }, { route: BOB, from: b0, to: b1, label: "Bob run", call: "The Bob Run" }];
  const gaps: Gap[] = []; { const a = shedAt(mix(g0, g1, 0.36)), b = shedAt(mix(g0, g1, 0.7)), c = shedAt(g1 + 5); gaps.push({ route: SHEDS, from: a, to: a + 9 }, { route: SHEDS, from: b, to: b + 10 }, { route: SHEDS, from: c, to: c + 12 }); const d = Math.round(cn * 0.6); gaps.push({ route: CAVE, from: d, to: d + 6, drop: 4 }); }

  const { rails, ramps, blocks, rail, ramp, block } = fitter(), edge = (s: number, side: number, more = 0.55) => side * (main.near(s).half + more), beam = (kind: "rail" | "ledge" | "bench", s: number, len: number, side: number) => rail(kind, s, s + len, edge(s + len / 2, side), kind === "rail" ? 0.62 : 0.48);
  const patches: Patch[] = [], ice = (s: number, len: number, lat: number, half = 1.7) => { patches.push({ route: 0, s0: s, s1: s + len, lat, half, kind: "ice", grip: 0.55 }); };
  // Between the walls of snow.
  beam("rail", 92, 30, -1); ramp(192, -1.8, 1.7, 4, 0.85); ice(246, 26, -3, 1.6); beam("ledge", 296, 26, 1); ramp(386, 1.8, 1.7, 4, 0.85); beam("rail", 428, 30, -1);
  // The balcony, with the valley to the right.
  rail("guard", M.balcony + 16, M.turnoff + 14, 6.55, 0.72); ramp(M.balcony + 72, -1.6, 1.8, 4, 0.95); ice(M.turnoff + 22, 24, -2.9, 1.7);
  // Hairpins: something on every leg, nothing in the bends.
  beam("ledge", M.leg1 + 22, 30, -1); beam("rail", M.leg2 - 6, 26, -1); ice(M.leg2 + 20, 18, 3.2, 1.5); ramp(M.leg3 + 26, 2, 1.6, 3.8, 0.8); beam("ledge", M.leg4 + 18, 32, 1); ice(M.leg4 + 40, 22, -3, 1.6); beam("rail", M.leg5 + 26, 28, 1);
  // And in three of the bends: water from a spring has frozen across the outside of one, the others have something to grind all the way round the inside.
  ice(M.hair2 + 16, 26, 3.6, 2.3); rail("ledge", M.hair3 + 14, M.hair3 + 46, 5.7, 0.48); rail("rail", M.hair4 + 14, M.hair4 + 44, -5.8, 0.6);
  // A spruce that an avalanche brought down, stripped of its branches.
  rail("pipe", M.portal - 34, M.portal - 10, 5.3, 0.62);
  // Under the gallery there is no room to jump high.
  beam("ledge", g0 + 26, 34, 1); block("heap", g0 + 78, -4.4, 0, 0, HEAP); ice(g0 + 94, 24, -3.1, 1.6); beam("ledge", g0 + 122, 30, 1);
  // The village.
  block("barrel", M.village + 14, 4.6, 0, 0, BARREL); beam("bench", M.village + 70, 16, -1); block("sledge", M.village + 66, 5.6, 0.3, 0, SLEDGE); beam("ledge", M.village + 76, 22, 1); ramp(M.square + 14, -1.4, 1.7, 4, 0.85); block("bus", M.square + 64, 6.5, 0, 0, BUS); block("snowman", M.square + 40, -6.6, 0, 0, MAN); beam("ledge", M.square + 54, 24, -1);
  beam("bench", M.square + 100, 16, 1); beam("rail", M.square + 142, 30, 1); block("barrel", M.square + 176, -4.6, 0, 0, BARREL); block("barrel", M.square + 178.2, -5, 0, 0, BARREL); ramp(M.edge - 2, -1.4, 1.8, 4, 0.95); block("snowman", M.square + 126, -5.9, 0, 0, MAN);
  // Out of the dark of the bridge and off a ramp over the slope.
  rail("ledge", M.bridge + 8, M.bridge + 44, -4.1, 0.48); ramp(M.larch + 26, 0.6, 2, 4.4, 1.05); beam("rail", M.larch + 78, 34, 1); ice(M.larch + 126, 26, -3.1, 1.7); ramp(M.mid + 30, -1.8, 1.7, 4, 0.95); beam("ledge", M.mid + 58, 30, -1); ice(M.mid + 92, 30, 3, 1.7); beam("rail", M.mid + 134, 36, 1);
  ramp(M.low + 18, 1.6, 1.7, 4, 0.95); beam("ledge", M.low + 62, 34, -1); ice(M.low + 122, 26, 2.8, 1.7); ramp(M.shore + 28, -2, 1.7, 4, 0.9);
  rail("ledge", M.lake + 26, M.lake + 58, -5, 0.48); block("snowman", M.lake + 40, 6.5, 0, 0, MAN); ramp(M.lake + 66, 0, 2.2, 4.6, 1.1); rail("ledge", M.lake + 104, M.lake + 140, 5, 0.48);
  // Side ways.
  rail("rail", 38, 60, 1.6, 0.6, DROP); ramp(46, 0, 1.6, 3.8, 0.8, SHEDS); rail("rail", 78, 100, -1.4, 0.6, SHEDS); // One pipe after the start of the roof, one that ends at the edge of the second hole, so that whoever grinds it to its end flies across, one behind it.
  { const [e, b, c] = gaps, a = shedAt(g0 - 3); rail("pipe", a, a + 22, 2, 0.5, SHEDS); rail("pipe", b.from - 28, b.from - 2, -1.4, 0.5, SHEDS); rail("pipe", c.from - 40, c.from - 20, 2, 0.5, SHEDS); for (const g of [e, c]) ramp(g.from - 4.4, 0, 2.2, 3.8, 0.55, SHEDS); }
  rail("ledge", 74, 98, 0, 0.45, CAVE); rail("ledge", cn * 0.44, cn * 0.44 + 26, 0, 0.45, CAVE); ramp(cn * 0.74, 0, 1.5, 3.6, 0.8, CAVE);
  /** The straightest piece of so many metres that begins between two places. */ const calm = (r: Route, a: number, b: number, len: number) => { let best = a, low = 9; for (let s = Math.round(a); s < b; s++) { let k = 0; for (let q = 0; q <= len; q++) k += Math.abs(r.near(s + q).curve); if (k < low) { low = k; best = s; } } return best; }, bn = bob.length, hop = calm(bob, bn * 0.44, bn * 0.6, 34);
  rail("pipe", bn * 0.19, bn * 0.19 + 26, 0, 0.5, BOB); rail("pipe", bn * 0.34, bn * 0.34 + 28, 0, 0.5, BOB); ramp(hop, 0, 1.5, 3.8, 0.62, BOB); rail("pipe", bn * 0.76, bn * 0.76 + 28, 0, 0.5, BOB);
  // The gallery's roof is open where the sheds have holes. Whoever flies over one belongs to the road below for that long and must not be pushed down by the roof they left.
  const [h0, h1] = gaps.map((g) => [mainOf[g.from] - 3, mainOf[g.to] + 5]), roofs = [[p0, h0[0]], [h0[1], h1[0]], [h1[1], g1]].map(([from, to]) => ({ route: 0, from, to, h: 5.4 }));
  return assemble({ field: [1.085, 0.965, 1.02], lids: [...roofs, { route: 0, from: M.bridge, to: M.larch, h: 4.6 }, { route: CAVE, from: ROOF[0], to: ROOF[1], h: 4.6 }],
    routes, forks, rails, ramps, blocks, gaps, patches, finish: main.length - 82, traffic: null,
    styles: { pass: { ground: "road", kerb: 0.05 }, balcony: { ground: "road", kerb: 0.05 }, stack: { ground: "road", kerb: 0.05 }, gallery: { ground: "road", kerb: 0.1 }, village: { ground: "road" }, bridge: { ground: "wood" }, larch: { ground: "road", kerb: 0.05 }, lake: { ground: "ice", grip: 0.8 },
      drop: { ground: "snow", grip: 0.9, run: 19, top: 0.75 }, sheds: { ground: "snow", grip: 0.95, run: 32, top: 0.82 }, cave: { ground: "ice", grip: 0.84, run: 58, top: 1.5 }, bob: { ground: "ice", grip: 0.9, run: 55, top: 1.24 } },
    roles: { [DROP]: { lip: true, skips: true }, [SHEDS]: { lip: true, beside: true }, [CAVE]: { bowl: { depth: 0.9, wall: 0.5, narrow: [2.9, 3.4] }, under: true, skips: true }, [BOB]: { bowl: { depth: 1.7, wall: 0.55, narrow: [2.6, 3.3] }, skips: true } },
    air: (s) => ({ sea: 0, tunnel: Math.max(smooth(p0 - 6, p0 + 10, s) * smooth(g1 + 6, g1 - 10, s) * 0.6, smooth(M.bridge - 4, M.bridge + 6, s) * smooth(M.larch + 4, M.larch - 6, s) * 0.7) }),
  });
}
