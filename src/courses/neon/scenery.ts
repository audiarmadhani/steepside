import { ground, mainRoad } from "../../world/land";
import { guides } from "../../world/signs";
import { arrows, gate, rails, ramps, type Marks } from "../../world/works";
import type { Scenery } from "../../world/world";
import type { Skin } from "../../world/mesher";
import { carPark, flyover, SEAMS, seams, skyline } from "./high";
import { Kit } from "./kit";
import { BANK, over, WardLand } from "./land";
import { avenue, dive, lanes, plaza } from "./town";
import { riverWater } from "./water";
import { METRO, STATION } from "./course";
import { arcade, metro, roofway } from "./ways";

/** Wall paintings for the back of the leap: a fish under a moon over waves, and four small ones for shutters. */
function mural(x: CanvasRenderingContext2D, w: number, h: number) {
  const g = x.createLinearGradient(0, 0, 0, h); g.addColorStop(0, "#16323c"); g.addColorStop(1, "#2f6f69"); x.fillStyle = g; x.fillRect(0, 0, w / 2, h); x.lineCap = "round"; const blob = (c: string, d: string) => { x.fillStyle = c; x.fill(new Path2D(d)); };
  x.fillStyle = "#e9c98c"; x.beginPath(); x.arc(790, 78, 50, 0, 7); x.fill(); x.fillStyle = "#1a3943"; x.beginPath(); x.arc(812, 68, 44, 0, 7); x.fill(); x.fillStyle = "#e9dcc0"; for (let i = 0; i < 26; i++) x.fillRect((i * 173) % 1000, 12 + ((i * 47) % 90), 3, 3);
  blob("#c9512f", "M180 130q120-96 330-70q90 12 160 62l96-60q-22 60 0 122l-100-46q-120 74-290 60q-130-10-196-68z"); blob("#e9dcc0", "M250 118q70-50 170-54q-40 50-30 112q-90-6-140-58z M520 70q60 8 100 40q-40 50-104 62q30-52 4-102z"); blob("#8c3422", "M390 62q30-56 110-52q-20 26-16 50z M400 196q10 44 70 50q-14-30 2-52z"); x.fillStyle = "#10181b"; x.beginPath(); x.arc(238, 122, 9, 0, 7); x.fill();
  for (let k = 0; k < 3; k++) { x.strokeStyle = ["#7fb8a8", "#4f9086", "#24544f"][k]; x.lineWidth = 9; x.beginPath(); for (let i = 0; i <= 64; i++) x.lineTo(i * 16, 206 + k * 18 + Math.sin(i * 0.75 + k * 1.4) * 8); x.stroke(); }
  for (const [i, [bg, ink]] of [["#7c2f25", "#e9dcc0"], ["#24483f", "#e9c98c"], ["#c9892f", "#1f2a2e"], ["#2a3550", "#d8846a"]].entries()) { const X = 1024 + i * 256; x.fillStyle = bg; x.fillRect(X, 0, 256, h); x.save(); x.translate(X + 128, 128); x.fillStyle = ink; x.strokeStyle = ink; x.lineWidth = 10; if (i === 0) { x.fill(new Path2D("M-60 70q-14-90 20-120l4-40 24 26h24l24-26 4 40q34 30 20 120z")); x.fillStyle = bg; for (const e of [-22, 26]) { x.beginPath(); x.arc(e, -22, 9, 0, 7); x.fill(); } } else if (i === 1) for (let k = 0; k < 4; k++) { x.beginPath(); x.arc(0, 60, 30 + k * 28, Math.PI, 0); x.stroke(); } else if (i === 2) { x.beginPath(); x.arc(0, 0, 40, 0, 7); x.fill(); for (let k = 0; k < 12; k++) { x.rotate(Math.PI / 6); x.fillRect(-5, 54, 10, 34); } } else { x.beginPath(); x.moveTo(-84, 40); x.quadraticCurveTo(-40, -90, 0, 10); x.quadraticCurveTo(40, -90, 84, 40); x.stroke(); } x.restore(); }
}
/** A road sign over the lanes: where a side way goes, how far it is, and an arrow on its side. */
const over_ = (name: string, far: string, left: boolean) => ({ text: name, back: "#0f3238", ink: "#ffe6c2", draw: (x: CanvasRenderingContext2D, w: number, h: number) => { const X = (v: number) => (left ? v : w - v); x.fillStyle = "#0f3238"; x.fillRect(0, 0, w, h); x.strokeStyle = "#ffe6c2"; x.globalAlpha = 0.6; x.lineWidth = 3; x.strokeRect(8, 8, w - 16, h - 16); x.globalAlpha = 1; x.lineWidth = 13; x.lineCap = x.lineJoin = "round"; x.strokeStyle = "#ffa640"; x.beginPath(); x.moveTo(X(98), 64); x.lineTo(X(30), 64); x.moveTo(X(56), 36); x.lineTo(X(28), 64); x.lineTo(X(56), 92); x.stroke(); x.textBaseline = "middle"; x.textAlign = left ? "left" : "right"; x.fillStyle = "#ffe6c2"; x.font = "800 50px Futura, 'Trebuchet MS'"; x.fillText(name, X(118), 67, 236); x.textAlign = left ? "right" : "left"; x.fillStyle = "#ffa640"; x.fillText(far, X(w - 24), 67, 120); } });
const PAINT: Marks = { sign: "neon", paint: 0xc99a2e, mural };
const scenery: Scenery<WardLand> = {
  marks: PAINT,
  props: ["plastic_crate_01", "trashbag", "utility_box_01", "planter_box_02"], things: { cone: { name: "WetFloorSign_01" }, wet: { name: "WetFloorSign_01" } },
  covers: { concrete: { dye: 0.8 }, brick: { dye: 0.5 }, tiles: { dye: 0.85 } },
  signs: Object.assign(["Peppercorn", "The Ladle", "Crumb & Cup", "Old Ginger", "Sesame Stop", "Plum Kitchen", "Smoke & Salt", "Fried Things", "Hot Buns", "One More Bowl", "Button Box", "Second Socks", "Clock Doctor", "Paper Goods", "Night Chemist", "The Tin Toy", "Wool & Wire", "Odd Lamps", "Radio Parts", "Spare Wheels", "Mops & Mats", "Rope & Twine", "Keys Cut", "Slow Post"], { 24: { text: "NIGHT WARD", back: "#2a0f0b", ink: "#ffd9a0", font: "800 66px Futura, 'Trebuchet MS'" }, 25: over_("ROOFTOPS", "470 m", true), 28: over_("ROOFTOPS", "300 m", true), 30: over_("METRO", "130 m", false), 31: over_("ARCADE", "150 m", true), 26: { text: "FINISH", back: "#0c1512", ink: "#8ff0dc", font: "800 88px Futura, 'Trebuchet MS'" }, 27: { text: "START", back: "#0c1512", ink: "#8ff0dc", font: "800 88px Futura, 'Trebuchet MS'" } }),
  land: (c) => new WardLand(c),
  build(site) {
    const { course: c, land, pick, road } = site, k = new Kit(site);
    const [z0, z1] = c.zones.lanes, way = (s: number): Skin | undefined => (s < 1000 || (s > 1528 && s <= 2428) ? { kind: "road", layer: "asphalt", p: Math.min(255, c.main.near(s).half * 20), q: 4 } : s > z0 && s < z1 ? { kind: "road", layer: "cobble", p: 76, q: 4 } : s > 2428 ? { kind: "road", layer: "paving", p: 100, q: 4 } : undefined);
    mainRoad(land, road, { leave: [[0, 412], ...SEAMS], road: way, beside: (_, part) => (part > 1 && part < 4 ? { layer: "paving", tint: 0xa3a39c } : undefined) }); seams(k, (s) => way(s) ?? { kind: "road", layer: "asphalt", p: 130, q: 4 });
    carPark(k); flyover(k); roofway(k); metro(k); arcade(k); dive(k); k.dim = 0.55; lanes(k); k.dim = 1; avenue(k); plaza(k); skyline(k);
    rails(c, pick, PAINT); ramps(c, pick, PAINT); arrows(c, site.mouths, pick, PAINT); guides(land, pick, site.mouths, PAINT); gate(land, pick, 22, 27, 0.5);
    const deep = c.routes[METRO], [A0, A, B, B1] = STATION(deep.length), xs = Array.from({ length: 140 }, (_, i) => -400 + i * 10), zs = Array.from({ length: 262 }, (_, i) => 300 - i * 10), town = () => ({ layer: "asphaltFine" as const, q: 1 });
    ground((z) => site.back(z), xs, zs, (x, z) => (over(x, z) > -13 && over(x, z) < 12 ? -6 : land.carved(x, z)), undefined, (x, z) => { const w = over(x + 5, z - 5); return (w > 4 && w < BANK.wide - 4) || [[0, 0], [10, 0], [0, -10], [10, -10], [5, -5]].some(([a, b]) => { const q = deep.locate(x + a, z + b); return Math.abs(q.lat) < 9 && ((q.s > A0 - 12 && q.s < A + 12) || (q.s > B - 12 && q.s < B1 + 4)); }); }, town);
    site.add(riverWater()); k.finish();
  },
  shadows: [2048, 3072], sight: (s) => (s < 412 ? 850 - s * 0.4 : s < 1000 ? 760 : 900),
};
export default scenery;
