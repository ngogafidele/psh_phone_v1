/**
 * Prepares the images printed on invoices (2026-12-02): the company logo in
 * the header, and the Managing Director's signature and the company stamp at
 * the foot. Invoices are drawn with PDFKit, which cannot draw SVG or clean up
 * a photo, so this runs once and writes PNGs the invoice PDF reads:
 *
 *   node scripts/invoice-images.mjs
 *
 *   public/images/prime-systems-hub-logo.svg -> public/images/invoice/logo.png
 *   public/images/md_signature.jpeg          -> public/images/invoice/signature.png
 *   public/images/stamp.jpeg                 -> public/images/invoice/stamp.png
 *
 * Run it again after replacing any of the three. Uses sharp (installed with
 * Next.js), only here, never at request time.
 *
 * The signature and the stamp are phone photos of blue ink on paper. Only the
 * ink is kept, as documents/service-agreement.py does for the agreement: the
 * paper, its shading and anything showing through become transparent, so they
 * print like ink rather than as grey photos, cropped to the ink.
 */

import { mkdir, readFile } from "node:fs/promises";
import path from "node:path";

import sharp from "sharp";

const IMAGES = path.join(process.cwd(), "public", "images");
const OUT = path.join(IMAGES, "invoice");

/** Blue ink from a photo, as a transparent PNG cropped to the ink. */
async function inkOnly(source, [red, green, blue], maxSide, target, { offset = 35, gain = 5 } = {}) {
  const { data, info } = await sharp(path.join(IMAGES, source))
    .rotate() // honour the phone's orientation
    .removeAlpha()
    .raw()
    .toBuffer({ resolveWithObject: true });

  const rgba = Buffer.alloc(info.width * info.height * 4);
  let minX = info.width, minY = info.height, maxX = -1, maxY = -1;

  for (let i = 0, p = 0; i < data.length; i += 3, p += 4) {
    // Ink is markedly bluer than it is red; paper and grey show-through are
    // not. Opacity rises with the difference, so stroke edges stay soft.
    const alpha = Math.max(0, Math.min(255, (data[i + 2] - data[i] - offset) * gain));
    rgba[p] = red;
    rgba[p + 1] = green;
    rgba[p + 2] = blue;
    rgba[p + 3] = alpha;
    if (alpha > 40) {
      const pixel = i / 3;
      const x = pixel % info.width;
      const y = Math.floor(pixel / info.width);
      if (x < minX) minX = x;
      if (x > maxX) maxX = x;
      if (y < minY) minY = y;
      if (y > maxY) maxY = y;
    }
  }

  if (maxX < 0) throw new Error(`No ink found in ${source}`);

  await sharp(rgba, { raw: { width: info.width, height: info.height, channels: 4 } })
    .extract({ left: minX, top: minY, width: maxX - minX + 1, height: maxY - minY + 1 })
    .resize(maxSide, maxSide, { fit: "inside", withoutEnlargement: true })
    .png({ compressionLevel: 9 })
    .toFile(path.join(OUT, target));
}

/** The SVG logo without its white tile, trimmed to what is drawn. */
async function logo(size, target) {
  const svg = (await readFile(path.join(IMAGES, "prime-systems-hub-logo.svg"), "utf8")).replace(
    /<rect width="512" height="512"[^>]*\/>/,
    "",
  );

  await sharp(Buffer.from(svg), { density: 300 })
    .trim()
    .resize(size, size, { fit: "inside" })
    .png({ compressionLevel: 9 })
    .toFile(path.join(OUT, target));
}

await mkdir(OUT, { recursive: true });
await logo(600, "logo.png");
await inkOnly("md_signature.jpeg", [24, 48, 150], 600, "signature.png");
// The stamp's ink is lighter than the pen's, so it is picked up more readily.
await inkOnly("stamp.jpeg", [28, 84, 170], 700, "stamp.png", { offset: 22, gain: 9 });

for (const name of ["logo.png", "signature.png", "stamp.png"]) {
  const meta = await sharp(path.join(OUT, name)).metadata();
  console.log(name, `${meta.width}x${meta.height}`, meta.hasAlpha ? "transparent" : "opaque");
}
