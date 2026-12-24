// node tools/ts.mjs file.ts args...   Runs a TypeScript tool through Vite, without a browser.
import { createServer } from 'vite';
const [file, ...args] = process.argv.slice(2); process.argv = [process.argv[0], file, ...args];
const server = await createServer({ server: { middlewareMode: true, hmr: false, ws: false }, appType: 'custom', logLevel: 'error', optimizeDeps: { noDiscovery: true } });
try { await server.ssrLoadModule('/' + file); } finally { await server.close(); }
