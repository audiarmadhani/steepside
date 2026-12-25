// node tools/build-riders.mjs <makehuman pack> <makehuman base data> [output folder]
// Shapes MakeHuman's CC0 body, fits CC0 clothes and hair to it, and writes public/riders/<name>.bin. Also grows the cloth in public/tex/wear_<name>.webp over its own edges, so run it after build-textures.
import { readFileSync, writeFileSync, existsSync } from 'node:fs'; import { gzipSync } from 'node:zlib';
import sharp from 'sharp';
const [PACK, BASE, OUT = 'public/riders'] = process.argv.slice(2);
const text = (p) => readFileSync(p, 'utf8');

const RIDERS = {
  juno: { sex: 'female', race: 'asian', build: 'averagemuscle-averageweight', wear: ['clothes/female_casualsuit01', 'clothes/shoes05'], hair: 'hair/ponytail01', height: 1.68 },
  teo: { sex: 'male', race: 'caucasian', build: 'averagemuscle-averageweight', wear: ['clothes/male_casualsuit05', 'clothes/shoes06'], hair: 'hair/short02', height: 1.8 },
  marlow: { sex: 'male', race: 'african', build: 'maxmuscle-averageweight', wear: ['clothes/male_casualsuit02', 'clothes/shoes05'], hair: 'hair/afro01', height: 1.84 },
  ines: { sex: 'female', race: 'caucasian', build: 'averagemuscle-minweight', wear: ['clothes/female_sportsuit01', 'clothes/shoes06'], hair: 'hair/braid01', height: 1.72 },
  dov: { sex: 'male', race: 'asian', build: 'averagemuscle-minweight', wear: ['clothes/male_worksuit01', 'clothes/shoes02'], hair: 'hair/short04', height: 1.76 },
};

function readObj(path) {
  const v = [], vt = [], faces = []; let group = '';
  for (const line of text(path).split('\n')) {
    const p = line.trim().split(/\s+/);
    if (p[0] === 'v') v.push([+p[1], +p[2], +p[3]]);
    else if (p[0] === 'vt') vt.push([+p[1], +p[2]]);
    else if (p[0] === 'g') group = p[1];
    else if (p[0] === 'f') faces.push({ group, c: p.slice(1).map((c) => { const [a, b] = c.split('/'); return [a - 1, b ? b - 1 : -1]; }) });
  }
  return { v, vt, faces };
}
const base = readObj(`${BASE}/base.obj`);
const skel = JSON.parse(text(`${BASE}/default.mhskel`));
const rawWeights = JSON.parse(text(`${BASE}/default_weights.mhw`)).weights;

// The game's own, smaller skeleton. Every MakeHuman bone ends up in one of these.
const BONES = ['hips', 'spine1', 'spine2', 'chest', 'neck', 'head'];
for (const s of ['L', 'R']) {
  BONES.push(`clav.${s}`, `arm.${s}`, `bicep.${s}`, `fore.${s}`, `wrist.${s}`, `hand.${s}`, `thigh.${s}`, `shin.${s}`, `foot.${s}`, `toe.${s}`);
  for (let f = 1; f <= 5; f++) for (let k = 1; k <= 3; k++) BONES.push(`f${f}${k}.${s}`);
}
const HEADS = { hips: 'root', spine1: 'spine04', spine2: 'spine03', chest: 'spine02', neck: 'neck01', head: 'head' };
for (const s of ['L', 'R']) Object.assign(HEADS, { [`clav.${s}`]: `clavicle.${s}`, [`arm.${s}`]: `upperarm01.${s}`, [`bicep.${s}`]: `upperarm02.${s}`, [`fore.${s}`]: `lowerarm01.${s}`, [`wrist.${s}`]: `lowerarm02.${s}`, [`hand.${s}`]: `wrist.${s}`, [`thigh.${s}`]: `upperleg01.${s}`, [`shin.${s}`]: `lowerleg01.${s}`, [`foot.${s}`]: `foot.${s}`, [`toe.${s}`]: `toe2-1.${s}` });
const own = (bone) => {
  const s = bone.endsWith('.L') ? 'L' : bone.endsWith('.R') ? 'R' : '';
  const n = bone.replace(/\.[LR]$/, '');
  if (n === 'root' || n === 'pelvis' || n === 'spine05') return 'hips';
  if (n === 'spine04') return 'spine1';
  if (n === 'spine03') return 'spine2';
  if (n === 'spine02' || n === 'spine01' || n === 'breast') return 'chest';
  if (/^neck/.test(n)) return 'neck';
  if (n === 'clavicle' || n === 'shoulder01') return `clav.${s}`;
  if (n === 'upperarm01') return `arm.${s}`;
  if (n === 'upperarm02') return `bicep.${s}`;
  if (n === 'lowerarm01') return `fore.${s}`;
  if (n === 'lowerarm02') return `wrist.${s}`;
  if (n === 'wrist' || /^metacarpal/.test(n)) return `hand.${s}`;
  const f = /^finger(\d)-(\d)/.exec(n); if (f) return `f${f[1]}${f[2]}.${s}`;
  if (/^upperleg/.test(n)) return `thigh.${s}`;
  if (/^lowerleg/.test(n)) return `shin.${s}`;
  if (n === 'foot') return `foot.${s}`;
  if (/^toe/.test(n)) return `toe.${s}`;
  return 'head';
};
const weights = base.v.map(() => new Map());
for (const [bone, list] of Object.entries(rawWeights)) {
  const i = BONES.indexOf(own(bone));
  for (const [v, w] of list) weights[v].set(i, (weights[v].get(i) ?? 0) + w);
}

