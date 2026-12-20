import bcrypt from "bcrypt";

import { prisma } from "@/lib/db";
import { credentialsSchema } from "@/lib/schemas/auth";
import type { SystemRole } from "@/lib/generated/prisma/enums";

/**
 * The one username-or-email and password check, shared by the website's
 * sign-in (NextAuth, lib/auth.ts) and the phone app's (/api/mobile/v1/auth),
 * so the two can never disagree about who may sign in.
 */

export type VerifiedUser = {
  id: string;
  email: string | null;
  name: string;
  systemRole: SystemRole;
  mustChangePassword: boolean;
};

/** A hash of nothing in particular, compared when the account does not exist. */
const THROWAWAY_HASH = "$2b$10$invalidinvalidinvalidinvalidinvalidinvalidinvalidinvalidinv";

export async function verifyCredentials(input: unknown): Promise<VerifiedUser | null> {
  // Re-validate on the server: the client form's Zod schema is a
  // convenience, not a control.
  const parsed = credentialsSchema.safeParse(input);

  if (!parsed.success) {
    return null;
  }

  const { identifier, password } = parsed.data;

  // A username can never contain "@" (CHECK User_username_check), so the
  // two are told apart without ambiguity. An email signs in only an
  // account with no username: once someone has chosen one, it is their
  // sign-in name and their email is only somewhere to send links.
  const user = await prisma.user.findFirst({
    where: identifier.includes("@")
      ? { email: identifier, username: null }
      : { username: identifier },
    select: {
      id: true,
      email: true,
      name: true,
      passwordHash: true,
      systemRole: true,
      isActive: true,
      mustChangePassword: true,
    },
  });

  // Hash a throwaway value when the user is missing so that a bad name
  // and a bad password take comparable time to reject.
  if (!user) {
    await bcrypt.compare(password, THROWAWAY_HASH);
    return null;
  }

  // The password is checked before the account's state, so a switched-off
  // account takes as long to refuse as a wrong password and its timing
  // does not reveal that it exists.
  const passwordMatches = await bcrypt.compare(password, user.passwordHash);

  if (!passwordMatches || !user.isActive) {
    return null;
  }

  return {
    id: user.id,
    email: user.email,
    name: user.name,
    systemRole: user.systemRole,
    mustChangePassword: user.mustChangePassword,
  };
}
