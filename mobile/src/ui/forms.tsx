import { useMemo, useState, type ReactNode } from "react";
import { Alert, FlatList, Modal, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

import { runAction, type ActionResult, type Area, type Fields } from "../api/school";
import { Button, Field, Notice, Toggle } from "./components";
import { notify } from "./kit";
import { colors, space, TOUCH } from "./theme";

/**
 * Forms that post to the website's own Server Actions. The fields carry the
 * website's field names, so the action reads them as it reads the website's
 * form, and its field errors land under the right box.
 */

export type Option = { value: string; label: string; hint?: string };

export type FieldSpec =
  | { name: string; label: string; kind: "text" | "multiline" | "email" | "phone" | "number"; hint?: string; placeholder?: string }
  | { name: string; label: string; kind: "date"; hint?: string }
  | { name: string; label: string; kind: "datetime"; hint?: string }
  | { name: string; label: string; kind: "time"; hint?: string }
  | { name: string; label: string; kind: "select"; options: Option[]; hint?: string; allowEmpty?: string }
  | { name: string; label: string; kind: "multiselect"; options: Option[]; hint?: string }
  | { name: string; label: string; kind: "toggle"; hint?: string }
  | { name: string; label: string; kind: "note"; text: string };

export type Values = Record<string, string | boolean | string[]>;

/** Today in Kigali, YYYY-MM-DD. */
export function kigaliToday() {
  return new Date(Date.now() + 2 * 3600_000).toISOString().slice(0, 10);
}

/** Now in Kigali, YYYY-MM-DDTHH:mm, as the website's date-and-time boxes hold it. */
export function kigaliNow(offsetMinutes = 0) {
  return new Date(Date.now() + 2 * 3600_000 + offsetMinutes * 60_000).toISOString().slice(0, 16);
}

/** A picked value from a list, in a full-screen sheet with a search box. */
export function Select({
  label,
  value,
  options,
  onChange,
  error,
  hint,
  allowEmpty,
}: {
  label: string;
  value: string;
  options: Option[];
  onChange: (value: string) => void;
  error?: string;
  hint?: string;
  allowEmpty?: string;
}) {
  const [open, setOpen] = useState(false);
  const [search, setSearch] = useState("");
  const chosen = options.find((option) => option.value === value);
  const list = useMemo(() => {
    const all = allowEmpty !== undefined ? [{ value: "", label: allowEmpty }, ...options] : options;
    const q = search.trim().toLowerCase();

    return q ? all.filter((option) => option.label.toLowerCase().includes(q)) : all;
  }, [options, search, allowEmpty]);

  return (
    <View style={{ gap: space.xs }}>
      <Text style={styles.label}>{label}</Text>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`${label}: ${chosen?.label ?? "not chosen"}`}
        onPress={() => setOpen(true)}
        style={[styles.select, error ? { borderColor: colors.danger } : null]}
      >
        <Text style={{ fontSize: 16, color: chosen ? colors.text : colors.muted, flex: 1 }}>
          {chosen?.label ?? (value === "" && allowEmpty ? allowEmpty : "Choose…")}
        </Text>
        <Text style={{ color: colors.muted }}>▾</Text>
      </Pressable>
      {hint && !error ? <Text style={styles.hint}>{hint}</Text> : null}
      {error ? <Text style={styles.error}>{error}</Text> : null}
      <Modal visible={open} animationType="slide" onRequestClose={() => setOpen(false)}>
        <SafeAreaView style={{ flex: 1, backgroundColor: colors.background }}>
          <View style={styles.sheetHead}>
            <Text style={styles.sheetTitle}>{label}</Text>
            <Button label="Close" variant="secondary" onPress={() => setOpen(false)} />
          </View>
          {options.length > 8 ? (
            <View style={{ paddingHorizontal: space.lg }}>
              <TextInput placeholder="Search" value={search} onChangeText={setSearch} style={styles.input} placeholderTextColor={colors.muted} />
            </View>
          ) : null}
          <FlatList
            data={list}
            keyExtractor={(option) => option.value || "__empty"}
            contentContainerStyle={{ padding: space.lg, gap: space.sm }}
            renderItem={({ item }) => (
              <Pressable
                accessibilityRole="radio"
                accessibilityState={{ selected: item.value === value }}
                onPress={() => {
                  onChange(item.value);
                  setOpen(false);
                  setSearch("");
                }}
                style={[styles.option, item.value === value && styles.optionOn]}
              >
                <Text style={{ fontSize: 15, color: colors.text, fontWeight: item.value === value ? "600" : "400" }}>{item.label}</Text>
                {item.hint ? <Text style={styles.hint}>{item.hint}</Text> : null}
              </Pressable>
            )}
          />
        </SafeAreaView>
      </Modal>
    </View>
  );
}

