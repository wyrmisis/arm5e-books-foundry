/**
 * Spell extractor. A spell in the books looks like this (blockquoted in inserts, `<br>` line ends):
 *
 * ```
 * ##### Lungs of the Fish
 * MuAq 20<br>                    <- Technique(requisites)Form(requisites) Level; missing in the DE, where
 * R: Touch, D: Sun, T: Part<br>     "Muto Aquam Spells" / "Level 20" headings say it
 * Req: Auram<br>                 <- optional
 * Turns water into air as it …   <- description, one or more paragraphs
 * (Base 4, +1 Touch, +2 Sun, +1 Part)
 * Source: *Magi of Hermes*, 21   <- Grand Grimoire only: where the spell was first printed
 * ```
 *
 * The R/D/T line anchors the search: the name and level line are looked for above it, the rest below.
 * Enchanted-item effects are written up the same way; they are set apart as `effects` for `kinds/enchanted`.
 *
 * @module kinds/spells/extract
 */
import { BookContext, cleanLine } from "../context.js";
import { renderText } from "../../lib/text.js";
import { loadCorrections } from "../../lib/config.js";
import {
  artCode,
  parseArts,
  rangeKey,
  durationKey,
  targetKey,
  indexKey,
  TECHNIQUES,
  FORMS,
} from "../arm5e.js";

/**
 * `config/corrections.json` `itemEffects`, loaded on first use: book id -> [first, last] 1-based line
 * ranges whose spell-shaped blocks are item effects though they print no Penetration line.
 *
 * @type {Object<string, Array<[number, number]>>|null}
 */
let itemRanges = null;
/**
 * Whether a line of a book falls in one of its `itemEffects` ranges.
 *
 * @param {string} bookId Book id.
 * @param {number} line 1-based line.
 * @returns {boolean} True inside a range.
 */
const inItemRange = (bookId, line) => {
  itemRanges ??= loadCorrections().itemEffects ?? {};
  return (itemRanges[bookId] ?? []).some(([a, b]) => line >= a && line <= b);
};

/**
 * The Range/Duration/Target line: groups are the Range, the Duration, and the Target with any flags after
 * it. "R: Touch, D: Sun, T: Part, Ritual<br>" -> "Touch", "Sun", "Part, Ritual"; bold labels ("**R:**") and
 * a Duration without its colon ("D Momentary") occur too.
 */
const RDT =
  /^\*{0,2}R:\*{0,2}\s*(.+?),?\s*\*{0,2}D(?::\*{0,2}|\s)\s*(.+?),?\s*\*{0,2}T:\*{0,2}\s*(.+?)\s*(?:<br\s*\/?>)?\s*$/;
/**
 * The Arts and level line above R/D/T: groups are the Arts and the level ("General"/"Gen" for General
 * spells). "MuAq 20<br>", "Mu(Re)Co(Te) 25", "**CrIg Gen**"; requisites may follow after a space, by name
 * or as codes ("ReCo (Animal, Herbam, Terram) 18", "ReTe (AnAqCoIgHe) 55"); an item's ", 10 penetration"
 * may trail.
 */
const LEVEL_LINE =
  /^\*{0,2}((?:[A-Z][a-z]|\([A-Z][a-z]\))+(?:\s*\((?:[A-Z][a-z]+(?:,\s*[A-Z][a-z]+)*|(?:[A-Z][a-z]){2,})\))?)\s+(\d+|Gen(?:eral)?)\*{0,2}(?:,\s*\d+\s+penetration)?\s*(?:<br\s*\/?>)?\s*$/;
/** An ATX heading line; the group is its text. "##### Lungs of the Fish" -> "Lungs of the Fish". */
const HEADING = /^#{1,6}\s+(.*?)\s*#*\s*$/;
/** A requisites line; the group is the list. "Req: Auram<br>", "**Requisites:** Herbam, Terram". */
const REQ =
  /^\*{0,2}Req(?:uisites?)?:?\*{0,2}:?\s*(.+?)\s*(?:<br\s*\/?>)?\s*$/i;
