/** Two pictures of the land from above, made by tools/alps-land.ts. The far one: `N` squares of `FAR` metres from its corner at `FX`, `FZ`. The near one follows the course. Heights are kept in steps of 1 / CELL metres, near ones four times finer. */
export const N = 1024, FAR = 16, FX = -8000, FZ = -9900, CELL = 20, NEAR = 3, NX = -560, NZ = -2972, NW = 385, NH = 1153;

/** Heights written as steps from their neighbours, low bytes first, and back. */
export function unpack(b: Uint8Array, from: number, w: number, h: number, cell: number): Float32Array { const n = w * h, o = new Float32Array(n), u = new Uint16Array(n); let was = 0; for (let q = 0; q < n; q++) { was = ((q % w ? was : q ? u[q - w] : 0) + b[from + q] + (b[from + q + n] << 8)) & 65535; u[q] = was; o[q] = was / cell - 100; } return o; }
