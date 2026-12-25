import { Vector3 } from "three";
import { type CourseInfo, infoOf, listed } from "./courses";
import { Actor, FRAME } from "./game/actor";
import { Chase } from "./game/chase";
import { Controls } from "./game/controls";
import { BOARDS, type Item, KITS } from "./game/goals";
import { beside, Hints } from "./game/hints";
import { Hud, LAST } from "./game/hud";
import { loading, must } from "./game/loading";
import { Loose } from "./game/loose";
import { Menus, type Mode } from "./game/menus";
import { Panel } from "./game/panel";
import { calm, type Ghost, Save } from "./game/save";
import { Show } from "./game/show";
import { Sound } from "./game/sound";
import { Sparks } from "./game/sparks";
import { Stage } from "./game/stage";
import { Tape } from "./game/tape";
import { OUTFITS, Rider } from "./render/rider";
import { clamp, ease, mix, smooth } from "./sim/math";
import { now as mood, shared } from "./render/light";
import { START } from "./sim/course";
import { PEOPLE, Race, STEP } from "./sim/race";
import type { Event } from "./sim/skater";
import { Cars } from "./world/cars";

const el = <T extends HTMLElement>(q: string) => document.querySelector(q) as T, query = new URLSearchParams(location.search), DEBUG = import.meta.env.DEV && query.has("debug");
const save = new Save(), controls = new Controls(), sound = new Sound(), hud = new Hud(), panel = new Panel(), fx = new Sparks(), hints = new Hints(controls, save), note = loading.note;
const stage = await must(async () => { const s = new Stage(el<HTMLCanvasElement>("#view")); await s.open((DEBUG && query.get("course")) || save.data.course, note); return s; }); stage.scene.add(fx.mesh); fx.add("spray", 0, -50, 0, 0, 0, 0, 0.1, 0.1);

for (const a of stage.riders.values()) stage.pipe.flow.follow(a.group);
const { camera, pipe } = stage, actors = new Map([...stage.riders].map(([id, r]) => [id, new Actor(r)])), cheap = { x: 0, y: 0, z: 0 };
let course = stage.course;
/** How hard the others try goes last: 0 relaxed, 1 even, 2 fierce. */
function newRace(who: string, rivals: boolean, auto: boolean, seed = 1) { return new (Race as unknown as new (...a: unknown[]) => Race)(who, rivals, auto, course, seed, save.data.rivals); }
let race = newRace(save.data.who, true, false), cars = new Cars(race.traffic.cars, true), chase = new Chase(camera, race.terrain), loose = new Loose(stage.world.props, race.terrain, fx), tape = new Tape(5, race.traffic.cars); stage.scene.add(cars.group);
let cast: Actor[] = [], ghostActor: Actor | null = null, ghost: Ghost | null = null; const ghosts = new Map<string, Actor>();
let mode: Mode = "menu", racing = true, time = 0, left = 0, slow = 1, slowFor = 0, slowUsed = false, falls = 0, grinds = 0, bestCombo = 0, ways: number[] = [], over = 0, beeped = -4, stagger = 0, lastRun: { items: Item[]; best: boolean; place: number; time: number; score: number } | null = null, preview = { who: save.data.who, board: save.data.board, kit: save.data.kit }, menuCam = { p: new Vector3(), l: new Vector3(), f: 40, fresh: true }, hornSeen = new Set<object>();

const dressed = (id: string, mine: boolean) => { const r = stage.riders.get(id)!, b = BOARDS.find((i) => i.id === preview.board), k = KITS.find((i) => i.id === preview.kit); if (mine) r.dress(k?.colour ?? null, b?.colour ?? null, b?.wheels ?? null); else r.dress(null, null, null); };
const dressAll = () => { for (const p of PEOPLE) dressed(p.id, p.id === preview.who); };
/** For the camera: `still` is the player's choice about shaking, `calm` is what the system asks for, no widening view and no slow motion. */
const quieten = () => { chase.still = !shaky(); chase.calm = calm(); };
const shaky = () => save.data.settings.shake ?? !calm(), applySettings = (size = false) => { const s = save.data.settings; sound.volumes(s.sound, s.music); quieten(); pipe.blur = (s.blur ?? !calm()) ? 0.4 : 0; if (size) { stage.settings(s); still = 0; } save.write(); };

