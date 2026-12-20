import { Field, FieldError, FieldLabel } from "@/components/ui/field";
import { NativeSelect } from "@/components/ui/native-select";
import { FINANCE_CATEGORIES, type FinanceCategory } from "@/lib/finance";

/**
 * What a cost, payment or budget line is for. Budgets compare planned and
 * actual figures by it, so the same list is used everywhere.
 */
export function CategoryField({
  id,
  defaultValue,
  errors,
}: {
  id: string;
  defaultValue?: FinanceCategory;
  errors?: string[];
}) {
  return (
    <Field data-invalid={Boolean(errors)}>
      <FieldLabel htmlFor={id}>Category</FieldLabel>
      <NativeSelect id={id} name="category" defaultValue={defaultValue ?? ""} aria-invalid={Boolean(errors)}>
        <option value="" disabled>
          Choose…
        </option>
        {FINANCE_CATEGORIES.map((category) => (
          <option key={category.value} value={category.value}>
            {category.label}
          </option>
        ))}
      </NativeSelect>
      <FieldError errors={errors?.map((message) => ({ message }))} />
    </Field>
  );
}
