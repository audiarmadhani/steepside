import { readFileSync } from "node:fs";
import { expect, it } from "vitest";
import info from "../src/courses/neon";
import { THINGS } from "../src/world/works";
import { fly } from "../tools/fly";
import { check } from "./rules";
check(info);
const c = info.make();
it("lets riders come down and look before anything is in the way", () => {
  const bad: string[] = []; for (const p of c.ramps) for (const v of [22, 28, 33]) for (const pop of [false, true]) for (const off of [-0.9, 0, 0.9]) { const j = fly(c, p, v, pop, off); if (j.fell !== undefined && j.fell < 1.5) bad.push(`ramp r${p.route}:${p.s.toFixed(0)}/${p.lat} ${pop ? "popped" : "rolled"} ${off} at ${v} m/s falls ${j.fell.toFixed(2)} s after landing, at ${j.end}`); }
  expect(bad).toEqual([]);
});
it("draws every kind of thing people can hit", () => {
  const [own, scene] = ["town", "scenery"].map((f) => readFileSync(`src/courses/neon/${f}.ts`, "utf8")), things = /things: \{(.*?\}) \}/.exec(scene)![1]; expect([...new Set(c.blocks.map((b) => b.kind))].filter((k) => k !== "car" && !THINGS[k] && !things.includes(`${k}: { name`) && !own.includes(`b.kind === "${k}"`))).toEqual([]);
});
it("has signs in plain letters only", () => {
  const src = ["glow", "town", "ways", "scenery", "kit", "high", "coach"].map((f) => readFileSync(`src/courses/neon/${f}.ts`, "utf8")).join("\n"); expect(src.match(/[^\x00-\x7f£€°²·×–—’“”…]/g) ?? []).toEqual([]);
});
