// Builds the Harvest logo files from the founder's pixel wheat concepts (docs/design/reference/harvest-logo-concepts/):
//   npx tsx scripts/build-brand-assets.ts
// public/brand/harvest-wheat.png    the plain gold wheat, transparent, no glow (the in-app mark)
// public/icons/icon-192.png, icon-512.png            the installed app icon and browser tab icon: the blue tile (purpose "any")
// public/icons/icon-maskable-512.png, apple-touch-icon-180.png   the same tile edge to edge (the operating system rounds it)
import sharp from "sharp";
import { join } from "node:path";

// Strictly lossless PNG for every file: RGBA (or RGB for the opaque ones), the best zlib level and adaptive filtering, and no palette. sharp's `effort` option
// (and any quantiser setting) turns the output into a 256-colour palette, which bands the soft tile gradient and the edges, so it is never used here.
const png = { compressionLevel: 9, adaptiveFiltering: true, palette: false } as const;

const root = join(import.meta.dirname, "..");
const concepts = join(root, "docs/design/reference/harvest-logo-concepts");

/** Alpha cleaned for crisp edges: the concept's faint glow (alpha under 64) goes, the body stays opaque, the 1px edge keeps a short ramp. */
async function wheat() {
  const { data, info } = await sharp(join(concepts, "wheat-mark-glow.png")).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  let [x0, y0, x1, y1] = [info.width, info.height, 0, 0];
  for (let i = 0; i < data.length; i += 4) {
    const a = data[i + 3];
    data[i + 3] = a < 64 ? 0 : a >= 192 ? 255 : Math.round(((a - 64) / 128) * 255);
    // Colour under a fully transparent pixel is noise: zero it so the file compresses well without changing a visible pixel.
    if (data[i + 3] === 0) data[i] = data[i + 1] = data[i + 2] = 0;
    if (data[i + 3] > 0) { const p = i / 4, x = p % info.width, y = Math.floor(p / info.width); x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y); }
  }
  const box = { left: x0, top: y0, width: x1 - x0 + 1, height: y1 - y0 + 1 };
  return sharp(data, { raw: { width: info.width, height: info.height, channels: 4 } }).extract(box).png(png).toBuffer();
}

async function square(size: number, wheatBuffer: Buffer, scale: number) {
  const mark = await sharp(wheatBuffer).resize({ width: Math.round(size * scale), height: Math.round(size * scale), fit: "inside" }).png().toBuffer();
  const meta = await sharp(mark).metadata();
  const top = [161, 210, 249], bottom = [99, 171, 240];
  const gradient = Buffer.alloc(size * size * 3);
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) for (let c = 0; c < 3; c++) gradient[(y * size + x) * 3 + c] = Math.round(top[c] + ((bottom[c] - top[c]) * y) / (size - 1));
  return sharp(gradient, { raw: { width: size, height: size, channels: 3 } })
    .composite([{ input: mark, left: Math.round((size - meta.width!) / 2), top: Math.round((size - meta.height!) / 2) }]).removeAlpha().png(png).toBuffer();
}

const cut = await wheat();
// A 24px transparent border all round, so the whole wheat (the top leaf and the stem) sits inside the canvas, not on its edge.
const inner = await sharp(cut).resize({ width: 464, height: 464, fit: "inside" }).png(png).toBuffer();
const size = await sharp(inner).metadata();
const [padX, padY] = [(512 - size.width!) / 2, (512 - size.height!) / 2];
const padded = await sharp(inner).extend({ left: Math.floor(padX), right: Math.ceil(padX), top: Math.floor(padY), bottom: Math.ceil(padY), background: { r: 0, g: 0, b: 0, alpha: 0 } }).png(png).toBuffer();
await sharp(padded).png(png).toFile(join(root, "public/brand/harvest-wheat.png"));

// The tile as drawn (rounded corners, transparent outside): cropped to its edge, then to the two installed sizes.
const tile = await sharp(join(concepts, "app-icon-blue.png")).trim({ threshold: 8 }).toBuffer();
for (const size of [192, 512]) await sharp(tile).resize(size, size, { fit: "fill", kernel: "lanczos3" }).png(png).toFile(join(root, `public/icons/icon-${size}.png`));
await sharp(await square(512, cut, 0.58)).toFile(join(root, "public/icons/icon-maskable-512.png"));
await sharp(await square(180, cut, 0.66)).toFile(join(root, "public/icons/apple-touch-icon-180.png"));
console.log("Brand assets written");
