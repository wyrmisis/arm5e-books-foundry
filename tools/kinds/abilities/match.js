/**
 * Pairs arm5e-compendia Abilities with extracted ones, and finds the Abilities its Virtue effects refer to.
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
 * same name, by the document's `indexKey` or its name without trailing asterisks. "&" and "and" count as the same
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
    const r = [d.system.indexKey, indexKey(d.name.replace(/\*+$/, ""))]
      .filter(Boolean)
      .map((k) => byKey.get(`${book}|${norm(k)}`))
      .find(Boolean);
    if (r) matches.set(d, r);
    else notFound.push({ ...d, book });
  }
  return { matches, notFound, unmapped };
}

/**
 * Lists the Abilities that arm5e-compendia's Virtue/Flaw effects point at, from change keys like
 * `system.bonuses.skills.arcaneAbility_chthonic-magic.xpMod`. Packs missing from the checkout are skipped.
 *
 * @param {string} dir arm5e-compendia checkout.
 * @returns {Array<{key: string, option: string}>} One entry per change, duplicates included.
 */
export function compendiaAbilityRefs(dir) {
  const refs = [];
  for (const pack of ["virtues", "flaws"]) {
    if (!hasCompendiaPack(dir, pack)) continue;
    for (const d of loadCompendia(dir, pack, ["virtue", "flaw"]))
      for (const e of d.effects ?? [])
        for (const c of e.system?.changes ?? e.changes ?? []) {
          const m = String(c.key).match(
            /^system\.bonuses\.skills\.([A-Za-z]+)_(.+)\.\w+$/,
          );
          if (m) refs.push({ key: m[1], option: m[2] });
        }
  }
  return refs;
}
