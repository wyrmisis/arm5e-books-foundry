/**
 * The spells kind: Hermetic spells extracted from the 5th edition books, shipped as arm5e spell Items in
 * each module's "spells" pack when arm5e-compendia doesn't already have them.
 *
 * @module kinds/spells/index
 */
import { compendiaUuid } from "../../lib/foundry.js";
import { FIFTH_EDITION, indexKey, DE_SOURCE } from "../arm5e.js";
import { hasCompendiaPack, loadCompendia } from "../compendia.js";
import { matchSpells } from "./match.js";
import { extractRecords } from "../extract.js";
import { setFirst } from "../targets.js";
import { extractSpells } from "./extract.js";
import { applyPrecedence } from "./precedence.js";
import { shippable, spellItemId } from "./items.js";
import { spellReport } from "./report.js";

/** @type {import("../../types.js").Kind} */
const spells = {
  name: "spells",
  pack: "spells",
  source: {
    extract: extractSpells,
    editions: FIFTH_EDITION,
    precedence: applyPrecedence,
  },
  report: spellReport,

  /**
   * Works out which spells to ship: those that can become Items (`shippable`) and that arm5e-compendia
   * doesn't have (every one when there is no checkout). A book that prints a spell twice ships it once,
   * its own write-up before one made from a stat-block entry.
   *
   * @param {import("../../types.js").PlanContext} ctx Plan inputs.
   * @returns {import("../../types.js").KindPlan} `ship`, `records`, `docs` and `matches` (arm5e-compendia
   *   document -> record).
   */
  plan({ cfg, md, compendiaDir }) {
    const { records } = extractRecords(spells, cfg, md);
    let have = new Set();
    let docs = [];
    let matches = new Map();
    if (hasCompendiaPack(compendiaDir, "spells")) {
      docs = loadCompendia(compendiaDir, "spells", "spell");
      matches = matchSpells(records, docs, cfg).matches;
      have = new Set(matches.values());
    } else {
      console.warn(
        `! no arm5e-compendia at ${compendiaDir}: shipping every spell`,
      );
    }
    const seen = new Set();
    const ship = records
      .filter((r) => shippable(r) && !have.has(r))
      .sort((a, b) => Number(!!a.fromStatBlock) - Number(!!b.fromStatBlock))
      .filter(
        (r) =>
          !seen.has(`${r.book}|${r.indexKey}`) &&
          seen.add(`${r.book}|${r.indexKey}`),
      );
    console.log(
      `spells: ${records.length} extracted, ${have.size} already in arm5e-compendia, ${ship.length} to ship`,
    );
    return { ship, records, docs, matches };
  },

  /**
   * Registers each spell's write-up and names. A write-up links to the book's shipped Item, else to
   * arm5e-compendia's copy; a Grand Grimoire reprint links to its original's Item. A spell its book only
   * gives as a stat-block entry is defined on that line, not under the heading above it. Names are
   * registered for shipped spells (ours) and for every arm5e-compendia spell.
   *
   * @param {import("../targets.js").ItemTargets} t The targets.
   * @param {import("../../types.js").KindPlan} plan This kind's plan.
   * @param {import("../../types.js").OurUuid} ours UUID of an Item in our spells pack.
   * @returns {void}
   */
  registerTargets(t, { ship, records, docs, matches }, ours) {
    const spellAt = new Map();
    for (const r of ship)
      setFirst(
        spellAt,
        `${r.book}|${r.indexKey}`,
        ours(r.book, spellItemId(r)),
      );
    for (const [d, r] of matches)
      setFirst(spellAt, `${r.book}|${r.indexKey}`, compendiaUuid(d));
    for (const r of records) {
      if (r.reprintOf?.book)
        setFirst(
          spellAt,
          `${r.book}|${r.indexKey}`,
          spellAt.get(`${r.reprintOf.book}|${r.indexKey}`),
        );
    }
    for (const r of records) {
      if (r.kind !== "spell") continue;
      const uuid = spellAt.get(`${r.book}|${r.indexKey}`);
      t.define(r.book, {
        kind: "spell",
        name: r.name,
        uuid,
        anchor: r.fromStatBlock ? null : r.anchor,
        line: r.line,
      });
    }
    for (const r of ship) {
      const uuid = spellAt.get(`${r.book}|${r.indexKey}`);
      t.name("spell", r.indexKey, {
        uuid,
        book: r.book,
        technique: r.technique,
        form: r.form,
        level: r.level,
        general: r.general,
        ours: true,
      });
    }
    for (const d of docs) {
      t.name("spell", d.system.indexKey || indexKey(d.name), {
        uuid: compendiaUuid(d),
        book: matches.get(d)?.book ?? null,
        technique: d.system.technique?.value,
        form: d.system.form?.value,
        level: d.system.level ?? null,
        general: !!d.system.general,
        de: d.system.source === DE_SOURCE,
      });
    }
  },
};

/** The spells kind. */
export default spells;