function shape(verts, name, amount) {
  const path = `${BASE}/targets/${name}.target`;
  if (!existsSync(path)) { console.log('  no target', name); return; }
  for (const line of text(path).split('\n')) {
    if (!line || line[0] === '#') continue;
    const [i, x, y, z] = line.trim().split(/\s+/).map(Number);
    const v = verts[i]; if (v) { v[0] += x * amount; v[1] += y * amount; v[2] += z * amount; }
  }
}

/** MakeHuman's fitting format: each clothes vertex hangs from up to three body vertices plus an offset. */
function readFit(dir) {
  const name = dir.split('/').pop();
  const lines = text(`${PACK}/${dir}/${name}.mhclo`).split('\n');
  const scale = {}, at = [], hidden = new Set(); let mode = '', obj = `${name}.obj`;
  for (const line of lines) {
    const p = line.trim().split(/\s+/);
    if (!p[0] || p[0][0] === '#') continue;
    if (/^[xyz]_scale$/.test(p[0])) scale[p[0][0]] = [+p[1], +p[2], +p[3]];
    else if (p[0] === 'obj_file') obj = p[1];
    else if (p[0] === 'verts') mode = 'verts';
    else if (p[0] === 'delete_verts') mode = 'delete';
    else if (/^[a-z]/i.test(p[0])) continue;
    else if (mode === 'verts') at.push(p.length === 1 ? { b: [+p[0]], w: [1], d: [0, 0, 0] } : { b: [+p[0], +p[1], +p[2]], w: [+p[3], +p[4], +p[5]], d: [+p[6] || 0, +p[7] || 0, +p[8] || 0] });
    else if (mode === 'delete') for (let i = 0; i < p.length; i++) {
      if (p[i + 1] === '-') { for (let k = +p[i]; k <= +p[i + 2]; k++) hidden.add(k); i += 2; } else hidden.add(+p[i]);
    }
  }
  return { obj: readObj(`${PACK}/${dir}/${obj}`), scale, at, hidden };
}

