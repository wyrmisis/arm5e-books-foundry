/**
 * Rewrites a book's markdown-it tokens to link the Items made from it (spells, base effects, Virtues and
 * Flaws, Abilities, library books, enchanted devices) with plain `@UUID` links:
 * - definitions, where the book writes an Item up: a line of links under the heading (`definitionBlock`), or
 *   the Item's name in its line of text (`linkNameIn`);
 * - mentions: italic spell names and stat-block spell entries (`linkSpellMentions`), and the entries of
 *   stat-block "Virtues and Flaws:" and "Abilities:" lines (`linkStatLists`).
 *
 * Which Item a name links to is up to `ItemTargets` (kinds/targets.js); journal/render.js decides where each
 * link goes. Generated link text is a text token marked `meta.arm5eLink`, which later passes leave alone.
 *
 * @module journal/item-links
 */
import { escapeHtmlAttr } from "../lib/text.js";
import { parseArts, TECHNIQUES, FORMS } from "../kinds/arm5e.js";

/**
 * Per-page linking state, shared by the mention linkers.
 *
 * @typedef {object} MentionState
 * @property {Set<string>} seen UUIDs of the Items already linked on the page.
 * @property {(kind: string, name: string, uuid: string) => void} count Records a link made, e.g. kind
 *   "spell-italic", "spell-statline", "vf-statline" or "ability-statline".
 */

/**
 * Strips brackets and braces from a link label (they would break the enricher syntax) and trims it.
 *
 * @param {string} s Label.
 * @returns {string} The cleaned label.
 */
const label = (s) => s.replace(/[\[\]{}]/g, "").trim();
/**
 * Builds a `@UUID` link.
 *
 * @param {string} uuid Item UUID.
 * @param {string} name Label.
 * @returns {string} The enricher text, e.g. "@UUID[Compendium.….Item.…]{Pilum of Fire}".
 */
export const uuidLink = (uuid, name) => `@UUID[${uuid}]{${label(name)}}`;

/**
 * Builds the HTML block of Item links that goes under a heading.
 *
 * @param {Array<{uuid: string, name: string}>} defs The Items written up under the heading.
 * @returns {string} A `<p class="ars-item-link">` paragraph of links, with a trailing newline.
 */
export function definitionBlock(defs) {
  return `<p class="ars-item-link">${defs.map((d) => escapeHtmlAttr(uuidLink(d.uuid, d.name))).join(" ")}</p>\n`;
}

/**
 * Tells whether a token holds generated enricher text (an `@ArsBook` or `@UUID` link).
 *
 * @param {object} tok markdown-it token.
 * @returns {boolean|undefined} Truthy for generated link text.
 */
const generated = (tok) => tok.meta?.arm5eLink;

/**
 * Makes a text token.
 *
 * @param {Function} Token markdown-it's Token class.
 * @param {string} content Its text.
 * @param {boolean} [link] Mark it as generated link text.
 * @returns {object} The token.
 */
function textToken(Token, content, link = false) {
  const tok = new Token("text", "", 0);
  tok.content = content;
  if (link) tok.meta = { arm5eLink: true };
  return tok;
}

/**
 * Turns the first plain-text occurrence of a name in an inline token into a link, in place. The match is
 * case-insensitive, on whole words, with any whitespace between words and either apostrophe; text inside
 * links and generated link text is skipped.
 *
 * @param {object} inline markdown-it inline token.
 * @param {string} name Name to look for.
 * @param {string} uuid Item UUID to link to.
 * @param {Function} Token markdown-it's Token class.
 * @returns {boolean} Whether the name was found and linked.
 */
export function linkNameIn(inline, name, uuid, Token) {
  const kids = inline.children ?? [];
  const re = new RegExp(
    `(?<![\\w’'])${name
      .replace(/[.*+?^${}()|[\]\\]/g, "\\$&")
      .replace(/[’']/g, "[’']")
      .replace(/\s+/g, "\\s+")}(?![\\w’'])`,
    "i",
  );
  let inLink = 0;
  for (let i = 0; i < kids.length; i++) {
    const k = kids[i];
    if (k.type === "link_open") inLink++;
    if (k.type === "link_close") inLink--;
    if (k.type !== "text" || inLink || generated(k)) continue;
    const m = k.content.match(re);
    if (!m) continue;
    const parts = [
      m.index ? textToken(Token, k.content.slice(0, m.index)) : null,
      textToken(Token, uuidLink(uuid, m[0]), true),
      m.index + m[0].length < k.content.length
        ? textToken(Token, k.content.slice(m.index + m[0].length))
        : null,
    ].filter(Boolean);
    kids.splice(i, 1, ...parts);
    return true;
  }
  return false;
}

