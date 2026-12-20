import bcrypt from "bcrypt";
import type { AuthOptions } from "next-auth";
import CredentialsProvider from "next-auth/providers/credentials";

import { prisma } from "@/lib/db";
import { credentialsSchema } from "@/lib/schemas/auth";

/**
 * Authentication configuration.
 *
 * Credentials + JWT sessions, so no database adapter is required. The token
 * holds identity only; every authorization decision is made against the
 * database at request time in lib/authz.ts.
 */

export const authOptions: AuthOptions = {
  session: {
    strategy: "jwt",
    // A school office machine is often shared; keep sessions to a working day.
    maxAge: 8 * 60 * 60,
  },

  pages: {
    signIn: "/login",
    error: "/login",
  },

  providers: [
    CredentialsProvider({
      name: "Username or email, and password",
      credentials: {
        identifier: { label: "Username or email", type: "text" },
        password: { label: "Password", type: "password" },
      },

      async authorize(credentials) {
        // Re-validate on the server: the client form's Zod schema is a
        // convenience, not a control.
        const parsed = credentialsSchema.safeParse(credentials);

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
          },
        });

        // Hash a throwaway value when the user is missing so that a bad name
        // and a bad password take comparable time to reject.
        if (!user) {
          await bcrypt.compare(password, "$2b$10$invalidinvalidinvalidinvalidinvalidinvalidinvalidinvalidinv");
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
        };
      },
    }),
  ],

  callbacks: {
    async jwt({ token, user }) {
      if (user) {
        token.uid = user.id;
        token.systemRole = user.systemRole;
      }

      return token;
    },

    async session({ session, token }) {
      if (session.user) {
        session.user.id = token.uid;
        session.user.systemRole = token.systemRole;
      }

      return session;
    },
  },
};
