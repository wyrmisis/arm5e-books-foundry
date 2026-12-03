/**
 * Which extracted guidelines are superseded or repeated.
 *
 * @module kinds/guidelines/precedence
 */
import { CORE, DE } from "../arm5e.js";

/**
 * Marks superseded and repeated guidelines, in place. The Definitive Edition revised all the Core Rules'
 * guidelines, and arm5e-compendia already ships the Definitive Edition's, so every Core Rules guideline
 * gets `supersededBy`. Within a book, a guideline printed again under the same Technique, Form and level
 * gets `duplicate` and ships once.
 *
 * @param {import("../../types.js").GuidelineRecord[]} records Every extracted guideline.
 * @returns {{core: number, dup: number}} How many were superseded, and how many were repeats.
 */
export function applyGuidelinePrecedence(records) {
  const seen = new Set();
  let core = 0,
    dup = 0;
  for (const r of records) {
    if (r.book === CORE) {
      r.supersededBy = DE;
      core++;
      continue;
    }
    const k = `${r.book}|${r.technique}${r.form}|${r.level}|${r.general}|${r.name}`;
    if (seen.has(k)) {
      r.duplicate = true;
      dup++;
    } else seen.add(k);
  }
  return { core, dup };
}
