/**
 * Pairs arm5e-compendia Virtues and Flaws with extracted ones.
 *
 * @module kinds/virtues/match
 */
import { indexKey } from "../arm5e.js";
import { sourceResolver } from "../compendia.js";

/**
 * Pairs arm5e-compendia Virtue/Flaw documents with extracted records: same book (from the document's `source`),
 * same kind, and same name: by the key of the document's name, else by its `indexKey` ("Reckless - Major" has
 * "reckless"). The name goes first: some documents carry the `indexKey` of the document they were copied from.
 * arm5e-compendia's virtues pack also holds some Flaws, so pass the documents of both packs.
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
    const r =
      byKey.get(`${book}|${d.type}|${indexKey(d.name.replace(/\*+$/, ""))}`) ??
      byKey.get(`${book}|${d.type}|${d.system.indexKey}`);
    if (r) matches.set(d, r);
    else notFound.push({ ...d, book });
  }
  return { matches, notFound, unmapped };
}
