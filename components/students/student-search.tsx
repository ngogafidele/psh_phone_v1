"use client";

import { Loader2, Search, X } from "lucide-react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useId, useRef, useState, type KeyboardEvent } from "react";
import { flushSync } from "react-dom";

import { StatusBadge } from "@/components/shared/status-badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { searchStudentsAction } from "@/lib/actions/student-search";
import { STUDENT_STATUS_LABELS } from "@/lib/format";
import { StudentStatus } from "@/lib/generated/prisma/enums";
import type { StudentSearchResult } from "@/lib/queries/students";
import { STUDENT_STATUS_TONE } from "@/lib/status-tones";
import { cn } from "@/lib/utils";

/**
 * Find one student from anywhere in the school, and jump straight to them.
 *
 * This is deliberately not the URL-state pattern used by `RosterControls` and
 * `StaffFilters`. Those narrow a list already on the page, where a shareable,
 * reloadable URL is the whole point. This answers a different question — "where
 * is this one student?" — from pages that are not a student list at all, so the
 * result is a destination rather than a filtered view, and nothing about the
 * lookup is worth putting in the address bar.
 */

/** Matches the debounce on the existing filter controls. */
const DEBOUNCE_MS = 300;

/** Kept in step with `searchStudentsSchema`, which enforces it server-side. */
const MIN_QUERY = 2;

/**
 * Where a hit should land, or null on the pages that should not carry a student
 * search at all.
 *
 * Discipline has its own student route, so a lookup started there stays inside
 * Discipline instead of throwing the user into the Students feature and losing
 * their place.
 *
 * The rule lives here rather than each page opting in because the header is
 * mounted once, by the school layout, for every page in the school. One mount
 * point and one rule beats the same component pasted into eight pages and
 * drifting apart.
 */
export function studentSearchBaseFor(pathname: string, schoolId: string) {
  const root = `/schools/${schoolId}`;

  if (pathname === root) {
    return `${root}/students`;
  }

  if (pathname.startsWith(`${root}/discipline`)) {
    return `${root}/discipline/students`;
  }

  if (pathname.startsWith(`${root}/students`)) {
    return `${root}/students`;
  }

  // Staff, Studies, Attendance, Permissions, Reports.
  return null;
}

