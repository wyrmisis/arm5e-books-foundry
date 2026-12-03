/**
 * Line-level context for the extractors: which headings, chapter and printed page a line of a book's
 * Markdown sits under, and helpers that clean book lines and spans for matching and rendering.
 *
 * @module kinds/context
 */
import { parseBook } from "../lib/parse.js";
import { renderText, unquote } from "../lib/text.js";
import { indexKey } from "./arm5e.js";

/**
 * @typedef {object} HeadingAt
 * @property {number} tokenIndex Index of its `heading_open` token.
 * @property {number} level Heading level, 1-6.
 * @property {string} text Heading text.
 * @property {string} slug Its anchor.
 * @property {boolean} topLevel Not inside a blockquote or list.
 * @property {number} line 0-based source line (from markdown-it's token map).
 */

/** A page marker the converter leaves in the Markdown: `<a id="page-41"></a>` -> "41". */
const PAGE_MARKER = /<a id="page-([^"]+)"><\/a>/g;

/** One book's lines, headings and page markers, for looking up where a line sits. */
export class BookContext {
  /**
   * Parses the book once; headings are sorted by source line.
   *
   * @param {import("../types.js").Book} book Book config entry.
   * @param {string} src The book's Markdown.
   * @param {import("markdown-it").default} md Markdown parser.
   */
  constructor(book, src, md) {
    this.book = book;
    this.lines = src.split("\n");
    const parsed = parseBook(src, book, md);
    this.headings = parsed.headings
      .map((h) => ({ ...h, line: parsed.tokens[h.tokenIndex].map[0] }))
      .sort((a, b) => a.line - b.line);
    this.pages = [];
    this.lines.forEach((l, i) => {
      for (const m of l.matchAll(PAGE_MARKER))
        this.pages.push({ line: i, page: m[1] });
    });
  }

  /**
   * The heading that starts on a line.
   *
   * @param {number} line 0-based line.
   * @returns {HeadingAt|null} The heading, or null.
   */
  headingOn(line) {
    return this.headings.find((h) => h.line === line) ?? null;
  }

  /**
   * The nearest heading at or before a line, and the nearest one of each level still in force (a heading
   * closes every deeper level above it).
   *
   * @param {number} line 0-based line.
   * @returns {{nearest: HeadingAt|null, byLevel: Object<number, HeadingAt>}} The headings.
   */
  headingsAbove(line) {
    const byLevel = {};
    let nearest = null;
    for (const h of this.headings) {
      if (h.line > line) break;
      nearest = h;
      byLevel[h.level] = h;
      for (let deeper = h.level + 1; deeper <= 6; deeper++)
        delete byLevel[deeper];
    }
    return { nearest, byLevel };
  }

  /**
   * The chapter a line is in: the level-1 heading above it, else the level-2 one, skipping a heading that
   * is just the book's title.
   *
   * @param {number} line 0-based line.
   * @returns {string|null} The chapter heading's text, or null.
   */
  chapterAt(line) {
    const above = this.headingsAbove(line).byLevel;
    return (
      [above[1], above[2]].find(
        (h) => h && indexKey(h.text) !== indexKey(this.book.title),
      )?.text ?? null
    );
  }

  /**
   * The printed page a line is on: the last page marker at or before it.
   *
   * @param {number} line 0-based line.
   * @returns {string|null} The page as marked ("41"), or null before the first marker.
   */
  pageAt(line) {
    let page = null;
    for (const p of this.pages) {
      if (p.line > line) break;
      page = p.page;
    }
    return page;
  }
}

/**
 * One book line for matching: blockquote markers, HTML comments and page markers removed, trimmed. Page
 * markers and comments thus count as blank lines.
 *
 * @param {string} line A line of Markdown.
 * @returns {string} The cleaned line.
 */
export function cleanLine(line) {
  return unquote(line)
    .replace(/<!--[\s\S]*?-->|<a id="page-[^"]+"><\/a>/g, "")
    .trim();
}

/**
 * A span of book text for verbatim comparison: each line unquoted, comments and page markers removed,
 * whitespace collapsed to single spaces. Markup is kept.
 *
 * @param {string} t One or more lines of Markdown.
 * @returns {string} The span on one line.
 */
export function rawSpan(t) {
  return t
    .split("\n")
    .map(unquote)
    .join("\n")
    .replace(/<!--[\s\S]*?-->|<a id="page-[^"]+"><\/a>/g, "")
    .replace(/\s+/g, " ")
    .trim();
}

/**
 * A span of book text as plain words for loose comparison: `rawSpan`, then links reduced to their text,
 * HTML tags, `*`, `_` and backslashes removed, lower case.
 *
 * @param {string} t One or more lines of Markdown.
 * @param {object} [options] Options.
 * @param {boolean} [options.stripHashes=false] Remove `#` too.
 * @returns {string} The plain span.
 */
export function plainSpan(t, { stripHashes = false } = {}) {
  return rawSpan(t)
    .replace(
      /\[([^\]]*)\]\(<[^>]*>\)|\[([^\]]*)\]\([^)\s]*\)/g,
      (_, a, b) => a ?? b ?? "",
    )
    .replace(/<[^>]+>/g, " ")
    .replace(stripHashes ? /[*_\\#]/g : /[*_\\]/g, "")
    .replace(/\s+/g, " ")
    .trim()
    .toLowerCase();
}

/**
 * Book text -> HTML for an Item description: each line unquoted and stripped of a leading list bullet
 * (`-`, `+`) or heading marker, then rendered with links reduced to their text.
 *
 * @param {import("markdown-it").default} md Markdown parser.
 * @param {string} text Lines of Markdown.
 * @returns {string} HTML.
 */
export function renderDescription(md, text) {
  return renderText(
    md,
    text
      .split("\n")
      .map((l) => unquote(l).replace(/^\s*[-+]\s+|^#{1,6}\s+/, ""))
      .join("\n"),
  );
}
