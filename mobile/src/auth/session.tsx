import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from "react";

import { api, setSignedOutListener, signIn as apiSignIn, signOut as apiSignOut, SignedOutError } from "../api/client";
import { saveSchoolId, storedRefreshToken, storedSchoolId } from "../api/tokens";
import type { Me, School } from "../api/types";

/**
 * Who is signed in on this phone and which school they are working in.
 *
 * On launch: no refresh token means Sign in. Otherwise the app asks the
 * server who it is (`/me`), which also refreshes the tokens; the school
 * chosen last time is reopened if the person still belongs to it.
 */

type State =
  | { status: "loading" }
  | { status: "signedOut"; message?: string }
  | { status: "signedIn"; me: Me; school: School | null };

type Session = {
  state: State;
  signIn: (identifier: string, password: string) => Promise<void>;
  signOut: () => Promise<void>;
  chooseSchool: (schoolId: string) => Promise<void>;
  /** Re-reads the user's schools and features (after a feature is switched off, say). */
  reload: () => Promise<void>;
};

const SessionContext = createContext<Session | null>(null);

function pickSchool(me: Me, preferred: string | null): School | null {
  if (me.schools.length === 1) {
    return me.schools[0]!;
  }

  return me.schools.find((school) => school.id === preferred) ?? null;
}

export function SessionProvider({ children }: { children: ReactNode }) {
  const [state, setState] = useState<State>({ status: "loading" });

  const load = useCallback(async () => {
    if (!(await storedRefreshToken())) {
      setState({ status: "signedOut" });
      return;
    }

    try {
      const me = await api<Me & { ok: true }>("/me");
      setState({ status: "signedIn", me, school: pickSchool(me, await storedSchoolId()) });
    } catch (error) {
      if (error instanceof SignedOutError) {
        setState({ status: "signedOut", message: error.message });
        return;
      }

      // No connection at launch: keep the person signed in, and let each
      // screen say it could not load. They can pull to refresh.
      setState((current) =>
        current.status === "signedIn" ? current : { status: "signedOut", message: (error as Error).message },
      );
    }
  }, []);

  useEffect(() => {
    setSignedOutListener(() => setState({ status: "signedOut", message: "Your session has ended. Sign in again." }));
    void load();

    return () => setSignedOutListener(null);
  }, [load]);

  const value = useMemo<Session>(
    () => ({
      state,
      async signIn(identifier, password) {
        const me = await apiSignIn(identifier, password);
        const school = pickSchool(me, await storedSchoolId());

        if (school) {
          await saveSchoolId(school.id);
        }

        setState({ status: "signedIn", me, school });
      },
      async signOut() {
        await apiSignOut();
        setState({ status: "signedOut" });
      },
      async chooseSchool(schoolId) {
        if (state.status !== "signedIn") return;

        const school = state.me.schools.find((candidate) => candidate.id === schoolId) ?? null;

        if (school) {
          await saveSchoolId(school.id);
        }

        setState({ ...state, school });
      },
      reload: load,
    }),
    [state, load],
  );

  return <SessionContext.Provider value={value}>{children}</SessionContext.Provider>;
}

export function useSession(): Session {
  const session = useContext(SessionContext);

  if (!session) {
    throw new Error("useSession must be used inside SessionProvider");
  }

  return session;
}

/** The school being worked in. Only for screens under the signed-in layout. */
export function useSchool(): School {
  const { state } = useSession();

  if (state.status !== "signedIn" || !state.school) {
    throw new Error("useSchool needs a chosen school");
  }

  return state.school;
}
