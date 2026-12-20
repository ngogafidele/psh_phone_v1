"use server";

import { revalidatePath } from "next/cache";

import { canUseFeature, getSchoolAccess } from "@/lib/authz";
import { deleteProfilePhoto, uploadProfilePhoto } from "@/lib/cloudinary";
import { prisma } from "@/lib/db";
import { SchoolRole } from "@/lib/generated/prisma/enums";
import {
  checkPhotoBytes,
  PHOTO_OWNER_KINDS,
  type PhotoOwnerKind,
} from "@/lib/photos";

/**
 * Profile photos for students and staff, and the school's own logo.
 *
 * Here rather than beside a route because two features share it. Like every
 * action, it resolves access first and uses the school the server returned:
 * the owner id and kind arrive from the browser and are requests, not
 * permissions. The Cloudinary folder is built from the verified school's slug,
 * so a request can never place an image in another school's folder.
 *
 * Administrators only, matching "Edit details" on a student: a photo is part
 * of the record the school identifies a person by, and the logo is how the
 * school presents itself to every user.
 */

export type PhotoActionResult = { ok: true } | { ok: false; error: string };

const GENERIC_DENIAL = "You do not have access to this school.";
const ADMIN_ONLY = "Only a school administrator can change profile photos.";

type Owner = { id: string; number: string; photoPublicId: string | null };

function parseOwner(formData: FormData) {
  const kind = String(formData.get("kind") ?? "") as PhotoOwnerKind;
  const ownerId = String(formData.get("ownerId") ?? "").trim();

  return PHOTO_OWNER_KINDS.includes(kind) && ownerId ? { kind, ownerId } : null;
}

/** Scoped to the resolved school: another school's id is simply not found. */
async function findOwner(
  kind: PhotoOwnerKind,
  schoolId: string,
  ownerId: string,
): Promise<Owner | null> {
  // A school's logo belongs to the school the caller was authorised for, and
  // to no other: the id must name that same school.
  if (kind === "school") {
    if (ownerId !== schoolId) {
      return null;
    }

    const school = await prisma.school.findUnique({
      where: { id: schoolId },
      select: { id: true, logoPublicId: true },
    });

    return school
      ? { id: school.id, number: "logo", photoPublicId: school.logoPublicId }
      : null;
  }

  if (kind === "students") {
    const student = await prisma.student.findFirst({
      where: { id: ownerId, schoolId, deletedAt: null },
      select: { id: true, studentNumber: true, photoPublicId: true },
    });

    return student
      ? { id: student.id, number: student.studentNumber, photoPublicId: student.photoPublicId }
      : null;
  }

  const member = await prisma.staffMember.findFirst({
    where: { id: ownerId, schoolId, deletedAt: null },
    select: { id: true, staffNumber: true, photoPublicId: true },
  });

  return member
    ? { id: member.id, number: member.staffNumber, photoPublicId: member.photoPublicId }
    : null;
}

/**
 * Points the row at a new photo (or none) only if it still points where it
 * did when this request read it. Two admins changing the same photo at once
 * therefore cannot leave the loser's upload orphaned on Cloudinary with the
 * database pointing elsewhere: the loser is told, and their upload removed.
 */
async function swapPhoto(
  kind: PhotoOwnerKind,
  schoolId: string,
  owner: Owner,
  next: string | null,
) {
  if (kind === "school") {
    const { count } = await prisma.school.updateMany({
      where: { id: schoolId, logoPublicId: owner.photoPublicId },
      data: { logoPublicId: next },
    });

    return count === 1;
  }

  const where = { id: owner.id, schoolId, photoPublicId: owner.photoPublicId };
  const data = { photoPublicId: next };

  const { count } =
    kind === "students"
      ? await prisma.student.updateMany({ where, data })
      : await prisma.staffMember.updateMany({ where, data });

  return count === 1;
}

/**
 * A person's photo shows on their profile. The logo shows in the header and
 * sidebar of every page in the school, and on the System Monitor's cards.
 */
function revalidateOwner(schoolId: string, kind: PhotoOwnerKind, ownerId: string) {
  if (kind === "school") {
    revalidatePath(`/schools/${schoolId}`, "layout");
    revalidatePath("/system");
    return;
  }

  revalidatePath(`/schools/${schoolId}/${kind}/${ownerId}`);
}

export async function uploadProfilePhotoAction(
  schoolId: string,
  formData: FormData,
): Promise<PhotoActionResult> {
  const access = await getSchoolAccess(schoolId);

  if (!access) {
    return { ok: false, error: GENERIC_DENIAL };
  }

  if (access.role === SchoolRole.STAFF) {
    return { ok: false, error: ADMIN_ONLY };
  }

  const target = parseOwner(formData);
  const file = formData.get("photo");

  if (!target || !(file instanceof File)) {
    return { ok: false, error: "Choose a photo to upload." };
  }

  // A staff photo belongs to the Staff feature, which a System Monitor can
  // switch off for the school.
  if (target.kind === "staff" && !(await canUseFeature(access, "staff"))) {
    return { ok: false, error: "That was not found at this school." };
  }

  const { school } = access;
  const owner = await findOwner(target.kind, school.id, target.ownerId);

  if (!owner) {
    return { ok: false, error: "That was not found at this school." };
  }

  // The bytes are checked, not the name or the browser's MIME type.
  const bytes = new Uint8Array(await file.arrayBuffer());
  const checked = checkPhotoBytes(bytes);

  if (!checked.ok) {
    return checked;
  }

  const uploaded = await uploadProfilePhoto({
    schoolSlug: school.slug,
    kind: target.kind,
    personNumber: owner.number,
    bytes,
    type: checked.type,
  });

  if (!uploaded.ok) {
    return uploaded;
  }

  if (!(await swapPhoto(target.kind, school.id, owner, uploaded.publicId))) {
    await deleteProfilePhoto(uploaded.publicId);

    return {
      ok: false,
      error: "Someone else changed this photo at the same time. Reload the page and try again.",
    };
  }

  // Only once nothing points at it any more.
  if (owner.photoPublicId) {
    await deleteProfilePhoto(owner.photoPublicId);
  }

  revalidateOwner(school.id, target.kind, owner.id);

  return { ok: true };
}

export async function removeProfilePhotoAction(
  schoolId: string,
  formData: FormData,
): Promise<PhotoActionResult> {
  const access = await getSchoolAccess(schoolId);

  if (!access) {
    return { ok: false, error: GENERIC_DENIAL };
  }

  if (access.role === SchoolRole.STAFF) {
    return { ok: false, error: ADMIN_ONLY };
  }

  const target = parseOwner(formData);

  if (!target) {
    return { ok: false, error: "That photo could not be identified." };
  }

  // A staff photo belongs to the Staff feature, which a System Monitor can
  // switch off for the school.
  if (target.kind === "staff" && !(await canUseFeature(access, "staff"))) {
    return { ok: false, error: "That was not found at this school." };
  }

  const { school } = access;
  const owner = await findOwner(target.kind, school.id, target.ownerId);

  if (!owner) {
    return { ok: false, error: "That was not found at this school." };
  }

  if (!owner.photoPublicId) {
    return { ok: false, error: "There is no photo to remove." };
  }

  if (!(await swapPhoto(target.kind, school.id, owner, null))) {
    return {
      ok: false,
      error: "Someone else changed this photo at the same time. Reload the page and try again.",
    };
  }

  await deleteProfilePhoto(owner.photoPublicId);

  revalidateOwner(school.id, target.kind, owner.id);

  return { ok: true };
}
