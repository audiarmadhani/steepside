// node tools/pack.mjs tools/x.ts out.mjs   Bundles a sim tool into one plain file. It then runs with `node out.mjs args...`, much faster than through tools/ts.mjs, and isn't disturbed by edits.
import { build } from 'vite';
const [file, out] = process.argv.slice(2), cut = out.lastIndexOf('/');
await build({ configFile: false, logLevel: 'error', publicDir: false, define: { 'import.meta.env.DEV': 'true' }, build: { ssr: file, outDir: out.slice(0, cut) || '.', emptyOutDir: false, target: 'node20', minify: false, rollupOptions: { output: { entryFileNames: out.slice(cut + 1), inlineDynamicImports: true } } }, ssr: { noExternal: true } });
