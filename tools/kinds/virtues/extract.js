/**
 * Virtue and Flaw extractor. Nearly every book writes them as a heading followed by a cost/type line:
 *
 *     #### Afflicted Tongue
 *     *Minor, General*<br>
 *     You have a speech impediment, ...
 *
 * Some put cost and type in the heading instead: "#### Secret Name (Minor House Mystery)". Whether an entry is a
 * Virtue or a Flaw comes from a "Virtue:"/"Flaw:" label in its name, else its type text, else the section
 * headings above it ("## Flaws", "New Virtues"); otherwise it is left undecided for precedence, corrections and
 * the report to settle.
 *
 * @module kinds/virtues/extract
 */
import { BookContext, cleanLine } from "../context.js";
import { renderText } from "../../lib/text.js";
import { indexKey } from "../arm5e.js";

/**
 * A cost/type line under the heading: cost (one size, or "X or Y") then the type text, in italics or bold, with
 * an optional parenthesised word after the cost and a trailing `<br>`. "*Major or Minor, Supernatural*<br>"
 * gives `["Major or Minor", "Supernatural"]`.
 */
const COST_LINE =
  /^\*{1,2}((?:Free|Minor|Major)(?:\s+or\s+(?:Free|Minor|Major))?)\s*(?:\(\w+\))?,\s*([^*]+?)\*{1,2}\s*(?:<br\s*\/?>)?\s*$/i;
/**
 * Cost and type in the heading: "Secret Name (Minor House Mystery)" gives
 * `["Secret Name", "Minor", "House Mystery"]`.
 */
