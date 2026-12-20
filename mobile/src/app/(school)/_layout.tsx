import { Redirect, Stack } from "expo-router";

import { useSession } from "../../auth/session";
import { colors } from "../../ui/theme";

/** Every screen inside a school: only for someone signed in with a school chosen. */
export default function SchoolLayout() {
  const { state } = useSession();

  if (state.status !== "signedIn") {
    return <Redirect href="/" />;
  }

  if (!state.school) {
    return <Redirect href="/choose-school" />;
  }

  return (
    <Stack
      screenOptions={{
        headerStyle: { backgroundColor: colors.surface },
        headerTintColor: colors.text,
        headerTitleStyle: { fontWeight: "600" },
        contentStyle: { backgroundColor: colors.background },
      }}
    >
      <Stack.Screen name="today" options={{ title: state.school.name }} />
      <Stack.Screen name="students/index" options={{ title: "Find a student" }} />
      <Stack.Screen name="students/[studentId]" options={{ title: "Student" }} />
      <Stack.Screen name="permissions/index" options={{ title: "Permissions to leave" }} />
      <Stack.Screen name="permissions/new" options={{ title: "Grant permission" }} />
      <Stack.Screen name="discipline/new" options={{ title: "Record a violation" }} />
      <Stack.Screen name="account" options={{ title: "Account" }} />
    </Stack>
  );
}
