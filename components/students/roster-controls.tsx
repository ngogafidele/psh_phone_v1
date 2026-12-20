"use client";

import { Loader2, Search, X } from "lucide-react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useRef, useState, useTransition } from "react";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { NativeSelect } from "@/components/ui/native-select";
import { GENDER_LABELS, STUDENT_STATUS_LABELS } from "@/lib/format";
import { Gender, StudentStatus } from "@/lib/generated/prisma/enums";

/**
 * Search and filters for the class roster.
 *
 * State lives in the URL rather than in component state, so filtering is
 * shareable, survives a reload and keeps the table itself a Server Component —
 * the query runs in the database, not over a list shipped to the browser.
 *
 * The URL change runs in a transition, so while the new rows load the search
 * box shows a spinner and the region is marked busy (on 3G that can take a
 * few seconds, and a box that does nothing reads as broken).
 */
export function RosterControls() {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const [pending, startTransition] = useTransition();

  const urlSearch = searchParams.get("q") ?? "";
  const [search, setSearch] = useState(urlSearch);
  // The last q this box put in the URL, and the last q seen there. When the
  // URL's q changes to something this box did not send (a "Clear filters"
  // link, Back), the box follows it. Adjusted during render, not in an effect,
  // so it never fights the debounce.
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

  function clearSearch() {
    if (debounce.current) {
      clearTimeout(debounce.current);
    }

    setSearch("");
    apply({ q: null });
  }

  const gender = searchParams.get("gender") ?? "";
  const status = searchParams.get("status") ?? "";
  const filtered = Boolean(search || gender || status);

  return (
    <div
      role="search"
      aria-busy={pending}
      data-print="hide"
      className="flex flex-col gap-3 sm:flex-row sm:items-center"
    >
      <div className="relative flex-1">
        {/* While new rows load, the magnifier turns into a spinner. */}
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
          placeholder="Search by name or student ID"
          aria-label="Search students"
          // Room on the right for the clear button; the browser's own clear
          // (×) is hidden so there is only one.
          className="pr-12 pl-9 [&::-webkit-search-cancel-button]:hidden"
        />
        <div className="absolute inset-y-0 right-1 flex items-center">
          {search ? (
            <Button
              type="button"
              variant="ghost"
              size="icon-sm"
              onClick={clearSearch}
              aria-label="Clear search"
            >
              <X />
            </Button>
          ) : null}
        </div>
      </div>

      {/* Two selects side by side on a phone; Clear gets its own row there. */}
      <div className="grid grid-cols-2 gap-2 sm:flex">
        <NativeSelect
          aria-label="Filter by gender"
          value={gender}
          onChange={(event) => apply({ gender: event.target.value || null })}
          className="sm:w-auto"
        >
          <option value="">All genders</option>
          {Object.values(Gender).map((value) => (
            <option key={value} value={value}>
              {GENDER_LABELS[value]}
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
          {Object.values(StudentStatus).map((value) => (
            <option key={value} value={value}>
              {STUDENT_STATUS_LABELS[value]}
            </option>
          ))}
        </NativeSelect>

        {filtered ? (
          <Button
            variant="ghost"
            className="col-span-2"
            onClick={() => {
              if (debounce.current) {
                clearTimeout(debounce.current);
              }

              setSearch("");
              apply({ q: null, gender: null, status: null });
            }}
          >
            <X /> Clear
          </Button>
        ) : null}
      </div>
    </div>
  );
}
