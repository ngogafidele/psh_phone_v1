import { Stack, router, type Href } from "expo-router";
import { useState, type ReactNode } from "react";
import {
  ActivityIndicator,
  Alert,
  Image,
  Platform,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  ToastAndroid,
  View,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

import { downloadAndShare, useView, type Area, type Query } from "../api/school";
import { Button, Notice } from "./components";
import { colors, space, TOUCH } from "./theme";

/** A short confirmation that does not need an answer. */
export function notify(message: string) {
  if (Platform.OS === "android") {
    ToastAndroid.show(message, ToastAndroid.LONG);
  } else {
    Alert.alert(message);
  }
}

/**
 * A screen built from one view: loads it on focus, pulls to refresh, keeps
 * the last answer while reloading, and says plainly when the record is not
 * there or not available to this account.
 */
export function ViewScreen<T>({
  area,
  view,
  query,
  title,
  children,
  footer,
}: {
  area: Area | null;
  view: string;
  query?: Query;
  title?: string | ((data: T) => string);
  children: (data: T, reload: () => Promise<void>) => ReactNode;
  footer?: ReactNode;
}) {
  const { data, error, loading, reload, fetchedAt } = useView<T>(area, view, query);
  const heading = data && typeof title === "function" ? title(data) : typeof title === "string" ? title : undefined;

  return (
    <SafeAreaView style={styles.screen} edges={["bottom", "left", "right"]}>
      {heading ? <Stack.Screen options={{ title: heading }} /> : null}
      <ScrollView
        contentContainerStyle={styles.content}
        keyboardShouldPersistTaps="handled"
        refreshControl={<RefreshControl refreshing={loading && data !== null} onRefresh={reload} />}
      >
        {error ? (
          <Notice tone="error">
            {error.status === 404 ? "This is not available to your account, or it no longer exists." : error.message}
          </Notice>
        ) : null}
        {data === null && !error ? <Spinner /> : null}
        {data !== null ? children(data, reload) : null}
        {fetchedAt ? (
          <Text style={styles.updated}>
            Updated {fetchedAt.toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" })}. Pull down to refresh.
          </Text>
        ) : null}
        {footer}
      </ScrollView>
    </SafeAreaView>
  );
}

export function Spinner() {
  return (
    <View style={{ padding: space.xl, alignItems: "center" }}>
      <ActivityIndicator color={colors.primary} />
    </View>
  );
}

export function Heading({ children, sub }: { children: ReactNode; sub?: ReactNode }) {
  return (
    <View style={{ gap: 2 }}>
      <Text style={styles.heading}>{children}</Text>
      {sub ? <Text style={styles.muted}>{sub}</Text> : null}
    </View>
  );
}

export function Section({ title, sub, action, children }: { title: string; sub?: string; action?: ReactNode; children?: ReactNode }) {
  return (
    <View style={styles.section}>
      <View style={styles.sectionHead}>
        <View style={{ flex: 1, gap: 2 }}>
          <Text style={styles.sectionTitle}>{title}</Text>
          {sub ? <Text style={styles.muted}>{sub}</Text> : null}
        </View>
        {action}
      </View>
      {children}
    </View>
  );
}

/** A tappable or plain line in a list: title, detail lines and a badge or value on the right. */
export function Row({
  title,
  lines,
  right,
  href,
  onPress,
  muted,
}: {
  title: ReactNode;
  lines?: (ReactNode | null | false | undefined)[];
  right?: ReactNode;
  href?: Href;
  onPress?: () => void;
  muted?: boolean;
}) {
  const press = href ? () => router.push(href) : onPress;
  const content = (
    <>
      <View style={{ flex: 1, gap: 2 }}>
        <Text style={[styles.rowTitle, muted && { color: colors.muted }]}>{title}</Text>
        {lines?.filter(Boolean).map((line, index) => (
          <Text key={index} style={styles.rowLine}>
            {line}
          </Text>
        ))}
      </View>
      {right}
      {press ? <Text style={styles.chevron}>›</Text> : null}
    </>
  );

  return press ? (
    <Pressable accessibilityRole="button" onPress={press} style={({ pressed }) => [styles.row, pressed && { backgroundColor: colors.primarySoft }]}>
      {content}
    </Pressable>
  ) : (
    <View style={styles.row}>{content}</View>
  );
}

export type Tone = "neutral" | "success" | "warning" | "danger" | "info";

const TONES: Record<Tone, { bg: string; fg: string }> = {
  neutral: { bg: "#f1f5f9", fg: colors.muted },
  success: { bg: colors.successSoft, fg: colors.success },
  warning: { bg: colors.warningSoft, fg: colors.warning },
  danger: { bg: colors.dangerSoft, fg: colors.danger },
  info: { bg: colors.primarySoft, fg: colors.primary },
};

export function Badge({ tone = "neutral", children }: { tone?: Tone; children: ReactNode }) {
  return (
    <View style={[styles.badge, { backgroundColor: TONES[tone].bg }]}>
      <Text style={[styles.badgeText, { color: TONES[tone].fg }]}>{children}</Text>
    </View>
  );
}

export function StatGrid({ children }: { children: ReactNode }) {
  return <View style={styles.statGrid}>{children}</View>;
}

export function Stat({ label, value, hint, tone, onPress }: { label: string; value: ReactNode; hint?: string; tone?: Tone; onPress?: () => void }) {
  const body = (
    <>
      <Text style={styles.statLabel}>{label}</Text>
      <Text style={[styles.statValue, tone && tone !== "neutral" && { color: TONES[tone].fg }]}>{value}</Text>
      {hint ? <Text style={styles.statHint}>{hint}</Text> : null}
    </>
  );

  return onPress ? (
    <Pressable accessibilityRole="button" onPress={onPress} style={styles.stat}>
      {body}
    </Pressable>
  ) : (
    <View style={styles.stat}>{body}</View>
  );
}

/** Label and value pairs, as the website's detail cards. */
export function Details({ items }: { items: [string, ReactNode][] }) {
  return (
    <View style={styles.card}>
      {items.map(([name, value]) => (
        <View key={name} style={{ gap: 1 }}>
          <Text style={styles.muted}>{name}</Text>
          <Text style={styles.value}>{value === null || value === undefined || value === "" ? "—" : value}</Text>
        </View>
      ))}
    </View>
  );
}

export function Panel({ children }: { children: ReactNode }) {
  return <View style={styles.card}>{children}</View>;
}

export function Empty({ title, children }: { title: string; children?: ReactNode }) {
  return (
    <View style={styles.empty}>
      <Text style={styles.emptyTitle}>{title}</Text>
      {children ? <Text style={[styles.muted, { textAlign: "center" }]}>{children}</Text> : null}
    </View>
  );
}

export function Pager({ page, pageCount, onPage }: { page: number; pageCount: number; onPage: (page: number) => void }) {
  if (pageCount <= 1) return null;

  return (
    <View style={styles.pager}>
      <Button label="Previous" variant="secondary" disabled={page <= 1} onPress={() => onPage(page - 1)} />
      <Text style={styles.muted}>
        Page {page} of {pageCount}
      </Text>
      <Button label="Next" variant="secondary" disabled={page >= pageCount} onPress={() => onPage(page + 1)} />
    </View>
  );
}

/** The website's PDF and Excel downloads, shared from the phone. */
export function Downloads({ area, pdf, excel, label = "Download" }: { area: Area; pdf?: string; excel?: string; label?: string }) {
  const [busy, setBusy] = useState<string | null>(null);

  async function get(path: string, kind: string) {
    setBusy(kind);

    try {
      const [file, search] = path.split("?");
      const query = Object.fromEntries(new URLSearchParams(search ?? ""));
      await downloadAndShare(area, file!, query);
    } catch (error) {
      Alert.alert("Download failed", (error as Error).message);
    } finally {
      setBusy(null);
    }
  }

  return (
    <View style={styles.inline}>
      {pdf ? <Button label={`${label} PDF`} variant="secondary" busy={busy === "pdf"} onPress={() => get(pdf, "pdf")} /> : null}
      {excel ? <Button label={`${label} Excel`} variant="secondary" busy={busy === "excel"} onPress={() => get(excel, "excel")} /> : null}
    </View>
  );
}

/** Buttons side by side, wrapping on a narrow phone. */
export function Inline({ children }: { children: ReactNode }) {
  return <View style={styles.inline}>{children}</View>;
}

export function Avatar({ uri, name, size = 64 }: { uri: string | null; name: string; size?: number }) {
  const initials = name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0]!.toUpperCase())
    .join("");

  return uri ? (
    <Image source={{ uri }} style={{ width: size, height: size, borderRadius: size / 2, backgroundColor: colors.border }} />
  ) : (
    <View style={[styles.avatar, { width: size, height: size, borderRadius: size / 2 }]}>
      <Text style={{ color: colors.primary, fontWeight: "700", fontSize: size / 3 }}>{initials}</Text>
    </View>
  );
}

