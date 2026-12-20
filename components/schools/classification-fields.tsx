"use client";

import { useId, useState } from "react";

import { Checkbox } from "@/components/ui/checkbox";
import {
  Field,
  FieldDescription,
  FieldError,
  FieldLabel,
} from "@/components/ui/field";
import { NativeSelect } from "@/components/ui/native-select";
import { SCHOOL_CATEGORY_LABELS } from "@/lib/format";
import { SchoolCategory } from "@/lib/generated/prisma/enums";
import { wordingFor } from "@/lib/wording";

/**
 * A school's classification: General Education or TVET, and for General
 * Education the sections it runs. Shared by Create School and the change
 * dialog on the System Monitor's school cards.
 *
 * Submits `category`, and the `hasNursery` / `hasPrimary` / `hasSecondary`
 * checkboxes only for General Education; the server derives the stored fields
 * from them (`classificationFor`), so a TVET school never gets a type.
 */
export function ClassificationFields({
  defaults = {
    category: SchoolCategory.GENERAL_EDUCATION,
    hasNursery: false,
    hasPrimary: false,
    hasSecondary: false,
  },
  errors,
  disabled,
}: {
  defaults?: {
    category: SchoolCategory;
    hasNursery: boolean;
    hasPrimary: boolean;
    hasSecondary: boolean;
  };
  errors: Record<string, string[]>;
  disabled?: boolean;
}) {
  const id = useId();
  const [category, setCategory] = useState(defaults.category);
  const w = wordingFor({ category });

  const sections = [
    { name: "hasNursery", label: "Nursery", checked: defaults.hasNursery },
    { name: "hasPrimary", label: "Primary", checked: defaults.hasPrimary },
    { name: "hasSecondary", label: "Secondary", checked: defaults.hasSecondary },
  ];

  return (
    <>
      <Field data-invalid={Boolean(errors.category)}>
        <FieldLabel htmlFor={`${id}-category`}>Classification</FieldLabel>
        <NativeSelect
          id={`${id}-category`}
          name="category"
          value={category}
          disabled={disabled}
          onChange={(event) => setCategory(event.target.value as SchoolCategory)}
          aria-invalid={Boolean(errors.category)}
        >
          {Object.values(SchoolCategory).map((value) => (
            <option key={value} value={value}>
              {SCHOOL_CATEGORY_LABELS[value]}
            </option>
          ))}
        </NativeSelect>
        <FieldDescription>
          {category === SchoolCategory.TVET
            ? `${w.Classes} and ${w.subjects} are at ${w.Level} 3, 4 and 5.`
            : "Classes and subjects are at the levels of the sections ticked below."}
        </FieldDescription>
        <FieldError errors={errors.category?.map((message) => ({ message }))} />
      </Field>

      {category === SchoolCategory.GENERAL_EDUCATION ? (
        <Field data-invalid={Boolean(errors.hasPrimary)}>
          <FieldLabel>Sections</FieldLabel>
          <div className="flex flex-wrap gap-5 pt-1">
            {sections.map((section) => (
              <label
                key={section.name}
                htmlFor={`${id}-${section.name}`}
                className="flex items-center gap-2 text-sm"
              >
                <Checkbox
                  id={`${id}-${section.name}`}
                  name={section.name}
                  defaultChecked={section.checked}
                  disabled={disabled}
                />
                {section.label}
              </label>
            ))}
          </div>
          <FieldDescription>
            Nursery 1–3, Primary 1–6 and Senior 1–6 respectively.
          </FieldDescription>
          <FieldError errors={errors.hasPrimary?.map((message) => ({ message }))} />
        </Field>
      ) : null}
    </>
  );
}
