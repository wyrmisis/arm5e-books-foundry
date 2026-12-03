#!/usr/bin/env node
/**
 * Converts the books into unpacked JournalEntry JSON (one entry per book, in edition folders), for trial
 * runs and reports. tools/build.js does its own conversion while building the modules.
 *
 *     node tools/convert.js [--out <dir>] [--book <id>]... [--report] [--issues <file>]
 *
 *     --out     Output directory (default: build/unpacked/books). Files this converter wrote there before
 *               are removed first.
 *     --book    Convert only this book id (repeatable), instead of the enabled books.
 *     --report  Print a summary per book (pages, largest pages, anchor checks, link counts).
 *     --issues  Write a Markdown report of mislinked book citations (for the books' maintainers) to this
 *               file (default: none).
 *
 * Every configured book is parsed to resolve cross-book links; only the output books (enabled, or the
 * `--book` list) become link targets.
 *
 * @module convert
 */
import fs from "node:fs";
import path from "node:path";
import { createMarkdown } from "./lib/parse.js";
import { buildIndex, convertBook } from "./journal/convert.js";
import { buildFolder } from "./journal/emit.js";
import { fileName, MODULE_SCOPE } from "./lib/foundry.js";
import { isMain, parseArgs } from "./lib/cli.js";
import { loadConfig, readBook, readJson, writeJson } from "./lib/config.js";
import { BUILD_DIR } from "./lib/paths.js";

/** @typedef {import("./lib/parse.js").ParsedBook} ParsedBook */

/** Command-line options; see the file header. */
const OPTIONS = {
  out: { type: "path", default: path.join(BUILD_DIR, "unpacked/books") },
  book: { type: "list", key: "books" },
  report: { type: "flag" },
  issues: { type: "path" },
};

/**
 * Checks a book's own `](#anchor)` links against its heading slugs and page markers.
 *
 * @param {string} src The book's Markdown.
 * @param {ParsedBook} parsed The parsed book.
 * @returns {{total: number, missing: Map<string, number>}} Number of anchor links, and unmatched anchor ->
 *   times used.
 */
