import type ExcelJS from "exceljs";

import {
  addTableSheet,
  createWorkbook,
  exportFilename,
  type TableSheet,
  workbookResponse,
} from "@/lib/excel/workbook";
import {
  pdfFilename,
  type PrintAnalysis,
  type PrintTable,
  tablePdfResponse,
  toPrintTable,
  wantsPdf,
} from "@/lib/pdf/table-document";

/**
 * One page's data as a download, Excel or PDF (2026-10-27). An `…/export`
 * route checks access, loads what the page shows, and hands its tables here;
 * `?format=pdf` asks for the PDF. Both formats come from the same tables, so
 * they cannot disagree, and from the same route, so nobody gets one format
 * where the other would be refused.
 *
 * Server-only: ExcelJS and PDFKit.
 */

/** A table of any row type, ready for either format. */
export type DownloadTable = {
  print: () => PrintTable;
  addTo: (workbook: ExcelJS.Workbook, schoolName: string) => void;
};

export function downloadTable<T>(sheet: TableSheet<T>): DownloadTable {
  return {
    print: () => toPrintTable(sheet),
    // The workbook carries the school's name in each title; the PDF prints it
    // in the letterhead instead.
    addTo: (workbook, schoolName) =>
      addTableSheet(workbook, { ...sheet, title: `${schoolName} — ${sheet.title}` }),
  };
}

export async function tableDownload(
  request: Request,
  options: {
    school: { name: string; location: string; logoPublicId: string | null };
    /** The PDF's heading, e.g. "Permissions". */
    title: string;
    /** What follows the school's name in the filename, e.g. ["permissions"]. */
    filename: string[];
    tables: DownloadTable[];
    /** Printed after the tables in the PDF only; the workbook keeps its tables. */
    analysis?: PrintAnalysis | null;
  },
) {
  const { school, tables } = options;

  if (wantsPdf(request)) {
    return tablePdfResponse({
      school,
      title: options.title,
      tables: tables.map((table) => table.print()),
      analysis: options.analysis ?? null,
      filename: pdfFilename(school.name, ...options.filename),
    });
  }

  const workbook = createWorkbook(school.name);

  for (const table of tables) {
    table.addTo(workbook, school.name);
  }

  return workbookResponse(workbook, exportFilename(school.name, ...options.filename));
}
