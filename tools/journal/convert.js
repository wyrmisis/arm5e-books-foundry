/**
 * Converts books to JournalEntries: parses every configured book into a corpus-wide link index, then renders
 * one book's pages with its links rewritten. Used by `tools/convert.js` and the module build.
 *
 * @module journal/convert
 */
import { readBook } from "../lib/config.js";
import { createMarkdown, parseBook } from "../lib/parse.js";
import { buildEntry } from "./emit.js";
import { LinkIndex } from "./links.js";
import { renderPage } from "./render.js";

/** @typedef {import("../lib/parse.js").ParsedBook} ParsedBook */

/**
 * Parses every configured book (enabled or not) and builds the corpus-wide link index. A book that can't be
 * read or parsed is skipped with a warning; links to it are then unwrapped to plain text.
 *
 * @param {import("../types.js").BooksConfig} cfg Books config.
 * @param {import("markdown-it").default} [md] Markdown parser.
 * @returns {{index: import("./links.js").LinkIndex, parsed: Map<string, ParsedBook>}}
 *   The index, and book id -> its `parseBook` result.
 */
export function buildIndex(cfg, md = createMarkdown()) {
  const index = new LinkIndex(cfg);
  const parsed = new Map();
  for (const book of cfg.books) {
    try {
      const src = readBook(book);
      const p = parseBook(src, book, md);
      parsed.set(book.id, p);
      index.addBook(book, p, src);
    } catch (err) {
      console.warn(`! ${book.id}: not indexed (${err.message})`);
    }
  }
  return { index, parsed };
}

/**
 * Converts one book to a JournalEntry. Without `ctx.index`, links are left as they are.
 *
 * @param {import("../types.js").Book} book The book.
 * @param {string|null} folderId Id of the folder to put the entry in, or null.
 * @param {import("../types.js").ConvertContext} [ctx] Parser, link index, parsed books and Item link targets;
 *   the book is parsed here when `ctx.parsed` doesn't have it.
 * @returns {{entry: import("../types.js").FoundryDoc, parsed: ParsedBook,
 *   linkCounts: Object<string, number>}} The JournalEntry, the parsed book, and how many links resolved
 *   each way (the `resolve` kinds, plus Item links), for the reports.
 */
export function convertBook(book, folderId, ctx = {}) {
  const md = ctx.md ?? createMarkdown();
  const parsed =
    ctx.parsed?.get(book.id) ?? parseBook(readBook(book), book, md);
  const linkCounts = {};
  const links = ctx.index
    ? {
        book,
        index: ctx.index,
        count: (kind) => (linkCounts[kind] = (linkCounts[kind] ?? 0) + 1),
      }
    : null;
  const rendered = parsed.pages.map((page) => ({
    page,
    html: renderPage(md, parsed.tokens, parsed.headings, page, links, {
      vfList: ctx.vfList,
      items: ctx.items,
    }),
  }));
  return { entry: buildEntry(book, rendered, folderId), parsed, linkCounts };
}
