import { Redirect } from "expo-router";
import { useState } from "react";
import { Image, KeyboardAvoidingView, Platform, StyleSheet, Text, View } from "react-native";

import { ApiError } from "../api/client";
import { useSession } from "../auth/session";
import { Button, Field, Notice, Screen } from "../ui/components";
import { colors, space } from "../ui/theme";

export default function SignIn() {
  const { state, signIn } = useSession();
  const [identifier, setIdentifier] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (state.status === "signedIn") {
    return <Redirect href="/" />;
  }

  const submit = async () => {
    if (!identifier.trim() || !password) {
      setError("Enter your username or email and your password.");
      return;
    }

    setBusy(true);
    setError(null);

    try {
      await signIn(identifier.trim(), password);
    } catch (caught) {
      setError(caught instanceof ApiError ? caught.message : "Sign-in did not work. Try again.");
    } finally {
      setBusy(false);
    }
  };

  const message = error ?? (state.status === "signedOut" ? state.message : undefined);

  return (
    <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === "ios" ? "padding" : undefined}>
      <Screen>
        <View style={styles.brand}>
          <Image source={require("../../assets/icon.png")} style={styles.logo} accessibilityIgnoresInvertColors />
          <Text style={styles.name}>Prime School Hub</Text>
          <Text style={styles.tagline}>Sign in with the account your school gave you.</Text>
        </View>

        {message ? <Notice tone="error">{message}</Notice> : null}

        <Field
          label="Username or email"
          value={identifier}
          onChangeText={setIdentifier}
          autoCapitalize="none"
          autoCorrect={false}
          autoComplete="username"
          textContentType="username"
          returnKeyType="next"
        />
        <Field
          label="Password"
          value={password}
          onChangeText={setPassword}
          secureTextEntry
          autoComplete="password"
          textContentType="password"
          returnKeyType="go"
          onSubmitEditing={submit}
        />
        <Button label="Sign in" onPress={submit} busy={busy} />
        <Text style={styles.help}>
          Forgot your password, or still on the temporary one? Ask your school's System Monitor, or finish setting it on
          the Prime School Hub website.
        </Text>
      </Screen>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  brand: { alignItems: "center", gap: space.sm, marginTop: space.xl, marginBottom: space.md },
  logo: { width: 72, height: 72, borderRadius: 16 },
  name: { fontSize: 22, fontWeight: "700", color: colors.text },
  tagline: { fontSize: 14, color: colors.muted, textAlign: "center" },
  help: { fontSize: 13, color: colors.muted, textAlign: "center" },
});
