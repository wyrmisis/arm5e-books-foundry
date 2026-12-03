/**
 * Ability extractor. Abilities are written as a heading, the description, and a Specialties line, often with the
 * category in parentheses after it:
 *
 *     #### Animal Handling
 *     Care and use of animals, including raising, tending, grooming, and healing them.<br>
 *     *Specialties:* falconry, specific animals. (General)
 *
 * The Specialties line may also sit at the end of a paragraph ("... **Specialties:** ..."). A heading counts as
 * an Ability when its own text (before any subheading) has one. Abilities that a Virtue grants without such a
 * write-up are added too (see `grantedAbilities`).
 *
 * @module kinds/abilities/extract
 */
import { BookContext, cleanLine } from "../context.js";
import { renderText, squash } from "../../lib/text.js";
import { indexKey } from "../arm5e.js";

const HEADING = /^(#{1,6})\s+/;
/**
 * A Specialties line: at the start of a line, or mid-paragraph after a sentence or `<br>` when set in bold or
 * italics ("...healing them. **Specialties:** falconry"); not a "Specialties:" quoted in passing. Captures the
 * rest of the line.
 */
const SPECIALTIES =
  /(?:^|[.!?)]\s+|<br\s*\/?>\s*)(?:(?:\*{1,2}|_)Specialt(?:y|ies)\s*:?(?:\*{1,2}|_)\s*:?|^Specialt(?:y|ies)\s*:)\s*(.*)$/i;
/**
 * A Virtue's cost line ("*Major, Supernatural*"), capturing the type text after the cost. Under an Ability
 * heading it means the write-up is a Virtue that defines the Ability it grants (Banishing, Mythic Herbalism):
 * both become Items, with the same text.
 */
const COST_LINE =
  /^\*{1,2}(?:Free|Minor|Major)\b,?\s*([^*]*)\*{1,2}\s*(?:<br\s*\/?>)?\s*$/i;
/**
 * Virtue labels around a name: "New Virtue: Banishing", "Major Supernatural Virtue: X", "X — Major Supernatural
 * Mystery Virtue".
 */
const VIRTUE_LABEL =
  /^(?:new\s+)?(?:(?:major|minor|free)\s+)?(?:\w+\s+)?virtue:\s*|\s+[—–-]\s+(?:major|minor|free)\b.*virtue$/gi;

/** Book category words -> arm5e ability categories, first match wins. */
const CATEGORIES = [
  [/supernatural/i, "supernaturalCat"],
  [/arcane/i, "arcane"],
  [/academic/i, "academic"],
  [/martial/i, "martial"],
  [/general/i, "general"],
  [/mystery|mysteries|cult lore/i, "mystery"],
];
const categoryOf = (text) =>
  CATEGORIES.find(([re]) => re.test(text))?.[1] ?? null;
/** A category tag at the end of the Specialties line: "falconry, specific animals. (General)" gives "General". */
const TAG =
  /\(\s*((?:General|Academic|Arcane|Martial|Supernatural|Mystery)(?:[^)]{0,40})?)\)\s*\.?\s*(?:<br\s*\/?>)?\s*$/i;
/** The category in the description: "a Supernatural Ability", "this Academic Ability". */
const IN_TEXT =
  /\b(?:an?|this)\s+((?:General|Academic|Arcane|Martial|Supernatural|Mystery)(?:\s+\w+)?)\s+Ability\b/i;
/** A section heading that gives the category: "Supernatural Abilities". */
const SECTION =
  /\b(General|Academic|Arcane|Martial|Supernatural|Mystery)\s+Abilities\b/i;
const WORDS = "General|Academic|Arcane|Martial|Supernatural|Mystery";
/** A category tag after the name in the heading: "Heartbeast (Supernatural)", "Craft: Farrier (General)". */
const HEADING_TAG = new RegExp(`\\s*\\((${WORDS})\\)\\s*$`, "i");
/**
 * A label before the name in the heading: "New Supernatural Ability: Persona", "New Ability: X", and
 * "Ability Mechanica of Heron" (no colon).
 */
const HEADING_LABEL = new RegExp(
  `^(?:new\\s+)?(?:(${WORDS})\\s+)?ability(?::\\s*|\\s+)`,
  "i",
);
/** A type line of its own before the text: "*Arcane Ability*", "*Academic*". */
const TYPE_LINE = new RegExp(
  `^\\*{1,2}((?:${WORDS})(?:\\s+Ability)?)\\*{1,2}\\s*(?:<br\\s*\\/?>)?\\s*$`,
  "i",
);
/**
 * Names (or descriptions) that say the category: Craft and Profession are General; Theology, Dead Language and
 * Law Academic; "(Organization)/(Area) Lore Ability" General.
 */
