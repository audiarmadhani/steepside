import { readFileSync } from "node:fs";
import { gunzipSync } from "node:zlib";
import { expect, it } from "vitest";
import info from "../src/courses/alps";
import { BOB, CAVE, MARKS as M } from "../src/courses/alps/course";
import { CELL, N, NEAR, NH, NW, NX, NZ, unpack } from "../src/courses/alps/grid";
import { clear } from "../tools/alps-clear";
import { check } from "./rules";

check(info);
it("has mountains that were carved for this road (if not, run tools/alps-land.ts)", () => {
  const near = unpack(gunzipSync(readFileSync("public/courses/alps-land.bin")), N * N * 2, NW, NH, CELL * 4), bad: string[] = [], c = info.make();
  for (const r of [0, CAVE, BOB]) for (let s = 0; s <= c.routes[r].length; s += 7) { if (!r && s > M.bridge - 8 && s < M.larch + 8) continue; const p = c.routes[r].samples[s], y = near[Math.round((p.z - NZ) / NEAR) * NW + Math.round((p.x - NX) / NEAR)]; if (y - p.y > 0.8 || y - p.y < -2.5) bad.push(`route ${r} at ${s}: the ground is ${(y - p.y).toFixed(1)} m off`); }
  expect(bad.slice(0, 5)).toEqual([]);
});
it("draws nothing across a road that isn't solid", () => {
  expect(clear(0.45, 2.6, 0.3)).toEqual([]);
});
it("has no roof lid over the holes of the Shed tops, which would hold riders down as they fly", () => {
  const c = info.make(), w = c.routes[2];
  for (const g of c.gaps.filter((g) => g.route === 2)) for (let s = g.from; s <= g.to; s += 1) { const p = w.point(s, 0, { x: 0, y: 0, z: 0 }), m = c.main.samples.reduce((a, q) => (Math.hypot(q.x - p.x, q.z - p.z) < Math.hypot(a.x - p.x, a.z - p.z) ? q : a)), at = c.main.samples.indexOf(m); expect(c.lids!.filter((l) => !l.route && at > l.from && at < l.to)).toEqual([]); }
});