/** Several values from a list, as the website's groups of checkboxes. */
export function MultiSelect({
  label,
  values,
  options,
  onChange,
  error,
  hint,
}: {
  label: string;
  values: string[];
  options: Option[];
  onChange: (values: string[]) => void;
  error?: string;
  hint?: string;
}) {
  return (
    <View style={{ gap: space.xs }}>
      <Text style={styles.label}>{label}</Text>
      {hint ? <Text style={styles.hint}>{hint}</Text> : null}
      {options.map((option) => (
        <Toggle
          key={option.value}
          label={option.label}
          hint={option.hint}
          value={values.includes(option.value)}
          onChange={(on) => onChange(on ? [...values, option.value] : values.filter((item) => item !== option.value))}
        />
      ))}
      {error ? <Text style={styles.error}>{error}</Text> : null}
    </View>
  );
}

function firstError(errors: Record<string, string[] | undefined> | undefined, name: string) {
  return errors?.[name]?.[0];
}

/** The boxes for a list of field specs, bound to `values`. */
export function FieldList({
  fields,
  values,
  onChange,
  errors,
}: {
  fields: FieldSpec[];
  values: Values;
  onChange: (name: string, value: string | boolean | string[]) => void;
  errors?: Record<string, string[] | undefined>;
}) {
  return (
    <>
      {fields.map((spec) => {
        const error = firstError(errors, spec.name);
        const value = values[spec.name];

        switch (spec.kind) {
          case "note":
            return (
              <Text key={spec.name} style={styles.hint}>
                {spec.text}
              </Text>
            );
          case "toggle":
            return (
              <View key={spec.name}>
                <Toggle label={spec.label} hint={spec.hint} value={value === true} onChange={(on) => onChange(spec.name, on)} />
                {error ? <Text style={styles.error}>{error}</Text> : null}
              </View>
            );
          case "select":
            return (
              <Select
                key={spec.name}
                label={spec.label}
                value={typeof value === "string" ? value : ""}
                options={spec.options}
                onChange={(next) => onChange(spec.name, next)}
                error={error}
                hint={spec.hint}
                allowEmpty={spec.allowEmpty}
              />
            );
          case "multiselect":
            return (
              <MultiSelect
                key={spec.name}
                label={spec.label}
                values={Array.isArray(value) ? value : []}
                options={spec.options}
                onChange={(next) => onChange(spec.name, next)}
                error={error}
                hint={spec.hint}
              />
            );
          default: {
            const keyboard =
              spec.kind === "number" ? "number-pad" : spec.kind === "phone" ? "phone-pad" : spec.kind === "email" ? "email-address" : "default";
            const placeholder =
              spec.kind === "date"
                ? "YYYY-MM-DD"
                : spec.kind === "datetime"
                  ? "YYYY-MM-DDTHH:mm"
                  : spec.kind === "time"
                    ? "HH:mm"
                    : "placeholder" in spec
                      ? spec.placeholder
                      : undefined;

            return (
              <Field
                key={spec.name}
                label={spec.label}
                hint={spec.hint ?? (spec.kind === "date" ? "Year-month-day, e.g. 2026-12-20" : spec.kind === "datetime" ? "Kigali time, e.g. 2026-12-20T14:30" : undefined)}
                error={error}
                value={typeof value === "string" ? value : ""}
                onChangeText={(text) => onChange(spec.name, text)}
                keyboardType={keyboard}
                autoCapitalize={spec.kind === "email" ? "none" : "sentences"}
                multiline={spec.kind === "multiline"}
                placeholder={placeholder}
              />
            );
          }
        }
      })}
    </>
  );
}

