import { Vector3 } from "three";
import { Actor, FRAME } from "./game/actor";
import { Chase, Trackside } from "./game/chase";
import { Controls, type Press } from "./game/controls";
import { clock, Hud } from "./game/hud";
import { Loose } from "./game/loose";
import { type Page, Panel, type Row } from "./game/panel";
import { BOARDS, type Ghost, type Item, KITS, Save } from "./game/save";
import { Sound } from "./game/sound";
import { Sparks } from "./game/sparks";
import { breath, Stage } from "./game/stage";
import { Tape } from "./game/tape";
import { OUTFITS, Rider } from "./render/rider";
import { clamp, ease, mix, smooth, wrap } from "./sim/math";
import { shared } from "./render/light";
import { START } from "./sim/course";
import { PEOPLE, Race, STEP } from "./sim/race";
import { type Event, noInput } from "./sim/skater";
import { Cars } from "./world/cars";

const el = <T extends HTMLElement>(q: string) => document.querySelector(q) as T, query = new URLSearchParams(location.search), DEBUG = import.meta.env.DEV && query.has("debug");
const stage = new Stage(el<HTMLCanvasElement>("#view")), save = new Save(), controls = new Controls(), sound = new Sound(), hud = new Hud(), panel = new Panel(), fx = new Sparks();
const note = (t: string, k: number) => { el("#load p").textContent = t; el<HTMLElement>("#load i").style.transform = `scaleX(${k})`; };
await stage.load(note); stage.scene.add(fx.mesh); fx.add("spray", 0, -50, 0, 0, 0, 0, 0.1, 0.1);

for (const a of stage.riders.values()) stage.pipe.flow.follow(a.group);
const { camera, course, world, pipe } = stage, actors = new Map([...stage.riders].map(([id, r]) => [id, new Actor(r)])), cheap = { x: 0, y: 0, z: 0 };
let race = new Race(save.data.who, true, false, course), cars = new Cars(race.traffic.cars, true), chase = new Chase(camera, race.terrain), side = new Trackside(camera, race.terrain), loose = new Loose(world.props, race.terrain, fx), tape = new Tape(5, race.traffic.cars); stage.scene.add(cars.group);
let cast: Actor[] = [], ghostActor: Actor | null = null, ghost: Ghost | null = null; const ghosts = new Map<string, Actor>();
type Mode = "menu" | "race" | "pause" | "over" | "watch";
let mode: Mode = "menu", opened = 0, racing = true, time = 0, left = 0, slow = 1, slowFor = 0, slowUsed = false, falls = 0, grinds = 0, bestCombo = 0, ways: number[] = [], over = 0, beeped = -4, clip = { at: 0, end: 0, n: 0 }, tested = 0, lastRun: { items: Item[]; best: boolean; place: number; time: number; score: number } | null = null, hints = 0, hintT = 0, preview = { who: save.data.who, board: save.data.board, kit: save.data.kit }, menuCam = { p: new Vector3(), l: new Vector3(), f: 40, fresh: true }, hornSeen = new Set<object>();

const dressed = (id: string, mine: boolean) => { const r = stage.riders.get(id)!, b = BOARDS.find((i) => i.id === preview.board), k = KITS.find((i) => i.id === preview.kit); if (mine) r.dress(k?.colour ?? null, b?.colour ?? null, b?.wheels ?? null); else r.dress(null, null, null); };
const dressAll = () => { for (const p of PEOPLE) dressed(p.id, p.id === preview.who); };
const applySettings = (size = false) => { const s = save.data.settings; sound.volumes(s.sound, s.music); chase.still = !s.shake; pipe.blur = s.blur ? 0.4 : 0; if (size) { stage.settings(s); still = 0; } save.write(); };