/**
 * The base note; the group is what follows "Base". "(Base 4, +1 Touch, +2 Sun, +1 Part)", "(Base: 15, +2
 * Voice)", and Through the Aegis' "(Effect: Base 4, +1 Touch; Modifications: …)".
 */
const BASE = /^\((?:Effect:\s*)?Base\b:?(.*?)\)?\.?\s*(?:<br\s*\/?>)?\s*$/i;
/**
 * A variant of another spell, with no base level of its own; groups are the spell and the modifiers.
 * "(Based on *The Inexorable Search*, +1 requisite)".
 */
const BASED_ON =
  /^\(Based on\s+([^,)]+?)\s*(?:,\s*(.*?))?\)?\.?\s*(?:<br\s*\/?>)?\s*$/i;
/**
 * An enchanted-item effect's Penetration or uses line, before or after R/D/T. A spell write-up never has
 * one. "Pen +0, 1/Day", "Pen: 0, 1 use per day, item maintains Concentration", "Charged Item, 0
 * Penetration, 1/day", "+32 Penetration, 12/day", "50/day", "Penetration n/a".
 */
export const PEN_LINE =
  /^\*{0,2}Pen(?:etration)?\b\*{0,2}\s*:?\s*(?:[+\-\u2013]?\s*\d|n\/a\b)|^(?:\d+|unlimited)\s*(?:uses?)?\s*\/\s*day\b|^\+?\s*\d+\s+penetration\b|^\*{0,2}Pen(?:etration)?:|\bcharged item\b.*\bpenetration\b/i;
/**
 * A Grand Grimoire reprint's source line; groups are the original book's title and page.
 * "Source: *Magi of Hermes*, 21" -> "Magi of Hermes", "21"; "page 47" and "p. 47" occur too.
 */
const SOURCE =
  /^Source:\s*\*?(.+?)\*?,\s*(?:p(?:age)?\.?\s*)?(\d+)\s*(?:<br\s*\/?>)?\s*$/i;
/** A heading naming the Arts of the spells under it; groups are Technique and Form. "Muto Aquam Spells". */
const TECHNIQUE_HEADING = new RegExp(
  `^(${Object.values(TECHNIQUES).join("|")})\\s+(${Object.values(FORMS).join("|")})\\b.*spells?`,
  "i",
);
/** A heading naming the level of the spells under it. "Level 20" -> "20"; "General", "Level General". */
const LEVEL_HEADING = /^(?:level\s+(\d+|general)|(general))\s*$/i;

/**
 * The level after adding magnitudes to a base level: levels 1 to 5 step by one, above that by five.
 * Negative counts step down the same way, and never below level 1.
 *
 * @param {number} base Base level.
 * @param {number} n Magnitudes to add (may be negative).
 * @returns {number} The level.
 */
export function addMagnitudes(base, n) {
  let level = base;
  for (let i = 0; i < n; i++) level = level < 5 ? level + 1 : level + 5;
  for (let i = 0; i > n; i--)
    level = level <= 5 ? Math.max(1, level - 1) : level - 5;
  return level;
}

/**
 * Parses the inside of a base note: "4, +1 Touch, +2 Sun, +1 size" -> base level 4 and its modifiers.
 *
 * Every signed number counts as that many magnitudes wherever it sits ("+2 Sun", "Sun +2", "+1 Conc +2
 * Smell"), except "+N levels", which count as levels, and a number after "to", "of", "by", "at", "with",
 * "give(s)" or "grant(s)", which is part of an explanation ("+2 for up to +15 damage").
 *
 * @param {string} inner The note's text after "Base", without the parentheses.
 * @returns {{baseLevel: number|null, magnitudes: number, levels: number, modifiers: string[],
 *   complexity: number, targetSize: number}} The base level (null if the first part isn't a number), the
 *   magnitudes and levels the modifiers add, the modifiers as printed, and the "+N complexity" and "+N size"
 *   magnitudes among them.
 */
