"use server";

import bcrypt from "bcrypt";

import { requireUserForPasswordChange } from "@/lib/authz";
import { prisma } from "@/lib/db";
import { changePasswordSchema } from "@/lib/schemas/auth";

export type ChangePasswordResult =
  | { ok: true }
  | { ok: false; error: string; fieldErrors?: Record<string, string[]> };

/**
 * Sets a new password and clears the temporary-password flag.
 *
 * Deliberately not gated on `mustChangePassword`: any signed-in user may change
 * their own password, and the flag only controls whether they are *forced* here.
 */
export async function changePasswordAction(
  formData: FormData,
): Promise<ChangePasswordResult> {
  const user = await requireUserForPasswordChange();

  const parsed = changePasswordSchema.safeParse(Object.fromEntries(formData));

  if (!parsed.success) {
    return {
      ok: false,
      error: "Check the highlighted fields.",
      fieldErrors: parsed.error.flatten().fieldErrors as Record<
        string,
        string[]
      >,
    };
  }

  const { currentPassword, newPassword } = parsed.data;

  // Re-read the hash rather than trusting anything from the session.
  const record = await prisma.user.findUnique({
    where: { id: user.id },
    select: { passwordHash: true },
  });

  if (!record) {
    return { ok: false, error: "That account no longer exists." };
  }

  const matches = await bcrypt.compare(currentPassword, record.passwordHash);

  if (!matches) {
    return {
      ok: false,
      error: "That current password is not correct.",
      fieldErrors: { currentPassword: ["Incorrect password."] },
    };
  }

  await prisma.user.update({
    where: { id: user.id },
    data: {
      passwordHash: await bcrypt.hash(newPassword, 10),
      mustChangePassword: false,
    },
  });

  return { ok: true };
}
