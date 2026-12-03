/**
 * Drafts the list of dice tables in the enabled books, for review. Every candidate table gets a guessed
 * kind and roll settings; the guesses are only a starting point, and the file is edited by hand afterwards.
 *
 *     node tools/draft-tables.js [--out <file>] [--force] [--compendia <dir>]
 *
 *     --out        File to write (default: config/tables.json).
 *     --force      Overwrite the file if it exists; without it the tool refuses (exit 1), since the file
 *                  may have been edited by hand.
 *     --compendia  arm5e-compendia checkout (default: none). Core Rules / Definitive Edition tables with the
 *                  same ranges as one of its "Lab experimentation" roll tables get that table's UUID as
 *                  `existing`.
 *
 * @module draft-tables
 */
import fs from "node:fs";
import path from "node:path";
import { createMarkdown, parseBook } from "./lib/parse.js";
import { isMain, parseArgs } from "./lib/cli.js";
import { loadConfig, readBook, readJson, writeJson } from "./lib/config.js";
import { REPO, configPath } from "./lib/paths.js";

/**
 * Plain text of an inline token (text and inline code only), whitespace collapsed.
 *
 * @param {object|undefined} inline markdown-it `inline` token.
 * @returns {string} The text.
 */
function plain(inline) {
  return (inline?.children ?? [])
    .filter((t) => t.type === "text" || t.type === "code_inline")
    .map((t) => t.content)
    .join("")
    .replace(/\s+/g, " ")
    .trim();
}

/**
 * Reads the table starting at `tokens[i]` (a `table_open`).
 *
 * @param {object[]} tokens markdown-it tokens.
 * @param {number} i Index of the `table_open` token.
 * @returns {{rows: string[][], end: number}} Rows of cell texts (the first is the header), and the index of
 *   the `table_close` token.
 */
function readTable(tokens, i) {
  const rows = [];
  let row = null;
  let j = i + 1;
  for (; j < tokens.length && tokens[j].type !== "table_close"; j++) {
    const t = tokens[j];
    if (t.type === "tr_open") row = [];
    else if (t.type === "tr_close") rows.push(row);
    else if (t.type === "inline" && row) row.push(plain(t));
  }
  return { rows, end: j };
}

/**
 * Parses one roll-column cell. Emphasis is ignored and en/em dashes and minus signs count as hyphens.
 * "botch", "botches", "0 or botch" and "botch or 0" give "botch"; "7" gives [7, 7]; "3-5" gives [3, 5];
 * open-ended rows use 999 and -999: "12+" and "12 or more" (higher, greater, above) give [12, 999],
 * "0-" and "0 or less" (lower, below, fewer) give [-999, 0].
 *
 * @param {string} cell Cell text.
 * @returns {[number, number]|"botch"|null} Inclusive range, "botch", or null if not understood.
 */
export function parseRollCell(cell) {
  const c = cell
    .replace(/[*_]/g, "")
    .replace(/[–—−]/g, "-")
    .trim()
    .toLowerCase();
  if (/^(0 or )?botch(es)?$|^botch( or 0)?$/.test(c)) return "botch";
  let m;
  if ((m = c.match(/^(-?\d+)$/))) return [Number(m[1]), Number(m[1])];
  if ((m = c.match(/^(-?\d+)\s*-\s*(-?\d+)$/)))
    return [Number(m[1]), Number(m[2])];
  if (
    (m = c.match(/^(-?\d+)\s*\+$/)) ||
    (m = c.match(/^(-?\d+) or (more|higher|greater|above)$/))
  )
    return [Number(m[1]), 999];
  if (
    (m = c.match(/^(-?\d+)\s*-$/)) ||
    (m = c.match(/^(-?\d+) or (less|lower|below|fewer)$/))
  )
    return [-999, Number(m[1])];
  return null;
}

/**
 * Rows reduced to letters and digits (paired layouts unfolded into one list), to spot the same table
 * printed twice.
 *
 * @param {string[][]} body Body rows.
 * @param {boolean} paired Whether the rows hold two Roll/Result pairs side by side.
 * @returns {string} Key; equal keys mean the same rows.
 */