/** Puts everybody at the start line. */
async function line(withRivals: boolean, who = save.data.who) {
  racing = withRivals; race = newRace(who, withRivals, DEBUG && query.has("auto"), DEBUG && query.has("seed") ? +query.get("seed")! : 1 + Math.floor(Math.random() * 1e6)); resuming = 0; ended = false;
  cast = race.people.map((p) => actors.get(p.id)!); for (const [id, a] of actors) a.group.visible = race.people.some((p) => p.id === id); race.skaters.forEach((s, i) => { cast[i].reset(s); (cast[i].look as { hold?: number }).hold = 0; cast[i].update(s, race.terrain, 1, 0, null, true); });
  loose.reset(); loose = new Loose(stage.world.props, race.terrain, fx); fx.clear(); fx.own = cast[0]; chase = new Chase(camera, race.terrain); quieten(); tape = new Tape(cast.length, race.traffic.cars); cars.place(race.traffic.cars);
  left = 0; stagger = 0; show.reset(); rails.clear(); slow = 1; slowFor = 0; falls = grinds = bestCombo = over = 0; ways = []; beeped = -4; lastRun = null; hornSeen = new Set(); pipe.cut(); if (ghostActor) ghostActor.group.visible = false; ghost = null;
}
let turn = 0, holding = 0, resuming = 0, ended = false, chosen: CourseInfo = stage.info;
/** Swaps the course in use for the chosen one, behind the loading screen. */
async function open(info = chosen) {
  chosen = info; if (info === stage.info) return; mode = "load"; ++turn; panel.close(); hud.show(false); sound.quiet(); loading.show(info.name); await new Promise((r) => setTimeout(r, 300));
  loose.reset(); cars.group.removeFromParent(); cars.dispose(); if (ghostActor) ghostActor.group.visible = false; await must(() => stage.open(info.id, note));
  course = stage.course; race = newRace(save.data.who, true, false); cars = new Cars(race.traffic.cars, true); stage.scene.add(cars.group); await line(true); await must(() => stage.warm(note)); stage.fit(); pipe.cut(); menuCam.fresh = true; menus.cover(false); save.data.course = info.id; save.write(); loading.done();
}
async function go(withRivals: boolean) {
  if (mode === "load") return; await open(); if (loading.failed) return; menus.cover(false); sound.place(chosen); const mine = ++turn; pipe.exposure = mood.exposure.race; await line(withRivals); if (!withRivals) { ghost = save.ghost(stage.info); if (ghost) { let g = ghosts.get(ghost.who); if (!g) { g = new Actor(await Rider.load(ghost.who)); g.fade(); ghosts.set(ghost.who, g); stage.scene.add(g.group); } ghostActor = g; g.group.visible = false; } }
  if (mine !== turn) return;
  controls.release(); panel.close(); hud.start(race, race.people.map((p, i) => (i ? OUTFITS[p.id].board : BOARDS.find((b) => b.id === save.data.board)?.colour ?? OUTFITS[p.id].board))); hud.show(true); hints.start(); mode = "race"; document.body.classList.add("play"); sound.music?.mood(0); sound.music?.muffle(0);
}

// ---- Menus, keys and hints ---------------------------------------------
const menus = new Menus({ stage, save, controls, sound, hud, panel, preview, get race() { return race; }, get course() { return course; }, get racing() { return racing; }, get falls() { return falls; }, get bestCombo() { return bestCombo; }, get lastRun() { return lastRun; }, get mode() { return mode; }, set mode(m) { mode = m; if (m !== "race") el("#count").className = ""; }, get chosen() { return chosen; }, set chosen(c) { chosen = c; },
  go, line, watch: () => watch(), open: () => open(), dress: () => { dressAll(); if (mode === "over") dressed(race.people[0].id, true); }, settings: applySettings, fresh: () => { menuCam.fresh = true; },
  // Nobody is dropped back in at full speed: three beats to find the keys again.
  resume: () => { mode = "race"; hud.show(true); controls.release(); document.body.classList.add("play"); if (race.clock < 0 || race.skaters[0].finished) sound.music?.muffle(0); else resuming = 1.35; } });
