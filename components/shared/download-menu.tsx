"use client";

import { ChevronDown, Download, FileSpreadsheet, FileText } from "lucide-react";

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

/** One PDF among several, e.g. a term's report; opened in a new tab. */
export type PdfChoice = {
  href: string;
  label: string;
  /** Muted text after the label, e.g. the academic year. */
  detail?: string;
  /** Marked "Current" and listed first by the caller. */
  isCurrent?: boolean;
};

/**
 * "Download": every page's data as PDF and Excel, in one menu (2026-10-27),
 * so a page header carries one control however many formats it offers.
 *
 * `pdf` is a single file (saved, like the Excel), or a list of choices —
 * a student's discipline report per term — each opened in a new tab where
 * the browser's PDF viewer offers Print and Download.
 */
export function DownloadMenu({
  pdf,
  excel,
  excelLabel = "Excel",
}: {
  pdf?: string | PdfChoice[];
  excel?: string;
  excelLabel?: string;
}) {
  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        className={buttonVariants({ variant: "outline" })}
        // The formats live in the menu, which is not rendered until it opens.
        aria-label="Download PDF or Excel"
      >
        <Download /> Download
        <ChevronDown className="text-muted-foreground" aria-hidden />
      </DropdownMenuTrigger>

      <DropdownMenuContent align="end" className={Array.isArray(pdf) ? "w-60" : "w-44"}>
        {typeof pdf === "string" ? (
          <DropdownMenuLinkItem href={pdf} download>
            <FileText /> PDF
          </DropdownMenuLinkItem>
        ) : null}

        {Array.isArray(pdf) ? (
          <DropdownMenuGroup>
            <DropdownMenuLabel>PDF report for</DropdownMenuLabel>
            {pdf.map((choice) => (
              <DropdownMenuLinkItem
                key={choice.href}
                href={choice.href}
                target="_blank"
                rel="noopener"
                className="justify-between"
              >
                <span className="flex items-center gap-1.5">
                  <FileText />
                  <span>
                    {choice.label}{" "}
                    {choice.detail ? (
                      <span className="text-muted-foreground">{choice.detail}</span>
                    ) : null}
                  </span>
                </span>
                {choice.isCurrent ? (
                  <span className="text-xs font-medium text-primary">Current</span>
                ) : null}
              </DropdownMenuLinkItem>
            ))}
          </DropdownMenuGroup>
        ) : null}

        {Array.isArray(pdf) && excel ? <DropdownMenuSeparator /> : null}

        {excel ? (
          <DropdownMenuLinkItem href={excel} download>
            <FileSpreadsheet /> {excelLabel}
          </DropdownMenuLinkItem>
        ) : null}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