function part(name, obj, positions, weightOf, keep) {
  // Smooth normals per position, so UV seams don't show.
  const normals = positions.map(() => [0, 0, 0]);
  const faces = obj.faces.filter(keep);
  for (const f of faces) {
    const [a, b, c, d] = f.c.map((x) => positions[x[0]]), e = d ?? c, o = d ? b : a;
    const u = [c[0] - a[0], c[1] - a[1], c[2] - a[2]], w = d ? [e[0] - o[0], e[1] - o[1], e[2] - o[2]] : [b[0] - a[0], b[1] - a[1], b[2] - a[2]];
    const s = d ? 1 : -1;
    const n = [(u[1] * w[2] - u[2] * w[1]) * s, (u[2] * w[0] - u[0] * w[2]) * s, (u[0] * w[1] - u[1] * w[0]) * s];
    for (const [i] of f.c) for (let k = 0; k < 3; k++) normals[i][k] += n[k];
  }
  const seen = new Map(), P = [], N = [], T = [], J = [], W = [], I = [];
  const corner = ([i, t]) => {
    const key = `${i}/${t}`; let at = seen.get(key);
    if (at !== undefined) return at;
    at = P.length / 3; seen.set(key, at);
    const n = normals[i], l = Math.hypot(...n) || 1;
    P.push(...positions[i]); N.push(n[0] / l, n[1] / l, n[2] / l); T.push(...(obj.vt[t] ?? [0, 0]));
    const top = [...weightOf(i)].sort((a, b) => b[1] - a[1]).slice(0, 4), sum = top.reduce((s, x) => s + x[1], 0) || 1;
    for (let k = 0; k < 4; k++) { J.push(top[k]?.[0] ?? 0); W.push(top[k] ? top[k][1] / sum : sum === 1 && !top.length && k === 0 ? 1 : 0); }
    return at;
  };
  for (const f of faces) { const c = f.c.map(corner); for (let k = 2; k < c.length; k++) I.push(c[0], c[k - 1], c[k]); }
  return { name, P, N, T, J, W, I };
}

// Layers. The shoes come with a sock wider than a slim trouser leg, and hems lie right on the cloth beneath them.
/** What a level ray from `o` along `d` meets first in a mesh: how far off, and that spot's weights. */
function meet(mesh, o, d) {
  let best = null;
  for (const [i, j, k] of mesh.tris) {
    const A = mesh.at[i], B = mesh.at[j], C = mesh.at[k]; if ((A[1] > o[1] && B[1] > o[1] && C[1] > o[1]) || (A[1] < o[1] && B[1] < o[1] && C[1] < o[1])) continue;
    const e = [B[0] - A[0], B[1] - A[1], B[2] - A[2]], f = [C[0] - A[0], C[1] - A[1], C[2] - A[2]], h = [d[1] * f[2] - d[2] * f[1], d[2] * f[0] - d[0] * f[2], d[0] * f[1] - d[1] * f[0]], det = e[0] * h[0] + e[1] * h[1] + e[2] * h[2]; if (Math.abs(det) < 1e-12) continue;
    const s = [o[0] - A[0], o[1] - A[1], o[2] - A[2]], u = (s[0] * h[0] + s[1] * h[1] + s[2] * h[2]) / det; if (u < -1e-6 || u > 1 + 1e-6) continue;
    const q = [s[1] * e[2] - s[2] * e[1], s[2] * e[0] - s[0] * e[2], s[0] * e[1] - s[1] * e[0]], v = (d[0] * q[0] + d[1] * q[1] + d[2] * q[2]) / det; if (v < -1e-6 || u + v > 1 + 1e-6) continue;
    const t = (f[0] * q[0] + f[1] * q[1] + f[2] * q[2]) / det; if (t > 0.005 && t < 0.4 && (!best || t < best.t)) best = { t, mix: [[i, 1 - u - v], [j, u], [k, v]] };
  }
  if (!best) return null;
  const w = new Map(); for (const [i, a] of best.mix) for (const [b, x] of mesh.weight[i]) w.set(b, (w.get(b) ?? 0) + a * x);
  return { t: best.t, w };
}
/** Moves points in or out along rays from the middle of the limb until they clear another mesh, and gives them its weights so they stay clear when it bends. */
function clear(mesh, ids, other, middle, fix, follow = () => 0) {
  let moved = 0; const next = new Map();
  for (const i of ids) {
    const p = mesh.at[i], c = middle(p), dx = p[0] - c[0], dz = p[2] - c[2], r = Math.hypot(dx, dz) || 1e-6, hit = meet(other, [c[0], p[1], c[2]], [dx / r, 0, dz / r]); if (!hit) continue;
    const to = fix(r, hit.t); if (to !== r) { moved++; next.set(i, [c[0] + (dx / r) * to, p[1], c[2] + (dz / r) * to]); }
    const a = follow(p); if (a > 0) { const w = new Map(); for (const [b, x] of mesh.weight[i]) w.set(b, x * (1 - a)); for (const [b, x] of hit.w) w.set(b, (w.get(b) ?? 0) + x * a); mesh.weight[i] = w; }
  }
  for (const [i, p] of next) mesh.at[i] = p; return moved;
}
/** Evens out which bones pull on neighbouring points, so cloth spreads over a joint instead of folding into flaps. */
function soften(mesh, ids, much, rounds) {
  const near = new Map(); for (const t of mesh.tris) for (let k = 0; k < 3; k++) { const a = t[k]; if (!near.has(a)) near.set(a, new Set()); near.get(a).add(t[(k + 1) % 3]).add(t[(k + 2) % 3]); }
  for (let n = 0; n < rounds; n++) { const next = new Map(); for (const i of ids) { const a = much(mesh.at[i]) * 0.6, by = [...(near.get(i) ?? [])]; if (a <= 0.01 || !by.length) continue; const w = new Map(); for (const [b, x] of mesh.weight[i]) w.set(b, x * (1 - a)); for (const j of by) for (const [b, x] of mesh.weight[j]) w.set(b, (w.get(b) ?? 0) + (x * a) / by.length); next.set(i, w); } for (const [i, w] of next) mesh.weight[i] = w; }
}
/** Which separate piece of cloth every vertex belongs to. */
function pieces(obj) {
  const par = obj.v.map((_, i) => i), f = (a) => (par[a] === a ? a : (par[a] = f(par[a])));
  for (const { c } of obj.faces) for (let k = 1; k < c.length; k++) par[f(c[k][0])] = f(c[0][0]);
  const all = new Map(); obj.v.forEach((_, i) => { const r = f(i); if (!all.has(r)) all.set(r, []); all.get(r).push(i); }); return [...all.values()];
}
/** Where the trousers' block ends in the pictures that hold a top and trousers side by side. */
const BLOCK = { juno: [0.73, 0.57], ines: [0.73, 0.57], marlow: [0.77, 0.58], teo: [0.6, 0.44] };
/** Keeps every corner of the cloth on its own side of that line: a few lie past it, and showed the other garment's colour in crotch and armpit. */
function settleUv(name, obj, legs) {
  const block = BLOCK[name], done = new Set(), m = 0.02; let moved = 0; if (!block) return 0;
  for (const { c } of obj.faces) for (const [i, t] of c) {
    if (done.has(t)) continue; done.add(t); const uv = obj.vt[t], was = [...uv];
    if (legs.has(i)) { uv[0] = Math.min(uv[0], block[0] - m); uv[1] = Math.min(uv[1], block[1] - m); } else if (uv[0] < block[0] + m && uv[1] < block[1]) uv[0] = block[0] + m;
    if (uv[0] !== was[0] || uv[1] !== was[1]) moved++;
  }
  return moved;
}