const { home, results, pause } = { home: (at = 0) => menus.home(at), results: (at = 0) => { if (ghostActor) ghostActor.group.visible = false; menus.results(at); }, pause: (why = "") => menus.pause(why) }, best = (c: CourseInfo) => save.at(c).best;
/** True while the ride still stands still after a pause. */
function waiting(dt: number) { if (resuming <= 0) return false; const n = Math.ceil(resuming / 0.45), c = el("#count"); if (c.textContent !== String(n) || !c.className) { c.textContent = String(n); c.className = ""; void c.offsetWidth; c.className = "on"; sound.beep(false); } controls.read(dt); resuming -= dt; if (resuming > 0 || mode !== "race") return true; c.className = ""; sound.music?.muffle(0); (race.skaters[0] as { letGoQuietly?(): void }).letGoQuietly?.(); return false; }
const toast = (t: string) => { const b = el("#toast"); b.textContent = t; b.classList.add("on"); clearTimeout(toasted); toasted = window.setTimeout(() => b.classList.remove("on"), 6000); }; let toasted = 0;
let began = 0; const watch = () => { began = performance.now(); mode = "watch"; panel.close(); left = 0; show.play(); el("#watch").classList.add("on"); };

const leaveReplay = () => { if (mode !== "watch" || performance.now() - began < 300) return mode === "watch"; results(1); nextClip(); return true; };
controls.onAny = () => { sound.wake(); return leaveReplay(); }; addEventListener("pointerdown", () => { if (!controls.onAny() && mode === "race") show.skip(); }); panel.onMove = () => sound.tick(); panel.onAct = () => sound.choose(); controls.onPress = (k, soft) => { if (panel.page) panel.press(k, soft); else if (mode === "race" && !((k === "ok" || k === "cancel" || k === "pause") && show.skip(soft)) && k === "pause") pause(); };
controls.onLost = () => pause("The gamepad is gone. The keyboard works too."); controls.onOdd = () => toast("This gamepad isn't supported. Please use the keyboard."); stage.onSlow = () => toast("This machine can't keep up, so the picture is less sharp now."); stage.onLost = () => { sound.quiet(); mode = "load"; loading.fail("The graphics stopped.", "Reload to carry on. Your progress is kept.", "Reload"); };
hud.at = pipe.focus; hud.name = (n) => controls.name(n); hud.cue = (c, pan) => sound.cue(c, pan); hud.also = (e) => hints.event(e); hud.knows = (id) => save.data.seen.includes(id); controls.side = () => (mode === "race" ? beside(race, 3) : 0);
addEventListener("blur", () => { if (!DEBUG) pause(); }); document.addEventListener("visibilitychange", () => { if (document.hidden) pause(); }); addEventListener("resize", () => { stage.resized(); still = 0; }); matchMedia("(prefers-reduced-motion: reduce)").addEventListener("change", () => applySettings());

