/**
 * Which printing of a spell wins. A spell can be printed several times: in its original book, reprinted
 * (sometimes corrected) in the Grand Grimoire, and, for ArM5 spells, revised in the Definitive Edition.
 * Every book still ships its own spells, at its own page, but the rules data and text come from the
 * highest-precedence printing:
 *
 * 1. the Definitive Edition (same name, same Form);
 * 2. the Grand Grimoire (its "Source: *Book*, page" line names the original);
 * 3. the original printing.
 *
 * The record keeps what its own book printed in `printed`, for each field the winning printing changed,
 * and says where the winner is in `revisedBy`.
 *
 * @module kinds/spells/precedence
 */
import { DE } from "../arm5e.js";
import { comparableWords } from "../../lib/text.js";

/** Book id of The Grand Grimoire of Hermetic Spells, which reprints spells from other books. */
export const GRAND_GRIMOIRE = "the-grand-grimoire-of-hermetic-spells";

/** Fields taken from the winning printing. */
export const RULES_FIELDS = [
  "technique",
  "form",
  "requisites",
  "level",
  "general",
  "ritual",
  "range",
  "duration",
  "target",
  "baseLevel",
  "baseLine",
  "modifiers",
  "complexity",
  "targetSize",
  "description",
];

/**
 * A book title for comparison: no accents, lower case, "revised" and "(Revised Edition)" dropped, "&" as
 * "and", punctuation as spaces, no leading "the".
 *
 * @param {string} t Title.
 * @returns {string} The normalised title.
 */
const normTitle = (t) =>
  t
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/\(revised edition\)|revised/g, "")
    .replace(/&/g, "and")
    .replace(/[^a-z0-9]+/g, " ")
    .replace(/^the /, "")
    .trim();

/** Grand Grimoire source titles (normalised) that are neither a config title nor a prefix of one. */
const TITLE_ALIASES = {
  "calebais the broken covenant": "broken-covenant-of-calebais",
  "guardians of the forest": "guardians-of-the-forests-the-rhine-tribunal",
};

/**
 * Maps a book title as a Grand Grimoire source line prints it to a book id: "Houses of Hermes –
 * Societates" -> "hoh-societates". An alias, else the title equal to it, else the one title it is a prefix
 * of (when only one).
 *
 * @param {import("../../types.js").BooksConfig} cfg Books config.
 * @returns {(title: string) => string|null} Title -> book id, or null.
 */
export function titleResolver(cfg) {
  const books = cfg.books.map((b) => ({ id: b.id, t: normTitle(b.title) }));
  return (title) => {
    const t = normTitle(title);
    if (TITLE_ALIASES[t]) return TITLE_ALIASES[t];
    const exact = books.find((b) => b.t === t);
    if (exact) return exact.id;
    const prefixed = books.filter((b) => b.t.startsWith(t));
    return prefixed.length === 1 ? prefixed[0].id : null;
  };
}

/**
 * Whether a later printing's field is a real change or the same thing worded differently ("Diam" /
 * "Diameter", "+1 Conc" / "+1 Concentration", curly quotes, markup). Range, Duration and Target compare
 * by key (by words when neither has a key); modifiers by their signed numbers; requisites as sets;
 * description and base line by their words; anything else exactly.
 *
 * @param {string} field Field name, one of `RULES_FIELDS`.
 * @param {*} a This printing's value.
 * @param {*} b The winner's value.
 * @returns {boolean} True when they mean the same.
 */
function sameMeaning(field, a, b) {
  if (["range", "duration", "target"].includes(field))
    return (
      a?.key === b?.key &&
      (a?.key || comparableWords(a?.text) === comparableWords(b?.text))
    );
  if (field === "modifiers") {
    const nums = (m) =>
      m
        .map((x) =>
          x
            .match(/^[+\-\u2013\u2212]\s*\d+/)?.[0]
            .replace(/\s|[\u2013\u2212]/g, (c) => (c.trim() ? "-" : "")),
        )
        .filter(Boolean)
        .sort()
        .join();
    return nums(a ?? []) === nums(b ?? []);
  }
  if (field === "requisites")
    return [...(a ?? [])].sort().join() === [...(b ?? [])].sort().join();
  if (field === "description" || field === "baseLine")
    return comparableWords(a) === comparableWords(b);
  return JSON.stringify(a) === JSON.stringify(b);
}
/**
 * Where a record is printed, for `revisedBy`.
 *
 * @param {import("../../types.js").SpellRecord} r Spell record.
 * @returns {{book: string, page: string|null, anchor: string|null}} Its place.
 */
const where = (r) => ({ book: r.book, page: r.page, anchor: r.anchor });