export function Body({ children, muted }: { children: ReactNode; muted?: boolean }) {
  return <Text style={muted ? styles.muted : styles.body}>{children}</Text>;
}

export const kitStyles = StyleSheet.create({
  table: { borderWidth: 1, borderColor: colors.border, borderRadius: 8, backgroundColor: colors.surface },
  cell: { paddingHorizontal: space.sm, paddingVertical: 6, fontSize: 13, color: colors.text },
  headCell: { paddingHorizontal: space.sm, paddingVertical: 6, fontSize: 12, fontWeight: "600", color: colors.muted },
});

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.background },
  content: { padding: space.lg, gap: space.lg, paddingBottom: 48 },
  updated: { fontSize: 12, color: colors.muted, textAlign: "center" },
  heading: { fontSize: 20, fontWeight: "700", color: colors.text },
  muted: { fontSize: 14, color: colors.muted },
  body: { fontSize: 15, color: colors.text },
  value: { fontSize: 15, color: colors.text, fontWeight: "500" },
  section: { gap: space.sm },
  sectionHead: { flexDirection: "row", alignItems: "center", gap: space.sm },
  sectionTitle: { fontSize: 17, fontWeight: "600", color: colors.text },
  row: {
    flexDirection: "row",
    alignItems: "center",
    gap: space.sm,
    minHeight: TOUCH,
    paddingVertical: space.sm,
    paddingHorizontal: space.md,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 10,
  },
  rowTitle: { fontSize: 15, fontWeight: "600", color: colors.text },
  rowLine: { fontSize: 13, color: colors.muted },
  chevron: { fontSize: 22, color: colors.muted, marginLeft: 2 },
  badge: { paddingHorizontal: 8, paddingVertical: 3, borderRadius: 999, alignSelf: "flex-start" },
  badgeText: { fontSize: 12, fontWeight: "600" },
  statGrid: { flexDirection: "row", flexWrap: "wrap", gap: space.sm },
  stat: {
    flexGrow: 1,
    flexBasis: "45%",
    backgroundColor: colors.surface,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: colors.border,
    padding: space.md,
    gap: 2,
  },
  statLabel: { fontSize: 13, color: colors.muted },
  statValue: { fontSize: 22, fontWeight: "700", color: colors.text },
  statHint: { fontSize: 12, color: colors.muted },
  card: {
    backgroundColor: colors.surface,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: colors.border,
    padding: space.lg,
    gap: space.sm,
  },
  empty: { alignItems: "center", padding: space.xl, gap: space.sm, backgroundColor: colors.surface, borderRadius: 12, borderWidth: 1, borderColor: colors.border },
  emptyTitle: { fontSize: 16, fontWeight: "600", color: colors.text, textAlign: "center" },
  pager: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: space.sm },
  inline: { flexDirection: "row", flexWrap: "wrap", gap: space.sm },
  avatar: { backgroundColor: colors.primarySoft, alignItems: "center", justifyContent: "center" },
});