function rowsKey(body, paired) {
  const norm = (c) => (c ?? "").toLowerCase().replace(/[^\p{L}\p{N}]+/gu, "");
  const rows = paired
    ? body.flatMap((r) => [r.slice(0, 2), r.slice(2, 4)])
    : body;
  return rows.map((r) => r.map(norm).join("=")).join("|");
}

/**
 * Whether any two numeric ranges share a number: a typo in the book, e.g. "10-12" then "12+".
 *
 * @param {Array<[number, number]|string|null>} ranges Parsed roll cells.
 * @returns {boolean} True on an overlap.
 */
function hasOverlap(ranges) {
  const nums = ranges.filter(Array.isArray).sort((a, b) => a[0] - b[0]);
  for (let k = 1; k < nums.length; k++)
    if (nums[k][0] <= nums[k - 1][1]) return true;
  return false;
}

/**
 * Whether the numeric ranges leave holes between them (thresholds such as 3; 6; 9).
 *
 * @param {Array<[number, number]|string|null>} ranges Parsed roll cells.
 * @returns {boolean} True on a gap.
 */
function hasGaps(ranges) {
  const nums = ranges.filter(Array.isArray).sort((a, b) => a[0] - b[0]);
  for (let k = 1; k < nums.length; k++)
    if (nums[k][0] > nums[k - 1][1] + 1) return true;
  return false;
}

/** First-column headers of a roll column: "Roll", "Die", "Dice", "Result", "Total", "d10", … */
const ROLL_HEADER = /\broll|\bdie\b|\bdice\b|\bresult|\btotal\b|\bd\d+\b/i;
/**
 * First-column headers of lookups keyed on a total or a count, not on a die roll ("Botch Dice",
 * "Succeeds by", "Number of …", "Load", …): such tables are drafted as `reference`.
 */
const REFERENCE_HEADER =
  /botch dice|succeeds? by|margin|number of|\btotal\b|\bload\b|initial roll|modifier/i;

/**
 * Ease-factor lists: every roll cell "N+", or the same value repeated. Drafted as `reference`.
 *
 * @param {string[]} cells Roll-column cells.
 * @returns {boolean} True for a threshold list.
 */
function isThresholdList(cells) {
  const c = cells.map((x) => x.replace(/[*_\s]/g, ""));
  return c.every((x) => /^\d+\+$/.test(x)) || new Set(c).size < c.length;
}

/**
 * Guesses the die from the text before the table and the roll column's header: "stress" or "simple" when
 * either says so, else "<n>d<m>" from a dice expression in the text ("d10" gives "1d10"), else "stress"
 * when there is a botch row.
 *
 * @param {string} context Text before the table.
 * @param {string} header Header of the roll column.
 * @param {Array<[number, number]|string|null>} ranges Parsed roll cells.
 * @returns {string|null} The die, or null if nothing says.
 */
function guessDie(context, header, ranges) {
  if (/stress (die|roll)/i.test(context) || /stress/i.test(header))
    return "stress";
  if (/simple (die|roll)/i.test(context) || /simple/i.test(header))
    return "simple";
  const nd = context.match(/\b(\d*)d(\d+)\b/);
  if (nd) return `${nd[1] || 1}d${nd[2]}`;
  if (ranges.includes("botch")) return "stress";
  return null;
}

/**
 * Guesses the modifier added to the roll, best effort: "stress die + Risk Modifier" gives "Risk Modifier"
 * (the capitalised words after "die +" or "roll plus", past a "the"/"your"/…); text that only talks of
 * adding or modifying gives "Modifier".
 *
 * @param {string} context Text before the table.
 * @returns {string|null} Modifier label, or null for a plain roll.
 */
