import { router } from "expo-router";
import { Alert } from "react-native";

import { APP_VERSION, API_URL } from "../../config";
import { useSession } from "../../auth/session";
import { Button, Card, Muted, Screen, Title } from "../../ui/components";

const ROLE_LABEL = { SCHOOL_ADMIN: "School administrator", STAFF: "Staff", SYSTEM_MONITOR: "System Monitor" };

export default function Account() {
  const { state, signOut, reload } = useSession();

  if (state.status !== "signedIn") return null;

  const { me, school } = state;

  return (
    <Screen>
      <Card>
        <Title>{me.user.name}</Title>
        <Muted>{me.user.signInName}</Muted>
        {school ? (
          <Muted>
            {school.name} · {ROLE_LABEL[school.role]}
          </Muted>
        ) : null}
      </Card>

      {me.schools.length > 1 ? (
        <Button label="Switch school" variant="secondary" onPress={() => router.push("/choose-school")} />
      ) : null}
      <Button label="Refresh my schools and access" variant="secondary" onPress={reload} />
      <Button
        label="Sign out"
        variant="danger"
        onPress={() =>
          Alert.alert("Sign out of Prime School Hub?", "You will need your password to sign in again on this phone.", [
            { text: "Stay signed in", style: "cancel" },
            {
              text: "Sign out",
              style: "destructive",
              onPress: async () => {
                await signOut();
                router.replace("/sign-in");
              },
            },
          ])
        }
      />

      <Muted>
        App version {APP_VERSION} · {API_URL.replace(/^https?:\/\//, "")}
      </Muted>
    </Screen>
  );
}
