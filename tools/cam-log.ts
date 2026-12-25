// [COURSE=id] node tools/ts.mjs tools/cam-log.ts [seeds] [v]   Rides whole races on every route and checks each picture's camera: how far it jumps, whether the rider's head is in it, and whether anything solid is in the way.
import { PerspectiveCamera, Quaternion, Vector3 } from "three";
import { Chase } from "../src/game/chase";
import { Fall } from "../src/game/fall";
import { crossHeight, type Terrain } from "../src/sim/course";
import { clamp } from "../src/sim/math";
import { Race, STEP } from "../src/sim/race";
import { noInput, type Skater } from "../src/sim/skater";
import { build } from "./course";
import { Human, type Kind } from "./sim-humans";

const seeds = +(process.argv[2] ?? 2), verbose = process.argv[3] === "v", FPS = +(process.env.FPS ?? 60), course = build(), V = new Vector3(), H = new Vector3(), SHAPE = +(process.env.ASPECT ?? 1470 / 830); let hints: number[] = [];
/** Ground, roofs, walls, blocks and cars as the rules know them. What is only scenery is checked in the browser by cam-see.mjs. */
function solid(T: Terrain, s: Skater, p: Vector3, y0: number): string {
  let inside = false; const R = T.course.routes;
  for (let i = 0; i < R.length; i++) {
    const q = R[i].locate(p.x, p.z, hints[i]), n = R[i].near(q.s); if (q.s < -1 || q.s > R[i].length + 1) { if (i === s.route) inside = true; continue; }
    if (q.lat < -(n.half + n.walkL) - 0.15 || q.lat > n.half + n.walkR + 0.15) continue; const deck = R[i].height(q.s) + crossHeight(R[i], q.s, clamp(q.lat, -n.half - n.walkL, n.half + n.walkR)), hole = T.gaps(i).some((g) => q.s > g.from - 1 && q.s < g.to + 1);
    if (deck > y0 + 1.9 && i !== s.route) { const ends = (r: number, s: number) => r > 0 && (s < 45 || s > R[r].length - 45); if (!hole && !ends(i, q.s) && !ends(s.route, s.spots[s.route].s) && p.y > deck - 0.85 && p.y < deck + 0.1) return "bridge"; continue; }
    if (p.y < deck + 0.02 && !hole) { if (i === s.route || p.y > deck - 1) return "ground"; continue; } inside = true;
    for (const l of T.course.lids ?? []) if (l.route === i && q.s > l.from && q.s < l.to && p.y > deck + l.h && p.y < deck + l.h + 1) return "roof";
    for (const b of T.blocks(i)) if (!s.gone.has(b.id) && Math.abs(q.s - b.s) < b.ls && Math.abs(q.lat - b.lat) < b.lw && p.y < R[i].deck(b.s, b.lat) + b.h && p.y > R[i].deck(b.s, b.lat)) return b.kind;
    if (!i) for (const c of s.cars as unknown as { s: number; lat: number; y: number }[]) if (Math.abs(q.s - c.s) < 2.1 && Math.abs(q.lat - c.lat) < 0.85 && p.y < c.y + 1.3 && p.y > c.y) return "traffic";
  }
  return inside ? "" : "wall";
}
/** Pelvis, chest, head, shoulders, elbows, hands, hips, knees, feet: near enough to fall like the real one. */
const BODY = [[0, .85, 0], [0, 1.15, 0], [0, 1.5, 0], [-.18, 1.35, 0], [.18, 1.35, 0], [-.4, 1.2, 0], [.4, 1.2, 0], [-.6, 1.1, 0], [.6, 1.1, 0], [-.1, .82, 0], [.1, .82, 0], [-.12, .5, 0], [.12, .5, 0], [-.12, .1, 0], [.12, .1, 0]];
/** Milliseconds this program has really been running for, whatever else the machine does. */
const cpu = () => { const u = process.cpuUsage(); return (u.user + u.system) / 1000; };
const all: Record<string, number> = {}, total = { off: 0, hid: 0, long: 0, jumps: 0, lens: 0 }; let worst = 0, frames = 0, ms = 0;
const JUMPS = 35, runs: [Kind | "jumper", number | undefined][] = [...course.routes.map((_, i) => ["good", i] as const), ["beginner", undefined], ["showoff", undefined], ...course.routes.map((_, i) => ["jumper", i] as const)] as [Kind | "jumper", number | undefined][];
for (const [kind, only] of runs.filter(([k, o]) => !process.env.ONLY || process.env.ONLY === `${k}${o ?? ""}` || process.env.ONLY === k)) for (let seed = 1; seed <= (kind === "jumper" ? 1 : seeds); seed++) {
  const race = new Race(seed % 2 ? "juno" : "marlow", true, false, course, seed), me = race.skaters[0], bot = kind === "jumper" ? null : new Human(me, race, kind, seed, only), camera = new PerspectiveCamera(62, SHAPE, 0.1, 6000), chase = new Chase(camera, race.terrain), at = new Vector3(), a = { at, heading: 0, look: { lean: 0 }, fall: null as Fall | null };
  const wasCam = new Vector3(), wasAt = new Vector3(), rows: string[] = [], step = new Vector3(), last = new Vector3(); let fresh = true, big = 0, bigAt = "", over = 0, off = 0, hid = 0, run = 0, runMax = 0, runAt = "", lens = 0, jolt = 0, joltAt = "", n = 0, left = 0;
  race.clock = -0.2;
  // The jumper is put down every 35 m of a route at full boost and jumps as high as it goes, three times to the left, middle and right.
  const R = course.routes[only ?? 0], spots = bot ? [] : Array.from({ length: Math.floor((R.length - 60) / JUMPS) * 3 }, (_, i) => [20 + Math.floor(i / 3) * JUMPS, ((i % 3) - 1) * R.near(20 + Math.floor(i / 3) * JUMPS).half * 0.6]).filter(([s]) => only || s < course.finish - 40), hop = noInput(); let since = 9;
  for (; n < 240 * FPS * 9 && (bot ? me.progress < course.finish : spots.length || since < 2.4); n++) {
    let respawn = false; left += 1 / FPS; const inp = race.clock > 0 && bot ? bot.think(1 / FPS) : bot ? noInput() : hop;
    if (!bot) { since += 1 / FPS; hop.boost = true; hop.jump = since > 0.1 && since < 0.55; if (since > 2.4 && spots.length) { const [s, l] = spots.shift()!; race.clock = 1; for (const k of race.skaters) k.frozen = false; me.finished = false; me.boost = 1; me.place(s, l, 29, only); me.safe = 0; since = 0; respawn = true; a.fall = null; } } while (left >= STEP - 1e-9) { race.step(inp); left -= STEP; }
    for (const e of me.events) { if (e.kind === "respawn") respawn = true; if (e.kind === "bail") { const j = BODY.map(([x, y, z]) => new Vector3(me.x + x * Math.cos(me.yaw), me.y + y, me.z + x * Math.sin(me.yaw) + z)); a.fall = new Fall(j, race.terrain, me, e.vx, e.vy, e.vz, new Vector3(me.x, me.y, me.z), new Quaternion(), seed + n); chase.bump(0.9); } if (e.kind === "land") chase.bump(Math.min(0.5, e.hard / 22)); }
    for (const s of race.skaters) s.events.length = 0; if (me.mode !== "bail") a.fall = null; if (a.fall) { a.fall.update(1 / FPS); at.copy(a.fall.at[0]); at.y -= 0.3; } else { at.set(me.x, me.y, me.z); a.heading = me.yaw; } if (respawn) chase.cut();
    const t0 = cpu(), cut = chase.update(a as never, me, 1 / FPS) as unknown as boolean; ms += cpu() - t0; camera.updateMatrixWorld(); camera.matrixWorldInverse.copy(camera.matrixWorld).invert(); frames++; hints = course.routes.map((r, i) => (i === me.route ? me.spots[i].s : r.locate(at.x, at.z).s));
    const head = a.fall ? H.copy(a.fall.at[2]) : H.set(at.x, at.y + 1.45 - me.crouch * 0.35, at.z), where = `${me.progress.toFixed(0)}m r${me.route}:${me.spots[me.route].s.toFixed(0)}/${me.spots[me.route].lat.toFixed(1)} ${me.mode}`;
    if (!fresh && !respawn && !cut) { step.copy(camera.position).sub(wasCam).sub(V.copy(at).sub(wasAt)); const d = Math.min(step.length(), Math.max(0, camera.position.distanceTo(wasCam) - at.distanceTo(wasAt))), q = last.distanceTo(step); if (q > jolt) { jolt = q; joltAt = where; } last.copy(step); if (d > big) { big = d; bigAt = where; } if (d > (0.4 * 60) / FPS) { over++; rows.push(`  jump ${d.toFixed(2)} at ${where}`); } } else last.set(0, 0, 0);
    wasCam.copy(camera.position); wasAt.copy(at); fresh = false; V.copy(head).project(camera); if (Math.abs(V.x) > 0.97 || Math.abs(V.y) > 0.95 || V.z > 1) { off++; rows.push(`  head off ${V.x.toFixed(2)},${V.y.toFixed(2)} at ${where}`); }
    const l = solid(race.terrain, me, camera.position, at.y); if (l) { lens++; rows.push(`  lens in ${l} at ${where}, ${(camera.position.y - at.y).toFixed(1)} over the board`); }
    let hit = ""; for (let k = 1; k < 14 && !hit; k++) hit = solid(race.terrain, me, V.copy(camera.position).lerp(head, k / 14), at.y); if (hit) { hid++; run++; if (run > runMax) { runMax = run; runAt = `${hit} ${where}`; } if (run === Math.ceil(0.1 * FPS) + 1) { total.long++; rows.push(`  hidden by ${hit} at ${where}`); } all[hit] = (all[hit] ?? 0) + 1; } else run = 0;
  }
  worst = Math.max(worst, big); total.off += off; total.hid += hid; total.jumps += over; total.lens += lens;
  console.log(`${kind} ${only ?? "-"} seed ${seed}: ${(n / FPS).toFixed(0)} s, biggest jump ${big.toFixed(2)} m (${bigAt}), over 0.4: ${over}, jolt ${jolt.toFixed(2)} (${joltAt}), head off ${off}, lens inside ${lens}, hidden ${hid} frames, longest ${(runMax / FPS).toFixed(2)} s${runMax ? ` (${runAt})` : ""}`); if (verbose) console.log(rows.slice(0, 40).join("\n"));
}
console.log(`ALL ${frames} pictures: biggest jump ${worst.toFixed(2)} m, over 0.4 m: ${total.jumps}, head off screen: ${total.off}, lens inside something: ${total.lens}, rider hidden: ${total.hid}, of these longer than 0.1 s: ${total.long} times ${JSON.stringify(all)}. ${(ms / frames).toFixed(3)} ms a picture`);