const PREFIX = [
  [/^(?:craft|profession)\s*:/i, "General"],
  [/^(?:theology|dead language|law)\s*:/i, "Academic"],
  [/\((?:organization|area)\)\s+lore ability/i, "General"],
];
/** Headings that hold Abilities but aren't one ("New Abilities"); Flaws don't define Abilities. */
const NOT_AN_ABILITY = /^(?:new\s+)?(?:\w+\s+)?abilities$|\bflaw\b/i;

/**
 * Extracts every Ability in one book, then the Abilities its Virtues grant.
 *
 * A heading's own text runs to the next heading of any level; a sidebar heading's text ends with the sidebar,
 * and outside a sidebar, sidebars in between ("Story Seed: ...") are skipped, so an Ability's Specialties line
 * after one is still its own. The description runs to the next heading at the Ability's level or above, a rule,
 * or the end of its sidebar; a leading type or cost line is left out of it (the category has its own field).
 *
 * The category text is the first of: the heading's tag, the heading's label, a type line, the Specialties line's
 * tag (or the next line's), "a/an <Category> Ability" in the text, a name prefix, a Virtue cost line's type, and
 * the section headings above. An asterisk after the name marks an Ability that can't be used untrained; it isn't
 * part of the name, and nor is a pronunciation ("Chirurgy (kie-RUHR-gee)").
 *
 * @param {import("../../types.js").Book} book The book.
 * @param {string} src Its Markdown.
 * @param {import("markdown-it").default} md Markdown parser, for the descriptions.
 * @returns {{abilities: import("../../types.js").AbilityRecord[], unnamed: string[]}} The records, and the
 *   headings with a Specialties line that aren't Abilities.
 */
export function extractAbilities(book, src, md) {
  const ctx = new BookContext(book, src, md);
  const { lines } = ctx;
  const abilities = [];
  const skipped = [];

  for (const heading of ctx.headings) {
    const start = heading.line;
    const quoted = (l) => /^\s*>/.test(l);
    const sidebarHeading = quoted(lines[start]);
    const ownLines = [];
    for (let k = start + 1; k < lines.length; k++) {
      if (sidebarHeading && !quoted(lines[k])) break;
      if (!sidebarHeading && quoted(lines[k])) continue;
      if (HEADING.test(cleanLine(lines[k]))) break;
      ownLines.push(cleanLine(lines[k]));
    }
    const specIndex = ownLines.findIndex((l) => SPECIALTIES.test(l));
    if (specIndex < 0) continue;
    if (NOT_AN_ABILITY.test(heading.text)) {
      skipped.push(`${heading.text} (not an Ability heading)`);
      continue;
    }
    const firstText = ownLines.find((l) => l !== "");
    const costType = firstText?.match(COST_LINE)?.[1]?.trim() ?? null;
    const fromVirtue = costType !== null || /\bvirtue\b/i.test(heading.text);

    const inSidebar = /^\s*>/.test(lines[start]);
    const desc = [];
    for (let k = start + 1; k < lines.length; k++) {
      if (inSidebar && !/^\s*>/.test(lines[k])) break;
      const l = cleanLine(lines[k]);
      const h = l.match(HEADING);
      if (h && h[1].length <= heading.level) break;
      if (/^(?:-{3,}|\*{3,}|_{3,})$/.test(l)) break;
      desc.push(l);
    }
    const firstAt = desc.findIndex((l) => l !== "");
    const typeLine = firstAt >= 0 ? desc[firstAt].match(TYPE_LINE)?.[1] : null;
    if (typeLine || (firstAt >= 0 && COST_LINE.test(desc[firstAt])))
      desc.splice(firstAt, 1);
    const descMd = desc.join("\n").trim();

    const issues = [];
    const specLine = ownLines[specIndex];
    const specialties = specLine
      .match(SPECIALTIES)[1]
      .replace(TAG, "")
      .replace(/[*_]/g, "")
      .replace(/\.\s*$/, "")
      .trim();
    const tag =
      specLine.match(TAG)?.[1] ??
      ownLines
        .slice(specIndex + 1, specIndex + 2)
        .join(" ")
        .match(TAG)?.[1];
    const inText = descMd.match(IN_TEXT)?.[1];
    const section = Object.values(ctx.headingsAbove(start).byLevel)
      .filter((h) => h !== heading)
      .reverse()
      .map((h) => h.text.match(SECTION)?.[1])
      .find(Boolean);
    let name = heading.text.replace(VIRTUE_LABEL, "");
    const label = name.match(HEADING_LABEL);
    if (label) name = name.slice(label[0].length);
    const headingTag = name.match(HEADING_TAG)?.[1];
    if (headingTag) name = name.replace(HEADING_TAG, "");
    const prefix = PREFIX.find(([re]) => re.test(name) || re.test(descMd))?.[1];
    const categoryText =
      headingTag ??
      label?.[1] ??
      typeLine ??
      tag ??
      inText ??
      prefix ??
      costType ??
      section ??
      null;
    const category = categoryText ? categoryOf(categoryText) : null;
    if (!category) issues.push("category? (no tag, text or section says)");

    const rawName = name;
    name = rawName
      .replace(/\\?\*+\s*$/, "")
      .replace(/\\\*/g, "")
      .trim()
      .replace(/\s*\([a-z]+(?:-[a-z]+)+\)$/i, "");
    abilities.push({
      kind: "ability",
      name,
      indexKey: indexKey(name),
      book: book.id,
      source: book.source ?? null,
      anchor: heading.slug,
      page: ctx.pageAt(start),
      line: start + 1,
      category,
      categoryText,
      asterisked: /\*\s*$/.test(
        rawName.replace(/\s*\([a-z]+(?:-[a-z]+)+\)$/i, ""),
      ),
      accelerated: /\baccelerated\s+(?:\w+\s+)?abilit/i.test(descMd),
      fromVirtue,
      specialties,
      description: descMd ? renderText(md, descMd) : "",
      notes: [],
      issues,
    });
  }
  abilities.push(...grantedAbilities(ctx, md, abilities));
  return { abilities, unnamed: skipped };
}

