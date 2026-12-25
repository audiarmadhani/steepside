import type { Route } from "../sim/route";
import { Face } from "./houses";
import type { Land } from "./land";
import type { Mesher, Skin, V } from "./mesher";
import { ARROW, CHEVRONS, forkAt } from "./surface";
import { iron, type Marks, type Pick, pt } from "./works";

type UV = [number, number, number, number];
const turned = ([a, b, c, d]: UV): UV => [c, b, a, d];
export interface GuideOptions extends Marks {
  /** Metres before the mouth. 60 unless given. */
  before?: number;
  /** "over" the lane, or on the "side", low over the pavement. Unless given it stands aside where a ramp would throw people into it. */
  place?: (fork: number) => "over" | "side" | undefined;
  /** How far outside a side way its board of chevrons stands when there is no room between it and the road. */
  apart?: number;
}
/** For every side way a lit sign with its name and an arrow well before the mouth, and a board of chevrons where it parts from the road. Works for any course: everything comes from `course.forks`. */
export function guides(land: Land, pick: Pick, sides: readonly { side: number }[], o: GuideOptions = {}) {
  const { course } = land, { main } = course, look = o.sign ?? "steel", wood: Skin = { kind: "wood", tint: 0x5f4630, p: 16 }, frame: Skin = look === "wood" ? wood : look === "tile" ? { kind: "gloss", tint: 0x24485f, q: 70, layer: "plaster" } : iron, bright = look === "neon" ? 235 : 95;
  const post = (m: Mesher, r: Route, s: number, lat: number, high: number, low = -0.4) => { const a = pt(r, s, lat, low), b = pt(r, s, lat, high); if (look === "wood") m.block(a[0], a[1], a[2], 0.2, b[1] - a[1], 0.2, r.near(s).heading, wood); else m.tube([a, b], 0.075, frame, 8, true); };
  course.forks.forEach((f, i) => {
    const e = sides[i].side < 0 ? -1 : 1, s = Math.max(6, f.from - (o.before ?? 60)), p = main.near(s), m = pick(p.x, p.z, s), walk = e < 0 ? p.walkL : p.walkR, edge = p.half + (walk < 8 ? walk : 2.4) - 0.2, flown = course.ramps.some((q) => !q.route && q.s < s + 2 && q.s + 46 > s), over = (o.place?.(i) ?? (flown ? "side" : "over")) === "over";
    // The board hangs from an arm: the arrow on the side it points to, the name beside it.
    const h = over ? 1 : 0.72, y = over ? 4.7 : 2.55, wide = h * 5, far = edge - (over ? 0.7 : -0.1), l0 = e > 0 ? far - wide : -far, A = pt(main, s, l0), B = pt(main, s, l0 + wide), top = main.height(s), face = new Face(A, B, top), v0 = top + y, v1 = v0 + h, u = e > 0 ? wide - h : 0;
    face.bar(m, -0.06, v0 - 0.06, wide + 0.06, v1 + 0.06, -0.12, -0.01, frame); face.rect(m, u, v0, u + h, v1, 0.01, { kind: "sign", p: bright }, e > 0 ? ARROW : turned(ARROW)); face.rect(m, e > 0 ? 0 : h, v0, e > 0 ? wide - h : wide, v1, 0.01, { kind: "sign", p: bright }, forkAt(i));
    post(m, main, s + 0.12, e * edge, y + h + 0.35); const arm = (up: number) => { const a = pt(main, s + 0.12, e * edge, up), b = pt(main, s + 0.12, e > 0 ? l0 + 0.3 : l0 + wide - 0.3, up); if (look === "wood") { const c = pt(main, s + 0.02, e * edge, up - 0.07), d = pt(main, s + 0.02, e > 0 ? l0 + 0.3 : l0 + wide - 0.3, up - 0.07); m.box(c, [d[0] - c[0], d[1] - c[1], d[2] - c[2]], [0, 0.14, 0], [p.fx * 0.14, 0, p.fz * 0.14], wood, true); } else m.tube([a, b], 0.045, frame, 6, true); }; if (over) { arm(y + h + 0.16); arm(y + 0.2); }
    if (look === "neon") { const t: Skin = { kind: "lamp", tint: Number(`0x${(o.arrow ?? "#6fe6ff").slice(1)}`), p: 150 }, q = (a: number, b: number): V => face.p(a, b, 0.05); m.tube([q(0, v0), q(wide, v0), q(wide, v1), q(0, v1), q(0, v0)], 0.022, t, 5); }
    else for (let k = 0; k < 3; k++) { const c = wide * (0.2 + 0.3 * k), a = face.p(c, v1 + 0.05, -0.05), b = face.p(c, v1 + 0.24, 0.22), d = face.p(c, v1 + 0.17, 0.46); m.tube([a, b, d], 0.016, frame, 4); face.bar(m, c - 0.13, v1 + 0.08, c + 0.13, v1 + 0.16, 0.36, 0.56, frame); face.rect(m, c - 0.1, v1 + 0.07, c + 0.1, v1 + 0.13, 0.565, { kind: "lamp", tint: 0xffd49a, p: 110 }); m.quad(face.p(c + 0.11, v1 + 0.078, 0.38), face.p(c - 0.11, v1 + 0.078, 0.38), face.p(c - 0.11, v1 + 0.078, 0.55), face.p(c + 0.11, v1 + 0.078, 0.55), { kind: "lamp", tint: 0xffd49a, p: 130 }); }
    chevrons(land, pick, course.routes[f.route], f.from, e, frame, look === "neon" ? 220 : 42, post, o.apart);
  });
}
/** Between the road and the side way as soon as there is room for it, otherwise at the outer edge of the side way. */
function chevrons(land: Land, pick: Pick, r: Route, from: number, e: 1 | -1, frame: Skin, bright: number, post: (m: Mesher, r: Route, s: number, lat: number, high: number, low?: number) => void, apart = 0.25) {
  const { main } = land.course, W = 2.4, H = 0.8, inner = (s: number) => { const q = r.near(s), v = pt(r, s, -e * (q.half + 0.45)), m = main.locate(v[0], v[2], from + s), n = main.near(m.s), w = e < 0 ? n.walkL : n.walkR; return { room: e * m.lat - n.half - (w < 8 ? w : 2.4) - 0.2, s: m.s, y: v[1] }; };
  let at = 0; for (let s = 8; s < Math.min(64, r.length - 40) && !at; s++) if (inner(s).room > W + 0.3 && Math.abs(inner(s).y - main.height(inner(s).s)) < 2) at = s;
  const s = at || 24, q = r.near(s), high = at ? 0.95 : 2.1, centre = at ? -e * (q.half + 0.5 + W / 2) : e * (q.half + apart), A = pt(r, s, centre - W / 2), B = pt(r, s, centre + W / 2), y = at ? Math.max(r.height(s), main.height(inner(s).s)) : r.height(s), f = new Face(A, B, y), m = pick(A[0], A[2]), a = y + high, uv = e > 0 ? CHEVRONS : turned(CHEVRONS);
  f.bar(m, -0.05, a - 0.05, W + 0.05, a + H + 0.05, -0.1, -0.01, frame); f.rect(m, 0, a, W, a + H, 0.01, { kind: "sign", p: bright }, uv); for (const l of [-0.8, 0.8]) post(m, r, s + 0.08, centre + l, y - r.height(s) + high + H, -1.5);
}