/** Lets the cloth in the pictures run on past its edges. Seams lie a little over the line, and showed the empty background there as slits in jacket, hip and crotch. */
async function mend(name, obj) {
  const file = `public/tex/wear_${name}.webp`, { data: px, info } = await sharp(file).removeAlpha().raw().toBuffer({ resolveWithObject: true }), W = info.width, H = info.height, on = new Uint8Array(W * H);
  for (const { c } of obj.faces) for (let k = 2; k < c.length; k++) {
    const [a, b, d] = [c[0], c[k - 1], c[k]].map(([, t]) => [obj.vt[t][0] * W, (1 - obj.vt[t][1]) * H]), det = (b[0] - a[0]) * (d[1] - a[1]) - (b[1] - a[1]) * (d[0] - a[0]); if (Math.abs(det) < 1e-9) continue;
    for (let y = Math.max(0, Math.floor(Math.min(a[1], b[1], d[1]))); y <= Math.min(H - 1, Math.max(a[1], b[1], d[1])); y++) for (let x = Math.max(0, Math.floor(Math.min(a[0], b[0], d[0]))); x <= Math.min(W - 1, Math.max(a[0], b[0], d[0])); x++) {
      const u = ((x + 0.5 - a[0]) * (d[1] - a[1]) - (y + 0.5 - a[1]) * (d[0] - a[0])) / det, v = ((b[0] - a[0]) * (y + 0.5 - a[1]) - (b[1] - a[1]) * (x + 0.5 - a[0])) / det; if (u >= 0 && v >= 0 && u + v <= 1) on[y * W + x] = 1;
    }
  }
  const near = (i, f) => { const x = i % W; if (x) f(i - 1); if (x < W - 1) f(i + 1); if (i >= W) f(i - W); if (i < W * (H - 1)) f(i + W); };
  // The background is what fills most of the picture outside the pieces, in one or two flat colours that the cloth itself hardly has.
  const many = new Map(), used = new Map(), hue = (i) => (px[i * 3] >> 3) * 4096 + (px[i * 3 + 1] >> 3) * 64 + (px[i * 3 + 2] >> 3); let empty = 0; for (let i = 0; i < W * H; i++) if (!on[i]) { empty++; many.set(hue(i), (many.get(hue(i)) ?? 0) + 1); } else used.set(hue(i), (used.get(hue(i)) ?? 0) + 1);
  const flat = [...many].filter(([h, n]) => n > empty * 0.07 && (used.get(h) ?? 0) < n * 0.2).map(([h]) => [((h >> 12) << 3) + 4, (((h >> 6) & 63) << 3) + 4, ((h & 63) << 3) + 4]), blank = (i) => flat.some((c) => Math.max(...c.map((x, k) => Math.abs(px[i * 3 + k] - x))) < 11); console.log(name, 'background', flat.join(' | '));
  // Background that reaches in under the edge of a piece, then the mixed pixels beside it.
  let ring = []; for (let i = 0; i < W * H; i++) if (!on[i]) ring.push(i); let bad = 0;
  for (let n = 0; n < 16; n++) { const next = []; for (const i of ring) near(i, (j) => { if (on[j] && blank(j)) { on[j] = 0; next.push(j); bad++; } }); ring = next; }
  if (name === 'dov') for (let i = 0; i < W * H; i++) if (px[i * 3] + px[i * 3 + 1] + px[i * 3 + 2] < 110 && i > W * H * 0.2) on[i] = 0;
  // Only next to background: a hem's stripe lies right on the edge of its piece and must stay whole.
  ring = []; const foul = new Uint8Array(W * H); for (let i = 0; i < W * H; i++) if (!on[i] && (blank(i) || name === 'dov')) { foul[i] = 1; ring.push(i); }
  for (let n = 0; n < 2; n++) { const next = []; for (const i of ring) near(i, (j) => { if (!foul[j]) { foul[j] = 1; on[j] = 0; next.push(j); } }); ring = next; }
  ring = []; for (let i = 0; i < W * H; i++) if (on[i]) ring.push(i);
  while (ring.length) { const next = []; for (const i of ring) near(i, (j) => { if (!on[j]) { on[j] = 1; for (let k = 0; k < 3; k++) px[j * 3 + k] = px[i * 3 + k]; next.push(j); } }); ring = next; }
  writeFileSync(file, await sharp(px, { raw: { width: W, height: H, channels: 3 } }).webp({ quality: 90 }).toBuffer()); return bad;
}

