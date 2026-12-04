/**
 * Pairs arm5e-compendia spells with extracted ones.
 *
 * @module kinds/spells/match
 */
import { sourceResolver } from "../compendia.js";

/**
 * Words of an index key for fuzzy name matching: longer than two letters, without a final "s".
 *
 * @param {string} k Index key.
 * @returns {Set<string>} The words.
 */
const words = (k) =>
  new Set(
    k
      .split("-")
      .filter((w) => w.length > 2)
      .map((w) => w.replace(/s$/, "")),
  );

/**
 * Pairs arm5e-compendia spells with extracted ones: the same book (from the document's `source`) and
 * index key, or failing that the same book, Technique and Form and most words of the name in common
 * ("Circle of Encompassing Flame" / "…Flames": more than 60% of the longer name's words). Each record
 * matches one document at most, and every document with its exact key is matched before any near one, so a
 * near name never takes the record of an exact one. Grand Grimoire reprints never match.
 *
 * @param {import("../../types.js").SpellRecord[]} records Extracted spells.
 * @param {import("../../types.js").CompendiaDoc[]} docs arm5e-compendia spells.
 * @param {import("../../types.js").BooksConfig} cfg Books config.
 * @returns {{matches: Map<import("../../types.js").CompendiaDoc, import("../../types.js").SpellRecord>,
 *   notFound: object[], unmapped: import("../../types.js").CompendiaDoc[]}} `matches`: document -> record;
 *   `notFound`: documents (with their `book`) not found in their book; `unmapped`: documents whose source
 *   names no known book.
 */
export function matchSpells(records, docs, cfg) {
  const resolve = sourceResolver(cfg);
  const candidates = records.filter((r) => !r.reprintOf);
  const byBookKey = new Map(
    candidates.map((r) => [`${r.book}|${r.indexKey}`, r]),
  );
  const taken = new Set();
  const matches = new Map();
  const notFound = [];
  const unmapped = [];
  const near = (book, d) => {
    const mine = words(d.system.indexKey || "");
    let best = null,
      bestScore = 0.6;
    for (const r of candidates) {
      if (r.book !== book || taken.has(r)) continue;
      if (
        r.technique !== d.system.technique?.value ||
        r.form !== d.system.form?.value
      )
        continue;
      const w = words(r.indexKey);
      const score =
        [...w].filter((x) => mine.has(x)).length /
        Math.max(w.size, mine.size, 1);
      if (score > bestScore) {
        best = r;
        bestScore = score;
      }
    }
    return best;
  };
  const left = [];
  for (const d of docs) {
    const book = resolve(d.system.source);
    if (!book) {
      unmapped.push(d);
      continue;
    }
    const r = byBookKey.get(`${book}|${d.system.indexKey || d.name}`);
    if (!r || taken.has(r)) {
      left.push([d, book]);
      continue;
    }
    taken.add(r);
    matches.set(d, r);
  }
  for (const [d, book] of left) {
    const r = near(book, d);
    if (!r) {
      notFound.push({ ...d, book });
      continue;
    }
    taken.add(r);
    matches.set(d, r);
  }
  return { matches, notFound, unmapped };
}
