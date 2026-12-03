/**
 * Which printing of an Ability wins: the Definitive Edition's (same name) over the original, as for Virtues.
 * Every book still ships its own entry at its own page; `printed` keeps what the book said.
 *
 * @module kinds/abilities/precedence
 */
import { deFirst, reviseFromDE } from "../precedence.js";

/**
 * Fields the Definitive Edition's printing overrides; `description` and `specialties` are compared loosely
 * (words only).
 */
const FIELDS = [
  "category",
  "categoryText",
  "specialties",
  "asterisked",
  "accelerated",
  "description",
];

/**
 * Settles Ability fields across books, in place.
 *
 * First, a record whose book doesn't give its category takes the category of the first same-named record that
 * has one, the Definitive Edition's first; the record gets a note and loses its "category?" issue. Then each
 * non-DE record with a DE record of the same `indexKey` takes the DE's `FIELDS`, recording `revisedBy` and
 * `printed` when any differed.
 *
 * @param {import("../../types.js").AbilityRecord[]} records Every extracted Ability.
 * @returns {{counts: {de: number, unchanged: number, decidedByName: number}}} How many records took the DE's
 *   fields, how many already matched it, and how many had their category decided by name.
 */
export function applyAbilityPrecedence(records) {
  const known = new Map();
  for (const r of deFirst(records)) {
    if (r.category && !known.has(r.indexKey)) known.set(r.indexKey, r.category);
  }
  let decided = 0;
  for (const r of records.filter((r) => !r.category && known.has(r.indexKey))) {
    r.category = known.get(r.indexKey);
    r.issues = r.issues.filter((i) => !i.startsWith("category?"));
    r.notes.push("category as in another book's entry of the same name");
    decided++;
  }
  const counts = reviseFromDE(records, {
    key: (r) => r.indexKey,
    fields: FIELDS,
    loose: ["description", "specialties"],
  });
  return { counts: { ...counts, decidedByName: decided } };
}
