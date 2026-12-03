/**
 * Definitive Edition precedence shared by Virtues/Flaws and Abilities. Every book still ships its own
 * record at its own page, but the rules fields come from the Definitive Edition's printing of the same
 * entry; `printed` keeps what the book itself said. Spells, which also have Grand Grimoire reprints, have
 * their own: `kinds/spells/precedence.js`.
 *
 * @module kinds/precedence
 */
import { DE } from "./arm5e.js";
import { comparableWords } from "../lib/text.js";

/**
 * A copy of `records` with the Definitive Edition's first, for passes where the first record seen wins.
 *
 * @param {import("../types.js").KindRecord[]} records Records.
 * @returns {import("../types.js").KindRecord[]} The sorted copy; the order is otherwise kept.
 */
export const deFirst = (records) =>
  [...records].sort((a, b) => (b.book === DE) - (a.book === DE));

/**
 * Copies `fields` from each record's Definitive Edition counterpart onto it, in place. The winner's values
 * are taken even when they mean the same thing; a record only counts as revised, with `revisedBy` and
 * `printed` set, when some field really differs.
 *
 * @param {import("../types.js").KindRecord[]} records Every record of the kind (all books).
 * @param {object} options Options.
 * @param {(r: import("../types.js").KindRecord) => string} options.key Identity of an entry across books,
 *   e.g. kind and index key.
 * @param {string[]} options.fields Fields taken from the Definitive Edition.
 * @param {string[]} [options.loose=[]] Fields compared by their words only (`comparableWords`), so markup
 *   and punctuation changes don't count.
 * @returns {{de: number, unchanged: number}} How many records were revised, and how many had a Definitive
 *   Edition printing that matched their own.
 */
export function reviseFromDE(records, { key, fields, loose = [] }) {
  const de = new Map(
    records.filter((r) => r.book === DE).map((r) => [key(r), r]),
  );
  const counts = { de: 0, unchanged: 0 };
  for (const r of records) {
    if (r.book === DE) continue;
    const winner = de.get(key(r));
    if (!winner) continue;
    const printed = {};
    for (const f of fields) {
      const same = loose.includes(f)
        ? comparableWords(r[f]) === comparableWords(winner[f])
        : r[f] === winner[f];
      if (!same) printed[f] = r[f];
      r[f] = winner[f];
    }
    if (!Object.keys(printed).length) {
      counts.unchanged++;
      continue;
    }
    r.revisedBy = {
      book: winner.book,
      page: winner.page,
      anchor: winner.anchor,
    };
    r.printed = printed;
    counts.de++;
  }
  return counts;
}
