import { defineConfig } from "vite";
export default defineConfig({ server: { port: 5341, strictPort: true, hmr: process.env.QUIET ? false : undefined }, build: { target: "es2023", chunkSizeWarningLimit: 2000 } });