export function StudentSearch({ schoolId }: { schoolId: string }) {
  const pathname = usePathname();
  const router = useRouter();

  const [query, setQuery] = useState("");
  const [results, setResults] = useState<StudentSearchResult[]>([]);
  const [open, setOpen] = useState(false);
  const [pending, setPending] = useState(false);
  const [active, setActive] = useState(0);
  // A failed lookup is not "no students": on a patchy connection the person
  // must not be told the student doesn't exist (audit DB-03).
  const [failed, setFailed] = useState(false);
  // Phones: the header has no room for a field, so search is an icon that
  // opens a full-width bar over the header (MASTER §6.10, audit SH-02).
  const [expanded, setExpanded] = useState(false);

  const listboxId = useId();
  const containerRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const debounce = useRef<ReturnType<typeof setTimeout> | null>(null);
  // Only the newest request may write to state. Without this a slow early
  // keystroke can land after a fast later one and repopulate the list with
  // results for a query the user has already moved past.
  const latestRequest = useRef(0);

  // Nothing resets this on navigation, deliberately. Choosing a result already
  // empties the box, and any other click lands outside the panel and closes it
  // through the listener below. Re-syncing from an effect on `pathname` is the
  // cascading-render pattern the filter controls avoid for the same reason.
  useEffect(() => {
    function onPointerDown(event: PointerEvent) {
      if (!containerRef.current?.contains(event.target as Node)) {
        setOpen(false);
      }
    }

    document.addEventListener("pointerdown", onPointerDown);

    return () => document.removeEventListener("pointerdown", onPointerDown);
  }, []);

  useEffect(() => {
    return () => {
      if (debounce.current) {
        clearTimeout(debounce.current);
      }
    };
  }, []);

  const base = studentSearchBaseFor(pathname ?? "", schoolId);

  // After the hooks, never before: the set of hooks run must not depend on the
  // route.
  if (!base) {
    return null;
  }

  function run(value: string) {
    const trimmed = value.trim();

    if (trimmed.length < MIN_QUERY) {
      latestRequest.current += 1;
      setResults([]);
      setPending(false);
      setOpen(false);
      return;
    }

    const request = ++latestRequest.current;
    setPending(true);
    setFailed(false);
    setOpen(true);

    searchStudentsAction(schoolId, trimmed)
      .then((outcome) => {
        if (request !== latestRequest.current) {
          return;
        }

        setPending(false);
        setResults(outcome.ok ? outcome.students : []);
        setFailed(!outcome.ok);
        setActive(0);
      })
      .catch(() => {
        if (request !== latestRequest.current) {
          return;
        }

        setPending(false);
        setResults([]);
        setFailed(true);
      });
  }

  function onChange(value: string) {
    setQuery(value);

    if (debounce.current) {
      clearTimeout(debounce.current);
    }

    debounce.current = setTimeout(() => run(value), DEBOUNCE_MS);
  }

  function clear() {
    if (debounce.current) {
      clearTimeout(debounce.current);
    }

    latestRequest.current += 1;
    setQuery("");
    setResults([]);
    setPending(false);
    setFailed(false);
    setOpen(false);
    inputRef.current?.focus();
  }

  function expand() {
    // Synchronously, so the field exists before focus(): a phone only raises
    // its keyboard for a focus that happens inside the tap itself.
    flushSync(() => setExpanded(true));
    inputRef.current?.focus();
  }

  function collapse() {
    if (debounce.current) {
      clearTimeout(debounce.current);
    }

    latestRequest.current += 1;
    setQuery("");
    setResults([]);
    setPending(false);
    setFailed(false);
    setOpen(false);
    setExpanded(false);
  }

  function choose(student: StudentSearchResult) {
    setOpen(false);
    setExpanded(false);
    setQuery("");
    setResults([]);
    router.push(`${base}/${student.id}`);
  }

  function onKeyDown(event: KeyboardEvent<HTMLInputElement>) {
    if (event.key === "Escape") {
      if (open) {
        setOpen(false);
      } else if (expanded) {
        collapse();
      }
      return;
    }

    if (results.length === 0) {
      return;
    }

    if (event.key === "ArrowDown") {
      event.preventDefault();
      setOpen(true);
      setActive((index) => (index + 1) % results.length);
    } else if (event.key === "ArrowUp") {
      event.preventDefault();
      setOpen(true);
      setActive((index) => (index - 1 + results.length) % results.length);
    } else if (event.key === "Enter" && open) {
      const chosen = results[active];

      if (chosen) {
        event.preventDefault();
        choose(chosen);
      }
    }
  }

  const searched = query.trim().length >= MIN_QUERY;
  const showList = open && searched;
  const showFailed = showList && !pending && failed;
  const showEmpty = showList && !pending && !failed && results.length === 0;

  return (
    <>
    {expanded ? null : (
      <Button
        variant="ghost"
        size="icon"
        className="sm:hidden"
        aria-label="Find a student"
        onClick={expand}
      >
        <Search />
      </Button>
    )}
    <div
      ref={containerRef}
      className={cn(
        "shrink-0 sm:relative sm:block sm:w-56 lg:w-72",
        expanded
          ? "fixed inset-x-0 top-0 z-50 flex h-16 items-center gap-2 border-b border-border bg-card px-4 shadow-sm"
          : "hidden",
      )}
    >
      <div className="relative min-w-0 flex-1">
      <Search
        aria-hidden
        className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-muted-foreground"
      />

      <Input
        ref={inputRef}
        // Not type="search": the browser's own clear button would sit on top of
        // ours and bypass the state reset it does.
        type="text"
        role="combobox"
        value={query}
        onChange={(event) => onChange(event.target.value)}
        onKeyDown={onKeyDown}
        onFocus={() => {
          if (searched) {
            setOpen(true);
          }
        }}
        placeholder="Find a student"
        aria-label="Find a student"
        aria-expanded={showList}
        aria-controls={showList ? listboxId : undefined}
        aria-autocomplete="list"
        aria-activedescendant={
          showList && results.length > 0
            ? `${listboxId}-${active}`
            : undefined
        }
        autoComplete="off"
        enterKeyHint="search"
        className="pr-11 pl-8"
      />

      {pending ? (
        <Loader2
          aria-hidden
          className="absolute top-1/2 right-2.5 size-4 -translate-y-1/2 animate-spin text-muted-foreground"
        />
      ) : query ? (
        <button
          type="button"
          onClick={clear}
          aria-label="Clear search"
          // 44 px on touch: the input's full height (DB-02).
          className="absolute top-1/2 right-1 flex size-8 -translate-y-1/2 cursor-pointer items-center justify-center rounded-md text-muted-foreground transition-colors outline-none hover:bg-secondary hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring pointer-coarse:right-0 pointer-coarse:size-11"
        >
          <X className="size-4" aria-hidden />
        </button>
      ) : null}
      </div>

      {expanded ? (
        <Button variant="ghost" size="sm" className="shrink-0 sm:hidden" onClick={collapse}>
          Close
        </Button>
      ) : null}

      {/* Announced politely so a screen reader hears the count without the
          list stealing focus mid-typing. */}
      <span aria-live="polite" className="sr-only">
        {showList && !pending
          ? `${results.length} ${results.length === 1 ? "student" : "students"} found`
          : ""}
      </span>

      {showList ? (
        <div className="absolute inset-x-2 top-full z-50 mt-1.5 overflow-hidden rounded-xl border border-border bg-card shadow-lg sm:inset-x-auto sm:right-0 sm:w-80">
          {showFailed ? (
            <div role="alert" className="space-y-2 px-3 py-5 text-center text-sm">
              <p className="text-foreground">
                Search failed. Check your connection and try again.
              </p>
              <Button variant="outline" size="sm" onClick={() => run(query)}>
                Try again
              </Button>
            </div>
          ) : showEmpty ? (
            <p className="px-3 py-6 text-center text-sm text-muted-foreground">
              No students match “{query.trim()}”.
            </p>
          ) : results.length > 0 ? (
            <ul role="listbox" id={listboxId} aria-label="Matching students">
              {results.map((student, index) => (
                <li key={student.id} role="presentation">
                  <Link
                    id={`${listboxId}-${index}`}
                    role="option"
                    aria-selected={index === active}
                    href={`${base}/${student.id}`}
                    onClick={() => {
                      setOpen(false);
                      setQuery("");
                      setResults([]);
                    }}
                    onMouseEnter={() => setActive(index)}
                    className={cn(
                      // The highlighted row is marked by a bar, not a grey
                      // fill: the grey details stay at 4.76:1 (audit DB-04).
                      "flex min-h-12 items-center justify-between gap-3 bg-card px-3 py-2.5 text-sm outline-none",
                      index === active && "shadow-[inset_3px_0_0_var(--primary)]",
                    )}
                  >
                    <span className="min-w-0">
                      <span className="block truncate font-medium">
                        {student.name}
                      </span>
                      <span className="block truncate text-xs text-muted-foreground">
                        {student.studentNumber}
                        {student.className ? ` · ${student.className}` : ""}
                      </span>
                    </span>

                    {student.status === StudentStatus.ACTIVE ? null : (
                      <StatusBadge tone={STUDENT_STATUS_TONE[student.status]}>
                        {STUDENT_STATUS_LABELS[student.status]}
                      </StatusBadge>
                    )}
                  </Link>
                </li>
              ))}
            </ul>
          ) : (
            <p className="px-3 py-6 text-center text-sm text-muted-foreground">
              Searching…
            </p>
          )}
        </div>
      ) : null}
    </div>
    </>
  );
}
