/**
 * Reads the design tokens straight out of app/globals.css and checks every
 * foreground/background pairing the UI actually uses against WCAG 2.1 AA.
 *
 * Parsing the stylesheet rather than restating the hex values means this can
 * never silently drift from the real palette.
 *
 * Run with: node scripts/check-contrast.mjs
 */

import { readFileSync } from "node:fs";

const css = readFileSync(new URL("../app/globals.css", import.meta.url), "utf8");

/** Pulls the `--token: #rrggbb;` declarations out of one selector block. */
function readTokens(selector) {
  const block = css.slice(css.indexOf(`${selector} {`));
  const body = block.slice(0, block.indexOf("\n}"));
  const tokens = {};

  for (const [, name, value] of body.matchAll(/--([\w-]+):\s*(#[0-9a-fA-F]{6})\s*;/g)) {
    tokens[name] = value.toLowerCase();
  }

  return tokens;
}

const channel = (c) => {
  const v = c / 255;
  return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4);
};

function luminance(hex) {
  const n = parseInt(hex.slice(1), 16);
  const [r, g, b] = [(n >> 16) & 255, (n >> 8) & 255, n & 255].map(channel);
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

function contrast(a, b) {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
}

// AA thresholds: 4.5 for body text, 3.0 for large text, icons and UI boundaries.
const TEXT = 4.5;
const GRAPHIC = 3.0;

/** [foreground token, background token, threshold, description] */
const PAIRS = [
  ["foreground", "background", TEXT, "body text on page"],
  ["foreground", "card", TEXT, "body text on card"],
  ["muted-foreground", "background", TEXT, "muted text on page"],
  ["muted-foreground", "card", TEXT, "muted text on card"],
  ["primary-foreground", "primary", TEXT, "button label on primary"],
  ["primary-foreground", "primary-hover", TEXT, "button label on primary hover"],
  ["primary", "primary-soft", TEXT, "primary text on soft primary"],
  ["primary", "card", TEXT, "primary text on card"],
  ["secondary-foreground", "secondary", TEXT, "secondary button label"],
  ["accent-foreground", "accent", TEXT, "accent text"],
  ["destructive-foreground", "destructive", TEXT, "label on destructive"],

  ["success-strong", "success-soft", TEXT, "success text on tint"],
  ["warning-strong", "warning-soft", TEXT, "warning text on tint"],
  ["danger-strong", "danger-soft", TEXT, "danger text on tint"],
  ["info-strong", "info-soft", TEXT, "info text on tint"],
  ["success-strong", "card", TEXT, "success text on card"],
  ["warning-strong", "card", TEXT, "warning text on card"],
  ["danger-strong", "card", TEXT, "danger text on card"],
  ["info-strong", "card", TEXT, "info text on card"],

  ["success", "card", GRAPHIC, "success indicator on card"],
  ["warning", "card", GRAPHIC, "warning indicator on card"],
  ["danger", "card", GRAPHIC, "danger indicator on card"],
  ["info", "card", GRAPHIC, "info indicator on card"],

  ["sidebar-foreground", "sidebar", TEXT, "sidebar nav text"],
  ["sidebar-accent-foreground", "sidebar-accent", TEXT, "sidebar active item"],
  ["sidebar-primary-foreground", "sidebar-primary", TEXT, "sidebar primary button"],

  ["ring", "background", GRAPHIC, "focus ring on page"],
  ["ring", "card", GRAPHIC, "focus ring on card"],

  // Form-field edges are UI boundaries: 3:1 (WCAG 1.4.11, decision D1).
  ["input", "card", GRAPHIC, "form field edge on card"],
  ["input", "background", GRAPHIC, "form field edge on page"],
  ["danger-strong", "card", GRAPHIC, "destructive focus ring on card"],

  ["chart-1", "card", GRAPHIC, "chart series 1"],
  ["chart-2", "card", GRAPHIC, "chart series 2"],
  ["chart-3", "card", GRAPHIC, "chart series 3"],
  ["chart-4", "card", GRAPHIC, "chart series 4"],
  ["chart-5", "card", GRAPHIC, "chart series 5"],
];

/**
 * Feature accents live in lib/features.ts as Tailwind classes, so their values
 * are restated here. Keep in step if an accent changes.
 */
const FEATURE_ACCENTS = [
  ["students", "#1d4ed8", "#eff6ff"],
  ["staff", "#6d28d9", "#f5f3ff"],
  ["discipline", "#b91c1c", "#fef2f2"],
  ["messaging", "#0f766e", "#f0fdfa"],
  ["studies", "#4338ca", "#eef2ff"],
  ["attendance", "#15803d", "#f0fdf4"],
  ["permissions", "#b45309", "#fffbeb"],
  ["reports", "#0e7490", "#ecfeff"],
];

let failures = 0;

function report(label, fg, bg, threshold, description) {
  if (!fg || !bg) {
    console.log(`  SKIP          ${description} (token missing)`);
    return;
  }

  const value = contrast(fg, bg);
  const passed = value >= threshold;
  if (!passed) failures += 1;

  console.log(
    `  ${passed ? "PASS" : "FAIL"}  ${value.toFixed(2).padStart(5)}:1  ` +
      `(needs ${threshold.toFixed(1)})  ${description}`,
  );
}

for (const theme of [":root", ".dark"]) {
  const tokens = readTokens(theme);
  console.log(`\n${theme === ":root" ? "Light theme" : "Dark theme"}\n`);

  for (const [fg, bg, threshold, description] of PAIRS) {
    report(theme, tokens[fg], tokens[bg], threshold, description);
  }
}

console.log("\nFeature accent glyphs (lib/features.ts)\n");
for (const [name, fg, bg] of FEATURE_ACCENTS) {
  report("", fg, bg, TEXT, `${name} icon on tint`);
}

console.log(
  failures === 0
    ? "\nAll pairings meet WCAG AA.\n"
    : `\n${failures} pairing(s) below threshold.\n`,
);

process.exit(failures === 0 ? 0 : 1);
