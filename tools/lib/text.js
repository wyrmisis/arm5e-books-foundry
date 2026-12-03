/**
 * Small text helpers: HTML and Markdown-table escaping, blockquote stripping, Markdown to Item HTML, and
 * normalised forms of strings for comparing them.
 *
 * @module lib/text
 */
/** Entity for each character the escapers replace. */
const HTML_ENTITIES = { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" };

/**
 * Escapes `&`, `<` and `>` for HTML text content (quotes are left alone).
 *
 * @param {*} s Value; converted with `String`.
 * @returns {string} The escaped text.
 */
export const escapeHtml = (s) =>
  String(s).replace(/[&<>]/g, (c) => HTML_ENTITIES[c]);
/**
 * Escapes `&`, `<`, `>` and `"` for a double-quoted HTML attribute value.
 *
 * @param {*} s Value; converted with `String`.
 * @returns {string} The escaped text.
 */
export const escapeHtmlAttr = (s) =>
  String(s).replace(/[&<>"]/g, (c) => HTML_ENTITIES[c]);
/**
 * Escapes `|` for a Markdown table cell; null and undefined become "".
 *
 * @param {*} s Value.
 * @returns {string} The cell text.
 */
export const markdownCell = (s) => String(s ?? "").replace(/\|/g, "\\|");

/**
 * Strips blockquote markers from the start of a line: "> > text" becomes "text".
 *
 * @param {string} line One Markdown line.
 * @returns {string} The line without its leading `>` markers.
 */
export function unquote(line) {
  return line.replace(/^(\s*>\s?)+/, "");
}

/**
 * Renders Markdown to HTML for an Item's text. Links keep their text but lose the link: they point into
 * the books, which an Item can't follow. markdown-it parses the links first, so targets with parentheses
 * or angle brackets come out whole.
 *
 * @param {import("markdown-it").default} md Markdown parser.
 * @param {string} markdown Markdown source.
 * @returns {string} Trimmed HTML without `<a>` elements.
 */
export function renderText(md, markdown) {
  return md
    .render(markdown)
    .replace(/<a\b[^>]*>([\s\S]*?)<\/a>/g, "$1")
    .trim();
}

/**
 * Lower-cases a string and drops everything but ASCII letters and digits, to compare names regardless of
 * case and punctuation ("Weal" and "weal", "Area Lore: Rome" and "area lore rome").
 *
 * @param {string} s The string.
 * @returns {string} The squashed string.
 */
export const squash = (s) => s.toLowerCase().replace(/[^a-z0-9]/g, "");

/**
 * Words of a field value, for telling a real change between printings from the same thing worded or
 * marked up differently: lower-cased, HTML tags and `*`/`_` removed, and every run of characters other
 * than `a-z`, `0-9`, `+` and `-` turned into one space.
 *
 * @param {*} v Value; null and undefined count as "".
 * @returns {string} Space-separated words.
 */
export const comparableWords = (v) =>
  String(v ?? "")
    .toLowerCase()
    .replace(/<[^>]+>|[*_]/g, "")
    .replace(/[^a-z0-9+-]+/g, " ")
    .trim();