const COST_IN_HEADING = /^(.+?)\s*\((Free|Minor|Major)[,\s]+([^)]*)\)\s*$/i;
const HEADING = /^(#{1,6})\s+/;

/** Type text -> arm5e `virtueFlawTypes` key, first match wins; unlisted types fall back to "other". */
const TYPE_KEYS = [
  [/social status|^status$|^social$/i, "social"],
  [/hermetic/i, "hermetic"],
  [/supernatural/i, "supernatural"],
  [/personality/i, "personality"],
  [/story/i, "story"],
  [/heroic/i, "heroic"],
  [/child/i, "child"],
  [/general/i, "general"],
];
/** Section headings that look like entries, e.g. "New Virtues" over a sidebar list, "Common Flaws". */
const LIST_HEADING =
  /^(?:new |common |forbidden |major |minor |free )*(?:virtues?|flaws?)(?: and (?:virtues?|flaws?))?$/i;
/**
 * Type text of entries that aren't Virtues or Flaws (Infernal powers and methods, Goetic Arts, ...) unless the
 * text also says "Virtue" or "Flaw"; those are skipped and counted as `unnamed`.
 */
const NOT_VIRTUES = /\b(?:ability|power|method|art|form|hook|boon)\b/i;

/**
 * Maps a book's type text to an arm5e Virtue/Flaw type key.
 *
 * @param {string} text Type text, e.g. "Social Status", "Supernatural".
 * @returns {string} The key, e.g. "social", or "other".
 */
export function typeKey(text) {
  for (const [re, key] of TYPE_KEYS) if (re.test(text)) return key;
  return "other";
}

const cap = (s) => s.charAt(0).toUpperCase() + s.slice(1).toLowerCase();

/**
 * Decides Virtue or Flaw from the type text ("Flaw"; "Virtue" or "Quality"), else from the section headings
 * above, innermost first: the first that names only one of them.
 *
 * @param {import("../context.js").BookContext} ctx The book.
 * @param {number} line 0-based line of the entry's heading.
 * @param {string} typeText The entry's type text.
 * @param {object} heading The entry's own heading, left out of the search.
 * @returns {"virtue"|"flaw"|null} The kind, or null if nothing says.
 */
function kindOf(ctx, line, typeText, heading) {
  if (/\bflaw\b/i.test(typeText)) return "flaw";
  if (/\bvirtue\b|\bquality\b/i.test(typeText)) return "virtue";
  const above = Object.values(ctx.headingsAbove(line).byLevel)
    .filter((h) => h !== heading)
    .reverse();
  for (const h of above) {
    const v = /\bvirtues?\b/i.test(h.text),
      f = /\bflaws?\b/i.test(h.text);
    if (v && !f) return "virtue";
    if (f && !v) return "flaw";
  }
  return null;
}

/**
 * Extracts every Virtue and Flaw in one book.
 *
 * The description runs to the next heading at the entry's level or above, a horizontal rule (which ends a
 * chapter or insert), or the end of the sidebar if the entry is in one; it doesn't include the cost/type line.
 * A "New Virtue: Font of Knowledge" label sets the kind and is dropped from the name; a Mystery type makes a
 * Virtue. An entry costed "Major or Minor" becomes one record per size, named as arm5e-compendia does
 * ("Amorphous - Major").
 *
 * @param {import("../../types.js").Book} book The book.
 * @param {string} src Its Markdown.
 * @param {import("markdown-it").default} md Markdown parser, for the descriptions.
 * @returns {{virtues: import("../../types.js").VirtueRecord[], unnamed: string[]}} The records, and the skipped
 *   entries whose type isn't a Virtue or Flaw, as "Name (type)".
 */
export function extractVirtues(book, src, md) {
  const ctx = new BookContext(book, src, md);
  const { lines } = ctx;
  const virtues = [];
  const skipped = [];

  for (const heading of ctx.headings) {
    const start = heading.line;
    let name = heading.text,
      impact = null,
      typeText = null,
      body = start + 1;
    const inHeading = heading.text.match(COST_IN_HEADING);
    if (inHeading) {
      [, name, impact, typeText] = inHeading;
    } else {
      let j = start + 1;
      while (j < lines.length && cleanLine(lines[j]) === "") j++;
      const m = j < lines.length && cleanLine(lines[j]).match(COST_LINE);
      if (!m) continue;
      [, impact, typeText] = m;
      body = j + 1;
    }
    typeText = typeText.replace(/\s+/g, " ").trim();
    if (LIST_HEADING.test(name.trim())) continue;
    if (NOT_VIRTUES.test(typeText) && !/virtue|flaw/i.test(typeText)) {
      skipped.push(`${name} (${typeText})`);
      continue;
    }

    const level = heading.level;
    const inSidebar = /^\s*>/.test(lines[start]);
    const desc = [];
    let k = body;
    for (; k < lines.length; k++) {
      if (inSidebar && !/^\s*>/.test(lines[k])) break;
      if (/^(?:-{3,}|\*{3,}|_{3,})$/.test(cleanLine(lines[k]))) break;
      const h = cleanLine(lines[k]).match(HEADING);
      if (h && h[1].length <= level) break;
      desc.push(cleanLine(lines[k]));
    }
    const issues = [];
    const label = name.match(/^(?:new\s+)?(virtue|flaw):\s*/i);
    if (label) name = name.slice(label[0].length);
    const kind = label
      ? label[1].toLowerCase()
      : /\bmystery\b/i.test(typeText)
        ? "virtue"
        : kindOf(ctx, start, typeText, heading);
    if (!kind) issues.push("Virtue or Flaw? (no section heading or type says)");
    const descMd = desc.join("\n").trim();
    if (!descMd) issues.push("no description");

    const sizes = impact.split(/\s+or\s+/i);
    for (const size of sizes)
      virtues.push({
        kind,
        name: sizes.length > 1 ? `${name.trim()} - ${cap(size)}` : name.trim(),
        indexKey: indexKey(
          sizes.length > 1 ? `${name.trim()} - ${size}` : name.trim(),
        ),
        book: book.id,
        source: book.source ?? null,
        anchor: heading.slug,
        page: ctx.pageAt(start),
        line: start + 1,
        impact: size.toLowerCase(),
        typeText,
        type: typeKey(typeText),
        tainted: /tainted/i.test(typeText),
        description: descMd ? renderText(md, descMd) : "",
        notes: [],
        issues,
      });
  }
  return { virtues, unnamed: skipped };
}
