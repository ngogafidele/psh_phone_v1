import type PDFDocument from "pdfkit";

import type { AnalysisChart, BarTone, MarksAnalysis } from "@/lib/marks-analysis";
import { MIN_PRINT_SIZE, PRINT_INK, PRINT_RULE, PRINT_SECONDARY } from "@/lib/pdf/print-style";

/**
 * A marks analysis printed under a download's tables (2026-12-16): the same
 * figures and charts as the page, drawn by hand, since PDFKit has no charts.
 * Each block (the figures, then each chart) moves to a new page when it would
 * not fit, so none is split. On paper there is no tooltip, so every bar
 * carries its value.
 *
 * Server-only: PDFKit.
 */

const FILL: Record<BarTone, string | null> = {
  above: "#2563eb",
  below: "#d97706",
  // Darker than the screen's grey, so it survives a photocopy.
  mixed: "#6b7280",
  plain: null,
};

const KEY: Record<Exclude<BarTone, "plain">, string> = {
  above: "At or above the pass line",
  below: "Below the pass line",
  mixed: "Holds the pass line",
};

const SIZE = MIN_PRINT_SIZE;
const STAT_HEIGHT = 50;
const STAT_GAP = 8;
const PLOT_HEIGHT = 130;
const AXIS_WIDTH = 30;
const LABEL_HEIGHT = 24;
/** Rows: each bar's line, and the room its name has to the left. */
const ROW_HEIGHT = 18;
const ROW_LABEL_WIDTH = 140;

type Doc = PDFDocument;

/** Draws the analysis from `top`; returns where anything after it may start. */
export function drawMarksAnalysis(
  doc: Doc,
  analysis: MarksAnalysis,
  heading: string,
  left: number,
  right: number,
  top: number,
) {
  const width = right - left;
  const bottom = () => doc.page.height - doc.page.margins.bottom;
  let y = top;

  const ensure = (height: number) => {
    if (y + height > bottom()) {
      doc.addPage();
      y = doc.page.margins.top;
    }
  };

  // Four figures sit in one row; six in two rows of three.
  const STAT_COLUMNS = analysis.stats.length === 4 ? 4 : 3;
  const statRows = Math.ceil(analysis.stats.length / STAT_COLUMNS);
  const statsHeight = statRows * (STAT_HEIGHT + STAT_GAP);

  // The heading stays with the figures beneath it.
  ensure(40 + statsHeight);

  doc
    .font("Helvetica-Bold")
    .fontSize(12)
    .fillColor(PRINT_INK)
    .text(heading, left, y + 10, { width });
  y = doc.y + 4;

  if (analysis.note) {
    doc.font("Helvetica-Oblique").fontSize(SIZE).fillColor(PRINT_SECONDARY).text(analysis.note, left, y, { width });
    y = doc.y + 4;
  }

  y += 4;
  const statWidth = (width - STAT_GAP * (STAT_COLUMNS - 1)) / STAT_COLUMNS;

  analysis.stats.forEach((stat, index) => {
    const column = index % STAT_COLUMNS;
    const row = Math.floor(index / STAT_COLUMNS);
    const x = left + column * (statWidth + STAT_GAP);
    const boxTop = y + row * (STAT_HEIGHT + STAT_GAP);
    const inner = { width: statWidth - 12, lineBreak: false, ellipsis: true } as const;

    doc.roundedRect(x, boxTop, statWidth, STAT_HEIGHT, 4).lineWidth(0.75).strokeColor(PRINT_RULE).stroke();
    doc.font("Helvetica").fontSize(SIZE).fillColor(PRINT_SECONDARY).text(stat.label, x + 6, boxTop + 6, inner);
    doc.font("Helvetica-Bold").fontSize(13).fillColor(PRINT_INK).text(stat.value, x + 6, boxTop + 18, inner);
    if (stat.hint) {
      doc.font("Helvetica").fontSize(SIZE).fillColor(PRINT_SECONDARY).text(stat.hint, x + 6, boxTop + 35, inner);
    }
  });

  y += statsHeight;

  for (const chart of analysis.charts) {
    doc.font("Helvetica").fontSize(SIZE);
    const descriptionHeight = doc.heightOfString(chart.description, { width });
    const plotHeight =
      chart.layout === "rows" ? chart.bars.length * ROW_HEIGHT + 34 : PLOT_HEIGHT + LABEL_HEIGHT + 12;
    ensure(20 + descriptionHeight + plotHeight + 24);
    y = drawChart(doc, chart, left, right, y + 8);
  }

  return y + 8;
}

