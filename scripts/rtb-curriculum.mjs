/**
 * Builds lib/curriculum/rtb.ts, the RTB starting list (TVET Studies stage 4,
 * 2026-12-09), from a copy of RTB's public curricula service (read with the
 * user's permission on 2026-12-09), and writes a report of everything it
 * dropped or changed:
 *
 *   node scripts/rtb-curriculum.mjs <rtb-curricula.json> <report.md>
 *
 * RTB's data is messy (old and new curricula side by side, codes typed many
 * ways, weights entered as credits). The rules, in order:
 *
 * Trades
 * - Only RTQF levels 3-5, and only a level with at least one general or
 *   specific module (RTB publishes none for levels 1 and 2).
 * - A sector spelled differently is matched to RTB's own sector name.
 * - Names and sectors: spaces tidied. Two trades of one name in one sector are
 *   both kept, each named with its RTB code, e.g. "Wood Technology (WT)":
 *   they are different curricula, and which one a school teaches is its call.
 * - The RTB code: letters and digits only ("SC/MAS" -> "SCMAS"), at most 12.
 *
 * Modules (each trade level's general and specific modules, and each level's
 * complementary modules, which every trade shares)
 * - Codes: upper case, letters and digits only; a leading "NEW" is dropped.
 * - Titles: year tags ("(2023-2024)", "-2023-2024-New") removed, spaces
 *   tidied, ALL CAPITALS turned to title case, at most 80 characters.
 * - Old and new versions: an RTB code is a stem, the RTQF level and a
 *   two-digit version (ANHAP402). Within a trade level, two modules are one
 *   module in two versions when they share a stem or a title and their titles
 *   are alike (half the shorter one's main words shared); only the newer is
 *   kept: the higher version, then a title tagged with a year or "New", then
 *   the one listed last. A shared stem with unlike titles (FOPMF401 "Make
 *   fermented milk", FOPMF403 "Describe the use of microorganisms") is two
 *   modules, both kept. Two unlike modules with one exact code: both kept, the
 *   later one without a code, for the school to give.
 * - Titles that repeat their code first ("GENBE302-Basics of Electricity")
 *   lose it.
 * - Credits: 1-20 kept; an industrial attachment's up to 40 kept too (RTB's
 *   level 3 attachments carry 31-32). Otherwise above 20 and a multiple of 10
 *   is a weight entered as credits (the sample report's Integrate the
 *   Workplace weighs 200 = 20 credits), so it is divided by 10. Anything else
 *   is dropped, with its module.
 * - A complementary (CCM) module listed under a trade is left to the level's
 *   complementary list.
 */

import { readFileSync, writeFileSync } from "node:fs";
import path from "node:path";

const [source, reportPath] = process.argv.slice(2);
if (!source || !reportPath) {
  console.error("Usage: node scripts/rtb-curriculum.mjs <rtb-curricula.json> <report.md>");
  process.exit(1);
}

const data = JSON.parse(readFileSync(source, "utf8"));
const LEVELS = [3, 4, 5];
const report = { trades: [], dropped: [], changed: [], merged: [], capitals: [], codes: [] };

const tidy = (text) => text.replace(/\s+/g, " ").trim();

const SMALL = new Set(["a", "an", "and", "at", "by", "de", "des", "du", "en", "et", "for", "in", "of", "on", "or", "the", "to", "with", "la", "le", "les"]);
function titleCase(text) {
  return text
    .toLowerCase()
    .split(" ")
    .map((word, index) => {
      if (index > 0 && SMALL.has(word)) return word;
      // S.H.E. and similar stay in capitals.
      if (/^([a-z]\.){2,}$/.test(word)) return word.toUpperCase();
      return word.replace(/^(\p{L})/u, (letter) => letter.toUpperCase());
    })
    .join(" ");
}

// "(2023-2024)", "-2023-2024-New", "_ 2023-2024", and RTB's "-202302024".
const YEAR_TAG = /[\s_\-(]*\b20\d\d\s*[-/]?\s*0?20\d\d\b[)\s_\-]*(new)?\s*\)?$/i;
const NEW_TAG = /[\s_\-(]+new\)?$/i;
const NEW_PREFIX = /^new\s*[-:_]\s*/i;
// A title that repeats its code first: "GENBE302-Basics of Electricity".
const CODE_PREFIX = /^[A-Z]{3,}\s?\d{3}\s*[-:_]\s*/;

