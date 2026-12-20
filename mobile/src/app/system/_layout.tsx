import { Redirect, Stack } from "expo-router";

import { useSession } from "../../auth/session";
import { colors } from "../../ui/theme";

/** The System Monitor's own screens (the website's /system): only for System Monitors. */
export default function SystemLayout() {
  const { state } = useSession();

  if (state.status !== "signedIn") return <Redirect href="/" />;
  if (!state.me.user.isSystemMonitor) return <Redirect href="/" />;

  return (
    <Stack
      screenOptions={{
        headerStyle: { backgroundColor: colors.surface },
        headerTintColor: colors.text,
        headerTitleStyle: { fontWeight: "600" },
        contentStyle: { backgroundColor: colors.background },
        headerBackTitle: "Back",
      }}
    >
      <Stack.Screen name="index" options={{ title: "All schools" }} />
    </Stack>
  );
}
