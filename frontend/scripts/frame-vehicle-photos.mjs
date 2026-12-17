/**
 * Frames the owner's own vehicle photos (a car on a plain white background) for a vehicle type's carousel, so
 * every slide shows its car at the same size and in the same place:
 *   npm run images:vehicle-photos -- <output folder> <photo.png> [<photo.png> ...]
 *
 * Each photo is written as <output folder>/<photo name>.webp, a 1600x1200 frame (the same frame as the cutouts in
 * scripts/normalize-vehicle-photos.mjs, so every card crop shows it the same way) on plain white.
 *
 * - Size: the geometric mean of the car's width and height is the same for every photo (VISUAL_SIZE, as for the
 *   cutouts), so a long low car and a tall one carry the same visual weight.
 * - Place: the car's visual centre (halfway between its bounding-box centre and its centre of mass) lands on the
 *   frame's middle across, and its wheels on the same floor line (FLOOR), so the cars don't hop up and down as
 *   the slides change. The floor sits a little low, as the cutouts do (they are lowered 6% on the stage; these
 *   photos are not, because their white would leave a strip of the stage showing).
 * - Safety: the car stays inside SAFE, the part of the frame every card shows (16:9 cards show y 150-1050, the
 *   home page's zoomed 3:2 crop shows x 200-1400, y 200-1000). A car that would leave it is drawn smaller.
 *
 * The photo itself is not recoloured or cut out: it is scaled once (Lanczos), its near-white background evened out
 * to pure white (cleanWhite), and placed on white, then saved as a
 * lossless WebP (the same pixels as a PNG at about half the size). The car is found as the pixels clearly darker than the white (MIN_CHANNEL), counting only rows and
 * columns with a few of them, so a thin antenna or the photo's faint floor shadow doesn't count.
 */
import { basename, extname, join } from "node:path";
import { mkdirSync } from "node:fs";
import sharp from "sharp";

const FRAME = { width: 1600, height: 1200 };
const VISUAL_SIZE = 800;
const FLOOR = 965;
const SAFE = { left: 230, right: 1370, top: 230, bottom: 1000 };
const MIN_CHANNEL = 225; // a pixel whose darkest channel is below this is part of the car
const MIN_RUN = 8; // a row or column needs this many car pixels to count

async function measure(input) {
  const { data, info } = await sharp(input).removeAlpha().raw().toBuffer({ resolveWithObject: true });
  const { width, height, channels } = info;
  const rows = new Uint32Array(height);
  const cols = new Uint32Array(width);
  let sx = 0;
  let n = 0;
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const i = (y * width + x) * channels;
      if (Math.min(data[i], data[i + 1], data[i + 2]) < MIN_CHANNEL) {
        rows[y]++;
        cols[x]++;
        sx += x;
        n++;
      }
    }
  }
  if (!n) throw new Error(`${input}: no car found`);
  const first = (counts) => counts.findIndex((c) => c >= MIN_RUN);
  const last = (counts) => counts.length - 1 - [...counts].reverse().findIndex((c) => c >= MIN_RUN);
  const box = { x0: first(cols), x1: last(cols) + 1, y0: first(rows), y1: last(rows) + 1 };
  const centerX = ((box.x0 + box.x1) / 2 + (sx / n + 0.5)) / 2;
  return { width, height, box, centerX };
}

/**
 * The photos' white is not quite even (a faint box around the car, a step or two off pure white), which shows as
 * a pale rectangle once the photo sits on a bigger white frame. Pixels within a few steps of white become pure
 * white, eased in from WHITE_FROM so nothing gets a hard edge; the car, its shadow and anything darker than
 * WHITE_FROM are left exactly as they are.
 */
const WHITE_FROM = 240;
const WHITE_AT = 252;
async function cleanWhite({ data, info }) {
  const { channels } = info;
  for (let i = 0; i < data.length; i += channels) {
    const low = Math.min(data[i], data[i + 1], data[i + 2]);
    if (low <= WHITE_FROM) continue;
    const t = Math.min(1, (low - WHITE_FROM) / (WHITE_AT - WHITE_FROM));
    for (let c = 0; c < 3; c++) data[i + c] = Math.round(data[i + c] + (255 - data[i + c]) * t);
  }
  const { width, height } = info;
  return sharp(data, { raw: { width, height, channels } }).png().toBuffer();
}

async function frame(input, outDir) {
  const m = await measure(input);
  const w = m.box.x1 - m.box.x0;
  const h = m.box.y1 - m.box.y0;
  const cx = FRAME.width / 2;
  let scale = VISUAL_SIZE / Math.sqrt(w * h);
  scale = Math.min(
    scale,
    (cx - SAFE.left) / (m.centerX - m.box.x0),
    (SAFE.right - cx) / (m.box.x1 - m.centerX),
    (FLOOR - SAFE.top) / h,
  );
  // Where the scaled photo's top-left corner goes, so the car's centre is mid-frame and its wheels on FLOOR.
  const width = Math.round(m.width * scale);
  const height = Math.round(m.height * scale);
  const left = Math.round(cx - m.centerX * scale);
  const top = Math.round(Math.min(FLOOR, SAFE.bottom) - m.box.y1 * scale);

  const scaled = await cleanWhite(
    await sharp(input).removeAlpha().resize(width, height, { fit: "fill", kernel: "lanczos3" }).raw().toBuffer({ resolveWithObject: true }),
  );
  // Trim whatever of the scaled photo falls outside the frame (only white margin), then place it on white.
  const crop = {
    left: Math.max(0, -left),
    top: Math.max(0, -top),
  };
  crop.width = Math.min(width - crop.left, FRAME.width - Math.max(0, left));
  crop.height = Math.min(height - crop.top, FRAME.height - Math.max(0, top));
  const piece = await sharp(scaled).extract(crop).png().toBuffer();
  const out = join(outDir, `${basename(input, extname(input))}.webp`);
  await sharp({ create: { ...FRAME, channels: 3, background: { r: 255, g: 255, b: 255 } } })
    .composite([{ input: piece, left: Math.max(0, left), top: Math.max(0, top) }])
    .webp({ lossless: true, effort: 6 })
    .toFile(out);
  const at = (v) => Math.round(v);
  console.log(
    `${basename(out)}: scaled ${scale.toFixed(3)}x, car now x ${at(left + m.box.x0 * scale)}-${at(left + m.box.x1 * scale)}, y ${at(top + m.box.y0 * scale)}-${at(top + m.box.y1 * scale)}`,
  );
}

const [outDir, ...inputs] = process.argv.slice(2);
if (!outDir || !inputs.length) {
  console.error("Usage: npm run images:vehicle-photos -- <output folder> <photo.png> [<photo.png> ...]");
  process.exit(1);
}
mkdirSync(outDir, { recursive: true });
for (const input of inputs) await frame(input, outDir);