function cleanName(raw) {
  let name = tidy(raw);
  const tagged = YEAR_TAG.test(name) || NEW_TAG.test(name) || NEW_PREFIX.test(name);
  name = tidy(name.replace(YEAR_TAG, "").replace(NEW_TAG, "").replace(NEW_PREFIX, "").replace(CODE_PREFIX, ""))
    .replace(/[\s_\-:.,]+$/, "");
  // Only letters in capitals (ignoring digits and signs): title case.
  if (name === name.toUpperCase() && /[A-Z]{3}/.test(name)) name = titleCase(name);
  name = name.charAt(0).toUpperCase() + name.slice(1);
  if (name.length > 80) name = name.slice(0, 80).replace(/\s+\S*$/, "");
  return { name, tagged };
}

function cleanCode(raw) {
  let code = raw.toUpperCase().replace(/[^A-Z0-9]/g, "");
  if (/^NEW[A-Z]+\d{3}$/.test(code)) code = code.slice(3);
  return code.slice(0, 10);
}

/** "ANHAP402" -> stem "ANHAP4", version 2; null for a code of another shape. */
function versionOf(code) {
  const match = /^([A-Z]+\d)(\d\d)$/.exec(code);
  return match ? { stem: match[1], version: Number(match[2]) } : null;
}

const STOP = new Set(["and", "the", "for", "with", "into", "from", "basic", "apply", "perform", "carry", "out", "make", "use", "knowledge", "demonstrate", "describe", "conduct", "performing", "machine", "machines", "operation", "operations", "work", "works", "process", "processing", "principles", "techniques"]);
/** A title's main words, each cut to five letters so "farming" meets "farm". */
const wordsOf = (name) =>
  new Set(
    name
      .toLowerCase()
      .split(/[^a-z]+/)
      .filter((word) => word.length > 2 && !STOP.has(word))
      .map((word) => word.slice(0, 5)),
  );
/** Two titles of one module: at least half the shorter one's main words shared. */
function alike(a, b) {
  const [x, y] = [wordsOf(a), wordsOf(b)];
  if (x.size === 0 || y.size === 0) return a.toLowerCase() === b.toLowerCase();
  const shared = [...x].filter((word) => y.has(word)).length;
  return shared / Math.min(x.size, y.size) >= 0.5;
}

/** An industrial attachment: weeks in a workplace, so more credits than a taught module. */
const ATTACHMENT = /attachment|integrate the workplace/i;

function cleanCredits(credits, where, name) {
  if (credits >= 1 && credits <= 20) return credits;
  // RTB's level 3 attachments carry 31-32 credits, the level 5 one 30.
  if (ATTACHMENT.test(name) && credits <= 40) return credits;
  if (credits > 20 && credits % 10 === 0 && credits / 10 <= 20) {
    report.changed.push(`${where}: credits ${credits} read as weight, so ${credits / 10} credits`);
    return credits / 10;
  }
  return null;
}

