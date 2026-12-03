/**
 * Runs one kind's extractor over the books: shared by `tools/extract.js` (records and reports) and the
 * kinds' `plan` (what the build ships). Applies `config/corrections.json` and the kind's precedence step.
 *
 * @module kinds/extract
 */
import { readBook, loadCorrections } from "../lib/config.js";
import { unquote } from "../lib/text.js";
import { BookContext } from "./context.js";
import { indexKey } from "./arm5e.js";

/**
 * Finds where a name is first mentioned in a book, for precedence steps that need a spot in a book that
 * gives no write-up of its own (a spell only listed in a stat block). A line matches when its unquoted text,
 * cut at the first "(" or ":", has an index key ending with the name's. Books are parsed on first use and
 * cached.
 *
 * @param {import("../types.js").BooksConfig} cfg Books config.
 * @param {import("markdown-it").default} md Markdown parser.
 * @returns {(bookId: string, name: string) => {anchor: string|null, line: number}|null} The nearest
 *   heading's anchor and the 1-based line, or null when the book or the name isn't found.
 */
function locator(cfg, md) {
  const contexts = new Map();
  return (bookId, name) => {
    const book = cfg.books.find((b) => b.id === bookId);
    if (!book) return null;
    if (!contexts.has(bookId))
      contexts.set(bookId, new BookContext(book, readBook(book), md));
    const ctx = contexts.get(bookId);
    const key = indexKey(name);
    const i = ctx.lines.findIndex((l) =>
      indexKey(unquote(l).replace(/\(.*$|:.*$/, "")).endsWith(key),
    );
    if (i < 0) return null;
    return { anchor: ctx.headingsAbove(i).nearest?.slug ?? null, line: i + 1 };
  };
}

/**
 * Extracts one kind from every enabled book of the kind's editions (or only the books in `only`, enabled
 * or not, still limited to those editions), then applies the kind's corrections and precedence steps to
 * all the records together.
 *
 * @param {import("../types.js").Kind} kind An extractable kind (one with a `source`).
 * @param {import("../types.js").BooksConfig} cfg Books config.
 * @param {import("markdown-it").default} md Markdown parser.
 * @param {string[]} [only=[]] Book ids to extract instead of the enabled books.
 * @returns {import("../types.js").ExtractResult} Records, per-book counts and the precedence step's result.
 */
export function extractRecords(kind, cfg, md, only = []) {
  const { extract, editions, correct, precedence } = kind.source;
  const books = cfg.books.filter(
    (b) =>
      (only.length ? only.includes(b.id) : b.enabled) &&
      (!editions || editions.includes(b.folder)),
  );
  const records = [];
  const perBook = [];
  for (const book of books) {
    const {
      [kind.name]: found,
      unnamed,
      effects = [],
    } = extract(book, readBook(book), md);
    records.push(...found);
    perBook.push({
      book,
      count: found.length,
      issues: found.filter((r) => r.issues.length).length,
      unnamed: unnamed.length,
      effects: effects.length,
    });
  }
  correct?.(records, loadCorrections());
  const resolved = precedence
    ? precedence(records, cfg, { locate: locator(cfg, md) })
    : null;
  return { records, perBook, resolved };
}

/**
 * Note for a record field set by `config/corrections.json`: "was flaw; virtue per config/corrections.json".
 *
 * @param {string|null} was The value before, if any.
 * @param {string} now The value from the corrections file.
 * @returns {string} The note.
 */
export function correctionNote(was, now) {
  return `${was ? `was ${was}; ` : ""}${now} per config/corrections.json`;
}