export type FormConfig = {
  title: string;
  action: string;
  fields: FieldSpec[];
  initial?: Values;
  args?: Record<string, unknown>;
  submitLabel?: string;
  danger?: boolean;
  /** Turns the values into what the action expects, when it is not the plain form. */
  prepare?: (values: Values) => { fields?: Fields; args?: Record<string, unknown> };
  /** After the action said ok; its result is passed on. */
  onDone?: (result: ActionResult) => void;
  /** Words to show when it worked; the action's own message is used when it has one. */
  success?: string;
  intro?: ReactNode;
  /**
   * For an action that answers "nothing saved yet: confirm this first" (a
   * duplicate, the SMS cost): the question to ask, and what to send again.
   */
  confirmRetry?: (result: ActionResult) => { title: string; message: string; confirm: string; fields: Fields } | null;
  /**
   * For an action that refuses with a question needing more than a tap (the
   * school's name typed): return true to close this form and take it from there.
   */
  onRefused?: (result: ActionResult, sent: Fields) => boolean;
};

/** A form in a full-screen sheet, posting to one website action. */
export function FormModal({ area, config, onClose }: { area: Area; config: FormConfig | null; onClose: () => void }) {
  return (
    <Modal visible={config !== null} animationType="slide" onRequestClose={onClose}>
      {config ? <ActionForm area={area} config={config} onClose={onClose} /> : null}
    </Modal>
  );
}

function ActionForm({ area, config, onClose }: { area: Area; config: FormConfig; onClose: () => void }) {
  const [values, setValues] = useState<Values>(config.initial ?? {});
  const [errors, setErrors] = useState<Record<string, string[] | undefined>>();
  const [message, setMessage] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function submit(extra: Fields = {}) {
    setBusy(true);
    setMessage(null);

    try {
      const input = config.prepare ? config.prepare(values) : { fields: values as Fields, args: config.args };
      const result = await runAction(area, config.action, { fields: { ...input.fields, ...extra }, args: input.args ?? config.args });
      const retry = !result.ok && config.confirmRetry ? config.confirmRetry(result) : null;

      if (retry) {
        Alert.alert(retry.title, retry.message, [
          { text: "Cancel", style: "cancel" },
          { text: retry.confirm, onPress: () => void submit({ ...extra, ...retry.fields }) },
        ]);
        return;
      }

      if (!result.ok && config.onRefused?.(result, { ...input.fields, ...extra })) {
        onClose();
        return;
      }

      if (!result.ok) {
        setErrors(result.fieldErrors);
        setMessage(result.error ?? "That could not be saved.");
        return;
      }

      onClose();
      notify(typeof result.message === "string" ? result.message : (config.success ?? "Saved."));
      config.onDone?.(result);
    } catch (error) {
      setMessage((error as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: colors.background }}>
      <View style={styles.sheetHead}>
        <Text style={styles.sheetTitle}>{config.title}</Text>
        <Button label="Cancel" variant="secondary" onPress={onClose} />
      </View>
      <ScrollView contentContainerStyle={{ padding: space.lg, gap: space.lg, paddingBottom: 64 }} keyboardShouldPersistTaps="handled">
        {config.intro}
        {message ? <Notice tone="error">{message}</Notice> : null}
        <FieldList fields={config.fields} values={values} errors={errors} onChange={(name, value) => setValues((current) => ({ ...current, [name]: value }))} />
        <Button label={config.submitLabel ?? "Save"} variant={config.danger ? "danger" : "primary"} busy={busy} onPress={() => submit()} />
      </ScrollView>
    </SafeAreaView>
  );
}

/** Holds which form is open on a screen. */
export function useForms() {
  const [config, setConfig] = useState<FormConfig | null>(null);

  return { config, open: setConfig, close: () => setConfig(null) };
}

/**
 * Asks first, then runs an action that takes no form: a delete, a restore, a
 * reset. The action's own words come back either way.
 */
export function confirmAction(
  area: Area,
  options: {
    title: string;
    message: string;
    confirm: string;
    action: string;
    args?: Record<string, unknown>;
    fields?: Fields;
    danger?: boolean;
    onDone?: (result: ActionResult) => void;
    success?: string;
  },
) {
  Alert.alert(options.title, options.message, [
    { text: "Cancel", style: "cancel" },
    {
      text: options.confirm,
      style: options.danger ? "destructive" : "default",
      onPress: async () => {
        try {
          const result = await runAction(area, options.action, { args: options.args, fields: options.fields });

          if (!result.ok) {
            Alert.alert("Not done", result.error ?? "That could not be done.");
            return;
          }

          notify(typeof result.message === "string" ? result.message : (options.success ?? "Done."));
          options.onDone?.(result);
        } catch (error) {
          Alert.alert("Not done", (error as Error).message);
        }
      },
    },
  ]);
}

/** Runs an action straight away (no question), reporting its words. */
export async function quickAction(
  area: Area,
  action: string,
  input: { args?: Record<string, unknown>; fields?: Fields },
  success?: string,
) {
  try {
    const result = await runAction(area, action, input);

    if (!result.ok) {
      Alert.alert("Not done", result.error ?? "That could not be done.");
      return null;
    }

    notify(typeof result.message === "string" ? result.message : (success ?? "Done."));

    return result;
  } catch (error) {
    Alert.alert("Not done", (error as Error).message);

    return null;
  }
}

const styles = StyleSheet.create({
  label: { fontSize: 14, fontWeight: "500", color: colors.text },
  hint: { fontSize: 13, color: colors.muted },
  error: { fontSize: 13, color: colors.danger },
  select: {
    minHeight: TOUCH,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 8,
    paddingHorizontal: space.md,
    backgroundColor: colors.surface,
    flexDirection: "row",
    alignItems: "center",
  },
  input: {
    minHeight: TOUCH,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 8,
    paddingHorizontal: space.md,
    backgroundColor: colors.surface,
    fontSize: 16,
    color: colors.text,
  },
  option: { padding: space.md, borderRadius: 8, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surface, gap: 2 },
  optionOn: { borderColor: colors.primary, backgroundColor: colors.primarySoft },
  sheetHead: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    padding: space.lg,
    gap: space.md,
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
    backgroundColor: colors.surface,
  },
  sheetTitle: { fontSize: 18, fontWeight: "600", color: colors.text, flex: 1 },
});

