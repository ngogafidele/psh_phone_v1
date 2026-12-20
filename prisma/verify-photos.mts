/**
 * Live checks for profile photos against the real Cloudinary account and
 * database.
 *
 * Uploads one small generated PNG through `lib/cloudinary.ts` — the code the
 * app runs — into school_management/zz-verify-photos/students, and checks it
 * landed in that folder, was capped by the incoming size limit, is actually
 * served, and is gone after deletion. Then checks the database half: the
 * compare-and-swap the actions use to point a row at a new photo.
 *
 * Everything it creates, on Cloudinary and in the database, it removes again.
 *
 *   node prisma/verify-photos.mts
 */

import { deflateSync, crc32 } from "node:zlib";

import { PrismaPg } from "@prisma/adapter-pg";
import { v2 as cloudinary } from "cloudinary";

import { deleteProfilePhoto, uploadProfilePhoto } from "../lib/cloudinary.ts";
import { TRANSACTION_OPTIONS } from "../lib/constants.ts";
import { PrismaClient } from "../lib/generated/prisma/client.ts";
import { Gender } from "../lib/generated/prisma/enums.ts";
import { checkPhotoBytes, photoFolder, PHOTO_MAX_DIMENSION } from "../lib/photos.ts";

process.loadEnvFile(".env");

const SLUG = "zz-verify-photos";
const FOLDER = photoFolder(SLUG, "students");

const prisma = new PrismaClient({
  adapter: new PrismaPg({ connectionString: process.env.DATABASE_URL! }),
  transactionOptions: TRANSACTION_OPTIONS,
});

cloudinary.config({
  cloud_name: process.env.NEXT_PUBLIC_CLOUDINARY_CLOUD_NAME,
  api_key: process.env.CLOUDINARY_API_KEY,
  api_secret: process.env.CLOUDINARY_API_SECRET,
  secure: true,
});

let pass = 0;
let fail = 0;

function ok(name: string, condition: boolean, detail = "") {
  console.log(`  ${condition ? "PASS" : "FAIL"}  ${name}${detail ? ` — ${detail}` : ""}`);
  if (condition) pass += 1;
  else fail += 1;
}

async function withRetry<T>(work: () => Promise<T>, tries = 4): Promise<T> {
  for (let attempt = 1; ; attempt += 1) {
    try {
      return await work();
    } catch (error) {
      if (attempt >= tries) throw error;
      await new Promise((resolve) => setTimeout(resolve, 1_500 * attempt));
    }
  }
}

/** A real PNG, wider than the size limit so the limit can be seen to apply. */
function png(width: number, height: number, alpha = false) {
  const chunk = (type: string, data: Buffer) => {
    const body = Buffer.concat([Buffer.from(type, "ascii"), data]);
    const length = Buffer.alloc(4);
    length.writeUInt32BE(data.length);
    const crc = Buffer.alloc(4);
    crc.writeUInt32BE(crc32(body));
    return Buffer.concat([length, body, crc]);
  };

  const header = Buffer.alloc(13);
  header.writeUInt32BE(width, 0);
  header.writeUInt32BE(height, 4);
  header[8] = 8; // bit depth
  header[9] = alpha ? 6 : 2; // RGBA or RGB

  // Each row: filter byte 0, then a teal pixel repeated — half transparent
  // when testing a logo, so a flattened JPEG would be detectable.
  const pixel = alpha ? [13, 148, 136, 128] : [13, 148, 136];
  const row = Buffer.concat([Buffer.from([0]), Buffer.from(Array(width).fill(pixel).flat())]);
  const pixels = Buffer.concat(Array(height).fill(row));

  return new Uint8Array(
    Buffer.concat([
      Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
      chunk("IHDR", header),
      chunk("IDAT", deflateSync(pixels)),
      chunk("IEND", Buffer.alloc(0)),
    ]),
  );
}

const created: string[] = [];

async function cleanup() {
  for (const publicId of created) {
    await deleteProfilePhoto(publicId);
  }
  // Folders only go once empty; best effort, deepest first.
  for (const folder of [FOLDER, photoFolder(SLUG, "school")]) {
    await cloudinary.api.delete_folder(folder).catch(() => {});
  }
  await withRetry(() => prisma.school.deleteMany({ where: { slug: SLUG } }));
}

