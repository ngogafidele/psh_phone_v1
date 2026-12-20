"use client";

import { useState } from "react";

import { DateInput } from "@/components/shared/date-input";
import { Input } from "@/components/ui/input";
import { joinDateTime, shapeTypedTime, splitDateTime } from "@/lib/date-input";

/**
 * A moment as a DD/MM/YYYY date and a 24-hour HH:MM time, typed (decision D2).
 *
 * The browser's datetime-local control shows the phone's own date format and
 * often a 12-hour clock, and takes several taps through two pickers. This one
 * is typed, but the form still receives exactly what datetime-local sent,
 * "YYYY-MM-DDTHH:mm" under `name`, so the action and its Kigali-time parsing
 * are unchanged. Half-typed input is submitted as typed, and the server answers
 * it as it answers any bad time.
 *
 * Uncontrolled. To set it from outside (a "+1 hour" chip), give it a new
 * `key` along with the new `defaultValue`.
 */
export function DateTimeInput({
  id,
  name,
  defaultValue = "",
  min,
  onValueChange,
  "aria-invalid": ariaInvalid,
  "aria-describedby": ariaDescribedBy,
}: {
  /** The date field's id; the time field is `${id}-time`. */
  id: string;
  name: string;
  /** "YYYY-MM-DDTHH:mm", or empty. */
  defaultValue?: string;
  /** Earliest day the calendar offers, "YYYY-MM-DD". */
  min?: string;
  /** "YYYY-MM-DDTHH:mm" once both halves are real, otherwise null. */
  onValueChange?: (value: string | null) => void;
  "aria-invalid"?: boolean;
  "aria-describedby"?: string;
}) {
  const initial = splitDateTime(defaultValue);
  const [typedDate, setTypedDate] = useState(initial.typedDate);
  const [typedTime, setTypedTime] = useState(initial.typedTime);

  const joined = joinDateTime(typedDate, typedTime);
  const submitted = joined ?? `${typedDate.trim()} ${typedTime.trim()}`.trim();

  function changeDate(value: string) {
    setTypedDate(value);
    onValueChange?.(joinDateTime(value, typedTime));
  }

  function changeTime(value: string) {
    const shaped = shapeTypedTime(value, typedTime);
    setTypedTime(shaped);
    onValueChange?.(joinDateTime(typedDate, shaped));
  }

  return (
    <div className="grid grid-cols-[minmax(0,1fr)_6.5rem] gap-2">
      <DateInput
        id={id}
        defaultValue={initial.typedDate ? defaultValue.slice(0, 10) : ""}
        min={min}
        onValueChange={changeDate}
        aria-invalid={ariaInvalid}
        aria-describedby={ariaDescribedBy}
      />
      <Input
        id={`${id}-time`}
        type="text"
        inputMode="numeric"
        placeholder="HH:MM"
        autoComplete="off"
        maxLength={5}
        value={typedTime}
        onChange={(event) => changeTime(event.target.value)}
        aria-invalid={ariaInvalid}
        aria-describedby={ariaDescribedBy}
        aria-label="Time, 24-hour"
        className="tabular-nums"
      />
      <input type="hidden" name={name} value={submitted} />
    </div>
  );
}
