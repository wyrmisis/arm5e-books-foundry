/**
 * Renders one page of a parsed book to the HTML of a JournalEntryPage.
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
  const spanning = spanningHeadings(tokens, headings, page);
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
          [
            "ars-sidebar",
            role.float && "ars-sidebar-float",
            role.wide && "ars-sidebar-wide",
          ]
            .filter(Boolean)
            .join(" "),
        );
    }
    if (role?.initial) t.attrSet("class", role.initial);

    if (t.type === "heading_open" || t.type === "heading_close") {
      const level = Math.min(
        6,
        Math.max(2, Number(t.tag.slice(1)) - page.shift),
      );
      t.tag = `h${level}`;
      if (t.type === "heading_open") {
        t.attrSet("id", slugAt.get(i));
        if (spanning.has(i)) t.attrJoin("class", "ars-heading-span");
      }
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
    if (t.type === "inline" && tokens[i - 1]?.type === "td_open") cellItems(t);
    if (t.type === "table_open")
      out.push(
        wrapper(t.constructor, `<div class="${tableClass(tokens, i)}">\n`, 1),
      );
    out.push(t);
    if (t.type === "table_close")
      out.push(wrapper(t.constructor, "</div>\n", -1));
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
  const html = md.renderer.render(flows(out), md.options, {}).trim();
  return `<div class="ars-page ars-page-${page.kind}">\n${html}\n</div>`;
}

/** Fewest columns that make a table a wide one. */
const WIDE_COLUMNS = 4;
/** Fewest characters in a row that make a table of three columns a wide one. */
const WIDE_ROW = 100;

/** Fewest characters of text, on average, under each of a group of sibling headings for them to span. */
const PROSE_SECTION = 1500;

/**
 * Finds the page's headings that span the columns of text. Sibling headings (the same level under the same
 * heading) span together, when one of them has headings under it, so "Creo Imaginem Guidelines" spans like
 * "Creo Imaginem Spells" beside it, or when the text straight under them averages `PROSE_SECTION`
 * characters or more: sections of prose, not entries. Headings in sidebars, and the page's own heading, are
 * left out.
 *
 * @param {object[]} tokens The book's tokens.
 * @param {Heading[]} headings Headings from `parseBook`.
 * @param {Page} page The page.
 * @returns {Set<number>} Token indices of the spanning headings' `heading_open` tokens.
 */
function spanningHeadings(tokens, headings, page) {
  const inPage = headings.filter(
    (h) =>
      h.topLevel &&
      h.tokenIndex > page.headingTokenIndex &&
      h.tokenIndex >= page.start &&
      h.tokenIndex < page.end &&
      !page.drops.some(([s, e]) => h.tokenIndex >= s && h.tokenIndex < e),
  );
  const groups = new Map();
  const open = [];
  inPage.forEach((h, n) => {
    while (open.length && open.at(-1).level >= h.level) open.pop();
    const parent = open.at(-1);
    if (parent) parent.group.parents = true;
    const key = `${parent?.tokenIndex ?? ""}/${h.level}`;
    if (!groups.has(key))
      groups.set(key, { members: [], parents: false, text: 0 });
    const group = groups.get(key);
    group.members.push(h.tokenIndex);
    const until = inPage[n + 1]?.tokenIndex ?? page.end;
    for (let k = h.tokenIndex + 3; k < until; k++)
      if (tokens[k].type === "inline") group.text += tokens[k].content.length;
    open.push({ level: h.level, group });
  });
  const spanning = new Set();
  for (const g of groups.values())
    if (g.parents || g.text / g.members.length >= PROSE_SECTION)
      for (const i of g.members) spanning.add(i);
  return spanning;
}

/**
 * Makes an HTML block that opens or closes an element this module wraps round rendered tokens.
 *
 * @param {Function} Token markdown-it's Token class.
 * @param {string} html The tag.
 * @param {1|-1} nesting 1 for the opening tag, -1 for the closing one, so `flows` can keep track of depth.
 * @returns {object} An `html_block` token.
 */
const wrapper = (Token, html, nesting) =>
  Object.assign(new Token("html_block", "", 0), {
    content: html,
    meta: { nesting },
  });

/** Fewest characters of text in a run of blocks for it to be set in columns. */
const FLOW_MIN = 600;
/** Most characters of text between a run's last heading and its end for them to stay with what follows the run. */
const LEAD_MAX = 300;
/**
 * Most a part of a flow holds, as `flowSize` counts it: about what two narrow columns hold in a window's
 * height. A flow is two parts, about what two wide columns or three hold.
 */
const PART_MAX = 1800;
/** Share of `PART_MAX` from which a part ends at the next heading, not waiting to fill up. */
const PART_FULL = 0.6;
/** Share of `PART_MAX` below which a run's last part joins the one before it. */
const PART_SCRAP = 0.25;
/**
 * What the things that take room without being text count for in `flowSize`, in characters: a heading, the
 * Item link under one, a block (the space after it and its short last line), and a line break.
 */