function drawChart(doc: Doc, chart: AnalysisChart, left: number, right: number, top: number) {
  const width = right - left;
  const percent = chart.scale === "percent";
  let y = top;

  doc.font("Helvetica-Bold").fontSize(10).fillColor(PRINT_INK).text(chart.title, left, y, { width });
  y = doc.y + 2;
  doc.font("Helvetica").fontSize(SIZE).fillColor(PRINT_SECONDARY).text(chart.description, left, y, { width });
  y = doc.y + 12;

  if (chart.layout === "rows") {
    return drawKey(doc, chart, left, drawRows(doc, chart, left, right, y));
  }

  const plotLeft = left + AXIS_WIDTH;
  const plotWidth = right - plotLeft;
  const plotTop = y;
  const plotBottom = y + PLOT_HEIGHT;

  const highest = Math.max(0, ...chart.bars.map((bar) => bar.value));
  const max = percent ? 100 : niceMax(highest);
  const ticks = percent ? [0, 25, 50, 75, 100] : countTicks(max);
  const yOf = (value: number) => plotBottom - (value / max) * PLOT_HEIGHT;

  // Gridlines and the axis's figures.
  doc.font("Helvetica").fontSize(SIZE);
  for (const tick of ticks) {
    const ty = yOf(tick);
    doc.moveTo(plotLeft, ty).lineTo(right, ty).lineWidth(0.5).strokeColor("#d1d5db").stroke();
    doc.fillColor(PRINT_SECONDARY).text(percent ? `${tick}%` : String(tick), left, ty - SIZE / 2, {
      width: AXIS_WIDTH - 4,
      align: "right",
      lineBreak: false,
    });
  }

  const slot = plotWidth / Math.max(chart.bars.length, 1);
  const barWidth = Math.min(slot - 4, 48);

  chart.bars.forEach((bar, index) => {
    const centre = plotLeft + slot * index + slot / 2;
    const fill = FILL[bar.tone];
    const barTop = yOf(Math.min(bar.value, max));

    if (fill && bar.value > 0) {
      doc.rect(centre - barWidth / 2, barTop, barWidth, plotBottom - barTop).fill(fill);
    }

    // Each bar's value above it; a test with no marks says so.
    const valueText = bar.tone === "plain" && percent ? "—" : percent ? `${bar.value}%` : String(bar.value);
    doc
      .font("Helvetica-Bold")
      .fontSize(SIZE)
      .fillColor(PRINT_INK)
      .text(valueText, centre - slot / 2, Math.max(barTop, plotTop) - SIZE - 3, {
        width: slot,
        align: "center",
        lineBreak: false,
      });

    doc
      .font("Helvetica")
      .fontSize(SIZE)
      .fillColor(PRINT_SECONDARY)
      .text(bar.label, centre - slot / 2 + 1, plotBottom + 4, {
        width: slot - 2,
        align: "center",
        height: LABEL_HEIGHT - 2,
        ellipsis: true,
      });
  });

  doc.moveTo(plotLeft, plotBottom).lineTo(right, plotBottom).lineWidth(0.75).strokeColor(PRINT_RULE).stroke();

  if (percent && chart.line !== null) {
    const ly = yOf(chart.line);
    doc.moveTo(plotLeft, ly).lineTo(right, ly).lineWidth(1).dash(4, { space: 3 }).strokeColor(PRINT_INK).stroke();
    doc.undash();
    doc
      .font("Helvetica-Bold")
      .fontSize(SIZE)
      .fillColor(PRINT_INK)
      .text(`Pass ${chart.line}%`, plotLeft, ly - SIZE - 2, { width: plotWidth, align: "right", lineBreak: false });
  }

  return drawKey(doc, chart, left, plotBottom + LABEL_HEIGHT + 4);
}

/**
 * Bars across, one per row, each name to its left and its value at its end,
 * with the percentage scale under them. Returns where the key goes.
 */