/**
 * Matches the Arts and level after a spell's name in a stat block: "(CrIg 20/+26)", "(ReIm 10) +12",
 * "(Creo Ignem 20)", "(MuCo(An) 15)". Group 1 is the Arts, group 2 the level (digits, "Gen" or "General"),
 * if given.
 */
const ARTS_PAREN =
  /\(\s*((?:[A-Z][a-z]|\([A-Z][a-z]\)){2,}(?:\s*\([A-Za-z, ]+\))?|(?:Creo|Intellego|Muto|Perdo|Rego)\s+[A-Z][a-z]+)\s*(\d+|Gen(?:eral)?)?\b/g;
const byName = (table) =>
  Object.fromEntries(
    Object.entries(table).map(([code, name]) => [name.toLowerCase(), code]),
  );
/** Technique name, lower case -> code. */
const TECHNIQUE_NAMES = byName(TECHNIQUES);
/** Form name, lower case -> code. */
const FORM_NAMES = byName(FORMS);

/**
 * Reads the Arts of an `ARTS_PAREN` match: abbreviations ("CrIg", with requisites), or a Technique's name and
 * a Form's name, the Form recognised by its first four letters.
 *
 * @param {string} text Group 1 of the match.
 * @param {string|undefined} level Group 2 of the match.
 * @returns {{technique: string, form: string, level: number|null}|null} Art codes and the level (null when
 *   not a number, e.g. "Gen"), or null when the text isn't a Technique and a Form.
 */
function artsOf(text, level) {
  const words = text.trim().toLowerCase().split(/\s+/);
  if (words.length === 2 && TECHNIQUE_NAMES[words[0]]) {
    const form = Object.entries(FORM_NAMES).find(([n]) =>
      words[1].startsWith(n.slice(0, 4)),
    )?.[1];
    return form
      ? {
          technique: TECHNIQUE_NAMES[words[0]],
          form,
          level: /^\d+$/.test(level ?? "") ? Number(level) : null,
        }
      : null;
  }
  const a = parseArts(text);
  if (!a.technique || !a.form || a.unknown.length) return null;
  return {
    technique: a.technique,
    form: a.form,
    level: /^\d+$/.test(level ?? "") ? Number(level) : null,
  };
}

/**
 * Links the spells an inline token mentions, in place: italic spell names ("as *Pilum of Fire*, but…") and
 * stat-block entries ("Pilum of Fire (CrIg 20/+26)"). Text inside links and generated link text is left alone.
 *
 * An italic name is an em holding only text. Punctuation at its end stays out of the link ("*Wizard’s
 * Communion,*"), and one ending in a colon is a label, not a name. When Arts follow it in parentheses they
 * must agree with the spell; without them, a one-word name is too often something else (a poem called
 * *Titanomachy*), and the name links only once per page (`state.seen`).
 *
 * @param {object} inline markdown-it inline token.
 * @param {string} book Id of the book it is in.
 * @param {import("../kinds/targets.js").ItemTargets} targets Item link targets.
 * @param {Function} Token markdown-it's Token class.
 * @param {MentionState} state The page's linking state.
 */
export function linkSpellMentions(inline, book, targets, Token, state) {
  const kids = inline.children ?? [];
  const out = [];
  let inLink = 0;
  for (let i = 0; i < kids.length; i++) {
    const k = kids[i];
    if (k.type === "link_open") inLink++;
    if (k.type === "link_close") inLink--;

    if (k.type === "em_open" && !inLink) {
      let j = i + 1;
      while (j < kids.length && kids[j].type === "text" && !generated(kids[j]))
        j++;
      if (j > i + 1 && kids[j]?.type === "em_close") {
        const text = kids
          .slice(i + 1, j)
          .map((x) => x.content)
          .join("");
        const [, name, punct] = text.match(/^(.*?)([\s.,;!?]*)$/s);
        const after = kids[j + 1]?.type === "text" ? kids[j + 1].content : "";
        const am = after.match(/^\s*\(([^)]*)/);
        const arts = am
          ? ([...`(${am[1]})`.matchAll(ARTS_PAREN)].map((m) =>
              artsOf(m[1], m[2]),
            )[0] ?? null)
          : null;
        const plausible =
          !/:\s*$/.test(text) && (arts || /\S\s+\S/.test(name.trim()));
        const uuid = plausible && targets.resolveSpell(book, name.trim(), arts);
        if (uuid && (arts || !state.seen.has(uuid))) {
          state.seen.add(uuid);
          state.count(arts ? "spell-statline" : "spell-italic", name, uuid);
          out.push(
            k,
            textToken(Token, uuidLink(uuid, name), true),
            ...(punct ? [textToken(Token, punct)] : []),
            kids[j],
          );
          i = j;
          continue;
        }
      }
    }

    if (k.type === "text" && !inLink && !generated(k)) {
      out.push(...statLineLinks(k, book, targets, Token, state));
      continue;
    }
    out.push(k);
  }
  inline.children = out;
}

/**
 * Splits a text token around the "Name (TeFo level…)" entries that name a known spell. The name runs back
 * from the parenthesis to the start of the text or a separator (comma, semicolon, colon, bullet or "and"), and
 * must start with a capital or a quote. When no spell has that name, shorter tails of it that start with a
 * capital are tried, in case nothing separates the name from what comes before.
 *
 * @param {object} tok markdown-it text token.
 * @param {string} book Id of the book it is in.
 * @param {import("../kinds/targets.js").ItemTargets} targets Item link targets.
 * @param {Function} Token markdown-it's Token class.
 * @param {MentionState} state The page's linking state.
 * @returns {object[]} Text and link tokens, or `[tok]` when nothing was linked.
 */
function statLineLinks(tok, book, targets, Token, state) {
  const text = tok.content;
  const pieces = [];
  let pos = 0;
  for (const m of text.matchAll(ARTS_PAREN)) {
    const arts = artsOf(m[1], m[2]);
    if (!arts) continue;
    const before = text.slice(pos, m.index);
    const nm = before.match(/(?:^|[,;:•]\s*|\band\s+)([^,;:•()]*?)\s*$/);
    if (!nm) continue;
    let name = nm[1].replace(/^[-–—\s]+/, "");
    if (!name || !/^[A-Z“"'‘]/.test(name)) continue;
    let uuid = targets.resolveSpell(book, name, arts);
    if (!uuid) {
      const w = name.split(/\s+/);
      for (let s = 1; s < w.length - 1 && !uuid; s++)
        if (/^[A-Z]/.test(w[s])) {
          const n = w.slice(s).join(" ");
          uuid = targets.resolveSpell(book, n, arts);
          if (uuid) name = n;
        }
    }
    if (!uuid) continue;
    const start = m.index - (before.length - before.lastIndexOf(name));
    if (start < pos) continue;
    if (start > pos) pieces.push(textToken(Token, text.slice(pos, start)));
    pieces.push(textToken(Token, uuidLink(uuid, name), true));
    state.seen.add(uuid);
    state.count("spell-statline", name, uuid);
    pos = start + name.length;
  }
  if (!pieces.length) return [tok];
  if (pos < text.length) pieces.push(textToken(Token, text.slice(pos)));
  return pieces;
}

/**
 * Matches a stat-block field label at the start of a line: "Virtues and Flaws:", "Virtues & Flaws",
 * "Abilities:". Group 1 is the field's name.
 */
const STAT_FIELD = /^\s*(Virtues\s*(?:and|&)\s*Flaws|Abilities)\s*:?\s*/i;
const fieldKind = (label) => (/^abilities/i.test(label) ? "ability" : "vf");
const lineBreak = (k) =>
  k.type === "softbreak" ||
  k.type === "hardbreak" ||
  (k.type === "html_inline" && /^<br\s*\/?>$/i.test(k.content));

/**
 * Links the entries of stat-block "Virtues and Flaws:" and "Abilities:" lines, in place:
 * "Abilities: Area Lore: Arques 3 (nobles), Awareness 3 (battle)" makes each name a link to its Item.
 *
 * The label may be bold or italic ("**Virtues and Flaws:**", "*Abilities*:") or plain text ending in a colon,
 * at the start of a line. The list runs to the next line break or bold label. Names nothing resolves (see
 * `ItemTargets#resolveNamed`) stay as they are.
 *
 * @param {object} inline markdown-it inline token.
 * @param {string} book Id of the book it is in.
 * @param {import("../kinds/targets.js").ItemTargets} targets Item link targets.
 * @param {Function} Token markdown-it's Token class.
 * @param {MentionState} state The page's linking state (only its `count` is used).
 */
export function linkStatLists(inline, book, targets, Token, state) {
  const kids = inline.children ?? [];
  const out = [];
  let field = null;
  let lineStart = true;
  const list = { depth: 0 };
  for (let i = 0; i < kids.length; i++) {
    const k = kids[i];
    if (lineBreak(k)) {
      field = null;
      lineStart = true;
      out.push(k);
      continue;
    }
    if ((k.type === "strong_open" || k.type === "em_open") && lineStart) {
      let j = i + 1;
      while (j < kids.length && kids[j].type === "text") j++;
      const label = kids
        .slice(i + 1, j)
        .map((x) => x.content)
        .join("");
      const m =
        kids[j]?.type === k.type.replace("_open", "_close") &&
        label.match(STAT_FIELD);
      if (m && m[0].length === label.length) {
        field = fieldKind(m[1]);
        list.depth = 0;
        out.push(...kids.slice(i, j + 1));
        i = j;
        lineStart = false;
        continue;
      }
    }
    if (k.type === "strong_open") field = null;
    if (k.type === "text" && !generated(k)) {
      let text = k.content;
      if (lineStart && !field) {
        const m = text.match(STAT_FIELD);
        if (m && /:/.test(m[0])) {
          field = fieldKind(m[1]);
          list.depth = 0;
          out.push(textToken(Token, m[0]));
          text = text.slice(m[0].length);
        }
      }
      if (text.trim()) lineStart = false;
      if (field) {
        out.push(...listLinks(text, field, book, targets, Token, state, list));
        continue;
      }
      out.push(text === k.content ? k : textToken(Token, text));
      continue;
    }
    if (k.type !== "text") lineStart = false;
    out.push(k);
  }
  inline.children = out;
}

/**
 * Links the entries in one text run of a stat-block list. Entries are split at commas and semicolons outside
 * parentheses, and must start with a capital; a segment that began inside parentheses ("(Creo), Wealthy"
 * after an italic) isn't a name. An Ability's name ends at its score ("Awareness 3", "Charm 5 + 1*"). For a
 * Virtue or Flaw the name with its parentheses is tried first ("Puissant Art (Creo)"), then without
 * ("Driven (Learn all…)").
 *
 * @param {string} text The run's text.
 * @param {"ability"|"vf"} kind What the list holds.
 * @param {string} book Id of the book it is in.
 * @param {import("../kinds/targets.js").ItemTargets} targets Item link targets.
 * @param {Function} Token markdown-it's Token class.
 * @param {MentionState} state The page's linking state.
 * @param {{depth: number}} list Parentheses still open from earlier runs of the same list; updated.
 * @returns {object[]} Text and link tokens.
 */
function listLinks(text, kind, book, targets, Token, state, list) {
  const pieces = [];
  let pos = 0;
  let segStart = 0;
  const startDepth = list.depth;
  const flush = (end, open) => {
    if (!open) linkSegment(segStart, end);
    segStart = end + 1;
  };
  const linkSegment = (a, b) => {
    const seg = text.slice(a, b);
    const lead = seg.match(/^[\s:.]*(?:and\s+)?/)[0];
    const rest = seg.slice(lead.length);
    if (!/^[A-Z]/.test(rest)) return;
    const bare = rest.match(
      kind === "ability"
        ? /^(.+?)\s*(?=\d|\(|\+|\*|$)/
        : /^(.+?)\s*(?=\(|\*|\bx\d|$)/,
    )?.[1];
    const full = rest.replace(/\s*\*+\s*$/, "").trim();
    const names = kind === "vf" && full !== bare ? [full, bare] : [bare];
    for (const name of names.filter(Boolean)) {
      const uuid = targets.resolveNamed(kind, book, name);
      if (!uuid) continue;
      const at = a + lead.length;
      if (at > pos) pieces.push(textToken(Token, text.slice(pos, at)));
      pieces.push(textToken(Token, uuidLink(uuid, name), true));
      pos = at + name.length;
      state.count(`${kind}-statline`, name, uuid);
      return;
    }
  };
  let open = startDepth > 0;
  for (let c = 0; c < text.length; c++) {
    const ch = text[c];
    if (ch === "(") list.depth++;
    else if (ch === ")") list.depth = Math.max(0, list.depth - 1);
    else if ((ch === "," || ch === ";") && list.depth === 0) {
      flush(c, open);
      open = false;
    }
  }
  if (segStart < text.length) flush(text.length, open);
  if (!pieces.length) return [textToken(Token, text)];
  if (pos < text.length) pieces.push(textToken(Token, text.slice(pos)));
  return pieces;
}
