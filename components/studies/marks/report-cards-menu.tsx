"use client";

import { ChevronDown, FileText, GraduationCap, Loader2 } from "lucide-react";
import { useState } from "react";

import { buttonVariants } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuLabel,
  DropdownMenuLinkItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";

/**
 * "Report cards" (2026-11-04): a term's or the year's report cards as a PDF,
 * opened in a new tab where the browser's PDF viewer offers Print and
 * Download. On a class's Results page it gives the whole class, a page per
 * student; on a student's page, `studentId` narrows it to theirs.
 *
 * A whole class's cards take a few seconds to build. After a pick the button
 * says "Preparing…" and waits, so a second tap on a slow link does not start a
 * second build (audit SD-51).
 */
const PREPARING_MS = 8_000;
export function ReportCardsMenu({
  schoolId,
  classId,
  className,
  terms,
  studentId,
}: {
  schoolId: string;
  classId: string;
  /** Shown in the menu's label, e.g. "Primary 5 A". */
  className: string;
  terms: { id: string; name: string; isCurrent: boolean }[];
  studentId?: string;
}) {
  const base = `/schools/${schoolId}/studies/classes/${classId}/report-cards`;
  const href = (period: string) =>
    `${base}?period=${encodeURIComponent(period)}${studentId ? `&student=${encodeURIComponent(studentId)}` : ""}`;

  const [preparing, setPreparing] = useState(false);
  const prepare = () => {
    setPreparing(true);
    window.setTimeout(() => setPreparing(false), PREPARING_MS);
  };

  return (
    <DropdownMenu>
      <DropdownMenuTrigger className={buttonVariants({ variant: "outline" })} disabled={preparing} aria-busy={preparing || undefined}>
        {preparing ? <Loader2 className="animate-spin" aria-hidden /> : <GraduationCap />}
        {preparing ? "Preparing…" : studentId ? "Report card" : "Report cards"}
        <ChevronDown className="text-muted-foreground" aria-hidden />
      </DropdownMenuTrigger>

      <DropdownMenuContent align="end" className="w-60">
        <DropdownMenuGroup>
          <DropdownMenuLabel>{className}</DropdownMenuLabel>
          {terms.map((term) => (
            <DropdownMenuLinkItem
              key={term.id}
              href={href(term.id)}
              target="_blank"
              rel="noopener"
              className="justify-between"
              onClick={prepare}
            >
              <span className="flex items-center gap-1.5">
                <FileText /> {term.name}
              </span>
              {term.isCurrent ? <span className="text-xs font-medium text-primary">Current</span> : null}
            </DropdownMenuLinkItem>
          ))}
        </DropdownMenuGroup>
        <DropdownMenuSeparator />
        <DropdownMenuLinkItem href={href("annual")} target="_blank" rel="noopener" onClick={prepare}>
          <FileText /> Annual report
        </DropdownMenuLinkItem>
        <p className="px-2 pt-2 pb-1 text-xs font-medium text-muted-foreground">
          Figures are worked out from the marks each time you download.
        </p>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