function humanise(key: string) {
  return key.replace(/([A-Z])/g, " $1").toLowerCase();
}

/**
 * The website's two-step delete (a class, a module, a trade): the action is
 * asked first, answers with what would go, and only deletes once the name is
 * typed and what goes has not changed since it was shown.
 */
export async function beginTypedDelete(
  area: Area,
  options: {
    action: string;
    fields: Fields;
    /** Where the confirmation sits in the result, and the name to type. */
    nameOf: (confirm: Record<string, unknown>) => string;
    title: string;
    open: (config: FormConfig) => void;
    onDone: (result: ActionResult) => void;
    success: string;
  },
) {
  try {
    const first = await runAction(area, options.action, { fields: options.fields });

    if (first.ok) {
      notify(options.success);
      options.onDone(first);
      return;
    }

    const confirm = first.confirm as Record<string, unknown> | undefined;

    if (!confirm) {
      Alert.alert("Not deleted", first.error ?? "That could not be deleted.");
      return;
    }

    const name = options.nameOf(confirm);
    const impact = (confirm.impact ?? {}) as Record<string, number>;
    const lines = Object.entries(impact)
      .filter(([, count]) => typeof count === "number" && count > 0)
      .map(([key, count]) => `${humanise(key)}: ${count}`);

    options.open({
      title: options.title,
      action: options.action,
      danger: true,
      submitLabel: "Delete",
      intro: (
        <View style={{ gap: space.sm }}>
          <Notice tone="warning">{first.error ?? "Check what will go, then confirm."}</Notice>
          <Text style={{ fontSize: 15, color: colors.text }}>
            {lines.length > 0 ? `This deletes: ${lines.join(", ")}.` : "Nothing else is deleted with it."}
          </Text>
          <Text style={styles.hint}>Type “{name}” to confirm.</Text>
        </View>
      ),
      fields: [{ name: "confirmName", label: "Name", kind: "text" }],
      prepare: (values) => ({
        fields: {
          ...options.fields,
          confirmName: typeof values.confirmName === "string" ? values.confirmName : "",
          confirmedImpact: String(confirm.impactKey ?? ""),
        },
      }),
      success: options.success,
      onDone: options.onDone,
    });
  } catch (error) {
    Alert.alert("Not deleted", (error as Error).message);
  }
}
