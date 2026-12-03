#!/usr/bin/env node
/**
 * Extracts one kind of game material from the books into JSON, with a Markdown report for review.
 *
 *     node tools/extract.js <spells|guidelines|virtues|abilities> [--book <id>]... [--compendia <dir>] [--out <dir>]
 *
 *     --book       Extract only from this book (repeatable; default: every enabled book). Either way, only
 *                  books of the kind's editions are read.
 *     --compendia  arm5e-compendia checkout to compare the records with in the report (default: none, no
 *                  comparison).
 *     --out        Output directory (default: build/extract). Writes <kind>.json (the records, after
 *                  corrections and precedence) and <kind>-report.md.
 *
 * @module extract
 */
import fs from "node:fs";
import path from "node:path";
import { createMarkdown } from "./lib/parse.js";
import { parseArgs } from "./lib/cli.js";
import { loadConfig, writeJson } from "./lib/config.js";
import { BUILD_DIR } from "./lib/paths.js";
import { EXTRACTABLE } from "./kinds/registry.js";
import { extractRecords } from "./kinds/extract.js";

/** Usage line, listing the extractable kinds; shown on a bad or missing kind. */
const USAGE = `extract.js <${EXTRACTABLE.map((k) => k.name).join("|")}> [--book <id>]... [--compendia <dir>] [--out <dir>]`;
const args = parseArgs(
  process.argv.slice(2),
  {
    book: { type: "list", key: "books" },
    compendia: { type: "path" },
    out: { type: "path", default: path.join(BUILD_DIR, "extract") },
  },
  { positional: ["kind"], usage: USAGE },
);
const kind = EXTRACTABLE.find((k) => k.name === args.kind);
if (!kind) throw new Error(`Usage: ${USAGE}`);
const cfg = loadConfig();
const { records, perBook, resolved } = extractRecords(
  kind,
  cfg,
  createMarkdown(),
  args.books,
);
fs.mkdirSync(args.out, { recursive: true });
const json = path.join(args.out, `${args.kind}.json`);
writeJson(json, records);
const report = path.join(args.out, `${args.kind}-report.md`);
fs.writeFileSync(
  report,
  kind.report({ records, perBook, compendia: args.compendia, cfg, resolved }),
);
console.log(
  `${records.length} ${args.kind} from ${perBook.length} book(s) -> ${json}\nreport: ${report}`,
);
