/**
 * Parses a book's Markdown into markdown-it tokens plus its structure: every heading with its GitHub slug,
 * the split into Foundry journal pages, and where each printed-page marker belongs.
 *
 * @module lib/parse
 */
import MarkdownIt from "markdown-it";
import { Slugger } from "./slug.js";

/** @typedef {import("../types.js").Book} Book */

/**
 * A heading of the book, in document order.
 *
 * @typedef {object} Heading
 * @property {number} tokenIndex Index of its `heading_open` token.
 * @property {number} level 1 for `#`, 2 for `##`, …
 * @property {string} text Plain text, as GitHub's textContent would see it.
 * @property {string} slug GitHub slug, de-duplicated across the book.
 * @property {boolean} topLevel False when nested in a blockquote or list (an insert).
 */

/**
 * One Foundry journal page of the book: a token range.
 *
 * @typedef {object} Page
 * @property {"summary"|"chapter"|"section"} kind Summary (everything before the first chapter), chapter, or
 *   section (an indented sub-page).
 * @property {string} name Page name: "Summary", or the heading text.
 * @property {string} slug Slug of the heading that starts it (the book title for the summary).
 * @property {number} headingLevel Markdown level of that heading.
 * @property {number} titleLevel Foundry page title level: 2 for sections, else 1.
 * @property {number} start First token index.
 * @property {number} end Token index after the last.
 * @property {number} headingTokenIndex Index of the starting heading's `heading_open` token.
 * @property {number} shift Levels to subtract from headings inside the page, so the shallowest one becomes
 *   `<h2>`: 0 for the summary, else `(sectionLevel ?? chapterLevel) - 1`.
 * @property {Array<[number, number]>} drops `[start, end)` token ranges in the page to leave out
 *   (`frontMatter.drop` sections).
 */

/**
 * A printed-page anchor (`<a id="page-N"></a>`) and the heading a `#page-N` link should go to.
 *
 * @typedef {object} PageMarker
 * @property {string} anchor The anchor id, e.g. "page-41".
 * @property {number} tokenIndex Index of the token that holds it.
 * @property {string|null} headingSlug Slug of the heading it belongs to, or null if none.
 * @property {Page} page The page the link should open.
 */

/**
 * What `parseBook` returns.
 *
 * @typedef {object} ParsedBook
 * @property {object[]} tokens markdown-it tokens of the whole book.
 * @property {Heading[]} headings Every heading, including those in blockquotes.
 * @property {Page[]} pages Pages in order; together they cover every token.
 * @property {PageMarker[]} pageMarkers Every page marker, in document order.
 */

/**
 * Markdown parser configured for the books: raw HTML (`<br>`, `<a id>`, `<ins>`) passes through; no
 * linkify, no typographer.
 *
 * @returns {import("markdown-it").default} The parser.
 */
export function createMarkdown() {
  return new MarkdownIt({ html: true, linkify: false, typographer: false });
}

/** Printed-page anchor, e.g. `<a id="page-41"></a>`; group 1 is the id ("page-41"). */
const PAGE_MARKER = /<a id="(page-[^"]+)"><\/a>/g;

/**
 * Plain text of a heading's inline token (text and inline code only), as GitHub's textContent would see
 * it, so the slug matches GitHub's.
 *
 * @param {object} inline The `inline` token after `heading_open`.
 * @returns {string} Trimmed text.
 */
function inlineText(inline) {
  return (inline.children ?? [])
    .filter((t) => t.type === "text" || t.type === "code_inline")
    .map((t) => t.content)
    .join("")
    .trim();
}

/**
 * Parses a book into tokens plus the structure needed to split it into Foundry pages. Every heading is
 * slugged, including those inside blockquotes (inserts), because GitHub slugs them too and the
 * de-duplication suffixes depend on them.
 *
 * @param {string} src Markdown source of the whole book.
 * @param {Book} settings The book, with resolved `split` and `frontMatter` settings.
 * @param {import("markdown-it").default} [md] Markdown parser.
 * @returns {ParsedBook} Tokens, headings, pages and page markers.
 * @throws {Error} When the book has no top-level H1 title.
 */
export function parseBook(src, settings, md = createMarkdown()) {
  const tokens = md.parse(src, {});
  const slugger = new Slugger();

  const headings = [];
  for (let i = 0; i < tokens.length; i++) {
    const t = tokens[i];
    if (t.type !== "heading_open") continue;
    const text = inlineText(tokens[i + 1]);
    headings.push({
      tokenIndex: i,
      level: Number(t.tag.slice(1)),
      text,
      slug: slugger.slug(text),
      topLevel: t.level === 0,
    });
  }

  const pages = splitPages(tokens, headings, settings);
  const pageMarkers = findPageMarkers(tokens, headings, pages);
  return { tokens, headings, pages, pageMarkers };
}

/**
 * Decides which top-level headings start a new Foundry page:
 * - the first top-level H1 is the book title; everything before the first chapter is the "Summary" page;
 * - a heading at `chapterLevel` or above starts a chapter page;
 * - once in the chapters, a heading at exactly `sectionLevel` starts a section page (none if null);
 * - before the first chapter, headings named in `frontMatter.sections` stay in the summary instead of
 *   starting a chapter (needed when `chapterLevel` is 2; ignored when it is 1);
 * - before the first chapter, a heading named in `frontMatter.drop` (that doesn't start a page) is left
 *   out with its content, up to the next top-level heading of the same level or shallower, or the end.
 *
 * @param {object[]} tokens markdown-it tokens.
 * @param {Heading[]} headings Every heading.
 * @param {Book} settings The book's settings.
 * @returns {Page[]} The pages, with `shift` and `drops` set.
 * @throws {Error} When there is no top-level H1.
 */