/** Puts everybody at the start line. */
async function line(withRivals: boolean, who = save.data.who) {
  racing = withRivals; race = new Race(who, withRivals, DEBUG && query.has("auto"), course, 1 + Math.floor(Math.random() * 1e6)); if (DEBUG && query.has("seed")) race = new Race(who, withRivals, query.has("auto"), course, +query.get("seed")!);
  cast = race.people.map((p) => actors.get(p.id)!); for (const [id, a] of actors) a.group.visible = race.people.some((p) => p.id === id); race.skaters.forEach((s, i) => { cast[i].reset(s); (cast[i].look as { hold?: number }).hold = 0; cast[i].update(s, race.terrain, 1, 0, null, true); });
  loose.reset(); loose = new Loose(world.props, race.terrain, fx); fx.clear(); chase = new Chase(camera, race.terrain); chase.still = !save.data.settings.shake; side = new Trackside(camera, race.terrain); tape = new Tape(cast.length, race.traffic.cars); cars.place(race.traffic.cars);
  left = 0; tested = 0; heardLog.length = 0; rails.clear(); told = 0; slow = 1; slowFor = 0; falls = grinds = bestCombo = over = 0; ways = []; beeped = -4; lastRun = null; hornSeen = new Set(); pipe.cut(); if (ghostActor) ghostActor.group.visible = false; ghost = null;
}
let turn = 0, holding = 0;
async function go(withRivals: boolean) {
  const mine = ++turn; pipe.exposure = 0.8; await line(withRivals); if (!withRivals) { ghost = save.ghost(); if (ghost) { let g = ghosts.get(ghost.who); if (!g) { g = new Actor(await Rider.load(ghost.who)); g.fade(); ghosts.set(ghost.who, g); stage.scene.add(g.group); } ghostActor = g; g.group.visible = false; } }
  if (mine !== turn) return;
  controls.release(); panel.close(); hud.start(race, race.people.map((p, i) => (i ? OUTFITS[p.id].board : BOARDS.find((b) => b.id === save.data.board)?.colour ?? OUTFITS[p.id].board))); hud.show(true); hints = save.data.runs ? 99 : 0; hintT = 0; mode = "race"; document.body.classList.add("play"); sound.music?.mood(1); sound.music?.muffle(0);
}

// ---- Menus -------------------------------------------------------------
const pct = (v: number) => (v < 0.01 ? "Off" : `${Math.round(v * 100)}%`), step = (v: number, d: number) => clamp(Math.round((v + d * 0.1) * 10) / 10, 0, 1);
const settingsRows = (): Row[] => { const s = save.data.settings; return [
  { label: "Sound", value: () => pct(s.sound), change: (d) => { s.sound = step(s.sound, d); applySettings(); } }, { label: "Music", value: () => pct(s.music), change: (d) => { s.music = step(s.music, d); applySettings(); } },
  { label: "Sharpness", value: () => ({ auto: "Automatic", high: "High", low: "Low" })[s.sharp], change: (d) => { const a = ["auto", "high", "low"] as const; s.sharp = a[(a.indexOf(s.sharp) + d + 3) % 3]; applySettings(true); }, note: () => "Automatic lowers the resolution when frames come late." },
  { label: "Motion blur", value: () => (s.blur ? "On" : "Off"), change: () => { s.blur = !s.blur; applySettings(); } }, { label: "Camera shake", value: () => (s.shake ? "On" : "Off"), change: () => { s.shake = !s.shake; applySettings(); } } ]; };
