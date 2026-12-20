import { Redirect, Stack } from "expo-router";

import { useSession } from "../../auth/session";
import { FrameProvider } from "../../school/frame";
import { colors } from "../../ui/theme";

/**
 * Every screen inside a school: only for someone signed in with a school
 * chosen. Screens set their own titles from what they load.
 */
export default function SchoolLayout() {
  const { state } = useSession();

  if (state.status !== "signedIn") {
    return <Redirect href="/" />;
  }

  if (!state.school) {
    return <Redirect href="/choose-school" />;
  }

  return (
    <FrameProvider>
      <Stack
        screenOptions={{
          headerStyle: { backgroundColor: colors.surface },
          headerTintColor: colors.text,
          headerTitleStyle: { fontWeight: "600" },
          contentStyle: { backgroundColor: colors.background },
          headerBackTitle: "Back",
        }}
      >
        <Stack.Screen name="today" options={{ title: state.school.name }} />
        <Stack.Screen name="students/index" options={{ title: "Find a student" }} />
        <Stack.Screen name="permissions/new" options={{ title: "Grant permission" }} />
        <Stack.Screen name="discipline/new" options={{ title: "Record a violation" }} />
        <Stack.Screen name="account" options={{ title: "Account" }} />
      </Stack>
    </FrameProvider>
  );
}
