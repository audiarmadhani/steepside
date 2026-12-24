// node tools/build-textures.mjs <polyhaven dir> <makehuman pack>   Packs CC0 scans into what the game loads.
import sharp from 'sharp';
import { existsSync, copyFileSync } from 'node:fs';
const [PH, MH] = process.argv.slice(2);
const OUT = 'public/tex';
/** Order matters: src/world/layers.ts names the same list. */
const LAYERS = [
  ['asphalt', 'asphalt_02'], ['asphaltFine', 'asphalt_track'], ['paving', 'concrete_pavement_02'], ['cobble', 'cobblestone_floor_08'],
  ['stucco', 'white_stucco'], ['plaster', 'painted_plaster_wall'], ['oldPlaster', 'plastered_wall_04'], ['brick', 'red_brick'],
  ['darkBrick', 'brick_wall_10'], ['tiles', 'rectangular_facade_tiles'], ['clayRoof', 'clay_roof_tiles_02'], ['slate', 'roof_slates_02'],
  ['concrete', 'concrete_wall_008'], ['rock', 'rock_face_03'], ['forest', 'forrest_ground_01'], ['grass', 'aerial_grass_rock'],
];
const SIZE = 1024;
const raw = (img, n = 3) => img.resize(SIZE, SIZE, { fit: 'fill' }).removeAlpha().toColourspace('srgb').raw().toBuffer().then((b) => (b.length === SIZE * SIZE * n ? b : Promise.reject(new Error('channels ' + b.length / SIZE / SIZE))));

async function layer([name, src]) {
  const dir = `${PH}/tex/${src}`, pick = (n) => (existsSync(`${dir}/${n}.jpg`) ? sharp(`${dir}/${n}.jpg`) : null);
  const colour = await raw(pick('diffuse')), normal = await raw(pick('nor_gl')), arm = await raw(pick('arm'));
  const c = Buffer.alloc(SIZE * SIZE * 3), n = Buffer.alloc(SIZE * SIZE * 3);
  for (let i = 0; i < SIZE * SIZE; i++) {
    const ao = 0.45 + (0.55 * arm[i * 3]) / 255;
    for (let k = 0; k < 3; k++) c[i * 3 + k] = colour[i * 3 + k] * ao;
    n[i * 3] = normal[i * 3]; n[i * 3 + 1] = normal[i * 3 + 1]; n[i * 3 + 2] = arm[i * 3 + 1];
  }
  const o = { raw: { width: SIZE, height: SIZE, channels: 3 } };
  await sharp(c, o).webp({ quality: 88 }).toFile(`${OUT}/${name}_c.webp`);
  await sharp(n, o).webp({ quality: 92, smartSubsample: true }).toFile(`${OUT}/${name}_n.webp`);
}

const hex = (h) => [1, 3, 5].map((k) => parseInt(h.slice(k, k + 2), 16));
/** Recolours a clothes scan. `zone(u, v, r, g, b)` names a colour or returns null to leave a pixel alone. */
async function cloth(out, src, size, colours, zone, blank = []) {
  const px = await sharp(`${MH}/clothes/${src}_diffuse.png`).resize(size, size).flatten({ background: '#000' }).raw().toBuffer();
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    const i = (y * size + x) * 3, u = x / size, v = y / size; let [r, g, b] = [px[i], px[i + 1], px[i + 2]];
    const flat = blank.some(([a, c, d, e]) => u > a && u < c && v > d && v < e);
    const z = flat ? ['top', 86] : zone(u, v, r, g, b); if (!z) continue;
    const [name, mean] = z, to = hex(colours[name]);
    // Only the light and dark of the scan is kept, so prints and trims vanish into the new colour.
    const l = flat ? 1 : Math.min(1.35, Math.max(0.55, Math.pow((r * 0.3 + g * 0.55 + b * 0.15 + 8) / (mean + 8), 0.55)));
    for (let k = 0; k < 3; k++) px[i + k] = Math.min(255, to[k] * l);
  }
  await sharp(px, { raw: { width: size, height: size, channels: 3 } }).webp({ quality: 90 }).toFile(`${OUT}/${out}.webp`);
}
const normalOf = (out, src, size = 1024) => sharp(`${MH}/clothes/${src}_normal.png`).resize(size, size).removeAlpha().webp({ quality: 92, smartSubsample: true }).toFile(`${OUT}/${out}.webp`);