try {
  await withRetry(() => prisma.school.deleteMany({ where: { slug: SLUG } }));

  // -------------------------------------------------------------------------
  console.log("Cloudinary");

  const bytes = png(1600, 40);
  const checked = checkPhotoBytes(bytes);
  ok("the generated test image passes the server's own gate", checked.ok);

  const uploaded = await uploadProfilePhoto({
    schoolSlug: SLUG,
    kind: "students",
    personNumber: "ZZVP0001",
    bytes,
    type: "png",
  });
  ok("upload succeeds with the configured credentials", uploaded.ok, uploaded.ok ? "" : uploaded.error);

  if (uploaded.ok) {
    created.push(uploaded.publicId);

    const resource = await cloudinary.api.resource(uploaded.publicId);
    // Fixed-folder accounts put the path in the public ID; dynamic-folder
    // accounts record it as the asset folder. Either way it must be ours.
    const folder: string =
      resource.asset_folder ?? uploaded.publicId.slice(0, uploaded.publicId.lastIndexOf("/"));

    ok(`it lands in ${FOLDER}`, folder === FOLDER, `asset folder "${folder}"`);
    ok("its name starts with the student number", /(^|\/)ZZVP0001_[0-9a-f]{12}$/.test(uploaded.publicId), uploaded.publicId);
    ok(
      `it is stored no larger than ${PHOTO_MAX_DIMENSION}px`,
      resource.width <= PHOTO_MAX_DIMENSION,
      `${resource.width}×${resource.height}`,
    );

    const url = cloudinary.url(uploaded.publicId, { secure: true, width: 240, height: 240, crop: "fill" });
    const delivered = await fetch(url);
    ok(
      "it is served as an image",
      delivered.ok && (delivered.headers.get("content-type") ?? "").startsWith("image/"),
      `${delivered.status} ${delivered.headers.get("content-type")}`,
    );

    ok("deleting it succeeds", await deleteProfilePhoto(uploaded.publicId));
    created.length = 0;

    const gone = await cloudinary.api.resource(uploaded.publicId).then(
      () => false,
      (error: { error?: { http_code?: number } }) => error?.error?.http_code === 404,
    );
    ok("and it is gone from the account", gone);
    ok("deleting it again is not an error", await deleteProfilePhoto(uploaded.publicId));
  }

  // -------------------------------------------------------------------------
  console.log("Cloudinary: a school logo");

  const logo = await uploadProfilePhoto({
    schoolSlug: SLUG,
    kind: "school",
    personNumber: "logo",
    bytes: png(400, 400, true),
    type: "png",
  });
  ok("a logo uploads", logo.ok, logo.ok ? "" : logo.error);

  if (logo.ok) {
    created.push(logo.publicId);
    const resource = await cloudinary.api.resource(logo.publicId);

    ok(
      `it sits at the root of ${photoFolder(SLUG, "school")}`,
      resource.asset_folder === photoFolder(SLUG, "school"),
      `asset folder "${resource.asset_folder}"`,
    );
    ok("named logo_<random>", /(^|\/)logo_[0-9a-f]{12}$/.test(logo.publicId), logo.publicId);
    ok("and kept as a PNG, so transparency survives", resource.format === "png", resource.format);
    ok("deleting the logo succeeds", await deleteProfilePhoto(logo.publicId));
    created.length = 0;
  }

  // -------------------------------------------------------------------------
  console.log("Database");

  const school = await prisma.school.create({
    data: {
      name: "[verify-photos]",
      slug: SLUG,
      type: "PRIMARY",
      residency: "DAY",
      location: "Test",
      studentNumberPrefix: "ZZVP",
    },
  });
  const student = await prisma.student.create({
    data: {
      schoolId: school.id,
      studentNumber: "ZZVP20260001",
      name: "Check Photo",
      gender: Gender.MALE,
      dateOfBirth: new Date("2014-01-01T00:00:00Z"),
      admissionDate: new Date("2026-01-01T00:00:00Z"),
    },
  });

  // The actions' swap: only if the row still points where it did.
  const swap = (expected: string | null, next: string | null, schoolId = school.id) =>
    prisma.student.updateMany({
      where: { id: student.id, schoolId, photoPublicId: expected },
      data: { photoPublicId: next },
    });

  ok("a first photo is set from none", (await swap(null, "a")).count === 1);
  ok("a stale request (expects none) changes nothing", (await swap(null, "b")).count === 0);
  ok("another school cannot set it", (await swap("a", "x", "not-this-school")).count === 0);
  ok("a current request replaces it", (await swap("a", "c")).count === 1);
  ok("removing clears it", (await swap("c", null)).count === 1);
  const logoSwap = (expected: string | null, next: string | null) =>
    prisma.school.updateMany({
      where: { id: school.id, logoPublicId: expected },
      data: { logoPublicId: next },
    });

  ok("a school logo is set from none", (await logoSwap(null, "l1")).count === 1);
  ok("a stale logo request changes nothing", (await logoSwap(null, "l2")).count === 0);
  ok("a current one replaces it", (await logoSwap("l1", "l3")).count === 1);

  ok(
    "and the row ends with no photo",
    (await prisma.student.findUniqueOrThrow({ where: { id: student.id } })).photoPublicId === null,
  );
} catch (error) {
  console.error(error);
  fail += 1;
} finally {
  await cleanup().catch((error) => {
    console.error(`CLEANUP FAILED — ${FOLDER} or school ${SLUG} may remain`, error);
    fail += 1;
  });
  await prisma.$disconnect();
}

console.log(`\n${pass} passed, ${fail} failed`);
process.exitCode = fail === 0 ? 0 : 1;
