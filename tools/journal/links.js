/**
 * Book links: a corpus-wide index of every book's anchors, and the rewriting of Markdown links into
 * `@ArsBook` enricher text (see src/ars-book.js). Links to a book with a fallback (ArM5 and the Definitive
 * Edition, `fallbacks` in `config/books.json`) also name the same heading in the fallback book.
 *
 * The books link printed pages as `#page-N`, after the `<a id="page-N"></a>` markers in the text; these resolve
 * to the heading right after the marker, else the heading before it. Some books cite another book's page but
 * link this book's page marker ("*Houses of Hermes: True Lineages*, [page 41](#page-41)"). Italic text right
 * before an in-book page link is matched against book titles: a citation of another book in the collection is
 * retargeted to that book; one of a book outside it (`externalTitles`) or of a book not enabled is unlinked;
 * one that names no other book, when the linked page doesn't mention it either, is left alone but recorded as
 * unresolved. All of these go in `LinkIndex#citations` for the issues report of `tools/convert.js`.
 *
 * @module journal/links
 */
import path from "node:path";
import { stableId, pageKey } from "../lib/ids.js";

/** @typedef {import("../types.js").Book} Book */
/** @typedef {import("../lib/parse.js").ParsedBook} ParsedBook */

/**
 * Where an anchor is in its book.
 *
 * @typedef {object} AnchorTarget
 * @property {string} pageSlug Slug of the page it is on.
 * @property {string|null} headingSlug Heading to scroll to, or null for the page itself.
 * @property {string|null} printed Printed page number, or null before the first page marker.
 */

/**
 * An `@ArsBook` target.
 *
 * @typedef {object} ArsBookRef
 * @property {string} book Book id.
 * @property {string} [page] JournalEntryPage id; absent for the whole book.
 * @property {string|null} [anchor] Heading slug.
 * @property {string|null} [printed] Printed page number.
 */

/**
 * What `LinkIndex#resolve` returns.
 *
 * @typedef {object} LinkResolution
 * @property {string} kind How the link resolved (see `LinkIndex#resolve`).
 * @property {ArsBookRef} [ref] The target, when the link can be rewritten.
 * @property {ArsBookRef|null} [alt] The same place in a fallback book, if any.
 * @property {string} [book] Id of the target book.
 * @property {string} [title] Title of the target book, when it is another book than the one linking.
 */

/**
 * A citation fix or suspicious page link, for the issues report.
 *
 * @typedef {object} CitationRecord
 * @property {string} file The citing book's Markdown file.
 * @property {number|null} line 1-based line of the paragraph or table row.
 * @property {string} cited The italic text.
 * @property {string} label The link's text.
 * @property {string} href The link's href.
 * @property {string} action "retargeted", "unlinked", "unlinked (book not enabled)" or "unresolved".
 * @property {string|null} target Id of the book it resolved to, if any.
 */

/**
 * Indexes every anchor of one parsed book: heading slugs and `page-N` markers. Headings in dropped
 * front-matter sections (e.g. Contents) are left out.
 *
 * `headingSlug` is null when the anchor is its page's own heading: the link then targets the page itself,
 * with no fragment. A page marker resolves to the heading it belongs to (see `parseBook`), or to the page alone
 * when that is the page's own heading or a dropped one. `printed` is the printed page number the anchor is on,
 * from the last `page-N` marker at or before it.
 *
 * @param {ParsedBook} parsed The book, from `parseBook`.
 * @returns {Map<string, AnchorTarget>} Anchor -> where it is.
 */