// ---- Riding ------------------------------------------------------------
/** What is said and played along with every step of the race. */
function hint(dt: number) {
  hints.update(dt, race, holding, mode === "race", hud.busy); let gap = 99, by = 0; for (let i = 1; i < cast.length; i++) { const d = cast[i].at.distanceTo(cast[0].at); if (d < gap && race.skaters[i].mode !== "air") { gap = d; by = i; } } if (by) { const dx = cast[by].at.x - camera.position.x, dz = cast[by].at.z - camera.position.z; sound.rival(gap, (dx * Math.cos(chase.yaw) + dz * Math.sin(chase.yaw)) / 4, race.skaters[by].speed); }
  if (race.clock > 0 && race.skaters[0].progress > course.finish - LAST && !race.skaters[0].finished) sound.music?.mood(3);
  if (lastRun && !ended && over > 0.4) { ended = true; sound.cue(!racing ? "done" : lastRun.place === 1 ? "win" : lastRun.place < 4 ? "podium" : "lose"); }
}
function heard(e: Event, i: number) {
  const a = cast[i], d = a.at.distanceTo(camera.position), near = i ? clamp(1.25 - d / 30, 0, 1) * 0.6 : 1, dx = a.at.x - camera.position.x, dz = a.at.z - camera.position.z, pan = i ? clamp((dx * Math.cos(chase.yaw) + dz * Math.sin(chase.yaw)) / 8, -0.8, 0.8) : 0; if ((e.kind !== "shove" || !e.hit || !i || near) && !(e.kind === "banked" && race.skaters[i].finished)) sound.event(e, near, pan, !i); if (e.kind === "land") a.look.hit = e.hard; if (e.kind === "knock") loose.knock(e.block, race.skaters[i], tape.length);
  show.log.push({ at: tape.length, e, i }); if (i) return; hud.event(e); const s = race.skaters[0], q = a.at, kind: string = e.kind, side = (e as { side?: number }).side; if (kind === "respawn" && ((a as { leap?: number }).leap ?? 9) > 5) { chase.cut(); pipe.cut(); pipe.fade = 1; }
  if (e.kind === "land") { const hard = e.hard * (e.clean ? 0.7 : 1); chase.land(hard, e.clean); if (hard > 5) controls.buzz(clamp(hard / 16, 0, 1), 110); if (hard > 3) fx.burst(q.x, q.y, q.z, s.vx, s.vz, s.ground.kind, hard * (e.clean ? 1.5 : 1)); }
  else if (e.kind === "bail") { falls++; chase.bump(0.9); if (!chase.still) show.hold(0.05); fx.burst(q.x, q.y, q.z, s.vx, s.vz, s.ground.kind, 12); controls.buzz(1, 260); tape.mark(900, 1.3, 1.5); } else if (e.kind === "banked") { bestCombo = Math.max(bestCombo, e.points); tape.mark(e.points, 3.9, -0.4); } else if (e.kind === "grind") { rails.add(e.rail); grinds = rails.size; controls.buzz(0.4, 90); } else if (e.kind === "fork" && e.route) { if (!ways.includes(e.route)) ways.push(e.route); tape.mark(420, 1, 2.6); }
  else if (kind === "near") { const n = side || nearest(); chase.brush(n); if (n < 0) pipe.brush.x = 1; else pipe.brush.y = 1; tape.mark(300, 1.4, 1.2); } else if (e.kind === "shove" && e.hit) { chase.bump(0.3); if (!chase.still) show.hold(0.05); splash(e.side); tape.mark(700, 1.4, 1.8); } else if (e.kind === "knock") chase.bump(0.35); else if (kind === "empty") { chase.bump(0.08); }
}
/** Which side the nearest thing is on, when the event doesn't say. */
function nearest() { const s = race.skaters[0], at = s.spots[s.route]; let d = 9, side = 1; for (const b of [...race.terrain.blocks(s.route).filter((b) => Math.abs(b.s - at.s) < 4), ...(s.route ? [] : race.traffic.cars.filter((c) => Math.abs(c.s - at.s) < 5))]) if (Math.abs(b.lat - at.lat) < d) { d = Math.abs(b.lat - at.lat); side = Math.sign(b.lat - at.lat) || 1; } return side; }
/** Water knocked up between two riders. */
function splash(side: number) { const s = race.skaters[0], q = cast[0].at, c = Math.cos(s.yaw), n = Math.sin(s.yaw); fx.burst(q.x + c * side * 0.6, q.y, q.z + n * side * 0.6, s.vx, s.vz, s.ground.kind, 9, 0, Math.atan2(n * side, c * side)); }
function ride(dt: number) {
  const me = race.skaters[0], input = controls.read(dt), t = race.traffic.cars; if (mode !== "race") return;
  holding = controls.again ? holding + dt : 0; if (holding > 0.7) { holding = -Infinity; void go(racing); return; }
  // Time slows at the top of a really big jump, once each.
  if (me.mode === "air" && !slowUsed && me.air > 0.45 && me.vy < 1.5) { const r = course.routes[me.route], h = me.y - r.height(me.spots[me.route].s); if (h > 2.7) { slowUsed = true; if (!calm()) slowFor = 0.75; if (!show.phase) fx.hang(cast[0].at.x, cast[0].at.y, cast[0].at.z, me.vx, me.vy, me.vz, race.terrain.course.routes[me.route].near(me.spots[me.route].s).style.ground); tape.mark(1100 + h * 60, 1.1, 1.9); } } if (me.mode !== "air") { slowUsed = false; slowFor = Math.min(slowFor, 0.05); } slowFor -= dt; slow = ease(slow, slowFor > 0 ? 0.36 : 1, slowFor > 0 ? 14 : 7, dt); sound.music?.muffle((1 - slow) * 0.9); const pace = show.pace(dt) * slow;
  left = Math.min(left + dt * pace, 0.1); while (left >= STEP) { race.skaters.forEach((s, i) => cast[i].keep(s)); race.step(input); left -= STEP; }
  const k = left / STEP, gdt = dt * pace; race.skaters.forEach((s, i) => { cast[i].update(s, race.terrain, k, gdt, cast[i].at.distanceTo(camera.position) < 45 ? fx : null, race.clock < 0); if (cast[i].fall && cast[i].fall!.thump > 3) { if (!i) { sound.thud(clamp(cast[i].fall!.thump / 9, 0.2, 1)); chase.bump(0.2); } cast[i].fall!.thump = 0; } });
  race.skaters.forEach((s, i) => { for (const e of s.events) heard(e, i); s.events.length = 0; }); cars.place(t); fx.update(gdt); loose.update(gdt); if (race.clock > -0.5 && gdt) tape.write(race.clock - STEP + left, cast, t, me);
  if (me.stagger > stagger + 0.4) { chase.knock(me.staggerSide); if (!chase.still) show.hold(0.05); splash(-me.staggerSide); tape.mark(500, 1.4, 1.6); } stagger = me.stagger;
  const tick = Math.ceil(-race.clock); if (race.clock < 0 && tick !== beeped && tick <= 3 && tick > 0) { beeped = tick; hud.say(String(tick), "", 0.7); sound.beep(false); } if (race.clock >= 0 && beeped !== 0) { beeped = 0; hud.say("Go", "go", 0.8); sound.beep(true); }
  if (ghost && ghostActor) { const f = race.clock * ghost.hz + ghost.hz * 0.5, i = Math.floor(f), n = ghost.frames.length / FRAME; ghostActor.group.visible = race.clock > 0 && i < n - 2 && ghost.frames[i * FRAME + 7] !== 3 && ghost.frames[(i + 1) * FRAME + 7] !== 3; if (ghostActor.group.visible) ghostActor.read(ghost.frames, i * FRAME, (i + 1) * FRAME, f - i, gdt); let j = 0; while (j < ghost.along.length - 1 && ghost.along[j] < me.progress) j++; const from = j ? ghost.along[j - 1] : 0; hud.gap(race.clock > 3 && !me.finished ? me.time - ((j - clamp((ghost.along[j] - me.progress) / Math.max(0.01, ghost.along[j] - from), 0, 1)) / ghost.hz - 0.5) : null); }
  if (!show.film(dt)) { chase.slow = clamp((1 - slow) * 1.5, 0, 1); if (chase.update(cast[0], me, gdt, controls.back)) pipe.cut(); } else show.cheer(); const down = show.phase ? null : chase.landing; fx.marks.land(down, down ? course.routes[me.route].near(me.spots[me.route].s).slope : 0, me.yaw, down ? clamp((down.high - 0.9) / 1.6, 0, 1) * clamp(down.t / 0.2, 0, 1) * 0.9 : 0, down ? Math.hypot(down.x - camera.position.x, down.z - camera.position.z) : 0); let car = { gap: 99, pan: 0 }; for (const c of t) { const dx = c.x - camera.position.x, dz = c.z - camera.position.z, d = Math.hypot(dx, dz); if (d < car.gap) car = { gap: d, pan: (dx * Math.cos(chase.yaw) + dz * Math.sin(chase.yaw)) / 8 }; if (c.horn > 2.3 && !hornSeen.has(c)) { hornSeen.add(c); if (d < 60) sound.horn(clamp(1.2 - d / 55, 0, 1), clamp(car.pan, -0.7, 0.7)); } else if (c.horn <= 0) hornSeen.delete(c); }
  const m = me.progress; sound.ride(me, dt, car, pace || 0.05, course.air?.(m) ?? QUIET); if (race.clock > 0 && !me.finished) sound.music?.mood(me.boosting || m > course.finish - LAST ? 2 : 1);
  pipe.fade = ease(pipe.fade, 0, 9, dt); pipe.boost = ease(pipe.boost, me.boosting ? 1 : 0, 7, dt); pipe.slow = ease(pipe.slow, show.phase === "line" && !calm() ? 0.7 : clamp((1 - slow) * 1.5, 0, 1), 12, dt); pipe.wind = ease(pipe.wind, show.phase ? 0 : clamp((me.speed - 27) / 7, 0, 1) * smooth(0.75, 1, slow), 9, dt); stage.lift = ease(stage.lift, chase.slow * 0.7, 9, dt); pipe.brush.multiplyScalar(Math.exp(-7 * dt)); show.sharp(); hud.held.boost = input.boost; hud.held.back = controls.back; hud.update(race, me, gdt); hint(dt);
  if (me.finished) { over += dt; if (!lastRun) finish(); if (show.done) { nextClip(); results(); } }
}
function finish() {
  const me = race.skaters[0], place = race.order.indexOf(0) + 1; const g = tape.ghost(), old = best(stage.info), r = save.finish(stage.info, { place, racing, time: me.time, falls, grinds, skater: me, ways, bestCombo }); if (r.best || old === null) save.keepGhost(stage.info, { who: race.people[0].id, time: me.time, ...g }); lastRun = { ...r, place, time: me.time, score: me.score }; el("#trick").className = ""; controls.buzz(0.7, 300); sound.music?.mood(place === 1 ? 2 : 1);
}

