import type { Option } from "../ui/forms";
import type { Frame } from "./frame";

/** A label list from the frame as choices, optionally leaving some values out. */
export function optionsFrom(frame: Frame | null, list: string, except: string[] = []): Option[] {
  return Object.entries(frame?.labels[list] ?? {})
    .filter(([value]) => !except.includes(value))
    .map(([value, text]) => ({ value, label: text }));
}

export const choices = (values: { id: string; name: string }[]): Option[] =>
  values.map((value) => ({ value: value.id, label: value.name }));
