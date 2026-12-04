/**
 * The guidelines kind: Hermetic spell guidelines extracted from the 5th edition books, and linked to
 * arm5e-compendia's baseEffect Items.
 *
 * @module kinds/guidelines/index
 */
import { compendiaUuid } from "../../lib/foundry.js";
import { stableId } from "../../lib/ids.js";
import { FIFTH_EDITION } from "../arm5e.js";
import { bookFlag, hasCompendiaPack, loadCompendia } from "../compendia.js";
import { matchGuidelines } from "./match.js";
import { extractRecords } from "../extract.js";
import { setFirst } from "../targets.js";
import { extractGuidelines } from "./extract.js";
import { applyGuidelinePrecedence } from "./precedence.js";
import { guidelineReport } from "./report.js";

/**
 * Gives a Technique to the guidelines under a Form-only heading, from `config/corrections.json`
 * `guidelineTechnique` (keyed "<book>|<section slug>"), in place.
 *
 * @param {import("../../types.js").GuidelineRecord[]} records Every extracted guideline.
 * @param {import("../../types.js").Corrections} corrections The corrections file.
 * @returns {void}
 */
function correct(records, corrections) {
  for (const r of records) {
    const t = corrections.guidelineTechnique?.[`${r.book}|${r.section}`];
    if (!t || r.technique) continue;
    r.technique = t;
    r.notes = [`Technique ${t} per config/corrections.json`];
    r.issues = r.issues.filter((i) => !i.startsWith("no Technique"));
  }
}

/**
 * `_id` of the base effect Item made from a guideline when the books' Items were moved into
 * arm5e-compendia: one per guideline, by book, heading, position and Arts.
 *
 * @param {import("../../types.js").GuidelineRecord} r Guideline record.
 * @returns {string} The id.
 */
const movedItemId = (r) =>
  stableId(
    `baseEffect|${r.book}|${r.anchor}|${r.order}|${r.technique}${r.form}`,
  );

/** @type {import("../../types.js").Kind} */
const guidelines = {
  name: "guidelines",
  source: {
    extract: extractGuidelines,
    editions: FIFTH_EDITION,
    correct,
    precedence: applyGuidelinePrecedence,
  },
  report: guidelineReport,

  /**
   * Finds arm5e-compendia's base effect for every guideline in the books. Base effects have no index key:
   * one that came from these books is found by its id (`movedItemId`), and the rest are paired by Arts,
   * level and wording (`matchGuidelines`).
   *
   * @param {import("../../types.js").PlanContext} ctx Planning inputs (uses `cfg`, `md`, `compendiaDir`).
   * @returns {import("../../types.js").KindPlan} The plan, with `matchOf`.
   */
  plan({ cfg, md, compendiaDir }) {
    const { records, resolved } = extractRecords(guidelines, cfg, md);
    const docs = hasCompendiaPack(compendiaDir, "spells")
      ? loadCompendia(compendiaDir, "spells", "baseEffect")
      : [];
    const moved = new Map(
      docs.filter((d) => bookFlag(d)).map((d) => [d._id, d]),
    );
    const matchOf = new Map();
    for (const r of records) {
      const doc = r.technique && r.form ? moved.get(movedItemId(r)) : null;
      if (doc) matchOf.set(r, { doc });
    }
    for (const [r, m] of matchGuidelines(
      records.filter((r) => !r.duplicate && !matchOf.has(r)),
      docs.filter((d) => !bookFlag(d)),
    ))
      matchOf.set(r, m);
    console.log(
      `base effects: ${records.length} extracted, ${resolved.core} Core Rules ones superseded by the DE, ` +
        `${matchOf.size} with an arm5e-compendia Item`,
    );
    return { records, docs, matchOf };
  },

  /**
   * Registers link targets: each guideline's line in its book. Guidelines listed for "(Form)" in general
   * aren't write-ups of one Item and are skipped.
   *
   * @param {import("../targets.js").ItemTargets} t Link targets being built.
   * @param {import("../../types.js").KindPlan} plan This kind's plan.
   */
  registerTargets(t, { records, matchOf }) {
    const key = (r) =>
      `${r.book}|${r.technique}${r.form}|${r.level}|${r.general}|${r.name}`;
    const baseAt = new Map();
    for (const [r, { doc }] of matchOf)
      setFirst(baseAt, key(r), compendiaUuid(doc));
    for (const r of records) {
      if (r.generic) continue;
      t.define(r.book, {
        kind: "baseEffect",
        name: r.name,
        uuid: baseAt.get(key(r)),
        anchor: null,
        line: r.line,
      });
    }
  },
};

/** The guidelines kind. */
export default guidelines;
