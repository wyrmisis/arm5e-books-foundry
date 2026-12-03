/**
 * The Abilities kind: extracted from the 5th-edition books, shipped as ability Items in the "abilities" pack
 * unless arm5e-compendia already has them, each with the arm5e key/option `abilityKeyResolver` gives it.
 *
 * @module kinds/abilities/index
 */
import { compendiaUuid } from "../../lib/foundry.js";
import { FIFTH_EDITION } from "../arm5e.js";
import { hasCompendiaPack, loadCompendia } from "../compendia.js";
import { compendiaAbilityRefs, matchAbilities } from "./match.js";
import { correctionNote, extractRecords } from "../extract.js";
import { compendiaName, setFirst } from "../targets.js";
import { extractAbilities } from "./extract.js";
import { abilityItemId, abilityKeyResolver } from "./items.js";
import { applyAbilityPrecedence } from "./precedence.js";
import { abilityReport } from "./report.js";

/** @typedef {import("../../types.js").AbilityRecord} AbilityRecord */

/**
 * Applies `config/corrections.json` in place, both keyed `"<book>|<indexKey>"`: `abilityKey` sets the record's
 * `keyOverride` (used before every other rule by the key resolver); `abilityCategory` sets its category and drops
 * the "category?" issue. Each change adds a note.
 *
 * @param {AbilityRecord[]} records Extracted records.
 * @param {import("../../types.js").Corrections} corrections The corrections file.
 */
function correct(records, corrections) {
  for (const r of records) {
    const k = corrections.abilityKey?.[`${r.book}|${r.indexKey}`];
    if (k) {
      r.keyOverride = k;
      r.notes.push(`key ${k.key}_${k.option} per config/corrections.json`);
    }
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
  pack: "abilities",
  source: {
    extract: extractAbilities,
    editions: FIFTH_EDITION,
    correct,
    precedence: applyAbilityPrecedence,
  },
  report: abilityReport,

  /**
   * Works out which Abilities to ship: every record arm5e-compendia doesn't have (matched by book and name) that
   * resolves to an arm5e key, one per book and `indexKey`. Logs the records that resolve to no key.
   *
   * @param {import("../../types.js").PlanContext} ctx Planning inputs (uses `cfg`, `md`, `compendiaDir`,
   *   `systemDir`).
   * @returns {import("../../types.js").KindPlan} The plan, with `matches` and the key resolver as `resolve`.
   */
  plan({ cfg, md, compendiaDir, systemDir }) {
    const { records } = extractRecords(abilities, cfg, md);
    let docs = [];
    let have = new Set();
    let matches = new Map();
    if (hasCompendiaPack(compendiaDir, "abilities")) {
      docs = loadCompendia(compendiaDir, "abilities", "ability");
      matches = matchAbilities(records, docs, cfg).matches;
      have = new Set(matches.values());
    }
    const resolve = abilityKeyResolver(
      docs,
      systemDir,
      compendiaAbilityRefs(compendiaDir),
    );
    const seen = new Set();
    const ship = records
      .filter((r) => !have.has(r) && resolve(r))
      .filter(
        (r) =>
          !seen.has(`${r.book}|${r.indexKey}`) &&
          seen.add(`${r.book}|${r.indexKey}`),
      );
    const unresolved = records.filter((r) => !have.has(r) && !resolve(r));
    console.log(
      `abilities: ${records.length} extracted, ${have.size} already in arm5e-compendia, ${ship.length} to ship` +
        (unresolved.length
          ? ` (${unresolved.length} with no key: ${unresolved.map((r) => r.name).join(", ")})`
          : ""),
    );
    return { ship, resolve, records, docs, matches };
  },

  /**
   * Registers link targets: each record's definition in its book (our Item, else arm5e-compendia's copy; a
   * shipped record stands for every printing of its name in its book), and names for the stat-block
   * "Abilities:" lists from our shipped Items and every arm5e-compendia document.
   *
   * @param {import("../targets.js").ItemTargets} t Link targets being built.
   * @param {import("../../types.js").KindPlan} plan This kind's plan.
   * @param {import("../../types.js").OurUuid} ours UUID of an Item in the module that ships a book.
   */
  registerTargets(t, { ship, records, docs, matches }, ours) {
    const abilityAt = new Map();
    for (const r of ship)
      setFirst(
        abilityAt,
        `${r.book}|${r.indexKey}`,
        ours(r.book, abilityItemId(r)),
      );
    for (const [d, r] of matches)
      setFirst(abilityAt, `${r.book}|${r.indexKey}`, compendiaUuid(d));
    for (const r of records) {
      t.define(r.book, {
        kind: "ability",
        name: r.name,
        uuid: abilityAt.get(`${r.book}|${r.indexKey}`),
        anchor: r.anchor,
        line: r.line,
      });
    }
    for (const r of ship)
      t.name(
        "ability",
        r.indexKey,
        {
          uuid: abilityAt.get(`${r.book}|${r.indexKey}`),
          book: r.book,
          ours: true,
          item: r.name,
        },
        r.name,
      );
    for (const d of docs) compendiaName(t, "ability", d, matches.get(d)?.book);
  },
};

/** The abilities kind. */
export default abilities;
