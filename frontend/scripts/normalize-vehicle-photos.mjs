/**
 * Puts every vehicle cutout in public/images/vehicles at the same visual size and on the same visual centre,
 * so the cards line up however different the vehicles' shapes are. Run after adding or replacing a cutout:
 *   npm run images:vehicles
 *
 * Each <slug>-front.png is the master (a transparent 1600x1200 cutout with a soft floor shadow). The script
 * measures the vehicle's body (its opaque pixels, not the faint shadow), then scales and moves the whole cutout,
 * shadow included, and writes the .png and .webp again. The .jpg originals are not touched.
 *
 * - Size: the geometric mean of the body's width and height is the same for every vehicle, so a long low sedan,
 *   a tall van and a narrow motorcycle carry the same visual weight. A plain "same width" fit makes tall vehicles
 *   look big and low or narrow ones look small.
 * - Centre: the body's visual centre (halfway between its bounding-box centre and its centre of mass, so a mirror
 *   or an antenna doesn't drag it) lands on the frame's centre.
 * - Safety: the whole cutout, shadow included, stays inside SAFE, the part of the frame every card shows (16:9
 *   cards show y 150-1050, the home page's zoomed 3:2 crop shows x 200-1400, y 200-1000). A vehicle that would
 *   leave it is drawn smaller instead, never clipped.
 *
 * Running it again on its own output changes nothing.
 */
import { readdirSync } from "node:fs";
import { join } from "node:path";
import sharp from "sharp";

const DIR = join("public", "images", "vehicles");
const FRAME = { width: 1600, height: 1200 };
const CENTER = { x: FRAME.width / 2, y: FRAME.height / 2 };
/** The geometric mean of the body's width and height, in frame pixels. */
const VISUAL_SIZE = 800;
/** Where the cutout, shadow included, must stay, with a little air inside the tightest crop. */
const SAFE = { left: 230, right: 1370, top: 230, bottom: 970 };
const BODY_ALPHA = 200; // opaque enough to be the vehicle, not its shadow
const ANY_ALPHA = 4; // anything visible, shadow included

async function measure(input) {
  const { data, info } = await sharp(input).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  const { width, height, channels } = info;
  const body = { x0: width, y0: height, x1: -1, y1: -1, sx: 0, sy: 0, n: 0 };
  const any = { x0: width, y0: height, x1: -1, y1: -1 };
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const a = data[(y * width + x) * channels + channels - 1];
      if (a >= ANY_ALPHA) {
        any.x0 = Math.min(any.x0, x);
        any.x1 = Math.max(any.x1, x);
        any.y0 = Math.min(any.y0, y);
        any.y1 = Math.max(any.y1, y);
      }
      if (a >= BODY_ALPHA) {
        body.x0 = Math.min(body.x0, x);
        body.x1 = Math.max(body.x1, x);
        body.y0 = Math.min(body.y0, y);
        body.y1 = Math.max(body.y1, y);
        body.sx += x;
        body.sy += y;
        body.n++;
      }
    }
  }
  if (!body.n) throw new Error(`${input}: no opaque pixels`);
  const w = body.x1 - body.x0 + 1;
  const h = body.y1 - body.y0 + 1;
  // Pixel centres sit at +0.5.
  const center = {
    x: ((body.x0 + body.x1 + 1) / 2 + (body.sx / body.n + 0.5)) / 2,
    y: ((body.y0 + body.y1 + 1) / 2 + (body.sy / body.n + 0.5)) / 2,
  };
  return { width, height, size: Math.sqrt(w * h), center, any: { ...any, x1: any.x1 + 1, y1: any.y1 + 1 } };
}

/** The scale and placement that bring a measured cutout to the shared size and centre, within SAFE. */
function plan(m) {
  let scale = VISUAL_SIZE / m.size;
  // How far the visible area reaches from the visual centre, on each side.
  const reach = {
    left: m.center.x - m.any.x0,
    right: m.any.x1 - m.center.x,
    top: m.center.y - m.any.y0,
    bottom: m.any.y1 - m.center.y,
  };
  scale = Math.min(
    scale,
    (CENTER.x - SAFE.left) / reach.left,
    (SAFE.right - CENTER.x) / reach.right,
    (CENTER.y - SAFE.top) / reach.top,
    (SAFE.bottom - CENTER.y) / reach.bottom,
  );
  return { scale, dx: CENTER.x - m.center.x * scale, dy: CENTER.y - m.center.y * scale };
}

async function normalize(slug) {
  const png = join(DIR, `${slug}-front.png`);
  const m = await measure(png);
  if (m.width !== FRAME.width || m.height !== FRAME.height) throw new Error(`${png}: expected ${FRAME.width}x${FRAME.height}`);
  const { scale, dx, dy } = plan(m);

  if (Math.abs(scale - 1) < 0.003 && Math.hypot(dx, dy) < 1) {
    console.log(`${slug}: already normalized`);
    return;
  }

  // Cut out the visible area, scale it, and place it on a clear frame. The crop starts on whole pixels, so its
  // scaled corner is placed by rounding (under half a pixel off).
  const crop = { left: m.any.x0, top: m.any.y0, width: m.any.x1 - m.any.x0, height: m.any.y1 - m.any.y0 };
  const width = Math.round(crop.width * scale);
  const height = Math.round(crop.height * scale);
  const left = Math.round(crop.left * scale + dx);
  const top = Math.round(crop.top * scale + dy);
  const vehicle = await sharp(png)
    .extract(crop)
    .resize(width, height, { fit: "fill", kernel: "lanczos3" })
    .png()
    .toBuffer();
  const frame = await sharp({
    create: { ...FRAME, channels: 4, background: { r: 0, g: 0, b: 0, alpha: 0 } },
  })
    .composite([{ input: vehicle, left, top }])
    .png()
    .toBuffer();

  await sharp(frame).png({ compressionLevel: 9 }).toFile(png);
  await sharp(frame).webp({ quality: 90, alphaQuality: 100, effort: 6 }).toFile(join(DIR, `${slug}-front.webp`));
  console.log(
    `${slug}: scaled ${scale.toFixed(3)}x, now x ${left}-${left + width}, y ${top}-${top + height}`,
  );
}

const slugs = readdirSync(DIR)
  .filter((name) => name.endsWith("-front.png"))
  .map((name) => name.slice(0, -"-front.png".length))
  .sort();
for (const slug of slugs) await normalize(slug);
