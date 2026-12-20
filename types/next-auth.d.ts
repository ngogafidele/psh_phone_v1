import type { DefaultSession } from "next-auth";

import type { SystemRole } from "@/lib/generated/prisma/enums";

/**
 * The session carries identity only — who the user is, never what they may
 * reach. School access is resolved from SchoolMembership on every request (see
 * lib/authz.ts), because a list of school IDs baked into a JWT would go stale
 * the moment a membership is revoked, and a stale token must never be the thing
 * standing between one school and another school's data.
 */
declare module "next-auth" {
  interface Session {
    user: {
      id: string;
      systemRole: SystemRole;
    } & DefaultSession["user"];
  }

  interface User {
    id: string;
    systemRole: SystemRole;
  }
}

declare module "next-auth/jwt" {
  interface JWT {
    uid: string;
    systemRole: SystemRole;
  }
}
