/**
 * Pairs arm5e-compendia Abilities with extracted ones.
 *
 * @module kinds/abilities/match
 */
import { indexKey } from "../arm5e.js";
import {
  hasCompendiaPack,
  loadCompendia,
  sourceResolver,
} from "../compendia.js";

/**
 * Pairs arm5e-compendia Ability documents with extracted records: same book (from the document's `source`) and
 * same name, by the document's name without trailing asterisks, else by its `indexKey`. The name goes first: some
 * documents carry the `indexKey` of the document they were copied from. "&" and "and" count as the same
 * ("Civil and Canon Law").
 *
 * @param {import("../../types.js").AbilityRecord[]} records Extracted records.
 * @param {import("../../types.js").CompendiaDoc[]} docs arm5e-compendia ability documents.
 * @param {import("../../types.js").BooksConfig} cfg Books config, to resolve each document's `source`.
 * @returns {{matches: Map<import("../../types.js").CompendiaDoc, import("../../types.js").AbilityRecord>,
 *   notFound: object[], unmapped: import("../../types.js").CompendiaDoc[]}} Document -> record; documents not
 *   found in their book (copies with a `book` field added); documents whose `source` names no known book.
 */
export function matchAbilities(records, docs, cfg) {
  const resolve = sourceResolver(cfg);
  const norm = (k) =>
    k
      .replace(/(^|-)and(?=-|$)/g, "$1")
      .replace(/-+/g, "-")
      .replace(/^-|-$/g, "");
  const byKey = new Map(
    records.map((r) => [`${r.book}|${norm(r.indexKey)}`, r]),
  );
  const matches = new Map();
  const notFound = [];
  const unmapped = [];
  for (const d of docs) {
    const book = resolve(d.system.source);
    if (!book) {
      unmapped.push(d);
      continue;
    }
    const r = [indexKey(d.name.replace(/\*+$/, "")), d.system.indexKey]
      .filter(Boolean)
      .map((k) => byKey.get(`${book}|${norm(k)}`))
      .find(Boolean);
    if (r) matches.set(d, r);
    else notFound.push({ ...d, book });
  }
  return { matches, notFound, unmapped };
}
