import { router } from "expo-router";
import { Pressable, Text } from "react-native";

import { useSession } from "../auth/session";
import { Card, Muted, Screen } from "../ui/components";
import { colors } from "../ui/theme";

const ROLE_LABEL = { SCHOOL_ADMIN: "School administrator", STAFF: "Staff", SYSTEM_MONITOR: "System Monitor" };

/** Only for someone who belongs to more than one school. The choice is remembered. */
export default function ChooseSchool() {
  const { state, chooseSchool } = useSession();

  if (state.status !== "signedIn") return null;

  if (state.me.schools.length === 0 && !state.me.user.isSystemMonitor) {
    return (
      <Screen>
        <Muted>Your account is not linked to any school yet. Ask your school's System Monitor to add you.</Muted>
      </Screen>
    );
  }

  return (
    <Screen>
      {state.me.user.isSystemMonitor ? (
        <Pressable accessibilityRole="button" onPress={() => router.replace("/system")}>
          <Card>
            <Text style={{ fontSize: 16, fontWeight: "600", color: colors.text }}>All schools</Text>
            <Muted>System Monitor: schools, SMS, accounts, finances and Help</Muted>
          </Card>
        </Pressable>
      ) : null}
      {state.me.schools.map((school) => (
        <Pressable
          key={school.id}
          accessibilityRole="button"
          onPress={async () => {
            await chooseSchool(school.id);
            router.replace("/today");
          }}
        >
          <Card>
            <Text style={{ fontSize: 16, fontWeight: "600", color: colors.text }}>{school.name}</Text>
            <Muted>{ROLE_LABEL[school.role]}</Muted>
          </Card>
        </Pressable>
      ))}
    </Screen>
  );
}
