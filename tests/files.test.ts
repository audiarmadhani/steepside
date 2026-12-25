import { globSync, readdirSync, readFileSync, statSync } from "node:fs";
import { expect, test } from "vitest";

const files = ["sky", "tex", "props", "riders", "courses"].flatMap((d) => readdirSync(`public/${d}`).map((f) => `${d}/${f}`)), code = globSync("src/**/*.ts").map((f) => readFileSync(f, "utf8")).join("\n");
test("every file that is shipped is used by something", () => {
  const idle = files.filter((f) => { const n = f.split("/")[1].replace(/\.\w+$/, "").replace(/_[cn]$/, "").replace(/^(hair|skin)_/, ""); return !code.includes(n); }); expect(idle).toEqual([]);
});
test("what is shipped stays small", () => {
  const mb = (d: string) => files.filter((f) => f.startsWith(d)).reduce((a, f) => a + statSync(`public/${f}`).size, 0) / 1e6; expect(mb("sky")).toBeLessThan(5); expect(mb("")).toBeLessThan(48);
});
test("skies come in two parts, riders and the mountains packed", () => {
  const sky = files.filter((f) => f.startsWith("sky/")).map((f) => f.replace(/\.\w+$/, "")); for (const s of sky) expect(files).toEqual(expect.arrayContaining([`${s}.hdr`, `${s}.webp`]));
  for (const f of files.filter((f) => f.endsWith(".bin"))) expect([...readFileSync(`public/${f}`).subarray(0, 2)], f).toEqual([0x1f, 0x8b]);
});