function guessModifier(context) {
  const m = context.match(
    /\b(?:die|roll)\s*(?:\+|plus)\s*(?:the |your |his |her |its |their )?([A-Z][\w’']*(?: [A-Z][\w’']*| of| \+ [A-Z][\w’']*)*)/,
  );
  if (m) return m[1].trim();
  if (
    /\b(?:die|roll)\s*(?:\+|plus)\b|\badd(?:s|ing)? (?:the|your|his|her|their)\b|\bmodif(?:y|ied|ier)\b/i.test(
      context,
    )
  )
    return "Modifier";
  return null;
}

/**
 * Text of the (up to two) paragraphs right before the table, in the same section (stopping at a heading
 * or another table), cut to its last 400 characters.
 *
 * @param {object[]} tokens markdown-it tokens.
 * @param {number} i Index of the table's `table_open` token.
 * @returns {string} The text.
 */
function contextBefore(tokens, i) {
  const parts = [];
  for (let k = i - 1; k >= 0 && parts.length < 2; k--) {
    const t = tokens[k];
    if (t.type === "heading_open" || t.type === "table_close") break;
    if (t.type === "inline" && tokens[k - 1]?.type === "paragraph_open")
      parts.unshift(plain(t));
  }
  const text = parts.join(" ");
  return text.length > 400 ? `…${text.slice(-400)}` : text;
}

/**
 * The "Lab experimentation" roll tables of arm5e-compendia, to reuse instead of generating new ones, read
 * from the checkout's `unpacked/rolltables`.
 *
 * @param {string|null} compendiaDir arm5e-compendia checkout, or null.
 * @returns {Array<{name: string, uuid: string, starts: string}>} The tables with their range signatures;
 *   empty without a checkout.
 */
function existingTables(compendiaDir) {
  if (!compendiaDir) return [];
  const dir = path.join(compendiaDir, "unpacked/rolltables");
  const docs = fs
    .readdirSync(dir)
    .filter((f) => f.endsWith(".json"))
    .map((f) => readJson(path.join(dir, f)));
  const lab = docs.find(
    (d) => d._key?.startsWith("!folders!") && d.name === "Lab experimentation",
  );
  return docs
    .filter((d) => d._key?.startsWith("!tables!") && d.folder === lab?._id)
    .map((d) => ({
      name: d.name,
      uuid: `Compendium.arm5e-compendia.rolltables.RollTable.${d._id}`,
      starts: signature(d.results.map((r) => r.range)),
    }));
}

/**
 * Range starts of the numeric rows that reach 0 or above, starts clamped at 0, sorted: e.g.
 * "0,5,7,8,9,10,11,12". Used to recognise a book table already in the rolltables pack.
 *
 * @param {Array<[number, number]|string|null>} ranges Ranges; non-arrays ("botch") are skipped.
 * @returns {string} Comma-separated starts.
 */
function signature(ranges) {
  return ranges
    .filter((r) => Array.isArray(r) && r[1] >= 0)
    .map((r) => Math.max(r[0], 0))
    .sort((a, b) => a - b)
    .join(",");
}

/**
 * Finds the dice tables in every enabled book and drafts an entry for each.
 *
 * A table counts when its first header matches `ROLL_HEADER` and at least 70% of its non-empty roll cells
 * parse (`parseRollCell`). A four-column table whose first and third headers are equal is a "paired"
 * layout, with two roll columns. A table is identified by the slug of the heading above it plus its index
 * among the counted tables under that heading. Tables in books whose id contains "core" or ends in "de"
 * are matched against arm5e-compendia's tables by range signature; a table without such a match whose rows
 * equal an earlier one's (any book) gets `duplicateOf`.
 *
 * @param {import("./types.js").BooksConfig} cfg Books config.
 * @param {object} [options]
 * @param {import("markdown-it").default} [options.md] Markdown parser.
 * @param {string|null} [options.compendiaDir] arm5e-compendia checkout, for `existing`.
 * @returns {object[]} Table drafts, in book and document order (the `tables` of config/tables.json).
 */
export function draftTables(
  cfg,
  { md = createMarkdown(), compendiaDir = null } = {},
) {
  const existing = existingTables(compendiaDir);
  const out = [];
  const seen = new Map();
  for (const book of cfg.books.filter((b) => b.enabled)) {
    const parsed = parseBook(readBook(book), book, md);
    const { tokens, headings } = parsed;
    const perHeading = new Map();
    for (let i = 0; i < tokens.length; i++) {
      if (tokens[i].type !== "table_open") continue;
      const { rows } = readTable(tokens, i);
      const [header, ...body] = rows;
      if (!header || !body.length) continue;

      const paired =
        header.length === 4 && header[0] && header[0] === header[2];
      const rollCells = body
        .flatMap((r) => (paired ? [r[0], r[2]] : [r[0]]))
        .filter((c) => c);
      const ranges = rollCells.map((c) => parseRollCell(c ?? ""));
      const parsedShare =
        ranges.filter(Boolean).length / Math.max(rollCells.length, 1);
      if (!ROLL_HEADER.test(header[0]) || parsedShare < 0.7) continue;

      const heading = headings.filter((h) => h.tokenIndex < i).at(-1);
      const anchor = heading?.slug ?? null;
      const index = perHeading.get(anchor) ?? 0;
      perHeading.set(anchor, index + 1);

      const context = contextBefore(tokens, i);
      const reference =
        REFERENCE_HEADER.test(header[0]) || isThresholdList(rollCells);
      const die = reference ? null : guessDie(context, header[0], ranges);
      const modifier = reference ? null : guessModifier(context);
      const name = `${heading?.text ?? book.title}${index ? ` (${index + 1})` : ""}`;
      const match = /core|de$/.test(book.id)
        ? existing.find((e) => e.starts === signature(ranges))
        : null;
      const key = rowsKey(body, paired);
      const duplicateOf = match ? null : seen.get(key);
      if (!seen.has(key)) seen.set(key, { book: book.id, anchor, index });

      const notes = [];
      if (parsedShare < 1) notes.push("some roll cells not understood");
      if (hasOverlap(ranges)) notes.push("ranges overlap (check the book)");
      if (!reference && !die) notes.push("die not stated nearby");
      const grid = header.some((h) => /first die/i.test(h));
      if (grid)
        notes.push(
          "two-dice grid (row = second die, column = first die): needs its own handling",
        );
      else if (header.length > 2 && !paired)
        notes.push(
          `${header.length} columns: extra columns go in the result text`,
        );
      if (match)
        notes.push(`same ranges as "${match.name}" in the rolltables pack`);

      out.push({
        book: book.id,
        anchor,
        index,
        name,
        kind: reference ? "reference" : modifier ? "modifier" : "random",
        roll: reference ? null : { die, ...(modifier ? { modifier } : {}) },
        ...(match ? { existing: match.uuid } : {}),
        ...(duplicateOf ? { duplicateOf } : {}),
        ...(hasGaps(ranges) ? { gaps: true } : {}),
        ...(paired ? { layout: "paired" } : {}),
        columns: header,
        rolls: rollCells.join(" ; "),
        line: tokens[i].map[0] + 1,
        context,
        notes: notes.join("; "),
      });
    }
  }
  return out;
}

/**
 * Writes the drafts to `--out`, unless the file exists and `--force` isn't
 * given (then exits with status 1).
 */
function main() {
  const { out, force, compendia } = parseArgs(process.argv.slice(2), {
    out: { type: "path", default: configPath("tables.json") },
    force: { type: "flag" },
    compendia: { type: "path" },
  });
  if (fs.existsSync(out) && !force) {
    console.error(
      `${path.relative(REPO, out)} exists and may have been edited by hand; pass --force to overwrite.`,
    );
    process.exit(1);
  }
  const tables = draftTables(loadConfig(), { compendiaDir: compendia });
  writeJson(out, { tables });
  const count = (k) => tables.filter((t) => t.kind === k).length;
  console.log(
    `${tables.length} tables (${count("random")} random, ${count("modifier")} modifier, ${count("reference")} reference) -> ${out}`,
  );
}

if (isMain(import.meta.url)) main();
