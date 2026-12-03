/**
 * The Virtues and Flaws kind: extracted from the 5th-edition books, shipped as virtue/flaw Items in the
 * "virtues" pack unless arm5e-compendia already has them, with Active Effects from `config/virtue-effects.json`.
 *
 * @module kinds/virtues/index
 */
import { FIFTH_EDITION } from "../arm5e.js";
import { compendiaUuid } from "../../lib/foundry.js";
import { hasCompendiaPack, loadCompendia } from "../compendia.js";
import { matchVirtues } from "./match.js";
import { correctionNote, extractRecords } from "../extract.js";
import { compendiaName, setFirst } from "../targets.js";
import { loadVirtueEffects } from "./effects.js";
import { extractVirtues } from "./extract.js";
import { shippableVirtue, virtueItemId } from "./items.js";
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

/** @type {import("../../types.js").Kind} */
const virtues = {
  name: "virtues",
  pack: "virtues",
  source: {
    extract: extractVirtues,
    editions: FIFTH_EDITION,
    correct,
    precedence: applyVirtuePrecedence,
  },
  report: virtueReport,

  /**
   * Works out which Virtues and Flaws to ship: every shippable record arm5e-compendia doesn't have (matched by
   * book, kind and name), one per book, kind and `indexKey`. Without an arm5e-compendia checkout, all of them.
   *
   * @param {import("../../types.js").PlanContext} ctx Planning inputs (uses `cfg`, `md`, `compendiaDir`).
   * @returns {import("../../types.js").KindPlan} The plan, with `matches` and `effectsFor`.
   */
  plan({ cfg, md, compendiaDir }) {
    const { records } = extractRecords(virtues, cfg, md);
    let have = new Set();
    let docs = [];
    let matches = new Map();
    if (hasCompendiaPack(compendiaDir, "virtues")) {
      docs = ["virtues", "flaws"].flatMap((p) =>
        loadCompendia(compendiaDir, p, ["virtue", "flaw"]),
      );
      matches = matchVirtues(records, docs, cfg).matches;
      have = new Set(matches.values());
    }
    const seen = new Set();
    const ship = records
      .filter((r) => shippableVirtue(r) && !have.has(r))
      .filter(
        (r) =>
          !seen.has(`${r.book}|${r.kind}|${r.indexKey}`) &&
          seen.add(`${r.book}|${r.kind}|${r.indexKey}`),
      );
    console.log(
      `virtues & flaws: ${records.length} extracted, ${have.size} already in arm5e-compendia, ${ship.length} to ship`,
    );
    return { ship, records, docs, matches, effectsFor: loadVirtueEffects() };
  },

  /**
   * Registers link targets: each record's definition in its book (our Item, else arm5e-compendia's copy, keyed
   * by book, kind and `indexKey`), and names for the stat-block "Virtues and Flaws:" lists from our shipped Items
   * and every arm5e-compendia document.
   *
   * @param {import("../targets.js").ItemTargets} t Link targets being built.
   * @param {import("../../types.js").KindPlan} plan This kind's plan.
   * @param {import("../../types.js").OurUuid} ours UUID of an Item in the module that ships a book.
   */
  registerTargets(t, { ship, records, docs, matches }, ours) {
    const vfAt = new Map();
    for (const r of ship)
      setFirst(
        vfAt,
        `${r.book}|${r.kind}|${r.indexKey}`,
        ours(r.book, virtueItemId(r)),
      );
    for (const [d, r] of matches)
      setFirst(vfAt, `${r.book}|${r.kind}|${r.indexKey}`, compendiaUuid(d));
    for (const r of records) {
      t.define(r.book, {
        kind: r.kind,
        name: r.name,
        uuid: vfAt.get(`${r.book}|${r.kind}|${r.indexKey}`),
        anchor: r.anchor,
        line: r.line,
      });
    }
    for (const r of ship)
      t.name(
        "vf",
        r.indexKey,
        {
          uuid: vfAt.get(`${r.book}|${r.kind}|${r.indexKey}`),
          book: r.book,
          ours: true,
          item: r.name,
        },
        r.name,
      );
    for (const d of docs) compendiaName(t, "vf", d, matches.get(d)?.book);
  },
};

/** The Virtues & Flaws kind. */
export default virtues;
