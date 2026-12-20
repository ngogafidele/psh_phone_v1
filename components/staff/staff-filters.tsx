"use client";

import { Loader2, Search, X } from "lucide-react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useRef, useState, useTransition } from "react";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { NativeSelect } from "@/components/ui/native-select";
import {
  EMPLOYMENT_TYPE_LABELS,
  STAFF_POSITION_LABELS,
  STAFF_STATUS_LABELS,
} from "@/lib/format";
import {
  EmploymentType,
  StaffPosition,
  StaffStatus,
} from "@/lib/generated/prisma/enums";

/**
 * Search and filters for the staff directory.
 *
 * State lives in the URL rather than in component state, so a filtered view is
 * shareable, survives a reload, and leaves the table itself a Server Component
 * with the query running in the database.
 *
 * As on the student roster: the change runs in a transition (spinner in the
 * box, `aria-busy`), the box has a 44 px clear button, and it follows the URL
 * when something else clears it (SF-02, SF-03).
 */
export function StaffFilters({
  positionLabels = STAFF_POSITION_LABELS,
}: {
  /** The school's position labels (`positionLabelsFor`). */
  positionLabels?: Record<StaffPosition, string>;
} = {}) {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const [pending, startTransition] = useTransition();

  const urlSearch = searchParams.get("q") ?? "";
  const [search, setSearch] = useState(urlSearch);
  // The last q this box sent and the last q seen in the URL; when the URL's q
  // changes to something this box did not send, the box follows. Adjusted
  // during render, not in an effect, so it never fights the debounce.
  const [sent, setSent] = useState(urlSearch);
  const [seen, setSeen] = useState(urlSearch);

  if (urlSearch !== seen) {
    setSeen(urlSearch);

    if (urlSearch !== sent) {
      setSearch(urlSearch);
      setSent(urlSearch);
    }
  }

  const debounce = useRef<ReturnType<typeof setTimeout> | null>(null);

  function apply(changes: Record<string, string | null>) {
    const next = new URLSearchParams(searchParams.toString());

    for (const [key, value] of Object.entries(changes)) {
      if (value === null || value === "") {
        next.delete(key);
      } else {
        next.set(key, value);
      }
    }

    if ("q" in changes) {
      setSent(changes.q ?? "");
    }

    // Any change to the filters invalidates the current page number.
    next.delete("page");

    const query = next.toString();

    startTransition(() => {
      router.replace(query ? `${pathname}?${query}` : pathname, { scroll: false });
    });
  }

  function onSearchChange(value: string) {
    setSearch(value);

    if (debounce.current) {
      clearTimeout(debounce.current);
    }

    debounce.current = setTimeout(() => apply({ q: value || null }), 300);
  }

  function cancelDebounce() {
    if (debounce.current) {
      clearTimeout(debounce.current);
    }
  }

  const position = searchParams.get("position") ?? "";
  const employmentType = searchParams.get("employment") ?? "";
  const status = searchParams.get("status") ?? "";
  const filtered = Boolean(search || position || employmentType || status);

  return (
    <div
      role="search"
      aria-busy={pending}
      data-print="hide"
      className="flex flex-col gap-3 lg:flex-row lg:items-center"
    >
      <div className="relative flex-1">
        {pending ? (
          <Loader2
            aria-hidden
            className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 animate-spin text-muted-foreground motion-reduce:animate-none"
          />
        ) : (
          <Search
            aria-hidden
            className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground"
          />
        )}
        <Input
          type="search"
          value={search}
          onChange={(event) => onSearchChange(event.target.value)}
          placeholder="Search by name, staff ID, email or department"
          aria-label="Search staff"
          className="pr-12 pl-9 [&::-webkit-search-cancel-button]:hidden"
        />
        {search ? (
          <div className="absolute inset-y-0 right-1 flex items-center">
            <Button
              type="button"
              variant="ghost"
              size="icon-sm"
              aria-label="Clear search"
              onClick={() => {
                cancelDebounce();
                setSearch("");
                apply({ q: null });
              }}
            >
              <X />
            </Button>
          </div>
        ) : null}
      </div>

      {/* Two to a row on a phone; Clear takes its own row there. */}
      <div className="grid grid-cols-2 gap-2 sm:flex sm:flex-wrap">
        <NativeSelect
          aria-label="Filter by position"
          value={position}
          onChange={(event) => apply({ position: event.target.value || null })}
          className="sm:w-auto"
        >
          <option value="">All positions</option>
          {Object.values(StaffPosition).map((value) => (
            <option key={value} value={value}>
              {positionLabels[value]}
            </option>
          ))}
        </NativeSelect>

        <NativeSelect
          aria-label="Filter by employment type"
          value={employmentType}
          onChange={(event) => apply({ employment: event.target.value || null })}
          className="sm:w-auto"
        >
          <option value="">All contracts</option>
          {Object.values(EmploymentType).map((value) => (
            <option key={value} value={value}>
              {EMPLOYMENT_TYPE_LABELS[value]}
            </option>
          ))}
        </NativeSelect>

        <NativeSelect
          aria-label="Filter by status"
          value={status}
          onChange={(event) => apply({ status: event.target.value || null })}
          className="sm:w-auto"
        >
          <option value="">All statuses</option>
          {Object.values(StaffStatus).map((value) => (
            <option key={value} value={value}>
              {STAFF_STATUS_LABELS[value]}
            </option>
          ))}
        </NativeSelect>

        {filtered ? (
          <Button
            variant="ghost"
            onClick={() => {
              cancelDebounce();
              setSearch("");
              apply({
                q: null,
                position: null,
                employment: null,
                status: null,
              });
            }}
          >
            <X /> Clear
          </Button>
        ) : null}
      </div>
    </div>
  );
}
