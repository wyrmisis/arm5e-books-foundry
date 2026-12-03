/**
 * Which printing of a Virtue or Flaw wins: the Definitive Edition's (same name and kind) over the original.
 * There's no Grand Grimoire for these. Every book still ships its own entry at its own page; `printed` keeps
 * what the book said.
 *
 * @module kinds/virtues/precedence
 */
import { deFirst, reviseFromDE } from "../precedence.js";

/** Fields the Definitive Edition's printing overrides; `description` is compared loosely (words only). */
const FIELDS = ["impact", "typeText", "type", "tainted", "description"];

/**
 * Settles Virtue/Flaw fields across books, in place.
 *
 * First, a record whose kind is undecided takes the kind of the same-named records elsewhere, when they all agree;
 * the record gets a note and loses its "Virtue or Flaw?" issue. Then each non-DE record with a DE record of the
 * same kind and `indexKey` takes the DE's `FIELDS`, recording `revisedBy` and `printed` when any differed.
 *
 * @param {import("../../types.js").VirtueRecord[]} records Every extracted Virtue and Flaw.
 * @returns {{counts: {de: number, unchanged: number, decidedByName: number}}} How many records took the DE's
 *   fields, how many already matched it, and how many had their kind decided by name.
 */
export function applyVirtuePrecedence(records) {
  const known = new Map();
  for (const r of deFirst(records)) {
    if (!r.kind) continue;
    const seen = known.get(r.indexKey);
    known.set(
      r.indexKey,
      seen === undefined || seen === r.kind ? r.kind : "conflict",
    );
  }
  let decided = 0;
  for (const r of records.filter((r) => !r.kind)) {
    const k = known.get(r.indexKey);
    if (!k || k === "conflict") continue;
    r.kind = k;
    r.issues = r.issues.filter((i) => !i.startsWith("Virtue or Flaw?"));
    r.notes.push(
      `${k === "virtue" ? "Virtue" : "Flaw"} as in another book's entry of the same name`,
    );
    decided++;
  }
  const counts = reviseFromDE(records, {
    key: (r) => `${r.kind}|${r.indexKey}`,
    fields: FIELDS,
    loose: ["description"],
  });
  return { counts: { ...counts, decidedByName: decided } };
}