const key = (k: string) => `<kbd>${k}</kbd>`, KEYS = (): [string, string][] => controls.pad ? [["Steer", key("Left stick")], ["Crouch for speed, brake", `${key("RT")} ${key("LT")}`], ["Slide round a corner", `${key("LT")} + steer`], ["Jump: hold, let go", key("A")], ["Flip (add a direction for others)", key("X")], ["Grab in the air", key("B")], ["Balance on two wheels", `${key("B")} on the ground`], ["Spin", `${key("A")} + steer in the air`], ["Grind a rail", key("Y")], ["Boost", key("Press a stick")], ["Push a rival left, right", `${key("LB")} ${key("RB")}`], ["Pause", key("Start")]] : [["Steer", `${key("A")} ${key("D")} or arrows`], ["Crouch for speed, brake", `${key("W")} ${key("S")}`], ["Slide round a corner", `${key("S")} + steer`], ["Jump: hold, let go", key("Space")], ["Flip (add a direction for others)", key("J")], ["Grab in the air", key("K")], ["Balance on two wheels", `${key("K")} on the ground`], ["Spin", `${key("Space")} + steer in the air`], ["Grind a rail", key("L")], ["Boost", key("Shift")], ["Push a rival left, right", `${key("Q")} ${key("E")}`], ["Look back, restart (hold), pause", `${key("C")} ${key("R")} ${key("Esc")}`]];
const home = (at = 0) => { mode = "menu"; hud.show(false); document.body.classList.remove("play"); el("#watch").classList.remove("on"); sound.quiet(); sound.music?.mood(0); sound.music?.muffle(0); preview = { who: save.data.who, board: save.data.board, kit: save.data.kit }; dressAll(); panel.open({ name: "home", rows: [{ label: "Race", act: () => void go(true) }, { label: "Solo run", act: () => void go(false), note: () => (save.data.best ? `Chase the ghost of your best, ${clock(save.data.best)}.` : "The street to yourself. Your best run comes back as a ghost.") }, { label: "Rider", value: () => PEOPLE.find((p) => p.id === save.data.who)!.name, change: (d) => pick(d, true), act: () => riderPage() }, { label: "Controls", act: () => controlsPage(() => home(3)), minor: true }, { label: "Settings", act: () => settingsPage(() => home(4)), minor: true }], note: () => (save.data.best ? `Best run ${clock(save.data.best)}` : `Hilltop to harbour, ${((course.finish - START) / 1000).toFixed(1)} km`) }, at); menuCam.fresh = true; };
const controlsPage = (back: () => void) => panel.open({ name: "keys", title: "Controls", tableKind: "keys", table: () => KEYS().map(([a, b]) => `<div>${a}<span>${b}</span></div>`).join(""), rows: [{ label: "Back", act: back }], back });
const settingsPage = (back: () => void) => panel.open({ name: "settings", title: "Settings", rows: [...settingsRows(), { label: "Back", act: back }], back });
const pick = (d: number, keep = false) => { const i = PEOPLE.findIndex((p) => p.id === preview.who); preview.who = PEOPLE[(i + d + PEOPLE.length) % PEOPLE.length].id; if (keep) { save.data.who = preview.who; save.write(); } dressAll(); };
const cycle = (list: Item[], id: string, d: number) => list[(list.findIndex((i) => i.id === id) + d + list.length) % list.length].id;
const riderPage = () => { const back = () => { save.data.who = preview.who; if (save.has("board", preview.board)) save.data.board = preview.board; if (save.has("kit", preview.kit)) save.data.kit = preview.kit; save.write(); void line(true).then(() => home(2)); }, me = () => PEOPLE.find((p) => p.id === preview.who)!, it = (l: Item[], id: string) => l.find((i) => i.id === id)!, ok = () => save.has("board", preview.board) && save.has("kit", preview.kit), bar = (n: string, k: "speed" | "turn" | "pop" | "balance") => { const all = PEOPLE.map((p) => p.skill[k]), lo = Math.min(...all), v = clamp(2 + Math.round(((me().skill[k] - lo) / (Math.max(...all) - lo)) * 3), 2, 5); return `<div>${n}<span>${"●".repeat(v)}<span style="opacity:.3">${"●".repeat(5 - v)}</span></span></div>`; };
  panel.open({ name: "rider", right: true, get title() { return me().name; }, lead: () => me().line, tableKind: "sum", table: () => bar("Speed", "speed") + bar("Turning", "turn") + bar("Jump", "pop") + bar("Balance", "balance"), rows: [
    { label: "Rider", value: () => me().name.split(" ")[0], change: (d) => pick(d) },
    { label: "Board", value: () => it(BOARDS, preview.board).name, colour: () => it(BOARDS, preview.board).colour ?? OUTFITS[preview.who].board, shut: () => !save.has("board", preview.board), change: (d) => { preview.board = cycle(BOARDS, preview.board, d); dressAll(); }, note: () => (save.has("board", preview.board) ? "" : `Locked. ${it(BOARDS, preview.board).how}.`) },
    { label: "Clothes", value: () => it(KITS, preview.kit).name, colour: () => it(KITS, preview.kit).colour, shut: () => !save.has("kit", preview.kit), change: (d) => { preview.kit = cycle(KITS, preview.kit, d); dressAll(); }, note: () => (save.has("kit", preview.kit) ? "" : `Locked. ${it(KITS, preview.kit).how}.`) },
    { label: "Done", act: back, note: () => (ok() ? "" : "Locked items won't be used.") }], back } as Page); };
