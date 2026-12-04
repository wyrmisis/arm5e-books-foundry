/**
 * The Abilities kind: extracted from the 5th-edition books, and linked to arm5e-compendia's ability Items.
 *
 * @module kinds/abilities/index
 */
import { compendiaUuid } from "../../lib/foundry.js";
import { FIFTH_EDITION } from "../arm5e.js";
import {
  bookFlag,
  bookResolver,
  hasCompendiaPack,
  itemResolver,
  loadCompendia,
} from "../compendia.js";
import { matchAbilities } from "./match.js";
import { correctionNote, extractRecords } from "../extract.js";
import { compendiaName, setFirst, writeUpName } from "../targets.js";
import { extractAbilities } from "./extract.js";
import { applyAbilityPrecedence } from "./precedence.js";
import { abilityReport } from "./report.js";

/** @typedef {import("../../types.js").AbilityRecord} AbilityRecord */

/**
 * Applies `config/corrections.json` in place: `abilityCategory`, keyed `"<book>|<indexKey>"`, sets a record's
 * category and drops the "category?" issue. Each change adds a note.
 *
 * @param {AbilityRecord[]} records Extracted records.
 * @param {import("../../types.js").Corrections} corrections The corrections file.
 */
function correct(records, corrections) {
  for (const r of records) {
    const c = corrections.abilityCategory?.[`${r.book}|${r.indexKey}`];
    if (!c || r.category === c) continue;
    r.notes.push(correctionNote(r.category, c));
    r.category = c;
    r.issues = r.issues.filter((i) => !i.startsWith("category?"));
  }
}

/** @type {import("../../types.js").Kind} */
const abilities = {
  name: "abilities",
  source: {
    extract: extractAbilities,
    editions: FIFTH_EDITION,
    correct,
    precedence: applyAbilityPrecedence,
  },
  report: abilityReport,

  /**
   * Finds arm5e-compendia's Item for every Ability written up in the books (see `itemResolver`).
   *
   * @param {import("../../types.js").PlanContext} ctx Planning inputs (uses `cfg`, `md`, `compendiaDir`).
   * @returns {import("../../types.js").KindPlan} The plan, with `matches` and `itemOf`.
   */
  plan({ cfg, md, compendiaDir }) {
    const { records } = extractRecords(abilities, cfg, md);
    const docs = hasCompendiaPack(compendiaDir, "abilities")
      ? loadCompendia(compendiaDir, "abilities", "ability")
      : [];
    const { matches } = matchAbilities(
      records,
      docs.filter((d) => !bookFlag(d)),
      cfg,
    );
    const itemOf = itemResolver({
      docs,
      matches,
      typeOf: () => "ability",
    });
    console.log(
      `abilities: ${records.length} extracted, ${records.filter(itemOf).length} with an arm5e-compendia Item`,
    );
    return {
      records,
      docs,
      matches,
      itemOf,
      bookOf: bookResolver(matches, cfg),
    };
  },

  /**
   * Registers link targets: each record's write-up in its book, and every arm5e-compendia Ability by name
   * for the stat-block "Abilities:" lines.
   *
   * @param {import("../targets.js").ItemTargets} t Link targets being built.
   * @param {import("../../types.js").KindPlan} plan This kind's plan.
   */
  registerTargets(t, { records, docs, itemOf, bookOf }) {
    const abilityAt = new Map();
    for (const r of records) {
      const d = itemOf(r);
      if (d) setFirst(abilityAt, `${r.book}|${r.indexKey}`, compendiaUuid(d));
    }
    for (const r of records) {
      t.define(r.book, {
        kind: "ability",
        name: r.name,
        uuid: abilityAt.get(`${r.book}|${r.indexKey}`),
        anchor: r.anchor,
        line: r.line,
      });
    }
    for (const d of docs)
      compendiaName(t, "ability", d, bookOf(d), bookOf(d, true));
    for (const r of records) writeUpName(t, "ability", r, itemOf(r));
  },
};

/** The Abilities kind. */
export default abilities;
