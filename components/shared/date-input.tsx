"use client";

import { CalendarDays } from "lucide-react";
import { useRef, useState } from "react";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  isoToTypedDate,
  shapeTypedDate,
  typedDateToIso,
} from "@/lib/date-input";

/**
 * A date that can be typed or picked.
 *
 * The browser's own date input makes a birth date decades back a long walk
 * through a calendar, and on a phone cannot be typed at all. Here the date is
 * typed day first (DD/MM/YYYY, slashes added as you go), and the calendar
 * button opens the browser's picker as before.
 *
 * The form still receives "YYYY-MM-DD" under `name`, from a hidden input, so
 * schemas and actions are unchanged. A date typed wrong is submitted as typed,
 * and the schema answers it the way it answers any bad date.
 *
 * Without `name` nothing is submitted; a parent (DateTimeInput) reads the
 * value through `onValueChange` and submits it itself.
 */
export function DateInput({
  id,
  name,
  defaultValue = "",
  min,
  max,
  autoComplete = "off",
  required,
  onValueChange,
  "aria-invalid": ariaInvalid,
  "aria-describedby": ariaDescribedBy,
  "aria-label": ariaLabel,
}: {
  id: string;
  name?: string;
  /** "YYYY-MM-DD", or empty. */
  defaultValue?: string;
  /** Limits for the calendar, as "YYYY-MM-DD"; the server enforces its own. */
  min?: string;
  max?: string;
  autoComplete?: string;
  /** Marks the field required for assistive technology; the server checks. */
  required?: boolean;
  /** What is typed, as typed (DD/MM/YYYY), on every change. */
  onValueChange?: (typed: string) => void;
  "aria-invalid"?: boolean;
  "aria-describedby"?: string;
  "aria-label"?: string;
}) {
  const [typed, setTypedState] = useState(() => isoToTypedDate(defaultValue));
  const picker = useRef<HTMLInputElement>(null);

  const iso = typedDateToIso(typed);

  function setTyped(value: string) {
    setTypedState(value);
    onValueChange?.(value);
  }

  function openCalendar() {
    const input = picker.current;

    if (!input) {
      return;
    }

    try {
      input.showPicker();
    } catch {
      // Browsers without showPicker: focusing the input is the next best.
      input.focus();
    }
  }

  return (
    <div className="relative">
      <Input
        id={id}
        type="text"
        inputMode="numeric"
        placeholder="DD/MM/YYYY"
        autoComplete={autoComplete}
        maxLength={10}
        value={typed}
        onChange={(event) =>
          setTyped(shapeTypedDate(event.target.value, typed))
        }
        aria-invalid={ariaInvalid}
        aria-describedby={ariaDescribedBy}
        aria-required={required || undefined}
        aria-label={ariaLabel}
        className="pr-11"
      />

      {name ? <input type="hidden" name={name} value={iso ?? typed.trim()} /> : null}

      {/* The browser's picker, opened by the button. Present but invisible:
          showPicker needs a rendered input, and it anchors the calendar. */}
      <input
        ref={picker}
        type="date"
        tabIndex={-1}
        aria-hidden
        value={iso ?? ""}
        min={min}
        max={max}
        onChange={(event) => setTyped(isoToTypedDate(event.target.value))}
        className="pointer-events-none absolute right-0 bottom-0 size-px opacity-0"
      />

      <Button
        type="button"
        variant="ghost"
        size="icon-sm"
        onClick={openCalendar}
        aria-label="Choose from a calendar"
        className="absolute top-1/2 right-0.5 -translate-y-1/2 text-muted-foreground"
      >
        <CalendarDays />
      </Button>
    </div>
  );
}