const QUIET = { sea: 0, tunnel: 0 };
// ---- Replay ------------------------------------------------------------
const rails = new Set<object>();
const show = new Show({ get race() { return race; }, get cast() { return cast; }, get tape() { return tape; }, get cars() { return cars; }, get loose() { return loose; }, camera, pipe, fx, sound, hud, get calm() { return calm(); }, news: () => { if (mode === "over") panel.draw(); }, ended: () => { results(1); nextClip(); } });
function nextClip() { show.rest(); }
function replay(dt: number) { pipe.slow = ease(pipe.slow, 0, 8, dt); pipe.wind = ease(pipe.wind, 0, 8, dt); fx.marks.land(null, 0, 0, 0); show.update(dt); }

// ---- The start line, behind the menus ----------------------------------
const P = new Vector3(), L = new Vector3();
function idle(dt: number) {
  // Whoever is chosen has the place in front, where the light is.
  const mine = Math.max(0, race.people.findIndex((p) => p.id === preview.who)), all = race.skaters, front = all.reduce((a, b) => (b.spots[0].lat > a.spots[0].lat ? b : a)); if (front !== all[mine]) { const { s, lat } = all[mine].spots[0], to = front.spots[0]; all[mine].place(to.s, to.lat); front.place(s, lat); }
  stage.lift = ease(stage.lift, panel.page?.name === "rider" ? 0 : 0.6, 5, dt);
  for (const [i, s] of race.skaters.entries()) cast[i].update(s, race.terrain, 1, dt, null, true); race.traffic.step([], dt); cars.place(race.traffic.cars); fx.update(dt); const who = cast[mine], r = course.main, page = panel.page?.name, q = r.near(16), a = who.at; let f = 34;
  for (const c of cast) { const l = c.look as { hold?: number }; c.group.visible = page !== "rider" || c === who; l.hold = c === who ? ease(l.hold ?? 0, page === "rider" && panel.row === "Board" ? 1 : 0, 6, dt) : 0; }
  if (page === "rider") { const w = Math.sin(time * 0.22) * 0.25; P.set(a.x + q.fx * 3.7 + q.rx * (0.9 + w), a.y + 1.25, a.z + q.fz * 3.7 + q.rz * (0.9 + w)); L.set(a.x + q.rx * -0.75, a.y + 0.93, a.z + q.rz * -0.75); f = 38;  if (innerWidth <= 700) { L.set(a.x, a.y - 0.1, a.z); f = 60; } }
  else { const w = time * 0.05; r.point(8.4, 2.9 + Math.sin(w) * 0.4, cheap); P.set(cheap.x, r.height(8.4) + 1.05 + Math.sin(w * 1.7) * 0.08, cheap.z); r.point(60, -13, cheap); L.set(cheap.x, r.height(60) + 6.5, cheap.z); f = 50; }
  const k = menuCam.fresh ? 1 : 1 - Math.exp(-3.4 * dt); menuCam.p.lerp(P, k); menuCam.l.lerp(L, k); menuCam.f = mix(menuCam.f, f, k); menuCam.fresh = false; camera.up.set(0, 1, 0); camera.position.copy(menuCam.p); camera.lookAt(menuCam.l); camera.fov = menuCam.f; camera.updateProjectionMatrix(); pipe.boost = 0; pipe.focus.w = 0; pipe.exposure = ease(pipe.exposure, page === "rider" ? mood.exposure.rider : mood.exposure.menu, 5, dt);
}