const pause = () => { if (mode !== "race") return; mode = "pause"; hud.show(false); sound.quiet(); sound.music?.muffle(0.8); document.body.classList.remove("play"); const again = () => { mode = "race"; hud.show(true); panel.close(); controls.release(); document.body.classList.add("play"); sound.music?.muffle(0); }; const show = (at = 0) => panel.open({ name: "pause", title: "Paused", rows: [{ label: "Carry on", act: again }, { label: "Start again", act: () => void go(racing) }, { label: "Controls", act: () => controlsPage(() => show(2)), minor: true }, { label: "Settings", act: () => settingsPage(() => show(3)), minor: true }, { label: "Leave", act: () => void line(true).then(() => home()), minor: true }], back: again }, at); show(); };
const results = (at = 0) => { const r = lastRun!; if (mode === "race") { opened = performance.now(); sound.music?.mood(1); } mode = "over"; if (ghostActor) ghostActor.group.visible = false; hud.show(false); el("#watch").classList.remove("on"); document.body.classList.remove("play");
  panel.open({ name: "over", title: racing ? ["", "First", "Second", "Third", "Fourth", "Fifth"][r.place] : clock(r.time), lead: () => (racing ? `${clock(r.time)}${r.best ? ", your best yet" : ""}` : r.best ? "Your best yet" : `Best ${clock(save.data.best!)}`), tableKind: racing ? "" : "sum",
    table: () => (racing ? race.order.map((i, k) => { const f = race.finishes.find((q) => q.who === i); return `<div class="${i ? "" : "me"}">${k + 1}<span>${race.people[i].name}</span><span>${f ? clock(f.time) : "still riding"}</span></div>`; }).join("") : "") + (racing ? "" : `<div>Score<span>${r.score.toLocaleString("en")}</span></div><div>Best combo<span>${bestCombo.toLocaleString("en")}</span></div><div>Falls<span>${falls}</span></div>`),
    rows: [{ label: racing ? "Race again" : "Run again", act: () => void go(racing) }, { label: "Watch the replay", act: watch }, { label: "Menu", act: () => void line(true).then(() => home()) }], note: () => (r.items.length ? r.items.map((i) => `New ${i.kind}: <b>${i.name}</b>`).join("<br>") : racing ? `Score ${r.score.toLocaleString("en")}, best combo ${bestCombo.toLocaleString("en")}` : ""), back: () => void line(true).then(() => home()) }, at); };
let began = 0; const watch = () => { began = performance.now(); mode = "watch"; told = 0; panel.close(); left = 0; loose.reset(); clip = { at: 0, end: tape.length, n: 0 }; replayed = 0; pipe.cut(); side.restart(); el("#watch").classList.add("on"); };

controls.onAny = () => { sound.wake(); sound.music?.start(); if (mode === "menu") sound.music?.mood(0); }; addEventListener("pointerdown", () => { controls.onAny(); if (mode === "watch") { results(1); nextClip(); } }); addEventListener("keydown", (e) => { if (mode === "watch" && !e.repeat && performance.now() - began > 300) { results(1); nextClip(); } }); panel.onMove = () => sound.tick(); panel.onAct = () => sound.choose();
controls.onPress = (k: Press) => { if (mode === "over" && performance.now() - opened < 600) return; if (mode === "watch") { results(1); nextClip(); return; } if (panel.page) { panel.press(k); return; } if (mode === "race" && k === "pause") pause(); };
addEventListener("blur", () => { if (!DEBUG) pause(); }); document.addEventListener("visibilitychange", () => { if (document.hidden) pause(); }); addEventListener("resize", () => { stage.fit(); still = 0; });