for (const [name, r] of Object.entries(RIDERS)) {
  const verts = base.v.map((v) => [...v]);
  shape(verts, `${r.race}-${r.sex}-young`, 1);
  shape(verts, `universal-${r.sex}-young-${r.build}`, 1);
  shape(verts, `${r.sex}-young-${r.build}-idealproportions`, 0.6);
  const body = base.faces.filter((f) => f.group === 'body');
  let low = 1e9, high = -1e9;
  for (const f of body) for (const [i] of f.c) { low = Math.min(low, verts[i][1]); high = Math.max(high, verts[i][1]); }
  const size = r.height / (high - low);
  const metres = (v) => [v[0] * size, (v[1] - low) * size, v[2] * size];

  const joint = (j) => { const l = skel.joints[j]; const s = [0, 0, 0]; for (const i of l) for (let k = 0; k < 3; k++) s[k] += verts[i][k] / l.length; return metres(s); };
  const bones = BONES.map((b) => { const f = /^f(\d)(\d)\.(.)$/.exec(b); const from = f ? `finger${f[1]}-${f[2]}.${f[3]}` : HEADS[b]; const m = skel.bones[from]; return { name: b, head: joint(m.head), tail: joint(m.tail) }; });

  const hidden = new Set(), layers = [];
  for (const dir of [...r.wear, r.hair, 'eyes/low-poly', 'eyebrows/eyebrow001', 'eyelashes/eyelashes01']) {
    const fit = readFit(dir), S = ['x', 'y', 'z'].map((a, k) => (fit.scale[a] ? Math.abs(verts[fit.scale[a][0]][k] - verts[fit.scale[a][1]][k]) / fit.scale[a][2] : 1));
    const at = fit.at.map(({ b, w, d }) => metres([0, 1, 2].map((k) => b.reduce((s, i, n) => s + verts[i][k] * w[n], 0) + d[k] * S[k])));
    const weight = fit.at.map(({ b, w }) => { const m = new Map(); b.forEach((v, n) => { for (const [j, x] of weights[v]) m.set(j, (m.get(j) ?? 0) + x * Math.max(w[n], 0)); }); return m; });
    if (dir.startsWith('clothes')) for (const i of fit.hidden) hidden.add(i);
    layers.push({ name: dir.split('/').pop(), obj: fit.obj, at, weight, tris: fit.obj.faces.flatMap(({ c }) => c.slice(2).map((x, k) => [c[0][0], c[k + 1][0], x[0]])) });
  }
  const skin = { at: verts.map(metres), weight: weights.map((w) => new Map(w)) }, head = (b) => bones[BONES.indexOf(b)].head, chief = (w) => BONES[[...w].sort((a, b) => b[1] - a[1])[0]?.[0] ?? 0];
  const along = (list, p) => { for (let k = 0; k + 1 < list.length; k++) { const [a, b] = [list[k], list[k + 1]]; if (p[1] <= a[1] && p[1] >= b[1]) { const t = (a[1] - p[1]) / (a[1] - b[1]); return [a[0] + (b[0] - a[0]) * t, 0, a[2] + (b[2] - a[2]) * t]; } } return p[1] > list[0][1] ? list[0] : list.at(-1); };
  const inLeg = (p) => along(['thigh', 'shin', 'foot'].map((b) => head(`${b}.${p[0] > 0 ? 'L' : 'R'}`)), p), inTrunk = (p) => { const c = along(['chest', 'spine2', 'spine1', 'hips'].map(head), p); return [0, 0, c[2] + 0.035]; };
  const [wear, shoes] = layers, part_ = (ids) => { const s = new Set(ids); return { ...wear, at: wear.at, tris: wear.tris.filter((t) => s.has(t[0])) }; };
  const sets = pieces(wear.obj), low_ = (ids) => ids.reduce((m, i) => Math.min(m, wear.at[i][1]), 9), legIds = sets.filter((x) => low_(x) < 0.4).sort((a, b) => b.length - a.length)[0], legs = part_(legIds), legSet = new Set(legIds), topIds = sets.filter((x) => x !== legIds && x.length > 200).flat(), top = part_(topIds);
  // The striped shirt under the jacket reaches into the armholes, where it came through whenever an arm swung across.
  if (name === 'teo') { const shirt = new Set(sets.find((x) => x.length === 373)), side = (i) => shirt.has(i) && Math.abs(wear.at[i][0]) > 0.09; wear.obj.faces = wear.obj.faces.filter((f) => !f.c.every(([i]) => side(i))); }
  const uvs = settleUv(name, wear.obj, legSet), cuff = low_(legIds), waist = legIds.reduce((m, i) => Math.max(m, wear.at[i][1]), 0), ramp = (a, b, x) => Math.min(1, Math.max(0, (x - a) / (b - a)));
  const fork = legIds.filter((i) => Math.abs(wear.at[i][0]) < 0.02).reduce((m, i) => Math.min(m, wear.at[i][1]), 9); soften(legs, legIds, ([x, y]) => ramp(fork - 0.16, fork - 0.06, y) * ramp(fork + 0.2, fork + 0.1, y) * ramp(0.2, 0.1, Math.abs(x)), 24);
  const sock = clear(shoes, shoes.at.map((_, i) => i).filter((i) => shoes.at[i][1] > cuff), legs, inLeg, (rad, t) => Math.min(rad, Math.max(0.012, t - 0.004 - 0.006 * ramp(cuff, cuff + 0.05, 1))), (p) => ramp(cuff - 0.01, cuff + 0.03, p[1]));
  // A ray through a wide hem can meet the other leg. A shoe that hangs from both feet draws a thread between them whenever the legs part.
  shoes.weight.forEach((w, i) => { for (const b of [...w.keys()]) if (BONES[b].endsWith(shoes.at[i][0] > 0 ? '.R' : '.L')) w.delete(b); });
  let hem = 0; if (topIds.length && waist < 1.2) { hem = clear(top, topIds.filter((i) => wear.at[i][1] < waist && Math.abs(wear.at[i][0]) < 0.27 && !/arm|bicep|fore|wrist|hand|f\d/.test(chief(wear.weight[i]))), legs, inTrunk, (rad, t) => Math.max(rad, t + 0.009), (p) => ramp(waist, waist - 0.03, p[1])); hem += clear(legs, legIds.filter((i) => wear.at[i][1] > waist - 0.12), top, inTrunk, (rad, t) => Math.min(rad, t - 0.006)); }
  // Bare skin, and a dark vest and shorts where clothes may part when the body bends. Nothing of the legs below the waistband: trousers cover them.
  const trunk = /hips|spine|chest|thigh/, chest = head('arm.L')[1] - 0.07, under = (f) => f.c.every(([i]) => trunk.test(chief(weights[i])) && skin.at[i][1] < chest), seen = body.filter((f) => !f.c.every(([i]) => hidden.has(i)) && !f.c.some(([i]) => /thigh|shin|foot|toe/.test(chief(weights[i])) && !(/thigh/.test(chief(weights[i])) && skin.at[i][1] > waist - 0.12))), vest = new Set(seen.filter(under).flatMap((f) => f.c.map(([i]) => i)));
  let lined = 0; for (const g of [legs, ...(topIds.length ? [top] : [])]) lined += clear(skin, [...vest], g, inTrunk, (rad, t) => (rad < t + 0.03 ? Math.min(rad, t - 0.015) : rad), () => 1);
  console.log(name, `sock ${sock}, hem ${hem}, vest ${lined} of ${vest.size}, uv ${uvs}, shins ${body.filter((f) => !f.c.every(([i]) => hidden.has(i))).length - seen.length}`);
  const parts = layers.map((l) => part(l.name, l.obj, l.at, (i) => l.weight[i], () => true));
  if (vest.size) parts.unshift(part('base', { vt: base.vt, faces: seen }, skin.at, (i) => skin.weight[i], under));
  parts.unshift(part('body', { vt: base.vt, faces: seen }, skin.at, (i) => weights[i], (f) => !under(f)));

  console.log(name, 'background under the cloth', await mend(name, wear.obj));
  const header = { bones, parts: [] }, chunks = []; let offset = 0;
  const put = (arr) => { const b = Buffer.from(arr.buffer); const o = offset; chunks.push(b); offset += b.length; const pad = (4 - (offset % 4)) % 4; if (pad) { chunks.push(Buffer.alloc(pad)); offset += pad; } return o; };
  for (const p of parts) header.parts.push({
    name: p.name, vertices: p.P.length / 3, indices: p.I.length,
    position: put(Float32Array.from(p.P)), normal: put(Float32Array.from(p.N)), uv: put(Float32Array.from(p.T)),
    joints: put(Uint8Array.from(p.J)), weights: put(Float32Array.from(p.W)), index: put(Uint32Array.from(p.I)),
  });
  let json = Buffer.from(JSON.stringify(header)); json = Buffer.concat([json, Buffer.alloc((4 - (json.length % 4)) % 4, 32)]);
  const size32 = Buffer.alloc(4); size32.writeUInt32LE(json.length);
  writeFileSync(`${OUT}/${name}.bin`, gzipSync(Buffer.concat([size32, json, ...chunks]), { level: 9 }));
  console.log(name, parts.map((p) => `${p.name}:${p.I.length / 3}`).join(' '), (offset / 1e6).toFixed(1) + ' MB');
}
