/**
 * Pairs arm5e-compendia Virtues and Flaws with extracted ones.
 *
 * @module kinds/virtues/match
 */
import { indexKey } from "../arm5e.js";
import { sourceResolver } from "../compendia.js";

/**
 * Pairs arm5e-compendia Virtue/Flaw documents with extracted records: same book (from the document's `source`),
 * same kind, and same `indexKey` (the document's own, else one made from its name). arm5e-compendia's virtues
 * pack also holds some Flaws, so pass the documents of both packs.
 *
 * @param {import("../../types.js").VirtueRecord[]} records Extracted records.
 * @param {import("../../types.js").CompendiaDoc[]} docs arm5e-compendia virtue and flaw documents.
 * @param {import("../../types.js").BooksConfig} cfg Books config, to resolve each document's `source`.
 * @returns {{matches: Map<import("../../types.js").CompendiaDoc, import("../../types.js").VirtueRecord>,
 *   notFound: object[], unmapped: import("../../types.js").CompendiaDoc[]}} Document -> record; documents not
 *   found in their book (copies with a `book` field added); documents whose `source` names no known book.
 */
export function matchVirtues(records, docs, cfg) {
  const resolve = sourceResolver(cfg);
  const byKey = new Map(
    records.map((r) => [`${r.book}|${r.kind}|${r.indexKey}`, r]),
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
    const key = d.system.indexKey || indexKey(d.name);
    const r =
      byKey.get(`${book}|${d.type}|${key}`) ??
      byKey.get(`${book}|${d.type}|${indexKey(d.name)}`);
    if (r) matches.set(d, r);
    else notFound.push({ ...d, book });
  }
  return { matches, notFound, unmapped };
}
