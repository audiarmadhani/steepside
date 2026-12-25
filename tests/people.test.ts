import { describe, expect, it } from "vitest";
import * as sim from "../src/sim/race";
import { drive, type Out, type Sim } from "../tools/sim-run";
import { ABUSE, type Kind } from "../tools/sim-humans";

const S = sim as unknown as Sim, WHO = ["juno", "teo", "marlow", "ines", "dov"], mean = (a: number[]) => a.reduce((x, y) => x + y, 0) / a.length;
const runs = (kind: Kind, n: number) => Array.from({ length: n }, (_, i) => drive(S, kind, WHO[i % 5], 9000 + i));

const sane = (all: Out[]) => { for (const o of all) { const at = `${o.kind} ${o.who} ${o.seed}`; expect(o.done, at).toBe(true); expect(o.stuck, at).toBe(0); expect(o.backwards, at).toBe(0); expect(o.sunk, at).toBe(0); }
  // Lips and bridge ends may still lift somebody by up to a metre now and then. Anything regular is a fault.
  expect(all.reduce((n, o) => n + o.snaps.length, 0) / all.length, all.flatMap((o) => o.snaps).slice(0, 8).join("; ")).toBeLessThan(1.2); };

describe("pretend people", () => {
  const got = {} as Record<"beginner" | "average" | "good", Out[]>;
  for (const kind of ["beginner", "average", "good"] as const) it(`${kind}: gets down without snags, and falls are few and cheap`, () => {
    const all = (got[kind] = runs(kind, 10)), falls = all.flatMap((o) => o.falls); sane(all);
    expect(mean(all.map((o) => o.falls.length))).toBeLessThan({ beginner: 4.5, average: 3.5, good: 2.8 }[kind]); expect(mean(falls.map((f) => f.lost))).toBeLessThan(3); expect(falls.filter((f) => f.soon).length / all.length).toBeLessThan(0.3);
  });
  it("places follow skill, with rivals in sight for everybody", () => {
    const place = (k: keyof typeof got) => mean(got[k].map((o) => o.place)); expect(place("good")).toBeLessThan(2.1); expect(place("average")).toBeGreaterThan(place("good")); expect(place("beginner")).toBeGreaterThan(place("average")); expect(place("average")).toBeLessThan(3.9);
    for (const k of ["beginner", "average"] as const) { expect(mean(got[k].map((o) => o.close)), k).toBeGreaterThan(0.35); expect(Math.max(...got[k].map((o) => o.first)), k).toBeLessThan(130); }
  });
  it("hands off or leaning on one button never gets anybody stuck", () => { for (const [i, k] of (["handsoff", ...ABUSE] as Kind[]).entries()) { const o = drive(S, k, WHO[i % 5], 40 + i, { limit: 200 }); expect(o.done || o.reached > 1500, `${k} got to ${o.reached.toFixed(0)}`).toBe(true); expect(o.stuck, k).toBeLessThan(3); expect(o.sunk, k).toBe(0); if (k === "grabhop") expect(o.score, k).toBeLessThan(18000); } });
});