// ---- Riding ------------------------------------------------------------
const HINTS: [number, () => string][] = [[1.5, () => `Steer with ${controls.pad ? key("the left stick") : `${key("A")} ${key("D")}`} and crouch with ${key(controls.pad ? "RT" : "W")} to go faster.`], [8, () => `Hold ${key(controls.pad ? "A" : "Space")} and let go to jump. The longer you hold, the higher you go.`], [15, () => `In the air, press ${key(controls.pad ? "X" : "J")} to flip or hold ${key(controls.pad ? "B" : "K")} to grab. Tricks fill your boost.`], [23, () => `Hold ${key(controls.pad ? "a stick down" : "Shift")} to spend the boost.`], [31, () => `Jump near a rail and press ${key(controls.pad ? "Y" : "L")} to grind it.`], [40, () => `Brake and steer together with ${key(controls.pad ? "LT" : "S")} to slide round a sharp corner.`]];
function hint(dt: number) { const box = el("#hint"); hintT = Math.max(0, hintT - dt); if (hints < HINTS.length && race.clock > HINTS[hints][0]) { box.innerHTML = HINTS[hints][1](); hintT = 5.5; hints++; } if (holding > 0.08) { box.innerHTML = `Keep holding ${key("R")} to start again.`; hintT = Math.max(hintT, 0.3); } box.classList.toggle("on", hintT > 0 && mode === "race"); }
function heard(e: Event, i: number) {
  const a = cast[i], d = a.at.distanceTo(camera.position), near = i ? clamp(1.25 - d / 30, 0, 1) * 0.6 : 1, dx = a.at.x - camera.position.x, dz = a.at.z - camera.position.z, pan = i ? clamp((dx * Math.cos(chase.yaw) + dz * Math.sin(chase.yaw)) / 8, -0.8, 0.8) : 0; if (e.kind !== "shove" || !e.hit || !i || near) sound.event(e, near, pan, !i); if (e.kind === "land") a.look.hit = e.hard; if (e.kind === "knock") loose.knock(e.block, race.skaters[i], tape.length);
  heardLog.push({ at: tape.length, e, i }); if (i) return; hud.event(e); if (e.kind === "respawn") { chase.cut(); pipe.cut(); pipe.fade = 1; }
  if (e.kind === "land") { chase.bump(clamp(e.hard / 22, 0, 0.5)); if (e.hard > 5) controls.buzz(clamp(e.hard / 16, 0, 1), 110); const s = race.skaters[0]; if (e.hard > 4 && s.ground.kind !== "wood") for (let n = 0; n < e.hard * 2.4; n++) { const q = Math.random() * 6.28; fx.add(n % 3 ? "spray" : "dust", a.at.x + Math.cos(q) * 0.25, a.at.y + 0.04, a.at.z + Math.sin(q) * 0.25, s.vx * 0.6 + Math.cos(q) * 2.4, 0.6 + Math.random() * 1.6, s.vz * 0.6 + Math.sin(q) * 2.4, 0.025, 0.45, 0.4); } }
  else if (e.kind === "bail") { falls++; chase.bump(0.9); controls.buzz(1, 260); tape.mark(900); } else if (e.kind === "banked") { bestCombo = Math.max(bestCombo, e.points); tape.mark(e.points); } else if (e.kind === "grind") { rails.add(e.rail); grinds = rails.size; controls.buzz(0.4, 90); } else if (e.kind === "fork" && e.route) { if (!ways.includes(e.route)) ways.push(e.route); } else if (e.kind === "near") tape.mark(300); else if (e.kind === "shove" && e.hit) { chase.bump(0.3); tape.mark(500); } else if (e.kind === "knock") chase.bump(0.35);
}
function ride(dt: number) {
  shown = [];
  const me = race.skaters[0], input = controls.read(dt), t = race.traffic.cars; if (mode !== "race") return;
  holding = controls.again ? holding + dt : 0; if (holding > 0.7) { holding = -Infinity; void go(racing); return; }
  // Time slows at the top of a really big jump, once each.
  if (me.mode === "air" && !slowUsed && me.air > 0.45 && me.vy < 1.5) { const r = course.routes[me.route], h = me.y - r.height(me.spots[me.route].s); if (h > 2.7) { slowUsed = true; slowFor = 0.75; tape.mark(1100 + h * 60); } } if (me.mode !== "air") { slowUsed = false; slowFor = Math.min(slowFor, 0.05); } slowFor -= dt; slow = ease(slow, slowFor > 0 ? 0.36 : 1, slowFor > 0 ? 14 : 7, dt); sound.music?.muffle((1 - slow) * 0.9);
  left = Math.min(left + dt * slow, 0.1); while (left >= STEP) { race.skaters.forEach((s, i) => cast[i].keep(s)); race.step(input); left -= STEP; }
  const k = left / STEP, gdt = dt * slow; race.skaters.forEach((s, i) => { cast[i].update(s, race.terrain, k, gdt, cast[i].at.distanceTo(camera.position) < 45 ? fx : null, race.clock < 0); if (cast[i].fall && cast[i].fall!.thump > 3) { if (!i) { sound.thud(clamp(cast[i].fall!.thump / 9, 0.2, 1)); chase.bump(0.2); } cast[i].fall!.thump = 0; } });
  race.skaters.forEach((s, i) => { for (const e of s.events) heard(e, i); s.events.length = 0; }); cars.place(t); fx.update(gdt); loose.update(gdt); if (race.clock > -0.5) { const n = Math.max(1, Math.ceil(gdt * tape.hz)); for (let i = 0; i < n; i++) tape.write(gdt / n, cast, t, me); }
  const tick = Math.ceil(-race.clock); if (race.clock < 0 && tick !== beeped && tick <= 3 && tick > 0) { beeped = tick; hud.say(String(tick), "", 0.7); sound.beep(false); } if (race.clock >= 0 && beeped !== 0) { beeped = 0; hud.say("Go", "go", 0.8); sound.beep(true); }
  if (ghost && ghostActor) { const f = race.clock * ghost.hz + ghost.hz * 0.5, i = Math.floor(f), n = ghost.frames.length / FRAME; ghostActor.group.visible = race.clock > 0 && i < n - 2 && ghost.frames[i * FRAME + 7] !== 3 && ghost.frames[(i + 1) * FRAME + 7] !== 3; if (ghostActor.group.visible) ghostActor.read(ghost.frames, i * FRAME, (i + 1) * FRAME, f - i, gdt); let j = 0; while (j < ghost.along.length - 1 && ghost.along[j] < me.progress) j++; hud.gap(race.clock > 3 && !me.finished ? me.time - (j / ghost.hz - 0.5) : null); }
  chase.update(cast[0], me, gdt, controls.back); let car = { gap: 99, pan: 0 }; for (const c of t) { const dx = c.x - camera.position.x, dz = c.z - camera.position.z, d = Math.hypot(dx, dz); if (d < car.gap) car = { gap: d, pan: (dx * Math.cos(chase.yaw) + dz * Math.sin(chase.yaw)) / 8 }; if (c.horn > 2.3 && !hornSeen.has(c)) { hornSeen.add(c); if (d < 60) sound.horn(clamp(1.2 - d / 55, 0, 1), clamp(car.pan, -0.7, 0.7)); } else if (c.horn <= 0) hornSeen.delete(c); }
  const m = me.progress, z = course.zones; sound.ride(me, dt, car, slow, { sea: smooth(z.pier[0] - 160, z.pier[0] + 60, m), tunnel: smooth(z.tunnel[0] - 8, z.tunnel[0] + 12, m) * smooth(z.tunnel[1] + 8, z.tunnel[1] - 12, m) }); if (race.clock > 0 && !me.finished) sound.music?.mood(me.boosting || m > course.finish - 420 ? 2 : 1);
  pipe.fade = ease(pipe.fade, 0, 9, dt); pipe.boost = ease(pipe.boost, me.boosting ? 1 : 0, 7, dt); keepSharp(); hud.update(race, me, gdt); hint(dt);
  if (me.finished) { over += dt; if (!lastRun) finish(); if (over > 2.6) { nextClip(); results(); } }
}
/** The rider stays clear while the street around them smears. */
const V = new Vector3(); function keepSharp() { V.copy(cast[0].at); V.y += 0.85; const d = V.distanceTo(camera.position); V.project(camera); pipe.focus.set(V.x * 0.5 + 0.5, V.y * 0.5 + 0.5, clamp(0.95 / (d * Math.tan((camera.fov * Math.PI) / 360) * 2), 0.05, 0.6), 1); }
function finish() {
  const me = race.skaters[0], place = race.order.indexOf(0) + 1; tape.mark(1e6); const g = tape.ghost(), old = save.data.best, r = save.finish({ place, racing, time: me.time, falls, grinds, skater: me, ways, bestCombo }); if (r.best || old === null) save.keepGhost({ who: race.people[0].id, time: me.time, ...g }); lastRun = { ...r, place, time: me.time, score: me.score }; hud.say(racing ? ["", "First", "Second", "Third", "Fourth", "Fifth"][place] : "Finish", "go", 2.4); sound.event({ kind: "banked", points: 0, boost: 1 }, 1, 0, true); controls.buzz(0.7, 300); sound.music?.mood(place === 1 ? 2 : 1);
}