export function indexBookAnchors(parsed) {
  const anchors = new Map();
  const pageOf = (tokenIndex) =>
    parsed.pages.find((p) => tokenIndex >= p.start && tokenIndex < p.end);
  const dropped = droppedAnchors(parsed);
  const markers = [...parsed.pageMarkers].sort(
    (a, b) => a.tokenIndex - b.tokenIndex,
  );
  const printedAt = (tokenIndex) => {
    let found = null;
    for (const m of markers)
      if (m.tokenIndex <= tokenIndex) found = m.anchor;
      else break;
    return found ? found.replace(/^page-/, "") : null;
  };

  for (const h of parsed.headings) {
    if (dropped.has(h.slug)) continue;
    const owner =
      parsed.pages.find((p) => p.headingTokenIndex === h.tokenIndex) ??
      pageOf(h.tokenIndex);
    if (!owner) continue;
    anchors.set(h.slug, {
      pageSlug: owner.slug,
      headingSlug: owner.headingTokenIndex === h.tokenIndex ? null : h.slug,
      printed: printedAt(h.tokenIndex),
    });
  }
  for (const m of parsed.pageMarkers) {
    if (!m.page) continue;
    const pageOnly =
      m.headingSlug === m.page.slug || dropped.has(m.headingSlug);
    anchors.set(m.anchor, {
      pageSlug: m.page.slug,
      headingSlug: pageOnly ? null : m.headingSlug,
      printed: m.anchor.replace(/^page-/, ""),
    });
  }
  return anchors;
}

/**
 * Normalises a book title for matching citations. Case, apostrophes, other punctuation, a leading "see" and the
 * words "the", "revised" and "edition" are ignored; "&" reads as "and", and "House of Hermes" as "Houses of
 * Hermes".
 *
 * @param {string} s Title or cited text.
 * @returns {string} Lower-case words separated by single spaces, e.g. "realms of power magic".
 */