function splitPages(tokens, headings, settings) {
  const { chapterLevel, sectionLevel } = settings.split;
  const frontSections = new Set(settings.frontMatter.sections);
  const dropNames = new Set(settings.frontMatter.drop);
  const top = headings.filter((h) => h.topLevel);
  const title = top.find((h) => h.level === 1);
  if (!title) throw new Error("No H1 title found");

  const pages = [];
  const drops = [];
  let current = {
    kind: "summary",
    name: "Summary",
    slug: title.slug,
    headingLevel: 1,
    titleLevel: 1,
    start: 0,
    headingTokenIndex: title.tokenIndex,
  };
  let inChapters = false;
  let dropping = null;

  for (const h of top) {
    if (h === title) continue;
    if (dropping && h.level <= dropping.level) {
      drops.push([dropping.start, h.tokenIndex]);
      dropping = null;
    }

    let kind = null;
    if (h.level <= chapterLevel) {
      if (inChapters || chapterLevel === 1 || !frontSections.has(h.text))
        kind = "chapter";
    } else if (
      inChapters &&
      sectionLevel !== null &&
      h.level === sectionLevel
    ) {
      kind = "section";
    }

    if (!kind) {
      if (!inChapters && !dropping && dropNames.has(h.text)) {
        dropping = { level: h.level, start: h.tokenIndex };
      }
      continue;
    }

    inChapters = true;
    current.end = h.tokenIndex;
    pages.push(current);
    current = {
      kind,
      name: h.text,
      slug: h.slug,
      headingLevel: h.level,
      titleLevel: kind === "section" ? 2 : 1,
      start: h.tokenIndex,
      headingTokenIndex: h.tokenIndex,
    };
  }
  if (dropping) drops.push([dropping.start, tokens.length]);
  current.end = tokens.length;
  pages.push(current);

  const splitDepth = sectionLevel ?? chapterLevel;
  for (const p of pages) {
    p.shift = p.kind === "summary" ? 0 : splitDepth - 1;
    p.drops = drops.filter(([s]) => s >= p.start && s < p.end);
  }
  return pages;
}

/**
 * Finds the `<a id="page-N">` markers (in HTML blocks and inline HTML) and works out which heading each
 * belongs to. Foundry can only scroll to headings, so a `#page-N` link goes to:
 * - the heading right after the marker, if only other markers, comments and open/close tokens (such as
 *   blockquote wrappers) sit between them: the printed page starts with that heading;
 * - otherwise the nearest heading before the marker.
 *
 * A marker belongs to the page it sits in, unless its heading starts a page: then to that page (a marker
 * just before a chapter heading opens the chapter, not the end of the page before).
 *
 * @param {object[]} tokens markdown-it tokens.
 * @param {Heading[]} headings Every heading.
 * @param {Page[]} pages The pages.
 * @returns {PageMarker[]} The markers, in document order.
 */
function findPageMarkers(tokens, headings, pages) {
  const markers = [];
  const headingAt = new Map(headings.map((h) => [h.tokenIndex, h]));

  for (let i = 0; i < tokens.length; i++) {
    const t = tokens[i];
    const html =
      t.type === "html_block"
        ? t.content
        : t.type === "inline"
          ? (t.children ?? [])
              .filter((c) => c.type === "html_inline")
              .map((c) => c.content)
              .join("")
          : "";
    for (const m of html.matchAll(PAGE_MARKER))
      markers.push({ anchor: m[1], tokenIndex: i });
  }

  for (const marker of markers) {
    let heading = null;
    for (let j = marker.tokenIndex + 1; j < tokens.length; j++) {
      const t = tokens[j];
      if (headingAt.has(j)) {
        heading = headingAt.get(j);
        break;
      }
      if (t.type === "html_block" && isMarkerOrComment(t.content)) continue;
      if (t.type.endsWith("_close") || t.type.endsWith("_open")) continue;
      break;
    }
    if (!heading) {
      for (let k = headings.length - 1; k >= 0; k--) {
        if (headings[k].tokenIndex < marker.tokenIndex) {
          heading = headings[k];
          break;
        }
      }
    }
    marker.headingSlug = heading?.slug ?? null;
    marker.page = pages.find(
      (p) => marker.tokenIndex >= p.start && marker.tokenIndex < p.end,
    );
    if (heading) {
      const owner = pages.find(
        (p) => p.headingTokenIndex === heading.tokenIndex,
      );
      if (owner) marker.page = owner;
    }
  }
  return markers;
}

/**
 * Whether an HTML block holds only comments and/or page markers (whitespace aside), e.g.
 * `<!-- p. 41 --><a id="page-41"></a>`.
 *
 * @param {string} html The block's HTML.
 * @returns {boolean} True if there is nothing else in it.
 */
export function isMarkerOrComment(html) {
  return /^(\s*(<!--[\s\S]*?-->|<a id="page-[^"]+"><\/a>))+\s*$/.test(html);
}
