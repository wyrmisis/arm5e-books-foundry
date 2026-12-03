/**
 * Renders one page of a parsed book to the HTML of a JournalEntryPage.
 *
 * - The page's own heading is removed (Foundry shows it as the page title).
 * - Other headings keep their GitHub-style slug, the book's own anchor, as `id` (Foundry's table of contents
 *   and anchor links use it), and move up by `page.shift` levels, clamped to h2–h6.
 * - HTML blocks that are only comments or page markers are dropped, and so are dropped front-matter sections
 *   (e.g. Contents).
 * - A top-level blockquote that opens with a heading is one of the books' sidebars (inserts): it becomes an
 *   `<aside class="ars-sidebar">`, floated beside the text on a wide enough page (see src/styles.css) when it
 *   is short, holds no table, and enough of the page's own text follows it to run alongside.
 * - A chapter or the summary gives its first long enough prose paragraph before any sub-heading or sidebar an
 *   illuminated initial; each sidebar gives its first long enough prose paragraph a rubric initial.
 * - With Item link targets: links to the Items the book writes up go in a line of their own under the Item's
 *   heading (a heading keeps its text for the table of contents), or on the Item's name in its line of text;
 *   spells and stat-block entries the text mentions are linked too (see journal/item-links.js).
 * - With a Virtue/Flaw list linker: the list of links under a Virtue/Flaw list heading is replaced by the
 *   linker's HTML.
 *
 * @module journal/render
 */
import { isMarkerOrComment } from "../lib/parse.js";
import { rewriteInlineLinks } from "./links.js";
import { headingNames } from "../kinds/targets.js";
import {
  definitionBlock,
  linkNameIn,
  linkSpellMentions,
  linkStatLists,
} from "./item-links.js";

/** @typedef {import("../lib/parse.js").Heading} Heading */
/** @typedef {import("../lib/parse.js").Page} Page */

/**
 * Renders one page's tokens to HTML, following the rules in the module description. Mutates the tokens it
 * renders (heading tags and ids, classes, rewritten links).
 *
 * @param {import("markdown-it").default} md The markdown-it instance the book was parsed with.
 * @param {object[]} tokens Every token of the book.
 * @param {Heading[]} headings Headings from `parseBook`.
 * @param {Page} page The page to render.
 * @param {object|null} [links] Link rewriting; without it, links are left as they are.
 * @param {import("../types.js").Book} links.book The book.
 * @param {import("./links.js").LinkIndex} links.index The corpus-wide link index.
 * @param {(kind: string) => void} links.count Called with each kind of link made, for the report.
 * @param {object} [extras] Optional link sources.
 * @param {Function} [extras.vfList] (book, [{name, anchor}], headingText) -> HTML for a Virtue/Flaw list, or
 *   null to leave the list as it is.
 * @param {import("../kinds/targets.js").ItemTargets} [extras.items] Item link targets: the Items the book
 *   writes up and those its text may mention. Used only with `links`.
 * @returns {string} The page's HTML, wrapped in `<div class="ars-page ars-page-<kind>">`.
 */