function checkInternalAnchors(src, parsed) {
  const known = new Set([
    ...parsed.headings.map((h) => h.slug),
    ...parsed.pageMarkers.map((m) => m.anchor),
  ]);
  const missing = new Map();
  let total = 0;
  for (const m of src.matchAll(/\]\(#([^)\s]+)\)/g)) {
    total++;
    if (!known.has(m[1])) missing.set(m[1], (missing.get(m[1]) ?? 0) + 1);
  }
  return { total, missing };
}

/**
 * Removes the JSON files this converter generated earlier (flagged with a book or `generated`), so renamed
 * or removed books don't linger. Other files are kept.
 *
 * @param {string} dir Output directory; may not exist.
 */
function cleanOutput(dir) {
  if (!fs.existsSync(dir)) return;
  for (const f of fs.readdirSync(dir)) {
    if (!f.endsWith(".json")) continue;
    const doc = readJson(path.join(dir, f));
    const ours = doc.flags?.[MODULE_SCOPE];
    if (ours?.book || ours?.generated) fs.rmSync(path.join(dir, f));
  }
}

/**
 * Converts the selected books: writes one folder per edition (sorted in `config/books.json` folder order)
 * and one JournalEntry per book, then the optional reports.
 *
 * @throws {Error} When no book is selected, or on an unknown argument.
 */
function main() {
  const args = parseArgs(process.argv.slice(2), OPTIONS);
  const cfg = loadConfig();
  for (const b of cfg.books)
    b.enabled = args.books.length ? args.books.includes(b.id) : b.enabled;
  const selected = cfg.books.filter((b) => b.enabled);
  if (!selected.length) throw new Error("No books selected");

  const folders = new Map();
  for (const name of new Set(selected.map((b) => b.folder))) {
    folders.set(
      name,
      buildFolder(name, (cfg.folders.indexOf(name) + 1) * 1000),
    );
  }

  fs.mkdirSync(args.out, { recursive: true });
  cleanOutput(args.out);
  const write = (doc) => writeJson(path.join(args.out, fileName(doc)), doc);
  for (const folder of folders.values()) write(folder);

  const md = createMarkdown();
  const { index, parsed } = buildIndex(cfg, md);
  const totals = {};
  for (const book of selected) {
    const { entry, linkCounts } = convertBook(
      book,
      folders.get(book.folder)._id,
      { md, index, parsed },
    );
    write(entry);
    for (const [k, n] of Object.entries(linkCounts))
      totals[k] = (totals[k] ?? 0) + n;
    if (args.report)
      report(book, entry, parsed.get(book.id), readBook(book), linkCounts);
  }
  if (args.report) console.log(`\nLinks, all books: ${JSON.stringify(totals)}`);
  if (args.issues) {
    fs.writeFileSync(args.issues, citationReport(index.citations, cfg));
    console.log(
      `Wrote ${index.citations.length} citation issue(s) to ${args.issues}`,
    );
  }
  console.log(
    `Wrote ${selected.length} book(s) and ${folders.size} folder(s) to ${args.out}`,
  );
}

/**
 * Markdown report of book citations whose links pointed at the wrong book, grouped by file, with the
 * action taken for each (retargeted, unlinked, unresolved).
 *
 * @param {object[]} citations `LinkIndex.citations`.
 * @param {import("./types.js").BooksConfig} cfg Books config, for book titles.
 * @returns {string} The report.
 */
function citationReport(citations, cfg) {
  const title = (id) => cfg.books.find((b) => b.id === id)?.title ?? id;
  const cell = (s) =>
    String(s ?? "")
      .replace(/\|/g, "\\|")
      .replace(/\n/g, " ");
  const count = (a) => citations.filter((c) => c.action.startsWith(a)).length;
  const lines = [
    "# Mislinked Book Citations",
    "",
    "Generated by `tools/convert.js --issues`. In these places the text cites another book",
    "(for example *Houses of Hermes: True Lineages*, page 41), but the link points at that page number",
    "in the **current** book (`#page-41`).",
    "",
    "Actions taken in the Foundry compendium:",
    "",
    `- **retargeted** (${count("retargeted")}): the cited book is in the collection; the link now goes to its page.`,
    `- **unlinked** (${count("unlinked")}): the cited book is not in the collection; the link was removed, the text kept.`,
    `- **unresolved** (${count("unresolved")}): italic text before an in-book page link that matched no known book, and the`,
    "  linked page doesn't mention it. Left unchanged; may be a citation, may be fine.",
    "",
    "Line numbers refer to the start of the paragraph (or table row) in the reviewed Markdown file.",
    "",
  ];
  const byFile = Map.groupBy(citations, (c) => c.file);
  for (const [file, items] of [...byFile].sort()) {
    lines.push(
      `## ${path.basename(file, ".md")}`,
      "",
      "| Line | Cited as | Link | Action |",
      "| --- | --- | --- | --- |",
    );
    for (const c of items) {
      const action =
        c.action === "retargeted"
          ? `retargeted → ${title(c.target)}`
          : c.action;
      lines.push(
        `| ${c.line ?? ""} | *${cell(c.cited)}* | [${cell(c.label)}](${c.href}) | ${action} |`,
      );
    }
    lines.push("");
  }
  return lines.join("\n");
}

/**
 * Prints one book's `--report` summary: page counts by kind, the three largest pages, unmatched in-book
 * anchors (the first ten), page markers without a heading, and link counts.
 *
 * @param {import("./types.js").Book} book The book.
 * @param {object} entry Its JournalEntry document.
 * @param {ParsedBook} parsed The parsed book.
 * @param {string} src The book's Markdown.
 * @param {Object<string, number>} linkCounts Links made, by kind.
 */
function report(book, entry, parsed, src, linkCounts) {
  const kb = (s) => (Buffer.byteLength(s) / 1024).toFixed(1);
  const counts = entry.pages.reduce(
    (acc, p) => (
      (acc[p.flags[MODULE_SCOPE].kind] =
        (acc[p.flags[MODULE_SCOPE].kind] ?? 0) + 1),
      acc
    ),
    {},
  );
  console.log(
    `\n== ${book.title} (${book.id}) — ${entry.pages.length} pages ${JSON.stringify(counts)}`,
  );
  const largest = [...entry.pages]
    .sort((a, b) => b.text.content.length - a.text.content.length)
    .slice(0, 3);
  console.log(
    `   largest pages: ${largest.map((p) => `"${p.name}" ${kb(p.text.content)} KB`).join(", ")}`,
  );
  const { total, missing } = checkInternalAnchors(src, parsed);
  const missingCount = [...missing.values()].reduce((a, b) => a + b, 0);
  console.log(`   in-book #anchor links: ${total}, unmatched: ${missingCount}`);
  for (const [a, n] of [...missing].slice(0, 10))
    console.log(`     ✗ #${a} (${n}×)`);
  const unmapped = parsed.pageMarkers.filter((m) => !m.headingSlug);
  console.log(
    `   page markers: ${parsed.pageMarkers.length}, without a heading: ${unmapped.length}`,
  );
  console.log(`   links: ${JSON.stringify(linkCounts)}`);
}

if (isMain(import.meta.url)) main();
