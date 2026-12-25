// Fetches one CC0 scan from Poly Haven and packs it the way the game loads it.
//   node tools/scan.mjs find word                      names to choose from
//   node tools/scan.mjs tex <their name> <our name>    public/tex/<our name>_c.webp and _n.webp, 1024 across
//   node tools/scan.mjs sky <their name> [4k]          public/sky/<their name>_<size>.hdr and .webp (see pack-sky.mjs), and where its sun stands
//   node tools/scan.mjs model <their name> [triangles] [texture size]   public/props/<their name>.glb
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join as path } from 'node:path';
import sharp from 'sharp';
const [what, name, a, b] = process.argv.slice(2), get = async (u) => { const r = await fetch(u, { headers: { 'User-Agent': 'asset-fetcher/1.0' } }); if (!r.ok) throw new Error(`${r.status} ${u}`); return r; }, api = async (p) => (await get('https://api.polyhaven.com/' + p)).json(), file = async (u) => Buffer.from(await (await get(u)).arrayBuffer());
if (!/^[A-Za-z0-9_-]+$/.test(name ?? '') || (a && !/^[A-Za-z0-9_]+$/.test(a))) throw new Error('names are letters, numbers and underscores');
if (what === 'find') { for (const [n, q] of Object.entries(await api('assets'))) if ([n, ...(q.tags ?? []), ...(q.categories ?? [])].some((t) => t.includes(name))) console.log(['sky  ', 'tex  ', 'model'][q.type], n); }
else if (what === 'tex') {
  const f = await api('files/' + name), S = 1024, pick = async (k) => { const e = f[k]; if (!e) throw new Error(`${name} has no ${k}, only ${Object.keys(f)}`); return sharp(await file((e['2k'] ?? e['1k']).jpg.url)).resize(S, S, { fit: 'fill' }).removeAlpha().toColourspace('srgb').raw().toBuffer(); };
  const [colour, normal, arm] = await Promise.all(['Diffuse', 'nor_gl', 'arm'].map(pick)), c = Buffer.alloc(S * S * 3), n = Buffer.alloc(S * S * 3), o = { raw: { width: S, height: S, channels: 3 } };
  // Shade in the hollows goes into the colour, roughness into the third number of the normal map.
  for (let i = 0; i < S * S * 3; i += 3) { const ao = 0.45 + (0.55 * arm[i]) / 255; for (let k = 0; k < 3; k++) c[i + k] = colour[i + k] * ao; n[i] = normal[i]; n[i + 1] = normal[i + 1]; n[i + 2] = arm[i + 1]; }
  const out = `public/tex/${a ?? name}`; await sharp(c, o).webp({ quality: 88 }).toFile(out + '_c.webp'); await sharp(n, o).webp({ quality: 92, smartSubsample: true }).toFile(out + '_n.webp'); console.log('wrote', out);
} else if (what === 'sky') {
  const size = a ?? '4k', f = await api('files/' + name), d = await file(f.hdri[size].hdr.url), small = await file(f.hdri['1k'].hdr.url); const dir = mkdtempSync(path(tmpdir(), 'sky-')); try { writeFileSync(path(dir, 'sky.hdr'), d); await (await import('./pack-sky.mjs')).packSky(path(dir, 'sky.hdr'), `${name}_${size}`); } finally { rmSync(dir, { recursive: true, force: true }); }
  const { HDRLoader } = await import('three/examples/jsm/loaders/HDRLoader.js'), { FloatType } = await import('three'), t = new HDRLoader().setDataType(FloatType).parse(small.buffer.slice(small.byteOffset, small.byteOffset + small.length)); let m = 0, at = 0, sum = 0; for (let i = 0; i < t.width * t.height; i++) { const l = t.data[i * 4] + t.data[i * 4 + 1] + t.data[i * 4 + 2]; sum += l; if (l > m) { m = l; at = i; } }
  console.log(`brightest at turn ${((at % t.width) / t.width).toFixed(4)}, ${(90 - (Math.floor(at / t.width) / t.height) * 180).toFixed(1)} degrees up, ${m.toFixed(0)} against ${(sum / t.width / t.height).toFixed(2)} on average`);
} else if (what === 'model') {
  const { NodeIO } = await import('@gltf-transform/core'), { ALL_EXTENSIONS } = await import('@gltf-transform/extensions'), { dedup, flatten, join, prune, simplify, textureCompress, weld } = await import('@gltf-transform/functions'), { MeshoptSimplifier } = await import('meshoptimizer'), tris = +(a ?? 1500), px = +(b ?? 512), dir = mkdtempSync(path(tmpdir(), 'scan-'));
  try {
    const g = (await api('files/' + name)).gltf, e = (g['2k'] ?? g['1k']).gltf; writeFileSync(path(dir, 'm.gltf'), await file(e.url)); await Promise.all(Object.entries(e.include).map(async ([p, q]) => { const to = path(dir, p); if (!to.startsWith(dir)) throw new Error('odd path ' + p); mkdirSync(dirname(to), { recursive: true }); writeFileSync(to, await file(q.url)); }));
    await MeshoptSimplifier.ready; const io = new NodeIO().registerExtensions(ALL_EXTENSIONS), doc = await io.read(path(dir, 'm.gltf')), count = () => doc.getRoot().listMeshes().flatMap((m) => m.listPrimitives()).reduce((s, p) => s + (p.getIndices()?.getCount() ?? 0) / 3, 0);
    await doc.transform(dedup(), weld(), flatten(), join()); const before = count(); if (before > tris) await doc.transform(simplify({ simplifier: MeshoptSimplifier, ratio: tris / before, error: 0.08 })); await doc.transform(prune(), textureCompress({ encoder: sharp, targetFormat: 'webp', resize: [px, px], quality: 86 })); await io.write(`public/props/${name}.glb`, doc);
    console.log(`wrote public/props/${name}.glb`, Math.round(before), '->', Math.round(count()), 'triangles', doc.getRoot().listNodes().map((n) => n.getName()).slice(0, 5).join(','));
  } finally { rmSync(dir, { recursive: true, force: true }); }
} else console.log('find, tex, sky or model');