export function renderPage(
  md,
  tokens,
  headings,
  page,
  links = null,
  extras = {},
) {
  const slugAt = new Map(headings.map((h) => [h.tokenIndex, h.slug]));
  const out = [];
  const items =
    extras.items && links?.book
      ? pageItems(extras.items, links, tokens, headings, page)
      : null;
  let blockMap = null;
  const layout = pageLayout(tokens, page);
  const block = (Token, html) =>
    Object.assign(new Token("html_block", "", 0), { content: html });

  for (let i = page.start; i < page.end; i++) {
    const drop = page.drops.find(([s, e]) => i >= s && i < e);
    if (drop) {
      i = drop[1] - 1;
      continue;
    }

    if (i === page.headingTokenIndex) {
      const defs = items?.underHeading.get(i);
      if (defs) out.push(block(tokens[i].constructor, definitionBlock(defs)));
      i += 2;
      continue;
    }

    const t = tokens[i];
    if (t.type === "html_block" && isMarkerOrComment(t.content)) continue;
    const role = layout.get(i);
    if (role?.aside) {
      t.tag = "aside";
      if (t.type === "blockquote_open")
        t.attrSet(
          "class",
          role.float ? "ars-sidebar ars-sidebar-float" : "ars-sidebar",
        );
    }
    if (role?.initial) t.attrSet("class", role.initial);

    if (t.type === "heading_open" || t.type === "heading_close") {
      const level = Math.min(
        6,
        Math.max(2, Number(t.tag.slice(1)) - page.shift),
      );
      t.tag = `h${level}`;
      if (t.type === "heading_open") t.attrSet("id", slugAt.get(i));
    }
    if (links && t.type === "inline")
      rewriteInlineLinks(
        t,
        links.book,
        links.index,
        t.constructor,
        links.count,
        items?.itemAt,
      );
    if (t.map && t.type !== "inline") blockMap = t.map;
    if (items && t.type === "inline")
      items.inline(
        t,
        tokens[i - 1]?.type === "heading_open" ? i - 1 : null,
        t.map ?? blockMap,
      );
    out.push(t);
    if (items && t.type === "heading_close" && items.underHeading.has(i - 2)) {
      out.push(
        block(t.constructor, definitionBlock(items.underHeading.get(i - 2))),
      );
    }

    if (
      extras.vfList &&
      t.type === "heading_close" &&
      VF_LIST_HEADING.test(tokens[i - 1].content)
    ) {
      const list = vfListAt(tokens, i + 1);
      const html =
        list && extras.vfList(links?.book, list.items, tokens[i - 1].content);
      if (html) {
        const block = new t.constructor("html_block", "", 0);
        block.content = `${html}\n`;
        out.push(block);
        i = list.end;
      }
    }
  }

  items?.done();
  const html = md.renderer.render(out, md.options, {}).trim();
  return `<div class="ars-page ars-page-${page.kind}">\n${html}\n</div>`;
}

/** Most characters of text a sidebar may hold and still float. */
const FLOAT_MAX = 2000;
/**
 * Characters of text that must follow a floating sidebar (up to the next sidebar), per character of the
 * sidebar's own text.
 */
const FLOAT_TEXT_AFTER = 0.6;
/** Shortest paragraph, in characters, that opens with a decorated initial: on the page, in a sidebar. */
const INITIAL_MIN = { page: 200, sidebar: 120 };

/**
 * Tells whether token `i` opens a sidebar: a top-level blockquote whose first token after any HTML blocks is a
 * heading.
 *
 * @param {object[]} tokens The book's tokens.
 * @param {number} i Token index.
 * @returns {boolean} True for a sidebar's blockquote_open.
 */
function sidebarAt(tokens, i) {
  if (tokens[i].type !== "blockquote_open" || tokens[i].level !== 0)
    return false;
  let j = i + 1;
  while (tokens[j]?.type === "html_block") j++;
  return tokens[j]?.type === "heading_open";
}

/**
 * Tells whether token `i` opens prose a decorated initial can open: a paragraph of at least `min` characters
 * (tags stripped) that starts with a letter or an opening quote, so not a bold label, a link or an italic line.
 *
 * @param {object[]} tokens The book's tokens.
 * @param {number} i Token index.
 * @param {number} min Shortest length, in characters.
 * @returns {boolean} True for such a paragraph_open.
 */