const SIZE = { heading: 70, itemLink: 50, block: 25, lineBreak: 30 };

/** An enricher or a Markdown link; group 1 or 2 is the text it shows. */
const LINK_SYNTAX = /@\w+\[[^\]]*\](?:\{([^}]*)\})?|\[([^\]]*)\]\([^)]*\)/g;

/**
 * Counts the text an inline token shows: its source, without the targets of its links.
 *
 * @param {object} inline An `inline` token.
 * @returns {number} Characters.
 */
const shownLength = (inline) =>
  inline.content.replace(LINK_SYNTAX, (_, a, b) => a ?? b ?? "").length;

/**
 * Estimates the room some tokens take in a column, in characters of running text: what they show, and
 * `SIZE` for what else takes lines. The build can't measure the text, so this stands in for its height.
 *
 * @param {object[]} tokens Tokens of one or more whole blocks.
 * @returns {number} The estimate.
 */
function flowSize(tokens) {
  let size = 0;
  let heading = false;
  for (const t of tokens) {
    if (t.type === "heading_open") size += SIZE.heading;
    if (t.type === "heading_open" || t.type === "heading_close")
      heading = t.nesting > 0;
    else if (t.type === "html_block" && t.content.includes("ars-item-link"))
      size += SIZE.itemLink;
    else if (t.type === "paragraph_open" || t.type === "list_item_open")
      size += SIZE.block;
    else if (t.type === "inline" && !heading)
      size +=
        shownLength(t) +
        SIZE.lineBreak * (t.children ?? []).filter(cellBreak).length;
  }
  return size;
}

/**
 * Gathers a rendered page's top-level blocks into flows (see the module description): the runs of blocks
 * between the ones that span the columns, cut into parts of at most `PART_MAX` by `flowSize` (a single
 * block bigger than that is a part of its own) and paired up into flows. A part ends before a heading when
 * it is `PART_FULL` full, and never on a heading.
 *
 * A run's last heading stays out of its flow, with the table, list or sidebar it heads, when less than
 * `LEAD_MAX` characters of text come between them ("Ritual Magic", a line giving the total, then the table). A run
 * with less than `FLOW_MIN` characters of text is left unwrapped.
 *
 * @param {object[]} out The page's tokens, as `renderPage` gathered them.
 * @returns {object[]} The tokens, with `<div class="ars-flow">` and `<div class="ars-flow-part">` blocks
 *   round the flows and their parts.
 */
function flows(out) {
  if (!out.length) return out;
  const Token = out[0].constructor;
  const units = [];
  for (let i = 0, depth = 0, start = 0; i < out.length; i++) {
    depth += out[i].meta?.nesting ?? out[i].nesting;
    if (depth > 0) continue;
    units.push(out.slice(start, i + 1));
    start = i + 1;
    depth = 0;
  }
  const heading = (unit) =>
    unit[0].type === "heading_open" ||
    (unit[0].type === "html_block" &&
      unit[0].content.includes("ars-item-link"));
  const text = (unit) =>
    heading(unit)
      ? 0
      : unit.reduce(
          (n, t) => n + (t.type === "inline" ? shownLength(t) : 0),
          0,
        );
  const length = (list) => list.reduce((n, u) => n + text(u), 0);
  const spans = (unit) => {
    const t = unit[0];
    if (t.type === "heading_open")
      return (t.attrGet("class") ?? "").includes("ars-heading-span");
    if (t.type === "html_block")
      return /class="ars-(?:table|vf-list)\b/.test(t.content);
    if (t.tag === "aside")
      return (t.attrGet("class") ?? "").includes("ars-sidebar-wide");
    // A table in a block quote or a list.
    if (unit.some((k) => k.type === "table_open")) return true;
    return t.type === "hr";
  };
  /** Cuts a run into parts. */
  const split = (run) => {
    const parts = [[]];
    let size = 0;
    let body = 0;
    for (const unit of run) {
      const n = flowSize(unit);
      const full = heading(unit) ? PART_MAX * PART_FULL : PART_MAX - n;
      if (body > 0 && size >= full) {
        const carried = [];
        while (heading(parts.at(-1).at(-1)))
          carried.unshift(parts.at(-1).pop());
        parts.push(carried);
        size = flowSize(carried.flat());
        body = 0;
      }
      parts.at(-1).push(unit);
      size += n;
      if (!heading(unit)) body += n;
    }
    if (parts.length > 1 && body < PART_MAX * PART_SCRAP)
      parts.at(-2).push(...parts.pop());
    return parts;
  };
  const div = (name) => wrapper(Token, `<div class="${name}">\n`, 1);
  const end = () => wrapper(Token, "</div>\n", -1);
  const result = [];
  let run = [];
  /** Ends the run, `next` being the spanning block that ends it, if one does. */
  const flush = (next) => {
    let last = run.findLastIndex(heading);
    const lead = length(run.slice(last + 1));
    while (last > 0 && heading(run[last - 1])) last--;
    const headed =
      next && next[0].type !== "heading_open" && next[0].type !== "hr";
    const tail =
      last >= 0 && (lead === 0 || (headed && lead < LEAD_MAX))
        ? run.splice(last)
        : [];
    if (length(run) >= FLOW_MIN) {
      const parts = split(run);
      for (let i = 0; i < parts.length; i += 2) {
        const pair = parts.slice(i, i + 2);
        result.push(div("ars-flow"));
        if (pair.length === 1) result.push(...pair[0].flat());
        else
          for (const part of pair)
            result.push(div("ars-flow-part"), ...part.flat(), end());
        result.push(end());
      }
    } else result.push(...run.flat());
    result.push(...tail.flat());
    run = [];
  };
  for (const unit of units) {
    if (spans(unit)) {
      flush(unit);
      result.push(...unit);
    } else run.push(unit);
  }
  flush();
  return result;
}