const nothing = noInput();
// ---- Replay ------------------------------------------------------------
const heardLog: { at: number; e: Event; i: number }[] = []; let told = 0; const rails = new Set<object>();
let replayed = 0, shown: { x: number; y: number; z: number }[] = [];
function nextClip() { const best = [...tape.moments].sort((a, b) => b.worth - a.worth).filter((m, i, l) => l.findIndex((q) => Math.floor((q.at / Math.max(1, tape.length)) * 5.99) === Math.floor((m.at / Math.max(1, tape.length)) * 5.99)) === i).filter((m, i, l) => l.slice(0, i).every((q) => Math.abs(q.at - m.at) > 6)).sort((a, b) => a.at - b.at), m = best[clip.n % Math.max(1, best.length)] ?? { at: 6 }; clip = { at: clamp(m.at - 4.2, 0, tape.length), end: Math.min(tape.length, m.at + 2.2), n: clip.n + 1 }; side.restart(); pipe.cut(); fx.clear(); loose.reset(); replayed = 0; for (const k of loose.log) if (k.at < clip.at) replayed++; }
function replay(dt: number) {
  if (tape.count < 2) return;
  // The others finish their race meanwhile, so the table can fill up.
  if (racing && race.finishes.length < race.people.length && tested < 60 * 60) { const n = race.finishes.length; for (let i = 0; i < 90; i++) race.step(nothing); for (const s of race.skaters) s.events.length = 0; tested++; if (race.finishes.length !== n && mode === "over") panel.draw(); }
  clip.at += dt; if (clip.at >= clip.end) { if (mode === "watch") { results(1); } nextClip(); } const spots = tape.play(clip.at, cast, dt); cars.place(spots); shown = spots; while (replayed < loose.log.length && loose.log[replayed].at <= clip.at) { const k = loose.log[replayed++]; loose.launch(k.id, k.route, k.vx, k.vz); } fx.update(dt); loose.update(dt);
  for (const a of cast) { const l = a.look, v = l.speed; if (l.mode === "ground" && Math.random() < dt * (v * 2 + Math.abs(l.slide) * 90)) fx.add("spray", a.at.x + (Math.random() - 0.5) * 0.2, a.at.y + 0.04, a.at.z + (Math.random() - 0.5) * 0.2, Math.sin(a.heading) * v * 0.5, 0.8 + Math.random(), -Math.cos(a.heading) * v * 0.5, 0.03, 0.4, 0.25); if (l.mode === "grind" && Math.random() < dt * 80) fx.add("spark", a.at.x, a.at.y + 0.03, a.at.z, Math.sin(a.heading) * v * 0.4 + (Math.random() - 0.5) * 3, 1 + Math.random() * 2, -Math.cos(a.heading) * v * 0.4 + (Math.random() - 0.5) * 3, 0.009, 0.5, 0, a.at.y - 0.6); }
  if (mode === "watch") { // Heard from the camera's place, as it was during the ride.
    for (; told < heardLog.length && heardLog[told].at <= clip.at; told++) { const { e, i } = heardLog[told], d = cast[i].at.distanceTo(camera.position), dx = cast[i].at.x - camera.position.x, dz = cast[i].at.z - camera.position.z, e0 = camera.matrixWorld.elements; if (e.kind !== "trick" && e.kind !== "banked" && e.kind !== "lost") sound.event(e, clamp(1.15 - d / 45, 0, 1) * (i ? 0.6 : 1), clamp((dx * e0[0] + dz * e0[2]) / 10, -0.8, 0.8), false); }
    const l = cast[0].look, r = race.skaters[0]; sound.ride({ speed: l.speed * clamp(1.3 - cast[0].at.distanceTo(camera.position) / 40, 0.15, 1), mode: l.mode === "idle" ? "ground" : l.mode, slide: l.slide, balance: l.balance, boosting: false, rail: null, ground: { ...r.ground, kind: "road" } } as unknown as typeof r, dt, { gap: 99, pan: 0 }, 1, { sea: 0, tunnel: 0 });
  }
  const me = cast[0]; pipe.exposure = ease(pipe.exposure, 1.02, 5, dt); if (side.update(me.at, me.heading, me.look.speed, dt)) pipe.cut(); pipe.boost = ease(pipe.boost, 0, 7, dt); keepSharp();
}

