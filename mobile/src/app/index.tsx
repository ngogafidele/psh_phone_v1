import { Redirect } from "expo-router";

import { useSession } from "../auth/session";
import { Loading, Screen } from "../ui/components";

/** Sends the person where they belong: Sign in, Choose a school, or Today. */
export default function Index() {
  const { state } = useSession();

  if (state.status === "loading") {
    return (
      <Screen scroll={false}>
        <Loading />
      </Screen>
    );
  }

  if (state.status === "signedOut") {
    return <Redirect href="/sign-in" />;
  }

  return <Redirect href={state.school ? "/today" : "/choose-school"} />;
}