export function normalizeTitle(s) {
  return s
    .toLowerCase()
    .replace(/[’']/g, "")
    .replace(/&/g, " and ")
    .replace(/^\s*see\s+/, "")
    .replace(/[^a-z0-9]+/g, " ")
    .replace(/\b(the|revised|edition)\b/g, " ")
    .replace(/\bhouse of hermes\b/g, "houses of hermes")
    .replace(/\s+/g, " ")
    .trim();
}

/**
 * Titles a book may be cited by: its title, the title before any colon, its file name without the
 * "Ars Magica 5e - " prefix (also with " - " read as ": ", and only its first part), and its aliases.
 *
 * @param {Book} book The book.
 * @returns {string[]} Title variants, not yet normalised.
 */
function titleVariants(book) {
  const rest = path
    .basename(book.file, ".md")
    .replace(/^Ars Magica (\de - )?(- )?/, "");
  return [
    book.title,
    book.title?.split(":")[0],
    rest,
    rest.split(" - ")[0],
    rest.replace(/ - /g, ": "),
    ...(book.aliases ?? []),
  ].filter(Boolean);
}

/**
 * Splits a book's source at its page markers: anchor -> normalised text of that printed page.
 *
 * @param {string} src The book's Markdown.
 * @returns {Map<string, string>} E.g. "page-41" -> normalised text up to the next marker.
 */
function printedPages(src) {
  const pages = new Map();
  const parts = src.split(/<a id="(page-[^"]+)"><\/a>/);
  for (let i = 1; i < parts.length; i += 2)
    pages.set(parts[i], normalizeTitle(parts[i + 1] ?? ""));
  return pages;
}

/**
 * Corpus-wide link index: book file name (as written in links) -> the book and its anchors, and book titles
 * for recognising citations.
 */
export class LinkIndex {
  #byFile = new Map();
  /** Normalised title -> book file name, or null when several books share the title. */
  #byTitle = new Map();
  #external;
  /**
   * Citation fixes and suspicious page links found while rewriting, for the issues report.
   *
   * @type {CitationRecord[]}
   */
  citations = [];

  #fallbacks;

  /**
   * Creates an empty index; takes the two fields it needs from `config/books.json`.
   *
   * @param {object} [options] Options.
   * @param {string[]} [options.externalTitles] Books outside the collection; citations of them are unlinked.
   * @param {Object<string, string[]>} [options.fallbacks] Book id -> books with the same headings to fall back
   *   to when it isn't installed (ArM5 and the Definitive Edition).
   */
  constructor({ externalTitles = [], fallbacks = {} } = {}) {
    this.#external = new Set(externalTitles.map(normalizeTitle));
    this.#fallbacks = fallbacks;
  }

  /**
   * Adds a book. A title variant that two books share is ambiguous and matches neither.
   *
   * @param {Book} book The book.
   * @param {ParsedBook} parsed The book, from `parseBook`.
   * @param {string|null} [src] Its Markdown; without it, `pageMentions` finds nothing in it.
   */
  addBook(book, parsed, src = null) {
    const file = path.basename(book.file);
    this.#byFile.set(file, {
      book,
      anchors: indexBookAnchors(parsed),
      dropped: droppedAnchors(parsed),
      printed: src ? printedPages(src) : new Map(),
    });
    for (const t of titleVariants(book)) {
      const key = normalizeTitle(t);
      if (!key) continue;
      const seen = this.#byTitle.get(key);
      this.#byTitle.set(key, seen === undefined || seen === file ? file : null);
    }
  }

  /**
   * Finds the book an italic citation names. Tries the whole text, then the text before the first comma, then
   * before the first colon.
   *
   * @param {string} text Cited text, e.g. "Realms of Power: Magic".
   * @returns {{file: string}|{external: true}|null} The book's file name, `external` for a book outside the
   *   collection, or null when nothing matches.
   */
  matchTitle(text) {
    const candidates = [text, text.split(",")[0], text.split(":")[0]];
    for (const c of candidates) {
      const key = normalizeTitle(c);
      if (this.#external.has(key)) return { external: true };
      const file = this.#byTitle.get(key);
      if (file) return { file };
    }
    return null;
  }

  /**
   * Tells whether a printed page of a book mentions some text (both normalised).
   *
   * @param {Book} fromBook The book.
   * @param {string} anchor Page marker anchor, e.g. "page-41".
   * @param {string} text Text to look for.
   * @returns {boolean} True when the page's text contains it.
   */
  pageMentions(fromBook, anchor, text) {
    const page = this.#byFile
      .get(path.basename(fromBook.file))
      ?.printed.get(anchor);
    return !!page && page.includes(normalizeTitle(text));
  }

  /**
   * Resolves a link href found in a book.
   *
   * Result kinds:
   * - "external": a URL; leave the link as it is.
   * - "internal" / "cross": a link within the book / to another book; `ref` is set.
   * - "citation": an in-book page link retargeted to the cited book; `ref` is set.
   * - "citation-external": cites a book outside the collection; unlink.
   * - "citation-disabled" / "disabled": the cited / linked book isn't enabled; unlink.
   * - "unknown-book", "missing-anchor": nothing to link to; unlink.
   *
   * An anchor inside a dropped section, or a cited page the other book doesn't have, links to the whole book.
   *
   * @param {string} href The link's href, e.g. "#page-41" or "Other%20Book.md#some-heading".
   * @param {Book} fromBook The book the link is in.
   * @param {string|null} [cited] Italic text right before the link: a possible book citation.
   * @returns {LinkResolution} How the link resolves.
   */
  resolve(href, fromBook, cited = null) {
    if (/^[a-z][a-z0-9+.-]*:/i.test(href)) return { kind: "external" };

    const decoded = safeDecode(href);
    const hash = decoded.indexOf("#");
    let file = hash === -1 ? decoded : decoded.slice(0, hash);
    const anchor = hash === -1 ? null : decoded.slice(hash + 1);

    let citation = false;
    if (!file && cited && anchor?.startsWith("page-")) {
      const match = this.matchTitle(cited);
      if (match?.external) return { kind: "citation-external" };
      if (match?.file && match.file !== path.basename(fromBook.file)) {
        file = match.file;
        citation = true;
      }
    }

    const target = file
      ? this.#byFile.get(path.basename(file))
      : this.#byFile.get(path.basename(fromBook.file));
    const kind = citation ? "citation" : file ? "cross" : "internal";
    if (!target) return { kind: "unknown-book" };
    if (!target.book.enabled)
      return {
        kind: citation ? "citation-disabled" : "disabled",
        book: target.book.id,
      };

    const bookId = target.book.id;
    const title = kind === "internal" ? {} : { title: target.book.title };
    const whole = () => ({
      kind,
      ref: { book: bookId },
      alt: this.#fallback(bookId, null),
      book: bookId,
      ...title,
    });
    if (!anchor) return whole();
    const a = target.anchors.get(anchor);
    if (!a) {
      if (target.dropped.has(anchor) || citation) return whole();
      return { kind: "missing-anchor" };
    }
    return {
      kind,
      ref: this.#ref(bookId, a),
      alt: this.#fallback(bookId, a.headingSlug ?? a.pageSlug),
      book: bookId,
      ...title,
    };
  }

  /**
   * The `@ArsBook` target for an indexed anchor.
   *
   * @param {string} bookId Book id.
   * @param {AnchorTarget} a The anchor.
   * @returns {ArsBookRef} The target, with the page's stable id.
   */
  #ref(bookId, a) {
    return {
      book: bookId,
      page: stableId(pageKey(bookId, a.pageSlug)),
      anchor: a.headingSlug ?? null,
      printed: a.printed ?? null,
    };
  }

  /**
   * The same heading in the first enabled fallback book that has it (e.g. ArM5 -> Definitive Edition). A page
   * link falls back by its heading or page slug, not by its printed page number.
   *
   * @param {string} bookId Book id.
   * @param {string|null} slug Heading or page slug; null for the whole book.
   * @returns {ArsBookRef|null} The fallback target, or null.
   */
  #fallback(bookId, slug) {
    for (const id of this.#fallbacks[bookId] ?? []) {
      const fb = [...this.#byFile.values()].find(
        (t) => t.book.id === id && t.book.enabled,
      );
      if (!fb) continue;
      if (!slug) return { book: id };
      const a = fb.anchors.get(slug);
      if (a) return this.#ref(id, a);
    }
    return null;
  }
}

