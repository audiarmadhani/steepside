import { rng } from "../../sim/math";
import { profile } from "../../sim/course";
import { ground, Land, mainRoad, strip } from "../../world/land";
import type { Skin } from "../../world/mesher";
import { pine } from "../../world/plants";
import { arrows, gate, pt, rails, ramps } from "../../world/works";
import type { Scenery } from "../../world/world";

const scenery: Scenery = {
  props: ["street_lamp_01"], covers: { rock: { size: 6 } }, signs: Object.assign(Array(32), { 26: { text: "FINISH", back: "#0c2430", ink: "#bfe6ff" } }), things: { rock: { name: "namaqualand_boulder_02", scale: 1.1 } }, shadows: [2048, 2048],
  land: (c) => new Land(c, { loose: (r, s) => !r && s > 517 && s < 527 }),
  build(site) {
    const { course: c, land, pick, road, grove } = site, { main, zones } = c, chute = c.routes[1], ice: Skin = { kind: "ice", p: 150 }, bank: Skin = { kind: "snow", p: 60, q: 90, tint: 0x8a7a66 };
    mainRoad(land, road, { rural: () => true, leave: [zones.lake] }); rails(c, pick); ramps(c, pick); arrows(c, site.mouths, pick); gate(land, pick, c.finish, 26, 0.8); gate(land, pick, 22, 27, 0.5);
    for (let a = zones.lake[0]; a < main.length; a += 55) strip(road(a), main, a, Math.min(main.length, a + 55), 2, (p) => [-1, -0.5, 0, 0.5, 1].map((t) => ({ lat: t * (p.half + p.walkL + 2), y: 0 })), () => ice);
    for (let a = 0; a < chute.length; a += 40) { const p = chute.near(a + 20); strip(pick(p.x, p.z), chute, a, Math.min(chute.length, a + 40), 2, (q, s) => [-1.5, -1, -0.8, -0.6, -0.3, 0, 0.3, 0.6, 0.8, 1, 1.5].map((t) => ({ lat: t * q.half, y: profile(chute, s, Math.max(-1, Math.min(1, t)) * q.half) })), (k) => (k && k < 9 ? ice : bank), "ground", (x, y, z) => { const q = land.onMain(x, z); return !!q && Math.abs(q.y - y) < 0.7; }); }
    const { x0, z0, w, h } = land.plan, n = (a: number, b: number) => Array.from({ length: b }, (_, i) => a + i * 5); ground((z) => site.back(z), n(x0, w / 5), n(z0, h / 5).reverse(), (x, z) => land.carved(x, z));
    const r = rng(3), trees = [pine(1, true), pine(2, true)]; for (let i = 0; i < 900; i++) { const x = x0 + r() * w, z = z0 + r() * h; if (land.plan.free(x, z) && Math.abs(main.locate(x, z).lat) > 9) grove.put(trees[i % 2], `n${i % 2}`, x, land.carved(x, z) - 0.2, z, 0.7 + r() * 0.8); }
    for (let s = 40; s < 480; s += 40) { const p = pt(main, s, 6.6); site.put({ name: "street_lamp_01", x: p[0], y: p[1], z: p[2], yaw: 0 }); site.light(p[0], p[1] + 4, p[2], 10, s % 80 ? [1.6, 0.5, 0.2] : [0.2, 0.8, 1.6]); }
  },
};
export default scenery;
