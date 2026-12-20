/**
 * Reads a discipline class page on stdin and prints the points column, one per
 * line, in the order the rows are rendered.
 *
 * Parsing this in a helper rather than with grep in the shell: the figure sits
 * inside nested markup and React separates adjacent text nodes with an empty
 * comment, so a regex over raw HTML silently matches nothing — which is how a
 * sort assertion ended up comparing two empty strings and reporting PASS.
 *
 * Prints nothing and exits 1 if no rows are found, so an empty result can never
 * look like a successful comparison.
 */

let html = "";

process.stdin.setEncoding("utf8");
for await (const chunk of process.stdin) {
  html += chunk;
}

// React writes `<!-- -->` between adjacent text nodes; drop them first.
const clean = html.replace(/<!--[^>]*-->/g, "");

const rows = clean.match(/<tr[^>]*>[\s\S]*?<\/tr>/g) ?? [];
const points = [];

for (const row of rows) {
  // A roster row is identifiable by its monospaced student-number cell.
  if (!row.includes("font-mono text-xs")) continue;

  const match = row.match(/tabular-nums[^>]*>\s*(\d+)/);
  if (match) points.push(Number(match[1]));
}

if (points.length === 0) {
  console.error("no roster rows found — the page shape has changed");
  process.exit(1);
}

console.log(points.join(" "));
