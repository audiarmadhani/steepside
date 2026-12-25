import { clamp, mix } from "./math";

/** What the wheels are on. */
export type Kind = "road" | "walk" | "ramp" | "top" | "stairs" | "roof" | "canal" | "wood" | "ice" | "snow" | "metal" | "stone";
/** How a stretch of a route behaves. Every course names its own zones; one without a style is an ordinary road. */
export interface ZoneStyle {
  /** On "road" the pavements count as "walk"; any other kind goes all the way across. */
  ground: Kind;
  /** Height of the pavement above the road, metres. 0.13 unless given. */
  kerb?: number;
  /** 1 is damp asphalt. Lower turns, brakes and pushes less well: 0.55 is ice. */
  grip?: number;
  /** Metres a second people are helped up to here even when they do nothing. 13 on a road; 20 keeps a jump over a gap possible. */
  run?: number;
  /** How much faster than on a road people can roll here: 1.1 on a smooth run of ice, 0.9 in soft snow. */
  top?: number;
}
export const PLAIN: ZoneStyle = { ground: "road" };
/** What sets a side route apart. All of it is optional. */
export interface Role {
  /** Hollow like a canal or a bobsleigh run: how deep, and the share of the half width that is wall, curving up at the edges. `narrow` fades the walls out where the route is narrower than this. */
  bowl?: { depth: number; wall: number; narrow?: [number, number] };
  /** Runs side by side with the main road, so its place in the race is the nearest place on the road all the way. Otherwise only the ends are, and the middle is an even share of the rest. */
  beside?: boolean;
  /** Its edges may be up to a metre above whoever comes over them: roofs, ledges, decks. */
  lip?: boolean;
  /** Goes underneath the main road. Nobody in it can jump up through the road above. */
  under?: boolean;
  /** Leaves out a loop of the road, like a hairpin. The nearest place on the road is then looked for where its share of the way ends up, not next to where it left. */
  skips?: boolean;
}

export interface Sample {
  x: number; y: number; z: number;
  /** Horizontal direction of travel, and 90 degrees to the right of it. */
  fx: number; fz: number; rx: number; rz: number;
  heading: number;
  /** Rise per metre along the road. Negative goes down. */
  slope: number;
  curve: number;
  half: number;
  /** Pavement on the left and right, metres. */
  walkL: number; walkR: number;
  zone: string; style: ZoneStyle;
  /** Rise per metre to the right, for banked bends. */
  tilt: number;
}
export interface Spot { s: number; lat: number }

/** A line down the hill with a cross-section, sampled every metre. */
export class Route {
  readonly length: number; role: Role = {};
  constructor(readonly name: string, readonly samples: Sample[]) {
    this.length = samples.length - 1;
    for (let i = 0; i < samples.length; i++) {
      const a = samples[Math.max(0, i - 1)], b = samples[Math.min(samples.length - 1, i + 1)], c = samples[i];
      const dx = b.x - a.x, dz = b.z - a.z, l = Math.hypot(dx, dz) || 1;
      c.fx = dx / l; c.fz = dz / l; c.rx = -c.fz; c.rz = c.fx;
      c.heading = Math.atan2(c.fx, -c.fz);
      // A roof's edge is a drop, not a slope.
      const back = c.y - a.y, on = b.y - c.y;
      c.slope = Math.abs(back) > 1 ? on : Math.abs(on) > 1 ? back : (b.y - a.y) / l;
    }
    for (let i = 0; i < samples.length; i++) {
      const a = samples[Math.max(0, i - 3)], b = samples[Math.min(samples.length - 1, i + 3)];
      let d = b.heading - a.heading; if (d > Math.PI) d -= Math.PI * 2; if (d < -Math.PI) d += Math.PI * 2;
      samples[i].curve = d / 6;
    }
  }

  near(s: number): Sample { return this.samples[clamp(Math.round(s), 0, this.length)]; }

  /** Point at a distance along and to the right of the line. */
  point(s: number, lat: number, out: { x: number; y: number; z: number }) {
    const k = clamp(s, 0, this.length), i = Math.min(this.length - 1, Math.floor(k)), t = k - i, a = this.samples[i], b = this.samples[i + 1];
    const over = s - k;
    out.x = mix(a.x, b.x, t) + mix(a.rx, b.rx, t) * lat + a.fx * over;
    out.y = mix(a.y, b.y, t) + a.slope * over;
    out.z = mix(a.z, b.z, t) + mix(a.rz, b.rz, t) * lat + a.fz * over;
    return out;
  }
  height(s: number) { const k = clamp(s, 0, this.length), i = Math.min(this.length - 1, Math.floor(k)); return mix(this.samples[i].y, this.samples[i + 1].y, k - i); }

  /** Height of the bare surface away from the line, on bends that lean too. */
  deck(s: number, lat: number) { return this.height(s) + this.near(s).tilt * lat; }