/** A capitalised name of one or more words, with "of", "the" or "and" between: "Saint’s Aid", "Mythic Alchemy". */
const N = "([A-Z][\\w’'\\-]*(?:\\s+(?:of|the|and|[A-Z][\\w’'\\-]*))*)";
/**
 * How a Virtue's text grants the Ability named for it; the last group is the name, an earlier one may be the
 * category: "grants the Ability Saint’s Aid", "a score of 1 in the Mythic Alchemy Supernatural Ability", "gains a
 * Supernatural Ability, called Nature Lore", "gives the character Weal with an initial score of 1", "opens the
 * Ablating Art", "opens the character’s score in Craft Automata".
 */
const GRANTS = [
  `(?:grants?|gives?|confers?)\\s+(?:the\\s+character\\s+|you\\s+|him\\s+|her\\s+)?(?:the\\s+|a\\s+)?(?:(${WORDS})\\s+)?(?:Accelerated\\s+)?(?:(${WORDS})\\s+)?Ability(?:\\s+(?:of|called))?,?\\s+${N}`,
  `score\\s+of\\s+(?:1|one|0|zero)\\s+in\\s+(?:the\\s+)?${N}`,
  `(?:gains?|has)\\s+(?:a|the)\\s+(?:(${WORDS})\\s+)?Ability,?\\s+called\\s+${N}`,
  `gives\\s+the\\s+character\\s+${N}\\s+with\\s+an\\s+initial\\s+score`,
  `opens\\s+the\\s+${N}\\s+Art\\b`,
  `opens\\s+the\\s+character[’']s\\s+score\\s+in\\s+(?:the\\s+)?${N}`,
].map((p) => new RegExp(p));

/**
 * Finds the Abilities that a Virtue grants under its own name ("Weal", "Saint’s Aid", "Ablating") and that the
 * book doesn't write up with a Specialties line.
 *
 * A Virtue is a heading with a cost on its own line ("*Major, Goetic Art*") or in the heading ("Nature Lore
 * (Minor Outer Mystery)"). A Goetic Art Virtue opens the Art it's named for; otherwise one of `GRANTS` must
 * match in the first 700 characters of its text and name the Virtue. The write-up is the book's other section
 * of that name (not a Virtue), without sidebars, since page layout puts boxes like "Ware Guidelines" inside the
 * wrong section; failing that, the Virtue's text. The category comes from the matched words or the cost line,
 * else is Supernatural.
 *
 * @param {import("../context.js").BookContext} ctx The book.
 * @param {import("markdown-it").default} md Markdown parser, for the descriptions.
 * @param {import("../../types.js").AbilityRecord[]} found Abilities already extracted; those aren't repeated.
 * @returns {import("../../types.js").AbilityRecord[]} The granted Abilities, with `grantedBy`.
 */