/** One trade level's (or level's complementary) modules, cleaned and deduplicated. */
function cleanModules(raw, where) {
  const candidates = [];
  raw.forEach((module, order) => {
    const code = cleanCode(module.code);
    const { name, tagged } = cleanName(module.name);
    const label = `${where} · ${code || "(no code)"} ${name}`;
    if (!code) {
      report.dropped.push(`${label}: no code`);
      return;
    }
    const credits = cleanCredits(module.credits, label, name);
    if (credits === null) {
      report.dropped.push(`${label}: credits ${module.credits} cannot be right`);
      return;
    }
    if (code !== module.code.trim()) report.codes.push(`"${module.code}" -> ${code}`);
    if (name !== tidy(module.name)) {
      if (name.toLowerCase() === tidy(module.name).toLowerCase()) report.capitals.push(`${tidy(module.name)} -> ${name}`);
      else report.changed.push(`${where} · ${code}: title "${tidy(module.name)}" -> "${name}"`);
    }
    candidates.push({ code, name, credits, tagged, order, kind: module.kind });
  });

  // The newest version of each module: by stem, then by title.
  const rank = (module) => [versionOf(module.code)?.version ?? 0, module.tagged ? 1 : 0, module.order];
  const newer = (a, b) => {
    const [x, y] = [rank(a), rank(b)];
    for (let i = 0; i < x.length; i++) if (x[i] !== y[i]) return x[i] > y[i] ? a : b;
    return a;
  };
  const stemOf = (module) => versionOf(module.code)?.stem ?? module.code;
  const kept = [];
  for (const entry of candidates) {
    const index = kept.findIndex(
      (known) =>
        (stemOf(known) === stemOf(entry) || known.name.toLowerCase() === entry.name.toLowerCase()) &&
        alike(known.name, entry.name),
    );
    if (index < 0) {
      kept.push(entry);
      continue;
    }
    const known = kept[index];
    const winner = newer(entry, known);
    const loser = winner === entry ? known : entry;
    kept[index] = winner;
    report.merged.push(`${where}: kept ${winner.code} "${winner.name}", dropped ${loser.code} "${loser.name}"`);
  }

  // One exact code on two unlike modules, RTB's slip: both kept; the one
  // listed first keeps the code, the other has none, for the school to give.
  const codes = new Set();
  for (const entry of kept) {
    if (codes.has(entry.code)) {
      report.changed.push(`${where} · ${entry.code} "${entry.name}": RTB gives the same code to another module, so this one has no code`);
      entry.code = null;
    } else {
      codes.add(entry.code);
    }
  }
  return kept
    .sort((a, b) => (a.code ?? "~").localeCompare(b.code ?? "~") || a.name.localeCompare(b.name))
    .map(({ code, name, credits, kind }) => (kind ? { code, name, credits, kind } : { code, name, credits }));
}

// Sectors: RTB's own names; a level listed under another spelling is matched.
const sectorNames = data.sectors.map((sector) => tidy(sector.name));
const sectorOf = (name) => sectorNames.find((known) => known.toLowerCase() === tidy(name).toLowerCase()) ?? tidy(name);
const codeOfTrade = new Map(
  data.sectors.flatMap((sector) => sector.trades.map((trade) => [trade.id, trade.certificationCode ?? null])),
);

// Complementary modules per level.
const complementary = {};
for (const level of LEVELS) {
  complementary[level] = cleanModules(data.complementary[String(level)] ?? [], `Complementary, Level ${level}`);
}

// Trades: one per RTB trade id, its levels 3-5 with modules.
const trades = new Map();
for (const entry of data.tradeLevels) {
  if (!LEVELS.includes(entry.level)) continue;
  const raw = [
    ...entry.GENERAL.map((module) => ({ ...module, kind: "GENERAL" })),
    ...entry.SPECIFICS.map((module) => ({ ...module, kind: "SPECIFIC" })),
  ];
  if (raw.length === 0) continue;

  const sector = sectorOf(entry.sector);
  if (sector !== tidy(entry.sector)) report.changed.push(`${tidy(entry.trade)}: sector "${tidy(entry.sector)}" -> "${sector}"`);

  const trade = trades.get(entry.tradeId) ?? {
    name: tidy(entry.trade),
    sector,
    code: (codeOfTrade.get(entry.tradeId) ?? "").toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 12) || null,
    levels: {},
  };
  const where = `${trade.name}, Level ${entry.level}`;

  // CCM modules belong to the level's complementary list.
  const own = raw.filter((module) => {
    if (cleanCode(module.code).startsWith("CCM")) {
      report.dropped.push(`${where} · ${cleanCode(module.code)}: complementary, left to the Level ${entry.level} complementary list`);
      return false;
    }
    return true;
  });
  const modules = cleanModules(own, where);
  if (modules.length > 0) trade.levels[entry.level] = modules;
  trades.set(entry.tradeId, trade);
}