/**
 * Builds the `@ArsBook` enricher text for a resolved link, in the form
 * `@ArsBook[<book>.<pageId>#<anchor> p=<printed> alt=<book>.<pageId>#<anchor> title="<Book Title>"]{label}`,
 * leaving out the parts that are absent. The module holding the book is found when the page is shown, so
 * links don't depend on how books are grouped into modules.
 *
 * A link to another book carries that book's title (without quotes and square brackets, which would end
 * the option or the enricher): arm5e-compendia's enricher holds no list of books, and cites the title when
 * the book isn't installed.
 *
 * @param {LinkResolution} res A resolution with `ref` set.
 * @param {string} label Link text; omitted from the output when empty.
 * @returns {string} The enricher text.
 */
export function arsBookRef(res, label) {
  const target = (r) =>
    `${r.book}${r.page ? `.${r.page}` : ""}${r.anchor ? `#${r.anchor}` : ""}`;
  let inner = target(res.ref);
  if (res.ref.printed) inner += ` p=${res.ref.printed}`;
  if (res.alt) inner += ` alt=${target(res.alt)}`;
  if (res.title) inner += ` title="${res.title.replace(/["\[\]]/g, "")}"`;
  return label ? `@ArsBook[${inner}]{${label}}` : `@ArsBook[${inner}]`;
}

/**
 * Slugs of the headings inside dropped front-matter ranges.
 *
 * @param {ParsedBook} parsed The book, from `parseBook`.
 * @returns {Set<string>} Heading slugs.
 */
function droppedAnchors(parsed) {
  const set = new Set();
  for (const p of parsed.pages) {
    for (const [s, e] of p.drops) {
      for (const h of parsed.headings)
        if (h.tokenIndex >= s && h.tokenIndex < e) set.add(h.slug);
    }
  }
  return set;
}

function safeDecode(s) {
  try {
    return decodeURI(s);
  } catch {
    return s;
  }
}

/**
 * Italic text directly before a link ("*Book Title*, [page 3](...)"), or null. Only an optional comma and
 * whitespace may separate the italics from the link. Adjacent italic runs separated by spaces are joined
 * ("*Realms of Power:* *The Divine*").
 *
 * @param {object[]} out Inline tokens emitted so far, the last ones being those before the link.
 * @returns {string|null} The cited text.
 */
function citedTextBefore(out) {
  let k = out.length - 1;
  if (k < 0 || out[k].type !== "text" || !/^,?\s*$/.test(out[k].content))
    return null;
  const parts = [];
  k--;
  while (k >= 2 && out[k].type === "em_close") {
    let open = k - 1;
    while (open >= 0 && out[open].type !== "em_open") open--;
    if (open < 0) break;
    parts.unshift(labelText(out.slice(open + 1, k)));
    k = open - 1;
    if (
      k < 0 ||
      out[k].type !== "text" ||
      !/^\s+$/.test(out[k].content) ||
      out[k - 1]?.type !== "em_close"
    )
      break;
    k--;
  }
  return parts.length ? parts.join(" ") : null;
}

