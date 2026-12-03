/**
 * Pairs extracted guidelines with arm5e-compendia base effects, to ship only what it lacks.
 *
 * @module kinds/guidelines/match
 */

/**
 * Pairs extracted guidelines with arm5e-compendia base effects (any source). A match has the same
 * Technique and Form and either:
 * - the same base level and nearly the same words: arm5e-compendia often keeps only a guideline's first
 *   sentence, fixes or makes a typo, or puts the Form's name where a book says "the Form". One text being
 *   a prefix of the other is a match; otherwise a score of at least 0.85, the better of how much of their
 *   (often shortened) text is in ours (less 0.2 for texts under four words) and the overall overlap (plus
 *   0.05);
 * - or the very same words at another level: an upstream slip, reported through `differs`.
 * The same words under other Arts aren't a match: "Heal an Incapacitating Wound" is both Creo Animal and
 * Creo Corpus.
 *
 * @param {import("../../types.js").GuidelineRecord[]} records Extracted guidelines.
 * @param {import("../../types.js").CompendiaDoc[]} docs arm5e-compendia base effects.
 * @returns {Map<import("../../types.js").GuidelineRecord, {doc: import("../../types.js").CompendiaDoc,
 *   differs?: string}>} Record -> its base effect, with what differs when the level does.
 */
export function matchGuidelines(records, docs) {
  const toks = (t) =>
    t
      .toLowerCase()
      .replace(/[’']/g, "")
      .split(/[^a-z0-9]+/)
      .filter(Boolean);
  const norm = (t) => toks(t).join(" ");
  const entries = docs.map((d) => ({
    d,
    w: new Set(toks(d.name)),
    n: norm(d.name),
    arts: `${d.system.technique.value}${d.system.form.value}`,
    level: d.system.baseLevel,
  }));
  const taken = new Set();
  const matches = new Map();
  const score = (w, c) => {
    const common = [...c.w].filter((x) => w.has(x)).length;
    return Math.max(
      common / Math.max(c.w.size, 1) - (c.w.size < 4 ? 0.2 : 0),
      common / Math.max(w.size, c.w.size, 1) + 0.05,
    );
  };
  for (const r of records) {
    const w = new Set(toks(r.name));
    const n = norm(r.name);
    let best = null,
      bestScore = 0.85;
    for (const c of entries) {
      if (
        c.arts !== `${r.technique}${r.form}` ||
        c.level !== r.level ||
        taken.has(c.d)
      )
        continue;
      const s =
        c.n === n || n.startsWith(c.n) || c.n.startsWith(n)
          ? 1.01
          : score(w, c);
      if (s >= bestScore) {
        best = c;
        bestScore = s;
      }
    }
    if (best) {
      matches.set(r, { doc: best.d });
      continue;
    }
    const same = entries.find(
      (c) =>
        c.n === n && !taken.has(c.d) && c.arts === `${r.technique}${r.form}`,
    );
    if (same)
      matches.set(r, {
        doc: same.d,
        differs: `arm5e-compendia has it as ${same.arts} level ${same.level}`,
      });
  }
  return matches;
}
