import type { AuthOptions } from "next-auth";
import CredentialsProvider from "next-auth/providers/credentials";

import { verifyCredentials } from "@/lib/credentials";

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
        // The same check as the phone app's sign-in (lib/credentials.ts).
        const user = await verifyCredentials(credentials);

        if (!user) {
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