// ---- The start line, behind the menus ----------------------------------
const P = new Vector3(), L = new Vector3();
function idle(dt: number) {
  for (const [i, s] of race.skaters.entries()) cast[i].update(s, race.terrain, 1, dt, null, true); race.traffic.step([], dt); cars.place(race.traffic.cars); fx.update(dt); const who = cast[race.people.findIndex((p) => p.id === preview.who)] ?? cast[0], r = course.main, page = panel.page?.name, q = r.near(16), a = who.at; let f = 34;
  for (const c of cast) { const l = c.look as { hold?: number }; c.group.visible = page !== "rider" || c === who; l.hold = c === who ? ease(l.hold ?? 0, page === "rider" && panel.row === "Board" ? 1 : 0, 6, dt) : 0; }
  if (page === "rider") { const w = Math.sin(time * 0.22) * 0.25; P.set(a.x + q.fx * 3.7 + q.rx * (0.9 + w), a.y + 1.25, a.z + q.fz * 3.7 + q.rz * (0.9 + w)); L.set(a.x + q.rx * -0.75, a.y + 0.93, a.z + q.rz * -0.75); f = 38; }
  else { const w = time * 0.05; r.point(8.4, 2.9 + Math.sin(w) * 0.4, cheap); P.set(cheap.x, r.height(8.4) + 1.05 + Math.sin(w * 1.7) * 0.08, cheap.z); r.point(60, -13, cheap); L.set(cheap.x, r.height(60) + 6.5, cheap.z); f = 50; }
  const k = menuCam.fresh ? 1 : 1 - Math.exp(-3.4 * dt); menuCam.p.lerp(P, k); menuCam.l.lerp(L, k); menuCam.f = mix(menuCam.f, f, k); menuCam.fresh = false; camera.up.set(0, 1, 0); camera.position.copy(menuCam.p); camera.lookAt(menuCam.l); camera.fov = menuCam.f; camera.updateProjectionMatrix(); pipe.boost = 0; pipe.focus.w = 0; pipe.exposure = ease(pipe.exposure, page === "rider" ? 0.86 : 0.8, 5, dt);
}