/**
 * Works out the classes of the wrapper of the table that opens at token `i`: `ars-table`, and
 * `ars-table-wide` for a table of at least `WIDE_COLUMNS` columns, or of three with a row of at least
 * `WIDE_ROW` characters.
 *
 * @param {object[]} tokens The book's tokens.
 * @param {number} i Index of the table_open token.
 * @returns {string} The wrapper's `class` value.
 */
function tableClass(tokens, i) {
  let columns = 0,
    row = 0,
    longest = 0;
  for (let k = i + 1; tokens[k] && tokens[k].type !== "table_close"; k++) {
    const type = tokens[k].type;
    if (type === "th_open") columns++;
    else if (type === "tr_open") row = 0;
    else if (type === "inline") row += tokens[k].content.length;
    else if (type === "tr_close") longest = Math.max(longest, row);
  }
  const wide =
    columns >= WIDE_COLUMNS || (columns === 3 && longest >= WIDE_ROW);
  return wide ? "ars-table ars-table-wide" : "ars-table";
}

/** Matches the bullet that opens an entry of a list written in a table cell. */
const CELL_BULLET = /^\s*•\s*/;
/**
 * Tells whether an inline child is a line break: a hard break or a `<br>`.
 *
 * @param {object} c markdown-it inline token.
 * @returns {boolean} True for a break.
 */
const cellBreak = (c) =>
  c.type === "hardbreak" ||
  (c.type === "html_inline" && /^<br\s*\/?>$/i.test(c.content));

/**
 * Wraps the entries of a list written in a table cell, in place: in "Pick one.<br>• this<br>• that", each
 * line that opens with a bullet loses it and goes in `<span class="ars-cell-item">`, and the breaks round
 * it go. Lines without a bullet, and cells without any, stay as they are.
 *
 * @param {object} inline The cell's markdown-it inline token.
 */
function cellItems(inline) {
  const kids = inline.children ?? [];
  const lines = [[]];
  for (const c of kids) {
    if (cellBreak(c)) lines.push([]);
    else lines.at(-1).push(c);
  }
  const bulleted = (line) =>
    line[0]?.type === "text" && CELL_BULLET.test(line[0].content);
  if (!lines.some(bulleted)) return;
  const html = (content) =>
    Object.assign(new inline.constructor("html_inline", "", 0), { content });
  const out = [];
  lines.forEach((line, n) => {
    if (bulleted(line)) {
      line[0].content = line[0].content.replace(CELL_BULLET, "");
      out.push(html('<span class="ars-cell-item">'), ...line, html("</span>"));
    } else {
      if (n > 0 && !bulleted(lines[n - 1])) out.push(html("<br>"));
      out.push(...line);
    }
  });
  inline.children = out;
}

/** Most characters of text a sidebar may hold and still float. */
const FLOAT_MAX = 2000;
/** Fewest characters of text for a sidebar to be too long for one column of text. */
const WIDE_SIDEBAR = 900;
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
    roles.set(sb.open, {
      aside: true,
      float,
      wide: sb.table || sb.len >= WIDE_SIDEBAR,
    });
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
 * Matches the heading of a Virtue/Flaw list: "Hermetic, Major", "Supernatural, Minor", "Personality, Major or
 * Minor", "Common Virtues", "Minor Flaws".
 */
export const VF_LIST_HEADING =
  /^(?:.+?,\s*(?:Major|Minor|Free)(?:\s+or\s+(?:Major|Minor|Free))*|(?:[\w ]+\s)?(?:Virtues|Flaws))\s*$/i;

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