function drawRows(doc: Doc, chart: AnalysisChart, left: number, right: number, top: number) {
  const plotLeft = left + ROW_LABEL_WIDTH + 6;
  // Room after the longest bar for its value.
  const plotRight = right - 34;
  const plotWidth = plotRight - plotLeft;
  const xOf = (value: number) => plotLeft + (Math.min(Math.max(value, 0), 100) / 100) * plotWidth;
  const plotTop = top + 12;
  const plotBottom = plotTop + chart.bars.length * ROW_HEIGHT;

  doc.font("Helvetica").fontSize(SIZE);
  for (const tick of [0, 25, 50, 75, 100]) {
    const tx = xOf(tick);
    doc.moveTo(tx, plotTop).lineTo(tx, plotBottom).lineWidth(0.5).strokeColor("#d1d5db").stroke();
    doc.fillColor(PRINT_SECONDARY).text(`${tick}%`, tx - 20, plotBottom + 4, { width: 40, align: "center", lineBreak: false });
  }

  chart.bars.forEach((bar, index) => {
    const rowTop = plotTop + index * ROW_HEIGHT;
    const fill = FILL[bar.tone];
    const barHeight = ROW_HEIGHT - 7;
    const barTop = rowTop + (ROW_HEIGHT - barHeight) / 2;

    doc
      .font("Helvetica")
      .fontSize(SIZE)
      .fillColor(PRINT_INK)
      .text(fitLine(doc, bar.label, ROW_LABEL_WIDTH), left, rowTop + (ROW_HEIGHT - SIZE) / 2, {
        width: ROW_LABEL_WIDTH,
        align: "right",
        lineBreak: false,
      });

    if (fill && bar.value > 0) {
      doc.rect(plotLeft, barTop, xOf(bar.value) - plotLeft, barHeight).fill(fill);
    }

    doc
      .font("Helvetica-Bold")
      .fontSize(SIZE)
      .fillColor(PRINT_INK)
      .text(bar.tone === "plain" ? "—" : `${bar.value}%`, xOf(bar.value) + 3, rowTop + (ROW_HEIGHT - SIZE) / 2, {
        lineBreak: false,
      });
  });

  doc.moveTo(plotLeft, plotTop).lineTo(plotLeft, plotBottom).lineWidth(0.75).strokeColor(PRINT_RULE).stroke();

  if (chart.line !== null) {
    const lx = xOf(chart.line);
    doc.moveTo(lx, plotTop - 2).lineTo(lx, plotBottom).lineWidth(1).dash(4, { space: 3 }).strokeColor(PRINT_INK).stroke();
    doc.undash();
    doc
      .font("Helvetica-Bold")
      .fontSize(SIZE)
      .fillColor(PRINT_INK)
      .text(`Pass ${chart.line}%`, lx - 40, top, { width: 80, align: "center", lineBreak: false });
  }

  return plotBottom + SIZE + 10;
}

/** The key under a chart, naming each colour it uses; returns where it ends. */
function drawKey(doc: Doc, chart: AnalysisChart, left: number, top: number) {
  const percent = chart.scale === "percent";
  const y = top;

  // The key, naming each colour the chart uses.
  const tones = (Object.keys(KEY) as (keyof typeof KEY)[]).filter((tone) =>
    chart.bars.some((bar) => bar.tone === tone && (percent || bar.value > 0)),
  );
  let x = left;
  doc.font("Helvetica").fontSize(SIZE);
  for (const tone of tones) {
    doc.rect(x, y + 1, 8, 8).fill(FILL[tone]!);
    doc.fillColor(PRINT_SECONDARY).text(KEY[tone], x + 12, y, { lineBreak: false });
    x += 12 + doc.widthOfString(KEY[tone]) + 16;
  }

  return y + (tones.length > 0 ? 14 : 0);
}

/**
 * `text` cut with "…" to fit `width` on one line, in the current font. PDFKit
 * wraps a right-aligned line rather than cutting it, so it is cut here.
 */
function fitLine(doc: Doc, text: string, width: number) {
  if (doc.widthOfString(text) <= width) return text;
  let cut = text;
  while (cut.length > 1 && doc.widthOfString(`${cut}…`) > width) cut = cut.slice(0, -1);
  return `${cut.trimEnd()}…`;
}

/** A round top for a count axis: 4 for 3, 10 for 9, 20 for 17. */
function niceMax(value: number) {
  if (value <= 4) return 4;
  if (value <= 10) return 10;
  const step = value <= 50 ? 5 : 10;
  return Math.ceil(value / step) * step;
}

function countTicks(max: number) {
  const step = max <= 4 ? 1 : max <= 10 ? 2 : max / 5;
  return Array.from({ length: Math.round(max / step) + 1 }, (_, index) => Math.round(index * step));
}