/**
 * Applies precedence to every spell, in place.
 *
 * First each Grand Grimoire reprint is linked to the spell it reprints (`reprintOf.book` is set): the
 * same index key in the source book, else a spell there with the same Form and level on the source page.
 * A reprint of a spell that its original book only gives as a stat-block entry ("- Champion's Strength
 * (CrAn 40, Ritual/+54): …") is the only full write-up, so a record made from the reprint is added for the
 * original book (`fromStatBlock`), placed where `locate` finds the name.
 *
 * Then every other non-DE, non-Grand-Grimoire spell takes `RULES_FIELDS` from its Definitive Edition
 * printing (same index key and Form), else from its Grand Grimoire reprint. The winner's wording is taken
 * either way; `revisedBy` and `printed` are only set when a field really differs (`sameMeaning`). A
 * set-level version of a General spell (Circular Ward Against Demons, level 30) is its own spell and isn't
 * revised. A revised spell's issues become the winner's; its own are kept in `printedIssues`.
 *
 * @param {import("../../types.js").SpellRecord[]} records Extracted spells of all books; added to.
 * @param {import("../../types.js").BooksConfig} cfg Books config.
 * @param {object} [helpers] Helpers.
 * @param {(bookId: string, name: string) => {anchor: string|null, line: number}|null} [helpers.locate]
 *   Where a name is first mentioned in a book; without it no stat-block spells are made.
 * @returns {{counts: {de: number, grandGrimoire: number, unchanged: number, fromStatBlocks: number},
 *   unlinked: import("../../types.js").SpellRecord[]}} How many spells each printing revised, how many had
 *   a later printing matching their own, how many were made from stat-block entries; and the reprints
 *   that couldn't be linked to an original.
 */
export function applyPrecedence(records, cfg, { locate } = {}) {
  const resolveTitle = titleResolver(cfg);
  const deByKey = new Map(
    records.filter((r) => r.book === DE).map((r) => [r.indexKey, r]),
  );
  const byBookKey = new Map(records.map((r) => [`${r.book}|${r.indexKey}`, r]));

  const reprintOf = new Map();
  const unlinked = [];
  for (const gg of records.filter(
    (r) => r.book === GRAND_GRIMOIRE && r.reprintOf,
  )) {
    const book = resolveTitle(gg.reprintOf.title);
    const original =
      book &&
      (byBookKey.get(`${book}|${gg.indexKey}`) ??
        records.find(
          (r) =>
            r.book === book &&
            r.form === gg.form &&
            r.level === gg.level &&
            String(r.page) === String(gg.reprintOf.page),
        ));
    gg.reprintOf.book = book;
    if (original) reprintOf.set(original, gg);
    else unlinked.push(gg);
  }

  const fromStatBlocks = [];
  for (const gg of unlinked.filter((r) => r.reprintOf.book && locate)) {
    const spot = locate(gg.reprintOf.book, gg.name);
    if (!spot) continue;
    const r = {
      ...structuredClone(gg),
      book: gg.reprintOf.book,
      source: cfg.books.find((b) => b.id === gg.reprintOf.book)?.source ?? null,
      anchor: spot.anchor,
      page: String(gg.reprintOf.page),
      line: spot.line,
      reprintOf: null,
      revisedBy: where(gg),
      printed: {},
      fromStatBlock: true,
      notes: [
        ...gg.notes,
        "only a stat-block entry in its own book; rules and text from the Grand Grimoire",
      ],
    };
    records.push(r);
    fromStatBlocks.push(r);
  }

  const counts = {
    de: 0,
    grandGrimoire: 0,
    unchanged: 0,
    fromStatBlocks: fromStatBlocks.length,
  };
  for (const r of records) {
    if (
      r.book === DE ||
      r.book === GRAND_GRIMOIRE ||
      fromStatBlocks.includes(r)
    )
      continue;
    const de = deByKey.get(r.indexKey);
    const winner = de && de.form === r.form ? de : (reprintOf.get(r) ?? null);
    if (!winner) continue;
    if (winner.general !== r.general) continue;
    const printed = {};
    for (const f of RULES_FIELDS) {
      if (!sameMeaning(f, r[f], winner[f])) printed[f] = r[f];
      r[f] = structuredClone(winner[f]);
    }
    if (!Object.keys(printed).length) {
      counts.unchanged++;
      continue;
    }
    r.revisedBy = where(winner);
    r.printed = printed;
    if (r.issues.length) r.printedIssues = r.issues;
    r.issues = [...winner.issues];
    counts[winner.book === DE ? "de" : "grandGrimoire"]++;
  }
  return {
    counts,
    unlinked: unlinked.filter(
      (g) => !fromStatBlocks.some((r) => r.revisedBy.anchor === g.anchor),
    ),
  };
}
