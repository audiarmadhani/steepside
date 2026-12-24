// node tools/sheet.mjs out.jpg cell cols files...   A quick contact sheet.
import sharp from 'sharp';
const [out, cell, cols, ...files] = process.argv.slice(2); const c = +cell, n = +cols, meta = await Promise.all(files.map((f) => sharp(f, { limitInputPixels: false }).metadata())), H = Math.ceil(Math.max(...meta.map((m) => Math.min(c, (c * m.height) / m.width))));
const tiles = await Promise.all(files.map(async (f, i) => ({ input: await sharp(f, { limitInputPixels: false }).resize(c, H, { fit: 'inside' }).flatten({ background: '#777' }).png().toBuffer(), left: (i % n) * c, top: Math.floor(i / n) * H })));
await sharp({ create: { width: n * c, height: Math.ceil(files.length / n) * H, channels: 3, background: '#333' } }).composite(tiles).jpeg({ quality: 88 }).toFile(out);
