import { type Noise, NOISES } from "./noises";
const post = postMessage as unknown as (m: unknown, give?: Transferable[]) => void; for (const n of Object.keys(NOISES) as Noise[]) { const m = NOISES[n](); post([n, m], [m.data.buffer]); } post([null]);
