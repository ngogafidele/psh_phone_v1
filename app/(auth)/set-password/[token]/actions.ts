"use server";

import bcrypt from "bcrypt";

import { redeemAccountLink } from "@/lib/account-links";
import { prisma } from "@/lib/db";
import { setPasswordSchema } from "@/lib/schemas/auth";

export type SetPasswordResult =
  | { ok: true; signInName: string }
  | { ok: false; error: string; fieldErrors?: Record<string, string[]> };

/**
 * Sets a password from an account link, and the username or email when the
 * account has neither. Needs no session: the link is the proof, and it works once.
 * Signing in afterwards is an ordinary sign-in.
 *
 * Every way a link can fail (unknown, used, revoked, expired, deactivated
 * account) gets the same answer, as the page does.
 */
export async function setPasswordAction(
  formData: FormData,
): Promise<SetPasswordResult> {
  const parsed = setPasswordSchema.safeParse(Object.fromEntries(formData));

  if (!parsed.success) {
    return {
      ok: false,
      error: "Check the highlighted fields.",
      fieldErrors: parsed.error.flatten().fieldErrors as Record<string, string[]>,
    };
  }

  // Hashed before the transaction, so no connection is held for bcrypt.
  const passwordHash = await bcrypt.hash(parsed.data.newPassword, 10);
  const result = await redeemAccountLink(prisma, {
    token: parsed.data.token,
    passwordHash,
    signInName: parsed.data.signInName,
  });

  if (result.ok) {
    return { ok: true, signInName: result.signInName };
  }

  switch (result.reason) {
    case "sign-in-name-required":
      return {
        ok: false,
        error: "Choose a username, or enter your email.",
        fieldErrors: { signInName: ["Choose a username, or enter your email."] },
      };
    case "username-taken":
      return {
        ok: false,
        error: "That username is taken. Choose another.",
        fieldErrors: { signInName: ["Already taken."] },
      };
    case "email-taken":
      return {
        ok: false,
        error: "That email is already used by another account. Use another, or choose a username.",
        fieldErrors: { signInName: ["Already used by another account."] },
      };
    default:
      return {
        ok: false,
        error: "This link can no longer be used. Ask for a new one.",
      };
  }
}