function grantedAbilities(ctx, md, found) {
  const { lines } = ctx;
  const have = new Set(found.map((r) => r.indexKey));
  const out = [];
  const firstTextLine = (h) => {
    for (let k = h.line + 1; k < lines.length; k++) {
      const l = cleanLine(lines[k]);
      if (l) return { k, l };
    }
    return null;
  };
  for (const heading of ctx.headings) {
    const first = firstTextLine(heading);
    const inHeading = heading.text.match(
      /\s*\(((?:Major|Minor|Free)\b[^)]*)\)\s*$/i,
    );
    const cost =
      first?.l.match(COST_LINE) ??
      (inHeading ? [inHeading[0], inHeading[1]] : null);
    if (!cost) continue;
    const virtueName = heading.text
      .replace(/\s*\((?:Major|Minor|Free)\b[^)]*\)\s*$/i, "")
      .replace(VIRTUE_LABEL, "")
      .replace(/\\?\*+\s*$/, "")
      .trim();
    const body = section(
      ctx,
      heading,
      inHeading && !first?.l.match(COST_LINE) ? heading.line + 1 : first.k + 1,
      false,
    );
    const text = body
      .join(" ")
      .replace(/<[^>]+>|[*_]/g, "")
      .slice(0, 700);
    let granted = null,
      catWord = null;
    if (/goetic art/i.test(cost[1])) granted = virtueName;
    for (const re of granted ? [] : GRANTS) {
      const m = text.match(re);
      if (!m) continue;
      const name = m[m.length - 1].replace(
        /\s+(?:Supernatural\s+)?Ability$/i,
        "",
      );
      if (squash(name) === squash(virtueName)) {
        granted = virtueName;
        catWord = m.slice(1, -1).find(Boolean) ?? null;
        break;
      }
    }
    if (!granted || have.has(indexKey(granted))) continue;
    have.add(indexKey(granted));
    const writeUp = ctx.headings.find(
      (h) =>
        h !== heading &&
        squash(h.text.replace(VIRTUE_LABEL, "")) === squash(granted) &&
        !firstTextLine(h)?.l.match(COST_LINE) &&
        !/\((?:Major|Minor|Free)\b/i.test(h.text),
    );
    const from = writeUp ?? heading;
    const descMd = (
      writeUp ? section(ctx, writeUp, writeUp.line + 1, true) : body
    )
      .join("\n")
      .trim();
    const category = categoryOf(catWord ?? cost[1] ?? "") ?? "supernaturalCat";
    out.push({
      kind: "ability",
      name: granted,
      indexKey: indexKey(granted),
      book: ctx.book.id,
      source: ctx.book.source ?? null,
      anchor: from.slug,
      page: ctx.pageAt(from.line),
      line: from.line + 1,
      category: /goetic art/i.test(cost[1]) ? "supernaturalCat" : category,
      categoryText: catWord ?? cost[1] ?? null,
      asterisked: false,
      accelerated: /\baccelerated\s+(?:\w+\s+)?abilit/i.test(descMd),
      fromVirtue: !writeUp,
      grantedBy: { anchor: heading.slug, name: virtueName },
      specialties: "",
      description: descMd ? renderText(md, descMd) : "",
      notes: [
        writeUp
          ? `granted by the Virtue ${virtueName}; write-up from its own section`
          : `granted by the Virtue ${virtueName}; text from the Virtue`,
      ],
      issues: [],
    });
  }
  return out;
}

/**
 * Collects the lines of a heading's section, cleaned: to the next heading at its level or above, a rule, or the
 * end of its sidebar.
 *
 * @param {import("../context.js").BookContext} ctx The book.
 * @param {object} heading The section's heading.
 * @param {number} from 0-based line to start at.
 * @param {boolean} skipSidebars Leave out sidebars inside a section that isn't itself in one.
 * @returns {string[]} The lines.
 */
function section(ctx, heading, from, skipSidebars) {
  const { lines } = ctx;
  const inSidebar = /^\s*>/.test(lines[heading.line]);
  const out = [];
  for (let k = from; k < lines.length; k++) {
    if (inSidebar && !/^\s*>/.test(lines[k])) break;
    if (skipSidebars && !inSidebar && /^\s*>/.test(lines[k])) continue;
    const l = cleanLine(lines[k]);
    const h = l.match(HEADING);
    if (h && h[1].length <= heading.level) break;
    if (/^(?:-{3,}|\*{3,}|_{3,})$/.test(l)) break;
    out.push(l);
  }
  return out;
}