function proseParagraph(tokens, i, min) {
  if (tokens[i].type !== "paragraph_open") return false;
  const text = (tokens[i + 1]?.content ?? "").replace(/<[^>]+>/g, "").trim();
  return text.length >= min && /^[A-Za-z“"‘]/.test(text);
}

/**
 * Works out the roles of a page's tokens for its layout. A sidebar's length and the text after it count the
 * content of inline tokens.
 *
 * @param {object[]} tokens The book's tokens.
 * @param {Page} page The page.
 * @returns {Map<number, {aside?: boolean, float?: boolean, initial?: string}>} Token index -> `{aside, float}`
 *   for a sidebar's open and close tokens, `{initial: class}` for a paragraph that opens with an initial.
 */
function pageLayout(tokens, page) {
  const roles = new Map();
  const sidebars = [];
  for (let i = page.start; i < page.end; i++) {
    if (!sidebarAt(tokens, i)) continue;
    let depth = 0,
      k = i,
      len = 0,
      table = false;
    for (; k < page.end; k++) {
      if (tokens[k].type === "blockquote_open") depth++;
      if (tokens[k].type === "blockquote_close" && --depth === 0) break;
      if (tokens[k].type === "inline") len += tokens[k].content.length;
      if (tokens[k].type === "table_open") table = true;
    }
    sidebars.push({ open: i, close: k, len, table });
    i = k;
  }
  sidebars.forEach((sb, n) => {
    const until = sidebars[n + 1]?.open ?? page.end;
    let after = 0;
    for (let k = sb.close + 1; k < until; k++)
      if (tokens[k].type === "inline") after += tokens[k].content.length;
    const float =
      !sb.table && sb.len <= FLOAT_MAX && after >= sb.len * FLOAT_TEXT_AFTER;
    roles.set(sb.open, { aside: true, float });
    roles.set(sb.close, { aside: true, float });
    for (let k = sb.open + 1; k < sb.close; k++) {
      if (proseParagraph(tokens, k, INITIAL_MIN.sidebar)) {
        roles.set(k, { initial: "ars-initial ars-initial-rubric" });
        break;
      }
    }
  });
  if (page.kind !== "section") {
    for (let k = page.headingTokenIndex + 3; k < page.end; k++) {
      if (tokens[k].type === "heading_open" || sidebarAt(tokens, k)) break;
      if (
        tokens[k].level === 0 &&
        proseParagraph(tokens, k, INITIAL_MIN.page)
      ) {
        roles.set(k, { initial: "ars-initial ars-initial-illuminated" });
        break;
      }
    }
  }
  return roles;
}

/**
 * Plans the Item links of one page and returns the hooks `renderPage` calls while rendering it.
 *
 * Each of the book's definitions (where it writes an Item up) is placed:
 * - under its heading, when its anchor is a heading that names the Item;
 * - else under a heading up to five lines above its line that names the Item ("#### The Bible", then the
 *   book's topics line);
 * - else on its line: under a heading on that very line ("#### Talisman: The Flint Wand"), or on the
 *   first occurrence of the Item's name in that line's text. A table cell has no line map of its own, so the
 *   row's is used; a name not found in one cell is looked for in the next inline on the line.
 *
 * Definitions placed under a heading on another page are left to that page. Definitions whose line was
 * rendered but didn't name them are logged as "unplaced". Every placement, mention and book link to an Item
 * is counted and logged in `targets.log`.
 *
 * @param {import("../kinds/targets.js").ItemTargets} targets Item link targets.
 * @param {{book: import("../types.js").Book, count: (kind: string) => void}} links Link rewriting options from
 *   `renderPage`.
 * @param {object[]} tokens The book's tokens.
 * @param {Heading[]} headings Headings from `parseBook`.
 * @param {Page} page The page.
 * @returns {{underHeading: Map<number, object[]>, inline: Function, done: Function, itemAt: Function}}
 *   `underHeading`: heading token index -> definitions to link under it. `inline(token, headingIndex, map)`:
 *   links the definitions on the inline's lines, then (outside headings, in books whose edition gets
 *   mentions) spell mentions and stat-block lists; an italic spell name with no Arts after it links only when
 *   the spell isn't linked on the page yet. `done()`: logs the unplaced definitions. `itemAt(bookId, anchor,
 *   label)`: the Item a book link to a write-up heading goes to, or null.
 */
function pageItems(targets, links, tokens, headings, page) {
  const book = links.book.id;
  const count = links.count;
  const underHeading = new Map();
  const onLine = new Map();
  const add = (map, k, d) => map.set(k, [...(map.get(k) ?? []), d]);
  const inPage = (ti) => ti >= page.start && ti < page.end;
  const seen = new Set();
  const visited = new Set();
  for (const d of targets.definitions(book)) {
    const h = d.anchor && headings.find((x) => x.slug === d.anchor);
    if (h && headingNames(h.text, d.name)) {
      if (inPage(h.tokenIndex)) {
        add(underHeading, h.tokenIndex, d);
        seen.add(d.uuid);
      }
      continue;
    }
    const above = headings.find((x) => {
      const l = tokens[x.tokenIndex].map?.[0];
      return (
        l !== undefined &&
        l < d.line - 1 &&
        l >= d.line - 6 &&
        headingNames(x.text, d.name)
      );
    });
    if (above) {
      if (inPage(above.tokenIndex)) {
        add(underHeading, above.tokenIndex, d);
        seen.add(d.uuid);
      }
      continue;
    }
    add(onLine, d.line - 1, d);
  }
  for (const h of headings) {
    if (!inPage(h.tokenIndex)) continue;
    const l = tokens[h.tokenIndex].map?.[0];
    for (const d of onLine.get(l) ?? []) {
      add(underHeading, h.tokenIndex, d);
      seen.add(d.uuid);
    }
    onLine.delete(l);
  }
  const placed = (d, how) => {
    seen.add(d.uuid);
    count(`item-${d.kind}`);
    targets.log?.push({ book, how, ...d });
  };
  for (const defs of underHeading.values())
    for (const d of defs) placed(d, "heading");
  const mentions = targets.mentionsIn(book);
  const state = {
    seen,
    count: (k, name, uuid) => {
      count(`mention-${k}`);
      targets.log?.push({
        book,
        how: `mention-${k}`,
        kind: k.split("-")[0],
        name,
        uuid,
      });
    },
  };
  return {
    underHeading,
    inline(t, headingIndex, map) {
      if (map) {
        for (let l = map[0]; l < map[1]; l++) {
          const defs = onLine.get(l);
          if (!defs) continue;
          visited.add(l);
          const left = [];
          for (const d of defs) {
            if (headingIndex !== null) {
              if (!underHeading.has(headingIndex))
                underHeading.set(headingIndex, []);
              underHeading.get(headingIndex).push(d);
              placed(d, "heading-line");
            } else if (linkNameIn(t, d.name, d.uuid, t.constructor)) {
              placed(d, "line");
            } else {
              left.push(d);
            }
          }
          if (left.length) onLine.set(l, left);
          else onLine.delete(l);
        }
      }
      if (mentions && headingIndex === null) {
        linkSpellMentions(t, book, targets, t.constructor, state);
        linkStatLists(t, book, targets, t.constructor, state);
      }
    },
    done() {
      for (const l of visited)
        for (const d of onLine.get(l) ?? [])
          targets.log?.push({ book, how: "unplaced", ...d });
    },
    itemAt: (bookId, anchor, label) => {
      const uuid = targets.atHeading(bookId, anchor, label);
      if (uuid)
        targets.log?.push({
          book,
          how: "book-link",
          kind: "link",
          name: label,
          uuid,
        });
      return uuid;
    },
  };
}

/**
 * Matches the heading of a Virtue/Flaw list: "Hermetic, Major", "Supernatural, Minor", "Common Virtues",
 * "Minor Flaws".
 */
export const VF_LIST_HEADING =
  /^(?:.+?,\s*(?:Major|Minor|Free)|(?:[\w ]+\s)?(?:Virtues|Flaws))\s*$/i;

/**
 * Reads the list that starts at token `start`: a bullet list, or a paragraph that is only links separated by
 * line breaks. Needs at least two entries.
 *
 * @param {object[]} tokens The book's tokens.
 * @param {number} start Token index right after the list's heading.
 * @returns {{items: Array<{name: string, anchor: string|null}>, end: number}|null} The entries (name and link
 *   href) and the index of the list's last token, or null when there is no such list.
 */
export function vfListAt(tokens, start) {
  const t = tokens[start];
  if (!t) return null;
  const items = [];
  if (t.type === "bullet_list_open") {
    let i = start + 1;
    for (; i < tokens.length && tokens[i].type !== "bullet_list_close"; i++) {
      if (tokens[i].type !== "inline") continue;
      const link = tokens[i].children?.find((c) => c.type === "link_open");
      items.push({
        name: plain(tokens[i].children),
        anchor: link?.attrGet("href") ?? null,
      });
    }
    return items.length >= 2 ? { items, end: i } : null;
  }
  if (t.type === "paragraph_open" && tokens[start + 1]?.type === "inline") {
    const kids = tokens[start + 1].children ?? [];
    let current = null;
    for (const c of kids) {
      if (c.type === "link_open")
        current = { name: "", anchor: c.attrGet("href") };
      else if (c.type === "link_close") {
        items.push({ ...current, name: current.name.trim() });
        current = null;
      } else if (current && (c.type === "text" || c.type === "code_inline"))
        current.name += c.content;
      else if (current && /^(?:em|strong)_/.test(c.type)) continue;
      else if (
        c.type === "softbreak" ||
        c.type === "hardbreak" ||
        (c.type === "html_inline" && /^<br\s*\/?>$/i.test(c.content))
      )
        continue;
      else if (c.type === "text" && !c.content.trim()) continue;
      else return null;
    }
    return items.length >= 2 ? { items, end: start + 2 } : null;
  }
  return null;
}

/**
 * Plain text of inline tokens: their text and code, trimmed.
 *
 * @param {object[]} [children] markdown-it inline tokens.
 * @returns {string} The text.
 */
const plain = (children = []) =>
  children
    .filter((c) => c.type === "text" || c.type === "code_inline")
    .map((c) => c.content)
    .join("")
    .trim();