let last = performance.now(), still = 0, away = 0;
function frame(now: number) { const real = Math.min(250, now - last), dt = Math.min(0.05, real / 1000); last = now; requestAnimationFrame(frame);
  // Nothing moves while paused, and nobody is looking at a window in the background: then the graphics chip may rest.
  still = mode === "pause" ? still + 1 : 0; if (still > 24) { controls.read(dt); return; } if (!document.hasFocus() && !DEBUG && mode !== "race") { if (away++ % 3) { last = now - real; return; } tickAll(dt); return; } away = 0; tickAll(dt); stage.pace(real); }
function tickAll(dt: number) {
  time += dt; if (mode !== "race") controls.read(dt); if (mode === "race") ride(dt); else if (mode === "menu") idle(dt); else if (mode === "over" || mode === "watch") replay(dt);
  if (mode !== "race") pipe.fade = ease(pipe.fade, 0, 9, dt); (shared.uOwn.value as Vector3).copy((mode === "menu" && cast[race.people.findIndex((p) => p.id === preview.who)] || cast[0]).at);
  race.traffic.cars.forEach((c, i) => { const q = shown[i] ?? c; pipe.mover(`c${i}`, q.x, q.y, q.z, 2.6, 2.2); });
  const at = mode === "menu" ? camera.position : cast[0].at, s = mode === "race" || mode === "pause" ? race.skaters[0].progress : course.main.locate(at.x, at.z).s; stage.draw(at, s, time);
}
dressAll(); await line(true); await stage.warm(note); stage.settings(save.data.settings); applySettings(); home(); void wrap; void breath;
if (DEBUG) Object.assign(window, { __g: { go, home, results, watch, riderPage, pause, line, tickAll, panel, controls, stage, save, pipe, camera, get race() { return race; }, get tape() { return tape; }, get cast() { return cast; }, get chase() { return chase; }, get mode() { return mode; },
  until(f: () => boolean, max = 200) { let n = 0; while (!f() && n++ < max * 60) { time += 1 / 60; ride(1 / 60); } for (let i = 0; i < 3; i++) tickAll(1 / 60); return n / 60; },
  /** Runs the game on without waiting for the clock. */ skip(seconds: number, fps = 60) { for (let i = 0; i < seconds * fps; i++) { time += 1 / fps; if (mode === "race") ride(1 / fps); else if (mode === "menu") idle(1 / fps); else replay(1 / fps); } for (let i = 0; i < 3; i++) tickAll(1 / fps); } } });
el("#load").classList.add("gone"); if (!DEBUG || !query.has("still")) { last = performance.now(); requestAnimationFrame(frame); } (window as unknown as Record<string, unknown>).__ready = true;