/**
 * Records a citation fix or suspicious page link in `index.citations`. Only `#page-N` links with italic text
 * before them count. The action is "retargeted", "unlinked", "unlinked (book not enabled)", or "unresolved"
 * (no other book matched, and the linked page doesn't mention the text); a genuine in-book reference isn't
 * recorded.
 *
 * @param {LinkIndex} index The index.
 * @param {Book} fromBook The book the link is in.
 * @param {number|null} line 1-based line of the paragraph or table row.
 * @param {string|null} cited Italic text before the link.
 * @param {string} href The link's href.
 * @param {string} label The link's text.
 * @param {LinkResolution} res How the link resolved.
 */
function recordCitation(index, fromBook, line, cited, href, label, res) {
  if (!cited || !href.startsWith("#page-")) return;
  let action;
  if (res.kind === "citation") action = "retargeted";
  else if (res.kind === "citation-external") action = "unlinked";
  else if (res.kind === "citation-disabled")
    action = "unlinked (book not enabled)";
  else if (!index.pageMentions(fromBook, href.slice(1), cited))
    action = "unresolved";
  else return;
  index.citations.push({
    file: fromBook.file,
    line,
    cited,
    label,
    href,
    action,
    target: res.book ?? null,
  });
}

/**
 * Plain text of the tokens between link_open and link_close, without brackets and braces (they would break
 * the enricher syntax).
 *
 * @param {object[]} children Inline tokens.
 * @returns {string} The text.
 */
function labelText(children) {
  return children
    .filter((t) => t.type === "text" || t.type === "code_inline")
    .map((t) => t.content)
    .join("")
    .replace(/[\[\]{}]/g, "")
    .trim();
}

/**
 * Rewrites the links inside one inline token, in place.
 * - A resolvable link becomes a text token `@ArsBook[...]{label}` (see `arsBookRef`); the label is plain text.
 * - With `itemAt`: a link to the heading an Item is written up under, whose label names the Item
 *   ("[Pilum of Fire](#pilum-of-fire)"), becomes a `@UUID` link to the Item instead.
 * - A link to a book that isn't enabled, or that can't be resolved, is unwrapped: the label keeps its
 *   formatting, the link goes.
 * - An external link stays as it is.
 *
 * Generated tokens carry `meta.arm5eLink`, so later passes leave them alone. Citations are recorded in
 * `index.citations`.
 *
 * @param {object} inline markdown-it inline token.
 * @param {Book} fromBook The book it is in.
 * @param {LinkIndex} index The link index.
 * @param {Function} TokenCtor markdown-it's Token class.
 * @param {(kind: string) => void} count Called with each resolution kind, and "item-link", for the report.
 * @param {((bookId: string, anchor: string|null, label: string) => string|null)|null} [itemAt] Item UUID for
 *   a link to a book's heading, or null.
 */
export function rewriteInlineLinks(
  inline,
  fromBook,
  index,
  TokenCtor,
  count,
  itemAt = null,
) {
  const children = inline.children ?? [];
  const out = [];
  const line = inline.map ? inline.map[0] + 1 : null;
  for (let i = 0; i < children.length; i++) {
    const t = children[i];
    if (t.type !== "link_open") {
      out.push(t);
      continue;
    }

    let depth = 1,
      j = i + 1;
    for (; j < children.length; j++) {
      if (children[j].type === "link_open") depth++;
      if (children[j].type === "link_close" && --depth === 0) break;
    }
    const inner = children.slice(i + 1, j);
    const href = t.attrGet("href") ?? "";
    const cited = citedTextBefore(out);
    const res = index.resolve(href, fromBook, cited);
    count(res.kind);
    recordCitation(index, fromBook, line, cited, href, labelText(inner), res);

    if (res.kind === "external") {
      out.push(t, ...inner, children[j]);
    } else if (res.ref) {
      const tok = new TokenCtor("text", "", 0);
      const anchor = safeDecode(href).split("#")[1] ?? null;
      const uuid = itemAt?.(res.book, anchor, labelText(inner));
      if (uuid) count("item-link");
      tok.content = uuid
        ? `@UUID[${uuid}]{${labelText(inner)}}`
        : arsBookRef(res, labelText(inner));
      tok.meta = { arm5eLink: true };
      out.push(tok);
    } else {
      out.push(...inner);
    }
    i = j;
  }
  inline.children = out;
}
