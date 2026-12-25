import { readdirSync, statSync } from "node:fs";
import { defineConfig } from "vitest/config";
/** How big every file is, so that the loading bar can tell how much is still to come. */
const sizes = Object.fromEntries(["sky", "riders", "tex", "props", "courses"].flatMap((d) => readdirSync(new URL(`public/${d}`, import.meta.url)).map((f) => [`${d}/${f}`, statSync(new URL(`public/${d}/${f}`, import.meta.url)).size])));
export default defineConfig({ base: "./", define: { SIZES: JSON.stringify(sizes) }, server: { port: +(process.env.PORT ?? 5341), strictPort: true, hmr: process.env.QUIET ? false : undefined }, test: { testTimeout: 120000 }, build: { target: "es2023", chunkSizeWarningLimit: 2000 } });
