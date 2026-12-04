/**
 * The Virtues and Flaws kind: extracted from the 5th-edition books, and linked to arm5e-compendia's virtue
 * and flaw Items.
 *
 * @module kinds/virtues/index
 */
import { FIFTH_EDITION } from "../arm5e.js";
import { compendiaUuid } from "../../lib/foundry.js";
import {
  bookFlag,
  bookResolver,
  hasCompendiaPack,
  itemResolver,
  loadCompendia,
} from "../compendia.js";
import { matchVirtues } from "./match.js";
import { correctionNote, extractRecords } from "../extract.js";
import { compendiaName, setFirst, writeUpName } from "../targets.js";
import { extractVirtues } from "./extract.js";
import { applyVirtuePrecedence } from "./precedence.js";
import { virtueReport } from "./report.js";

/** @typedef {import("../../types.js").VirtueRecord} VirtueRecord */

/**
 * Applies `config/corrections.json` `virtueKind` ("virtue" or "flaw", keyed `"<book>|<indexKey>"`) in place,
 * noting the change and dropping the "Virtue or Flaw?" issue.
 *
 * @param {VirtueRecord[]} records Extracted records.
 * @param {import("../../types.js").Corrections} corrections The corrections file.
 */
function correct(records, corrections) {
  for (const r of records) {
    const k = corrections.virtueKind?.[`${r.book}|${r.indexKey}`];
    if (!k || r.kind === k) continue;
    r.notes.push(correctionNote(r.kind, k));
    r.kind = k;
    r.issues = r.issues.filter((i) => !i.startsWith("Virtue or Flaw?"));
  }
}

/**
 * A Virtue/Flaw type for comparison: the social statuses ("socialIslamic", …) count as "social".
 *
 * @param {string|null|undefined} type arm5e Virtue/Flaw type.
 * @returns {string} The type family.
 */
const typeFamily = (type) => String(type).replace(/^social.*/, "social");

/**
 * Whether a Virtue's or Flaw's write-up states the rules of an arm5e-compendia one: the same size (Major,
 * Minor, Free) and the same type.
 *
 * @param {import("../../types.js").VirtueRecord} r The write-up.
 * @param {import("../../types.js").CompendiaDoc} d The Item.
 * @returns {boolean} Whether they agree.
 */
const sameVirtue = (r, d) =>
  r.impact === d.system.impact?.value &&
  typeFamily(r.type) === typeFamily(d.system.type);

/** @type {import("../../types.js").Kind} */
const virtues = {
  name: "virtues",
  source: {
    extract: extractVirtues,
    editions: FIFTH_EDITION,
    correct,
    precedence: applyVirtuePrecedence,
  },
  report: virtueReport,

  /**
   * Finds arm5e-compendia's Item for every Virtue and Flaw written up in the books (see `itemResolver`).
   * The matcher only sees the Items arm5e-compendia had before the books' Items joined it; those carry
   * their book and are found by it.
   *
   * @param {import("../../types.js").PlanContext} ctx Planning inputs (uses `cfg`, `md`, `compendiaDir`).
   * @returns {import("../../types.js").KindPlan} The plan, with `matches`, `itemOf` and `disagreeing`.
   */
  plan({ cfg, md, compendiaDir }) {
    const { records } = extractRecords(virtues, cfg, md);
    const docs = hasCompendiaPack(compendiaDir, "virtues")
      ? ["virtues", "flaws"].flatMap((p) =>
          loadCompendia(compendiaDir, p, ["virtue", "flaw"]),
        )
      : [];
    const { matches } = matchVirtues(
      records,
      docs.filter((d) => !bookFlag(d)),
      cfg,
    );
    const disagreeing = new Map();
    const itemOf = itemResolver({
      docs,
      matches,
      typeOf: (r) => r.kind,
      agrees: sameVirtue,
      disagreeing,
    });
    console.log(
      `virtues & flaws: ${records.length} extracted, ${records.filter(itemOf).length} with an arm5e-compendia Item`,
    );
    return {
      records,
      docs,
      matches,
      itemOf,
      disagreeing,
      bookOf: bookResolver(matches, cfg),
    };
  },

  /**
   * Registers link targets: each record's write-up in its book, and every arm5e-compendia Virtue and Flaw
   * by name for the stat-block "Virtues and Flaws:" lists.
   *
   * @param {import("../targets.js").ItemTargets} t Link targets being built.
   * @param {import("../../types.js").KindPlan} plan This kind's plan.
   */
  registerTargets(t, { records, docs, itemOf, bookOf }) {
    const vfAt = new Map();
    for (const r of records) {
      const d = itemOf(r);
      if (d)
        setFirst(vfAt, `${r.book}|${r.kind}|${r.indexKey}`, compendiaUuid(d));
    }
    for (const r of records) {
      t.define(r.book, {
        kind: r.kind,
        name: r.name,
        uuid: vfAt.get(`${r.book}|${r.kind}|${r.indexKey}`),
        anchor: r.anchor,
        line: r.line,
      });
    }
    for (const d of docs) compendiaName(t, "vf", d, bookOf(d), bookOf(d, true));
    for (const r of records) writeUpName(t, "vf", r, itemOf(r));
  },
};

/** The Virtues & Flaws kind. */
export default virtues;
