import assert from "node:assert/strict";
import { describe, test } from "node:test";

import {
  checkPhotoBytes,
  detectPhotoType,
  MAX_PHOTO_BYTES,
  PHOTO_ENCODING,
  photoFolder,
  photoName,
} from "../../lib/photos.ts";

const bytes = (...values: number[]) => new Uint8Array(values);

const JPEG = bytes(0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10);
const PNG = bytes(0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00);
const WEBP = bytes(0x52, 0x49, 0x46, 0x46, 0x24, 0x00, 0x00, 0x00, 0x57, 0x45, 0x42, 0x50);

describe("photoFolder", () => {
  test("school_management / school / students or staff", () => {
    assert.equal(
      photoFolder("kigali-heights", "students"),
      "school_management/kigali-heights/students",
    );
    assert.equal(
      photoFolder("kigali-heights", "staff"),
      "school_management/kigali-heights/staff",
    );
  });

  test("a school's logo sits at the root of the school's own folder", () => {
    assert.equal(photoFolder("kigali-heights", "school"), "school_management/kigali-heights");
  });
});

describe("PHOTO_ENCODING", () => {
  test("people's photos become JPEG, up to 1024px", () => {
    assert.deepEqual(PHOTO_ENCODING.students, { mime: "image/jpeg", maxDimension: 1024 });
    assert.deepEqual(PHOTO_ENCODING.staff, { mime: "image/jpeg", maxDimension: 1024 });
  });

  test("a logo stays PNG, so its transparency survives, at 512px", () => {
    assert.deepEqual(PHOTO_ENCODING.school, { mime: "image/png", maxDimension: 512 });
  });
});

describe("photoName", () => {
  test("the person's number, then the random suffix", () => {
    assert.equal(photoName("KHA20260024", "9f2c41d07a3e"), "KHA20260024_9f2c41d07a3e");
  });

  test("anything that is not safe in a public ID is dropped", () => {
    assert.equal(photoName("KHA/ST 007", "abc"), "KHAST007_abc");
    assert.equal(photoName("///", "abc"), "photo_abc");
  });
});

describe("detectPhotoType", () => {
  test("recognises JPEG, PNG and WebP by their first bytes", () => {
    assert.equal(detectPhotoType(JPEG), "jpeg");
    assert.equal(detectPhotoType(PNG), "png");
    assert.equal(detectPhotoType(WEBP), "webp");
  });

  test("a RIFF file that is not WebP (e.g. a WAV) is refused", () => {
    assert.equal(
      detectPhotoType(bytes(0x52, 0x49, 0x46, 0x46, 0, 0, 0, 0, 0x57, 0x41, 0x56, 0x45)),
      null,
    );
  });

  test("text, PDFs, GIFs and truncated headers are refused", () => {
    assert.equal(detectPhotoType(new TextEncoder().encode("<svg onload=alert(1)>")), null);
    assert.equal(detectPhotoType(new TextEncoder().encode("%PDF-1.7")), null);
    assert.equal(detectPhotoType(new TextEncoder().encode("GIF89a")), null);
    assert.equal(detectPhotoType(bytes(0xff, 0xd8)), null);
    assert.equal(detectPhotoType(bytes()), null);
  });
});

describe("checkPhotoBytes", () => {
  test("accepts a real image header", () => {
    assert.deepEqual(checkPhotoBytes(JPEG), { ok: true, type: "jpeg" });
  });

  test("an empty file is refused in plain words", () => {
    assert.deepEqual(checkPhotoBytes(bytes()), { ok: false, error: "That file is empty." });
  });

  test("the size cap is checked before the type", () => {
    const big = new Uint8Array(MAX_PHOTO_BYTES + 1);
    big.set(JPEG);

    assert.deepEqual(checkPhotoBytes(big), {
      ok: false,
      error: "That photo is larger than 2 MB.",
    });
  });

  test("exactly at the cap is accepted", () => {
    const edge = new Uint8Array(MAX_PHOTO_BYTES);
    edge.set(PNG);

    assert.equal(checkPhotoBytes(edge).ok, true);
  });
});
