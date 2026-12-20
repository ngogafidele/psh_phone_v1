/**
 * Live check that support chat images are private on the real Cloudinary
 * account: uploads one small generated PNG through `lib/cloudinary.ts`, checks
 * it comes back signed and is refused unsigned, then deletes it. Touches no
 * database.
 *
 *   node prisma/verify-support-images.mts
 */

import { randomBytes } from "node:crypto";
import { crc32, deflateSync } from "node:zlib";

import {
  deletePrivateImage,
  fetchPrivateImage,
  uploadPrivateImage,
} from "../lib/cloudinary.ts";
import { detectPhotoType, PHOTO_ROOT_FOLDER } from "../lib/photos.ts";

process.loadEnvFile(".env");

let pass = 0;
let fail = 0;

function ok(name: string, condition: boolean, detail = "") {
  console.log(`  ${condition ? "PASS" : "FAIL"}  ${name}${detail ? ` — ${detail}` : ""}`);
  if (condition) pass += 1;
  else fail += 1;
}

/** A plain blue square. */
function png(size: number) {
  const chunk = (type: string, data: Buffer) => {
    const body = Buffer.concat([Buffer.from(type), data]);
    const length = Buffer.alloc(4);
    const crc = Buffer.alloc(4);
    length.writeUInt32BE(data.length);
    crc.writeUInt32BE(crc32(body));
    return Buffer.concat([length, body, crc]);
  };
  const header = Buffer.alloc(13);
  header.writeUInt32BE(size, 0);
  header.writeUInt32BE(size, 4);
  header.set([8, 2, 0, 0, 0], 8);
  const row = Buffer.concat([Buffer.from([0]), Buffer.alloc(size * 3, Buffer.from([20, 60, 160]))]);

  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk("IHDR", header),
    chunk("IDAT", deflateSync(Buffer.concat(Array.from({ length: size }, () => row)))),
    chunk("IEND", Buffer.alloc(0)),
  ]);
}

/** A PNG's width, from its header. */
const widthOf = (bytes: Uint8Array) => Buffer.from(bytes).readUInt32BE(16);

const publicId = `${PHOTO_ROOT_FOLDER}/zz-verify-support/support/${randomBytes(16).toString("hex")}`;

try {
  const uploaded = await uploadPrivateImage(publicId, png(800), "png");
  ok("uploads", uploaded.ok, uploaded.ok ? "" : uploaded.error);

  const whole = await fetchPrivateImage(publicId, null);
  ok("comes back whole", whole !== null && detectPhotoType(whole) === "png" && widthOf(whole) === 800);

  const small = await fetchPrivateImage(publicId, 480);
  ok("comes back small", small !== null && detectPhotoType(small) === "png" && widthOf(small) === 480);

  const base = `https://res.cloudinary.com/${process.env.NEXT_PUBLIC_CLOUDINARY_CLOUD_NAME}/image`;

  for (const kind of ["authenticated", "upload"]) {
    const { status } = await fetch(`${base}/${kind}/${publicId}.png`);
    ok(`refused without a signature (${kind})`, status >= 400, `HTTP ${status}`);
  }
} finally {
  ok("deleted", await deletePrivateImage(publicId));
  ok("deleting again is not a failure", await deletePrivateImage(publicId));
}

console.log(`\n${pass} passed, ${fail} failed`);
process.exitCode = fail === 0 ? 0 : 1;
