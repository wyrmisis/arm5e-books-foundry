/**
 * The guidelines kind: Hermetic spell guidelines extracted from the 5th edition books, shipped as arm5e
 * baseEffect Items in each module's "spells" pack when arm5e-compendia doesn't already have them.
 *
 * @module kinds/guidelines/index
 */
import { compendiaUuid } from "../../lib/foundry.js";
import { FIFTH_EDITION } from "../arm5e.js";
import { hasCompendiaPack, loadCompendia } from "../compendia.js";
import { matchGuidelines } from "./match.js";
import { extractRecords } from "../extract.js";
import { setFirst } from "../targets.js";
import { baseEffectId } from "./items.js";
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

/** @type {import("../../types.js").Kind} */
const guidelines = {
  name: "guidelines",
  pack: "spells",
  source: {
    extract: extractGuidelines,
    editions: FIFTH_EDITION,
    correct,
    precedence: applyGuidelinePrecedence,
  },
  report: guidelineReport,

  /**
   * Works out which guidelines to ship: not superseded (Core Rules) or duplicated, not already in
   * arm5e-compendia, and with a Technique and Form. Superseded Core Rules guidelines are still matched, so
   * their lists can link to arm5e-compendia's copies.
   *
   * @param {import("../../types.js").PlanContext} ctx Plan inputs.
   * @returns {import("../../types.js").KindPlan} `ship`, `records`, `docs` and `matchOf` (record ->
   *   arm5e-compendia base effect).
   */
  plan({ cfg, md, compendiaDir }) {
    const { records, resolved } = extractRecords(guidelines, cfg, md);
    const live = records.filter((r) => !r.supersededBy && !r.duplicate);
    let matchOf = new Map();
    let docs = [];
    if (hasCompendiaPack(compendiaDir, "spells")) {
      docs = loadCompendia(compendiaDir, "spells", "baseEffect");
      matchOf = matchGuidelines(
        records.filter((r) => !r.duplicate),
        docs,
      );
    }
    const ship = live.filter((r) => !matchOf.has(r) && r.technique && r.form);
    console.log(
      `base effects: ${records.length} extracted, ${resolved.core} Core Rules ones superseded by the DE, ` +
        `${live.filter((r) => matchOf.has(r)).length} already in arm5e-compendia, ${ship.length} to ship`,
    );
    return { ship, records, docs, matchOf };
  },

  /**
   * Defines each guideline's line in its book as a write-up of its base effect: our Item, else
   * arm5e-compendia's. Guidelines for every Form ("Intellego (Form)") would be ten Items at once, so they
   * aren't linked. Guidelines aren't mentioned by name.
   *
   * @param {import("../targets.js").ItemTargets} t The targets.
   * @param {import("../../types.js").KindPlan} plan This kind's plan.
   * @param {import("../../types.js").OurUuid} ours UUID of an Item in our spells pack.
   * @returns {void}
   */
  registerTargets(t, { ship, records, matchOf }, ours) {
    const key = (r) =>
      `${r.book}|${r.technique}${r.form}|${r.level}|${r.general}|${r.name}`;
    const baseAt = new Map();
    for (const r of ship)
      setFirst(baseAt, key(r), ours(r.book, baseEffectId(r)));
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