let last = performance.now(), still = 0, away = 0;
function frame(now: number) { const real = Math.min(250, now - last), dt = Math.min(0.05, real / 1000); last = now; requestAnimationFrame(frame); if (mode === "load") return;
  // Nothing moves while paused, and nobody is looking at a window in the background: then the graphics chip may rest.
  still = mode === "pause" ? still + 1 : 0; if (still > 24) { controls.read(dt); return; } if (!document.hasFocus() && !DEBUG && mode !== "race") { if (away++ % 3) { last = now - real; return; } tickAll(dt); return; } away = 0; tickAll(dt); stage.pace(real); }
function tickAll(dt: number) {
  time += mode === "race" ? dt * Math.max(0.05, slow * show.rate) : dt; if (mode !== "race") controls.read(dt); if (mode === "race") { if (!waiting(dt)) ride(dt); } else if (mode === "menu") { idle(dt); sound.rest(dt, course.air?.(START).sea); } else if (mode === "over" || mode === "watch") replay(dt);
  if (mode !== "race") pipe.fade = ease(pipe.fade, 0, 9, dt); (shared.uOwn.value as Vector3).copy((mode === "menu" && cast[race.people.findIndex((p) => p.id === preview.who)] || cast[0]).at);
  race.traffic.cars.forEach((c, i) => { const q = (mode === "watch" && show.cars[i]) || c; pipe.mover(`c${i}`, q.x, q.y, q.z, 2.6, 2.2); });
  const at = mode === "menu" ? camera.position : cast[0].at, s = mode === "race" || mode === "pause" ? race.skaters[0].progress : mode === "menu" ? course.main.locate(at.x, at.z).s : show.along; stage.draw(at, s, time);
}
dressAll(); await line(true); await must(() => stage.warm(note)); stage.settings(save.data.settings); applySettings(); home();
if (DEBUG) Object.assign(window, { __g: { go, home, menus, listed, sound, hud, hints, coursePage: () => menus.course(), riderPage: () => menus.riders(), open: (id: string) => open(infoOf(id)).then(() => home()), results, watch, pause, line, tickAll, panel, controls, stage, save, pipe, camera, get race() { return race; }, get tape() { return tape; }, get cast() { return cast; }, get chase() { return chase; }, show, fx, get mode() { return mode; },
  until(f: () => boolean, max = 200) { let n = 0; while (!f() && n++ < max * 60) { time += 1 / 60; ride(1 / 60); } for (let i = 0; i < 3; i++) tickAll(1 / 60); return n / 60; },
  /** Runs the game on without waiting for the clock. */ skip(seconds: number, fps = 60) { for (let i = 0; i < seconds * fps; i++) { time += 1 / fps; if (mode === "race") ride(1 / fps); else if (mode === "menu") idle(1 / fps); else replay(1 / fps); } for (let i = 0; i < 3; i++) tickAll(1 / fps); } } });
loading.done(); if (!DEBUG || !query.has("still")) { last = performance.now(); requestAnimationFrame(frame); } (window as unknown as Record<string, unknown>).__ready = true;
