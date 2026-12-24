// node tools/zoom.mjs out.jpg W H file:x:y ...   Puts the same-sized piece of several pictures side by side at twice the size.
import sharp from 'sharp';
const [out, W, H, ...l] = process.argv.slice(2), w = +W, h = +H, cut = await Promise.all(l.map((a) => { const [f, x, y] = a.split(':'); return sharp(f).extract({ left: +x, top: +y, width: w, height: h }).resize(w * 2, h * 2, { kernel: 'nearest' }).toBuffer(); }));
await sharp({ create: { width: w * 2 * cut.length, height: h * 2, channels: 3, background: '#000' } }).composite(cut.map((input, i) => ({ input, left: i * w * 2, top: 0 }))).jpeg({ quality: 90 }).toFile(out);