export function parseBase(inner) {
  const parts = inner
    .split(/,\s*/)
    .map((p) => p.trim())
    .filter(Boolean);
  const first = parts.shift() ?? "";
  const n = first.match(/^(\d+)/);
  const sum = (re) =>
    parts.reduce((t, p) => t + (Number(p.match(re)?.[1]) || 0), 0);
  const rest = parts.join(", ");
  let magnitudes = 0,
    levels = 0;
  for (const m of rest.matchAll(
    /(?:^|[\s,;(])([+\-\u2013\u2212])\s?(\d+)\b(\s*levels?)?/g,
  )) {
    if (
      /\b(?:to|of|by|at|with|gives?|grants?)\s*$/i.test(
        rest.slice(0, m.index + 1),
      )
    )
      continue;
    const v = (m[1] === "+" ? 1 : -1) * Number(m[2]);
    if (m[3]) levels += v;
    else magnitudes += v;
  }
  return {
    baseLevel: n ? Number(n[1]) : null,
    magnitudes,
    levels,
    modifiers: parts,
    complexity: sum(/^\+(\d+)\s+(?:for\s+)?complexity/i),
    targetSize: sum(/^\+(\d+)\s+(?:for\s+)?size/i),
  };
}

/**
 * The requisites named in "+1 Ignem requisite" modifiers.
 *
 * @param {string[]} modifiers Base note modifiers.
 * @returns {string[]} Art codes.
 */
function requisitesFromModifiers(modifiers) {
  return modifiers
    .map((m) => m.match(/^\+\d+\s+(\w+)\s+requisite/i)?.[1])
    .map((n) => n && artCode(n))
    .filter(Boolean);
}

/**
 * Extracts the spells, and the item effects written up like spells, of one book.
 *
 * From each R/D/T line it looks up, past blank lines, for an item's optional "Expires:" and Penetration
 * lines, the level line and an item's "Enchanted Item, …" / "Invested …" line, then the heading that names
 * the spell (less an "Example Spell:", "New Spell:" or "Sample Spell:" label); then down for an optional
 * Penetration line, the requisites, the description, and the base note and Grand Grimoire source line that
 * end it. Without a level line the Arts and level come from the headings above; with one, a disagreeing
 * heading is reported.
 *
 * A block is an item effect rather than a spell when it has a Penetration line, sits in an `itemEffects`
 * range, has a "*Final Level …*" line just after it, has item modifiers in its base note ("uses per day",
 * "item maintains", triggers…), or has a level above 5 that isn't a multiple of five.
 *
 * Problems are recorded in each record's `issues`: unknown Arts or parameters, no base note, a level the
 * base note doesn't add up to, a Ritual below level 20 (arm5e raises those to 20).
 *
 * @param {import("../../types.js").Book} book The book.
 * @param {string} src Its Markdown.
 * @param {import("markdown-it").default} md Markdown parser.
 * @returns {{spells: import("../../types.js").SpellRecord[], effects: object[], unnamed: number[]}} Spells,
 *   item effects (same shape, `kind` "effect"), and the 1-based lines of R/D/T lines with no heading above
 *   (item effects, powers, examples…).
 */
export function extractSpells(book, src, md) {
  const ctx = new BookContext(book, src, md);
  const { lines } = ctx;
  const spells = [];
  const unnamed = [];
  const effects = [];

  for (let i = 0; i < lines.length; i++) {
    const rdt = cleanLine(lines[i]).match(RDT);
    if (!rdt) continue;
    const issues = [];
    const notes = [];

    let j = i - 1;
    const skipBlank = () => {
      while (j >= 0 && cleanLine(lines[j]) === "") j--;
    };
    skipBlank();
    let levelLine = null;
    let penText = null;
    if (j >= 0 && /^Expires:/i.test(cleanLine(lines[j]))) {
      j--;
      skipBlank();
    }
    if (j >= 0 && PEN_LINE.test(cleanLine(lines[j]))) {
      penText = cleanLine(lines[j]).replace(/\s*<br\s*\/?>\s*$/i, "");
      j--;
      skipBlank();
    }
    const lm = j >= 0 ? cleanLine(lines[j]).match(LEVEL_LINE) : null;
    if (lm) {
      levelLine = lm;
      if (!penText && /,\s*\d+\s+penetration/i.test(cleanLine(lines[j])))
        penText = cleanLine(lines[j]).match(/\d+\s+penetration/i)[0];
      j--;
      skipBlank();
      if (
        /^(?:enchanted item|invested\b|lesser enchant|charged item)/i.test(
          cleanLine(lines[j] ?? ""),
        )
      ) {
        j--;
        skipBlank();
      }
    }
    const hm = j >= 0 ? cleanLine(lines[j]).match(HEADING) : null;
    const heading = hm ? ctx.headingOn(j) : null;
    if (!heading) {
      unnamed.push(i + 1);
      continue;
    }

    let arts = { technique: null, form: null, requisites: [] };
    let levelText = null;
    const fromHeadings = { technique: null, form: null, level: null };
    for (const h of Object.values(ctx.headingsAbove(i).byLevel)) {
      const t = h.text.match(TECHNIQUE_HEADING);
      if (t) {
        fromHeadings.technique = artCode(t[1]);
        fromHeadings.form = artCode(t[2]);
      }
      const l = h.text.match(LEVEL_HEADING);
      if (l) fromHeadings.level = l[1] ?? l[2];
    }
    if (levelLine) {
      arts = parseArts(levelLine[1]);
      levelText = levelLine[2];
      for (const code of arts.unknown)
        issues.push(`"${code}" in "${levelLine[1]}" is not an Art`);
      if (
        fromHeadings.technique &&
        (fromHeadings.technique !== arts.technique ||
          fromHeadings.form !== arts.form)
      ) {
        issues.push(
          `"${levelLine[1]}" but listed under ${TECHNIQUES[fromHeadings.technique]} ${FORMS[fromHeadings.form]}`,
        );
      }
      if (
        fromHeadings.level &&
        fromHeadings.level.toLowerCase() !==
          levelText.toLowerCase().replace(/^gen$/, "general")
      ) {
        issues.push(
          `level ${levelText} but listed under Level ${fromHeadings.level}`,
        );
      }
    } else {
      arts.technique = fromHeadings.technique;
      arts.form = fromHeadings.form;
      levelText = fromHeadings.level;
      if (arts.technique)
        notes.push("technique, form and level from the headings above");
    }
    if (!arts.technique || !arts.form) issues.push("technique/form not found");
    const general = /^gen/i.test(levelText ?? "");
    const level = levelText && !general ? Number(levelText) : null;
    if (levelText === null) issues.push("level not found");

    const [targetText, ...flags] = rdt[3].split(/\s*,\s*/);
    const ritual = flags.some((f) => /ritual/i.test(f));
    const param = (text, keyFn, label) => {
      const key = keyFn(text);
      if (!key) issues.push(`${label} "${text}" not recognised`);
      return { key, text };
    };
    const range = param(rdt[1], rangeKey, "range");
    const duration = param(rdt[2], durationKey, "duration");
    const target = param(targetText, targetKey, "target");

    const description = [];
    let base = null,
      reprintOf = null,
      end = i;
    let baseLine = null;
    for (let k = i + 1; k < lines.length; k++) {
      const line = cleanLine(lines[k]);
      if (HEADING.test(line) || RDT.test(line)) break;
      if (!penText && !description.length && PEN_LINE.test(line)) {
        penText = line.replace(/\s*<br\s*\/?>\s*$/i, "");
        end = k;
        continue;
      }
      const req = line.match(REQ);
      if (req && !description.length) {
        for (const name of req[1].split(/\s*(?:,|\band\b|\/)\s*/)) {
          const code = artCode(name.replace(/[*_.]/g, ""));
          if (code) arts.requisites.push(code);
          else if (name) issues.push(`requisite "${name}" not recognised`);
        }
        end = k;
        continue;
      }
      const sm = line.match(SOURCE);
      if (sm) {
        reprintOf = {
          title: sm[1].replace(/\*/g, "").trim(),
          page: Number(sm[2]),
        };
        const last = description.at(-1);
        if (last && /^\(.*\)\s*(?:<br\s*\/?>)?$/.test(last))
          notes.push(
            description
              .pop()
              .replace(/<br\s*\/?>|[()]/g, "")
              .trim(),
          );
        end = k;
        break;
      }
      const b = line.match(BASE);
      const basedOn = !b && line.match(BASED_ON);
      if (basedOn) notes.push(`based on ${basedOn[1].replace(/[*_]/g, "")}`);
      if (b || basedOn) {
        baseLine = md
          .renderInline(line.replace(/\s*<br\s*\/?>\s*$/i, "").trim())
          .replace(/<a\b[^>]*>([\s\S]*?)<\/a>/g, "$1");
        base = b
          ? parseBase(b[1].replace(/^\s*,?\s*/, ""))
          : { ...parseBase(`0, ${basedOn[2] ?? ""}`), baseLevel: null };
        end = k;
        for (let s = k + 1; s < Math.min(lines.length, k + 3); s++) {
          const sm = cleanLine(lines[s]).match(SOURCE);
          if (sm) {
            reprintOf = {
              title: sm[1].replace(/\*/g, "").trim(),
              page: Number(sm[2]),
            };
            end = s;
            break;
          }
        }
        break;
      }
      description.push(line);
      end = k;
    }
    if (ritual && level !== null && level < 20)
      issues.push(
        `Ritual at level ${level}: arm5e makes rituals level 20 at least`,
      );
    if (!base) issues.push("no (Base …) note");
    else if (level !== null && base.baseLevel !== null && !general) {
      const computed =
        addMagnitudes(base.baseLevel, base.magnitudes) + base.levels;
      if (computed !== level)
        issues.push(`level ${level}, but (Base …) adds up to ${computed}`);
    }
    if (base)
      for (const code of requisitesFromModifiers(base.modifiers))
        arts.requisites.push(code);

    const itemish =
      /\b(?:uses?\s*(?:per|\/)\s*day|\d+\s*\/\s*day|penetration|item maintains|environmental trigger|linked trigger)\b/i;
    const penLine = !!penText;
    const finalLevel = lines
      .slice(end + 1, end + 4)
      .some((l) => /^\*final level\b/i.test(cleanLine(l)));
    const isEffect =
      penLine ||
      inItemRange(book.id, j + 1) ||
      finalLevel ||
      (base && base.modifiers.some((m) => itemish.test(m))) ||
      (level !== null && level > 5 && level % 5 !== 0);
    const name = heading.text.replace(
      /^(?:example|new|sample)\s+spell:\s*/i,
      "",
    );
    const descMd = description
      .join("\n")
      .replace(/<a id="page-[^"]+"><\/a>|<!--[\s\S]*?-->/g, "")
      .trim();
    (isEffect ? effects : spells).push({
      kind: isEffect ? "effect" : "spell",
      name,
      indexKey: indexKey(name),
      book: book.id,
      source: book.source ?? null,
      anchor: heading.slug,
      page: ctx.pageAt(i),
      line: j + 1,
      technique: arts.technique,
      form: arts.form,
      requisites: [...new Set(arts.requisites)].filter(
        (c) => c !== arts.technique && c !== arts.form,
      ),
      level,
      general,
      ritual,
      range,
      duration,
      target,
      baseLine,
      penText,
      baseLevel: base?.baseLevel ?? null,
      modifiers: base?.modifiers ?? [],
      complexity: base?.complexity ?? 0,
      targetSize: base?.targetSize ?? 0,
      description: descMd ? renderText(md, descMd) : "",
      reprintOf,
      notes,
      issues,
    });
    i = Math.max(i, end);
  }
  return { spells, effects, unnamed };
}