  /** Where a point is along this line. The hint is the last known distance; without one everything is searched. */
  locate(x: number, z: number, hint = -1): Spot {
    let best = 0, bd = Infinity;
    const search = (a: number, b: number, step: number) => {
      for (let i = Math.max(0, a); i <= Math.min(this.length, b); i += step) { const p = this.samples[i], d = (p.x - x) ** 2 + (p.z - z) ** 2; if (d < bd) { bd = d; best = i; } }
    };
    if (hint < 0) { search(0, this.length, 8); search(best - 8, best + 8, 1); } else { const h = clamp(Math.round(hint), 0, this.length); search(h - 7, h + 7, 1); }
    const p = this.samples[best], dx = x - p.x, dz = z - p.z;
    const along = dx * p.fx + dz * p.fz;
    const s = best + along / Math.max(0.3, 1 - p.curve * (dx * p.rx + dz * p.rz));
    const q = clamp(s, 0, this.length), i = Math.min(this.length - 1, Math.floor(q)), t = q - i, a = this.samples[i], b = this.samples[i + 1];
    const cx = mix(a.x, b.x, t), cz = mix(a.z, b.z, t), rx = mix(a.rx, b.rx, t), rz = mix(a.rz, b.rz, t);
    return { s, lat: (x - cx) * rx + (z - cz) * rz };
  }
}

export interface Leg { len: number; turn?: number; grade: number; half?: number; walk?: number; zone?: string;
  /** Degrees the bend leans inwards. */
  bank?: number }

/** Builds the main line from legs, like giving directions: go this far, turning this much, this steeply. */
export function drawRoute(name: string, startY: number, legs: Leg[]): Route {
  const curve: number[] = [], grade: number[] = [], half: number[] = [], walk: number[] = [], bank: number[] = [], zone: string[] = [];
  let h = 5, w = 2.6, z = "road";
  for (const l of legs) {
    h = l.half ?? h; w = l.walk ?? w; z = l.zone ?? z;
    for (let i = 0; i < l.len; i++) { curve.push(((l.turn ?? 0) * Math.PI) / 180 / l.len); grade.push(l.grade); half.push(h); walk.push(w); bank.push(-Math.sign(l.turn ?? 0) * Math.tan(((l.bank ?? 0) * Math.PI) / 180)); zone.push(z); }
  }
  const blur = (a: number[], r: number) => a.map((_, i) => { let s = 0, n = 0; for (let k = -r; k <= r; k++) { const v = a[clamp(i + k, 0, a.length - 1)]; s += v; n++; } return s / n; });
  const c = blur(blur(curve, 9), 5), g = blur(grade, 3), H = blur(half, 8), W = blur(walk, 6), B = bank.some(Boolean) ? blur(blur(bank, 8), 5) : bank;
  const out: Sample[] = []; let x = 0, y = startY, zz = 0, head = 0;
  for (let i = 0; i < c.length; i++) {
    out.push({ x, y, z: zz, fx: 0, fz: -1, rx: 1, rz: 0, heading: head, slope: 0, curve: 0, half: H[i], walkL: W[i], walkR: W[i], zone: zone[i], style: PLAIN, tilt: B[i] || 0 });
    head += c[i]; x += Math.sin(head); zz -= Math.cos(head); y -= g[i];
  }
  return new Route(name, out);
}

/** A side line through given points, resampled to one metre. `heights` sets y from the share of the way. */
export function threadRoute(name: string, points: { x: number; z: number }[], heights: (t: number, s: number, total: number) => number, half: (t: number) => number, zone: string): Route {
  const P = points, dense: { x: number; z: number }[] = [];
  const get = (i: number) => P[clamp(i, 0, P.length - 1)];
  for (let i = 0; i < P.length - 1; i++) for (let k = 0; k < 60; k++) {
    const t = k / 60, a = get(i - 1), b = get(i), c = get(i + 1), d = get(i + 2), t2 = t * t, t3 = t2 * t;
    const f = (p: "x" | "z") => 0.5 * (2 * b[p] + (c[p] - a[p]) * t + (2 * a[p] - 5 * b[p] + 4 * c[p] - d[p]) * t2 + (3 * b[p] - a[p] - 3 * c[p] + d[p]) * t3);
    dense.push({ x: f("x"), z: f("z") });
  }
  dense.push(P[P.length - 1]);
  const acc = [0]; for (let i = 1; i < dense.length; i++) acc.push(acc[i - 1] + Math.hypot(dense[i].x - dense[i - 1].x, dense[i].z - dense[i - 1].z));
  const total = acc[acc.length - 1], n = Math.round(total), out: Sample[] = [];
  for (let i = 0, k = 0; i <= n; i++) {
    const at = (i / n) * total; while (k < acc.length - 2 && acc[k + 1] < at) k++;
    const t = clamp((at - acc[k]) / (acc[k + 1] - acc[k] || 1), 0, 1);
    out.push({ x: mix(dense[k].x, dense[k + 1].x, t), y: heights(i / n, i, n), z: mix(dense[k].z, dense[k + 1].z, t), fx: 0, fz: -1, rx: 1, rz: 0, heading: 0, slope: 0, curve: 0, half: half(i / n), walkL: 0, walkR: 0, zone, style: PLAIN, tilt: 0 });
  }
  return new Route(name, out);
}
