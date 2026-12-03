/**
 * Hermetic spell guideline extractor (arm5e "baseEffect" Items). Books list guidelines under a Technique
 * and Form heading, one level label per paragraph:
 *
 * ```
 * ### Creo Animal Guidelines
 * (intro paragraphs)
 * **Level 5:** Create an animal product, such as spidersilk or wool.<br>
 * Create a dead animal.
 *
 * **General:** Ward the target against creatures with Might …
 * ```
 *
 * Each `<br>`-separated line of a labelled paragraph is a guideline at that level, as arm5e-compendia splits
 * them. Paragraphs without a label are the section's introduction or notes, not guidelines. The run ends
 * at the next heading. The Definitive Edition prints the lists as tables: "| 2 | • a<br>• b |".
 *
 * "Intellego (Form)" sections hold guidelines for every Form: one record per Form, with the text as
 * printed. A Form-only heading ("#### Ignem" under "## Ward Guidelines") has no Technique;
 * `config/corrections.json` `guidelineTechnique` gives it, keyed "<book>|<section slug>", else the record
 * is reported and not shipped. Non-Hermetic guidelines (Hedge Magic, Realms powers, runes) aren't
 * extracted: baseEffect Items need a Hermetic Technique and Form.
 *
 * @module kinds/guidelines/extract
 */
import { BookContext, cleanLine } from "../context.js";
import { TECHNIQUES, FORMS, indexKey } from "../arm5e.js";

/** Technique names, as a regex alternation. */
const T = Object.values(TECHNIQUES).join("|");
/** Form names, as a regex alternation. */
const F = Object.values(FORMS).join("|");
/**
 * A Technique and Form guidelines heading; groups are the Technique and the Form (or "(Form)"), as names
 * or codes. "Creo Animal Guidelines", "New Rego Animal Guideline", "New Guidelines: Rego Herbam",
 * "Intellego (Form)", "New: CrVi Guidelines".
 */
const TEFO_HEADING = new RegExp(
  `^(?:New:?\\s+)?(?:Guidelines?:\\s*)?(${T}|Cr|In|Mu|Pe|Re)\\s*(${F}|\\(Form\\)|An|Aq|Au|Co|He|Ig|Im|Me|Te|Vi)(?:\\s+Guidelines?)?$`,
  "i",
);
/**
 * A Definitive Edition guideline table row; groups are the level and the cell of guidelines.
 * "| 2 | • Give an animal…<br>• Preserve a corpse… |".
 */
const ROW = /^\|\s*(\d+|General)\s*\|(.*)\|\s*$/i;
/** A heading that is just a Form's name ("Ignem"), as in a ward guidelines section. */
const FORM_HEADING = new RegExp(`^(${F})$`, "i");
/**
 * A paragraph's level label; groups are the level, or "General". "**Level 5:** Create…", "**Level 10**:
 * …", "**General:** Ward…".
 */
const LABEL = /^\*\*(?:Level\s+(\d+)|(General))\s*:?\s*\*\*\s*:?\s*/i;
/** Any ATX heading line. */
const HEADING = /^#{1,6}\s/;
/**
 * The code in `table` for an Art's name or code, any case.
 *
 * @param {Object<string, string>} table `TECHNIQUES` or `FORMS`.
 * @param {string} name Name or code.
 * @returns {string|null} The code, or null.
 */
const byName = (table, name) =>
  Object.entries(table).find(
    ([c, n]) =>
      n.toLowerCase() === name.toLowerCase() || c === name.toLowerCase(),
  )?.[0] ?? null;

/**
 * Inline Markdown -> plain text: the book's words without markup or link targets, entities decoded.
 *
 * @param {import("markdown-it").default} md Markdown parser.
 * @param {string} text Inline Markdown.
 * @returns {string} Plain text, single-spaced.
 */
function plain(md, text) {
  const html = md.renderInline(text);
  return html
    .replace(/<[^>]+>/g, "")
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/\s+/g, " ")
    .trim();
}

/**
 * Extracts the Hermetic guidelines of one book.
 *
 * A section's run ends at the next heading or thematic break, or, for a heading in a sidebar, at the end
 * of the blockquote. A blank line ends a labelled paragraph. General guidelines get level 1, as
 * arm5e-compendia stores them. A Technique and Form heading mentioning "guideline" but with no level labels
 * under it is reported in `unnamed`.
 *
 * @param {import("../../types.js").Book} book The book.
 * @param {string} src Its Markdown.
 * @param {import("markdown-it").default} md Markdown parser.
 * @returns {{guidelines: import("../../types.js").GuidelineRecord[], unnamed: string[]}} The guidelines, in
 *   book order (`order` counts them within a section), and the skipped headings.
 */
export function extractGuidelines(book, src, md) {
  const ctx = new BookContext(book, src, md);
  const { lines } = ctx;
  const guidelines = [];
  const skipped = [];

  for (const heading of ctx.headings) {
    const text = heading.text.trim();
    const tefo = text.match(TEFO_HEADING);
    const formOnly = !tefo && text.match(FORM_HEADING);
    if (!tefo && !formOnly) continue;
    const technique = tefo ? byName(TECHNIQUES, tefo[1]) : null;
    const generic = tefo && /^\(form\)$/i.test(tefo[2]);
    const forms = generic
      ? Object.keys(FORMS)
      : [byName(FORMS, tefo ? tefo[2] : formOnly[1])];
    const parent = formOnly
      ? Object.values(ctx.headingsAbove(heading.line).byLevel)
          .filter((h) => h.level < heading.level)
          .pop()
      : null;

    const inSidebar = /^\s*>/.test(lines[heading.line]);
    let level,
      general = false,
      labelled = false,
      order = 0,
      inLabelled = false;
    for (let k = heading.line + 1; k < lines.length; k++) {
      if (inSidebar && !/^\s*>/.test(lines[k])) break;
      const l = cleanLine(lines[k]);
      if (HEADING.test(l)) break;
      if (/^(?:-{3,}|\*{3,}|_{3,})$/.test(l)) break;
      if (!l) {
        inLabelled = false;
        continue;
      }
      let body = l;
      const label = l.match(LABEL);
      const row = !label && l.match(ROW);
      if (row) {
        labelled = true;
        general = /general/i.test(row[1]);
        level = general ? 1 : Number(row[1]);
        body = row[2].replace(/\s*•\s*/g, "<br>");
      } else if (/^\|/.test(l)) continue;
      else if (label) {
        labelled = true;
        general = !!label[2];
        level = general ? 1 : Number(label[1]);
        body = l.slice(label[0].length);
      } else if (!inLabelled) continue;
      inLabelled = true;
      for (const part of body.split(/<br\s*\/?>/i)) {
        const name = plain(md, part);
        if (!name) continue;
        order++;
        for (const form of forms)
          guidelines.push({
            kind: "guideline",
            name,
            technique,
            form,
            level,
            general,
            generic,
            book: book.id,
            source: book.source ?? null,
            anchor: heading.slug,
            section: parent ? `${parent.slug}` : null,
            page: ctx.pageAt(k),
            line: k + 1,
            order,
            unlabelled: !label && !row,
            indexKey: indexKey(name).slice(0, 80),
            issues: technique
              ? []
              : [
                  `no Technique: Form-only heading "${text}" under "${parent?.text ?? "?"}"`,
                ],
          });
      }
    }
    if (!labelled && tefo && /guideline/i.test(text))
      skipped.push(`${text} (no level labels)`);
  }
  return { guidelines, unnamed: skipped };
}