const copies = {
  skin_juno: 'young_asian_female', skin_teo: 'young_caucasian_male', skin_marlow: 'young_african_male', skin_ines: 'young_caucasian_female', skin_dov: 'young_asian_male',
};
const { readdirSync } = await import('node:fs');
await Promise.all([
  ...LAYERS.map(layer),
  // The trims become part of the sleeve colour, the emblem on the chest is painted over.
  cloth('wear_juno', 'female_casualsuit01/female_casualsuit01', 1024, { top: '#b5562f', trim: '#e4d9c4', legs: '#3a3d42' }, (u, v, r, g, b) => (v < 0.43 || u > 0.73 ? (r > 180 && b < 110 ? ['trim', 150] : ['top', 86]) : ['legs', 112]), [[0.69, 0.9, 0.12, 0.33]]),
  cloth('wear_marlow', 'male_casualsuit02/male_casualsuit02', 1024, { top: '#d8cfba', trim: '#9aa08c', legs: '#4c5a46' }, (u, v, r, g, b) => (v < 0.42 || u > 0.77 ? (r > 180 && b < 110 ? ['trim', 150] : ['top', 86]) : ['legs', 105]), [[0.46, 0.68, 0.08, 0.26]]),
  cloth('wear_teo', 'male_casualsuit05/male_casualsuit05', 1024, { shirt: '#d9d4c7', coat: '#48524a', legs: '#2f3947' }, (u, v, r, g, b) => (v > 0.56 && u < 0.6 ? ['legs', 105] : r > g + 22 || (r > 95 && Math.abs(r - g) < 20) ? ['shirt', 95] : ['coat', 74])),
  cloth('wear_ines', 'female_sportsuit01/female_sportsuit01', 1024, { top: '#27434f', trim: '#c9b48a', legs: '#23262b' }, (u, v, r, g, b) => (v < 0.43 || u > 0.73 ? (r > 180 && b < 110 ? ['trim', 150] : ['top', 86]) : r > 150 ? ['trim', 240] : ['legs', 46])),
  cloth('wear_dov', 'male_worksuit01/male_worksuit01', 1024, { shirt: '#c98d3f', legs: '#5b5344' }, (u, v, r, g, b) => (r > 215 && g > 215 ? ['shirt', 250] : b > 90 && b > r + 15 ? ['legs', 135] : null)),
  cloth('shoe_a', 'shoes05/shoes05', 512, { green: '#b5562f' }, (u, v, r, g, b) => (g > r + 25 && g > b + 25 ? ['green', 90] : null)),
  sharp(`${MH}/clothes/shoes02/shoes02_diffuse.png`).resize(512).flatten({ background: '#000' }).webp({ quality: 90 }).toFile(`${OUT}/shoe_b.webp`),
  normalOf('wear_juno_n', 'female_casualsuit01/female_casualsuit01'), normalOf('wear_marlow_n', 'male_casualsuit02/male_casualsuit02'), normalOf('wear_teo_n', 'male_casualsuit05/male_casualsuit05'),
  normalOf('wear_ines_n', 'female_sportsuit01/female_sportsuit01'), normalOf('wear_dov_n', 'male_worksuit01/male_worksuit01'),
  ...Object.entries(copies).map(([out, d]) => sharp(`${MH}/skins/${d}/${readdirSync(`${MH}/skins/${d}`).find((f) => f.endsWith('.png'))}`).resize(1024, 1024).flatten().webp({ quality: 92 }).toFile(`${OUT}/${out}.webp`)),
  ...['ponytail01', 'short02', 'afro01', 'braid01', 'short04'].map((h) => sharp(`${MH}/hair/${h}/${readdirSync(`${MH}/hair/${h}`).find((f) => /diffuse.*png$/.test(f))}`).resize(1024, 1024).webp({ quality: 90, alphaQuality: 95 }).toFile(`${OUT}/hair_${h}.webp`)),
  sharp(`${MH}/eyebrows/eyebrow001/eyebrow001.png`).resize(256).webp({ quality: 90 }).toFile(`${OUT}/eyebrow.webp`),
  sharp(`${MH}/eyelashes/eyelashes01/eyelashes01.png`).resize(256).webp({ quality: 90 }).toFile(`${OUT}/eyelash.webp`),
  sharp(`${MH}/eyes/materials/brown_eye.png`).resize(512).webp({ quality: 90 }).toFile(`${OUT}/eye.webp`),
  // Foliage: colour with the cutout in alpha. Colour bleeds outwards first so edges don't go black.
  ...[['pine', 'pine_tree_01_twig'], ['leafSprig', 'jacaranda_tree_leaves'], ['leafBroad', 'tree_small_02_leaves']].map(async ([out, src]) => {
    const alpha = await sharp(`${PH}/leaf/${src}_alpha_1k.png`).resize(1024, 1024).toColourspace('b-w').raw().toBuffer();
    const px = await sharp(`${PH}/leaf/${src}_diff_1k.jpg`).resize(1024, 1024).raw().toBuffer();
    const n = 1024 * 1024, step = alpha.length / n; let s = [0, 0, 0], c = 0;
    for (let i = 0; i < n; i++) if (alpha[i * step] > 200) { c++; for (let k = 0; k < 3; k++) s[k] += px[i * 3 + k]; }
    const o = Buffer.alloc(n * 4);
    for (let i = 0; i < n; i++) { const a = alpha[i * step]; for (let k = 0; k < 3; k++) o[i * 4 + k] = a > 90 ? px[i * 3 + k] : s[k] / c; o[i * 4 + 3] = a; }
    await sharp(o, { raw: { width: 1024, height: 1024, channels: 4 } }).webp({ quality: 90, alphaQuality: 100, exact: true }).toFile(`${OUT}/${out}.webp`);
  }),
  ...['pine_bark', 'bark_brown_02'].flatMap((b) => [sharp(`${PH}/tex/${b}/diffuse.jpg`).resize(512).webp().toFile(`${OUT}/${b}_c.webp`), sharp(`${PH}/tex/${b}/nor_gl.jpg`).resize(512).webp({ quality: 90 }).toFile(`${OUT}/${b}_n.webp`)]),
]);
for (const n of ['belfast_sunset_puresky', 'industrial_sunset_puresky']) for (const r of ['1k', '4k']) copyFileSync(`${PH}/sky/${n}_${r}.hdr`, `public/sky/${n}_${r}.hdr`);
