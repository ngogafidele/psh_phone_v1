"use client";

import { usePathname, useRouter, useSearchParams } from "next/navigation";

import { NativeSelect } from "@/components/ui/native-select";

/** Narrows the invoice list to one school, keeping the status filter. */
export function InvoiceSchoolFilter({
  schools,
  value,
}: {
  schools: { id: string; name: string }[];
  value: string;
}) {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();

  function choose(schoolId: string) {
    const params = new URLSearchParams(searchParams.toString());
    if (schoolId) params.set("school", schoolId);
    else params.delete("school");
    const query = params.toString();
    router.push(query ? `${pathname}?${query}` : pathname);
  }

  return (
    <div className="flex items-center gap-2">
      <label htmlFor="invoice-school-filter" className="text-sm font-medium whitespace-nowrap">
        School
      </label>
      <NativeSelect
        id="invoice-school-filter"
        value={value}
        onChange={(event) => choose(event.target.value)}
        className="min-w-0 sm:w-64"
      >
        <option value="">All schools</option>
        {schools.map((school) => (
          <option key={school.id} value={school.id}>
            {school.name}
          </option>
        ))}
      </NativeSelect>
    </div>
  );
}
