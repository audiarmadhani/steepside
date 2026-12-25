import { clamp, wrap } from "../sim/math";

/** Somebody else near the rider: where they are now and where they will have rolled to a stop. */
export interface Other { x: number; z: number; tx: number; tz: number }
/** What the camera sees around a rider at the end of a run, from above. Angles are headings, as everywhere: 0 looks along -z, more turns right. */
export interface Around {
  x: number; z: number; /** Which way the chest points, and which way the road goes on. */ chest: number; road: number; /** Metres from the camera to the rider. */ far: number; others: readonly Other[];
  /** Metres that a camera at this place has to be moved to keep clear of the edges. */ tight(x: number, z: number): number;
  /** Is something between this place and the rider? */ hidden(x: number, z: number): boolean;
}
export interface Aim { /** From the rider to the camera. */ angle: number; /** 5 or more: somebody or something is in the way. */ cost: number }
/** How far round from the chest a camera may stand and still see a face. */
export const ROUND = 1.1;

/** How bad it is to look at the rider from this side. */
export function judge(a: Around, angle: number): number {
  const s = Math.sin(angle), c = -Math.cos(angle), x = a.x + s * a.far, z = a.z + c * a.far, off = Math.abs(wrap(angle - a.chest)); let k = Math.abs(off - 0.4) * 0.7 + Math.max(0, off - ROUND) * 12 + (1 - Math.cos(angle - a.road)) * 0.8 + a.tight(x, z) * 1.6 + (a.hidden(x, z) ? 6 : 0);
  // In the way, too close to the lens, or right behind the rider so that two bodies become one.
  const near = (px: number, pz: number) => { const dx = px - a.x, dz = pz - a.z, along = dx * s + dz * c, side = Math.abs(dx * c - dz * s); return along > 0.1 && along < a.far + 0.6 && side < 0.95 ? 6 : Math.hypot(px - x, pz - z) < 2.3 ? 5 : Math.hypot(px - x, pz - z) < 3.2 ? 1.5 : along <= 0.1 && along > -5 && side < 0.95 ? 1.6 : along > -3 && along < a.far && side < 2.1 ? 0.5 : 0; };
  for (const o of a.others) k += Math.max(near(o.tx, o.tz), near(o.x, o.z) * (Math.hypot(o.x - o.tx, o.z - o.tz) > 3 ? 0.15 : 1)); return k;
}
/** The best side to film a rider from: the one the chest faces, with nobody in the way and the road behind them. Stays where it was unless another place is clearly better. */
export function aim(a: Around, was?: number): Aim {
  let best: Aim = { angle: a.chest, cost: Infinity }; const look = (angle: number, extra: number) => { const cost = judge(a, angle) + extra; if (cost < best.cost) best = { angle, cost }; };
  for (let i = -6; i <= 6; i++) look(wrap(a.chest + (i / 6) * ROUND), was === undefined ? 0 : 0.35 * clamp(Math.abs(wrap(a.chest + (i / 6) * ROUND - was)) * 3, 0, 1)); if (was !== undefined) look(was, 0); return best;
}
/** The height a camera needs so that at least this share of the picture lies below the horizon. */
export const above = (y: number, flat: number, fov: number, share = 0.35) => y - (1 - 2 * share) * Math.tan((fov * Math.PI) / 360) * flat;