// Two trades of one name in one sector: each named with its code.
const list = [...trades.values()].filter((trade) => Object.keys(trade.levels).length > 0);
const sameName = new Map();
for (const trade of list) {
  const key = `${trade.sector}|${trade.name.toLowerCase()}`;
  sameName.set(key, [...(sameName.get(key) ?? []), trade]);
}
for (const group of sameName.values()) {
  if (group.length < 2) continue;
  for (const trade of group) {
    const was = trade.name;
    trade.name = trade.code ? `${trade.name} (${trade.code})` : trade.name;
    report.changed.push(`trade "${was}" in ${trade.sector}: also another RTB trade of that name, so named "${trade.name}"`);
  }
}
// One code on two trades: kept on both; a school adding both gets it on the first only.
const codes = new Map();
for (const trade of list) if (trade.code) codes.set(trade.code, [...(codes.get(trade.code) ?? []), trade.name]);
for (const [code, names] of codes) {
  if (names.length > 1) report.changed.push(`code ${code} is RTB's code for ${names.join(" and ")}: the second one a school adds gets no code`);
}

list.sort((a, b) => a.sector.localeCompare(b.sector) || a.name.localeCompare(b.name));
for (const trade of list) {
  const counts = LEVELS.filter((level) => trade.levels[level]).map((level) => `L${level}: ${trade.levels[level].length}`);
  const shown = trade.code && !trade.name.endsWith(`(${trade.code})`) ? ` (${trade.code})` : "";
  report.trades.push(`${trade.sector} · ${trade.name}${shown} · ${counts.join(", ")}`);
}

// ---------------------------------------------------------------------------
const header = `// Generated by scripts/rtb-curriculum.mjs from RTB's public curricula
// service (read with the user's permission, 2026-12-09). Do not edit by hand:
// change the script's rules and run it again. The rules are in the script's
// header; what they dropped or changed was reported to the user.
//
// Pure data: imported by the "Add from the RTB list" dialog and its action.

export type RtbModule = {
  /** Null where RTB gave its code to another module of the same level too. */
  code: string | null;
  name: string;
  /** Weight = credits x 10. */
  credits: number;
};

export type RtbTradeModule = RtbModule & { kind: "GENERAL" | "SPECIFIC" };

export type RtbLevel = 3 | 4 | 5;

export type RtbTrade = {
  name: string;
  sector: string;
  /** RTB's code for the trade, letters and digits only; null when it has none. */
  code: string | null;
  /** Its general and specific modules, by RTQF level; only levels RTB lists. */
  levels: Partial<Record<RtbLevel, RtbTradeModule[]>>;
};
`;

const body = `
/** Every level's complementary modules, shared by every trade. */
export const RTB_COMPLEMENTARY: Record<RtbLevel, RtbModule[]> = ${JSON.stringify(complementary, null, 2)};

export const RTB_TRADES: RtbTrade[] = ${JSON.stringify(list, null, 2)};
`;

const out = path.join(process.cwd(), "lib", "curriculum", "rtb.ts");
writeFileSync(out, header + body);

const moduleCount =
  LEVELS.reduce((sum, level) => sum + complementary[level].length, 0) +
  list.reduce((sum, trade) => sum + Object.values(trade.levels).reduce((n, modules) => n + modules.length, 0), 0);

const section = (title, lines) => `\n## ${title} (${lines.length})\n\n${lines.map((line) => `- ${line}`).join("\n")}\n`;
writeFileSync(
  reportPath,
  `# RTB starting list: what was cleaned\n\n${list.length} trades in ${new Set(list.map((trade) => trade.sector)).size} sectors, ${moduleCount} modules (${LEVELS.map((level) => `${complementary[level].length} complementary at Level ${level}`).join(", ")}).\n` +
    section("Trades kept", report.trades) +
    section("Old versions and duplicates dropped", report.merged) +
    section("Modules dropped", report.dropped) +
    section("Changed", report.changed) +
    `\n## Codes tidied (${report.codes.length})\n\nSpaces, dots and dashes removed, e.g. ${report.codes.slice(0, 6).join("; ")}.\n` +
    `\n## Titles in capitals, now title case (${report.capitals.length})\n\nFor example: ${report.capitals.slice(0, 6).join("; ")}.\n`,
);

console.log(`${list.length} trades, ${moduleCount} modules -> ${out}`);
console.log(
  `merged ${report.merged.length}, dropped ${report.dropped.length}, changed ${report.changed.length}, codes ${report.codes.length}, capitals ${report.capitals.length}`,
);
