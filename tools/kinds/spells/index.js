/**
 * The spells kind: Hermetic spells extracted from the 5th edition books, and linked to arm5e-compendia's
 * spell Items.
 *
 * @module kinds/spells/index
 */
import { compendiaUuid } from "../../lib/foundry.js";
import { FIFTH_EDITION, indexKey, DE_SOURCE } from "../arm5e.js";
import {
  bookFlag,
  bookResolver,
  hasCompendiaPack,
  itemResolver,
  loadCompendia,
} from "../compendia.js";
import { matchSpells } from "./match.js";
import { extractRecords } from "../extract.js";
import { setFirst } from "../targets.js";
import { extractSpells } from "./extract.js";
import { applyPrecedence } from "./precedence.js";
import { spellReport } from "./report.js";

/**
 * Whether a spell's write-up contradicts an arm5e-compendia spell: it states another Technique, Form or
 * level. Levels aren't compared when either is of General level.
 *
 * @param {import("../../types.js").SpellRecord} r The write-up.
 * @param {import("../../types.js").CompendiaDoc} d The Item.
 * @returns {boolean} Whether a stated field differs.
 */
function contradicts(r, d) {
  const s = d.system;
  if (r.technique && r.technique !== s.technique?.value) return true;
  if (r.form && r.form !== s.form?.value) return true;
  if (r.general || s.general) return false;
  return r.level !== null && r.level !== (s.level ?? s.baseLevel);
}

/**
 * Whether a spell's write-up states the rules of an arm5e-compendia spell: the same Technique and Form,
 * and the same level unless either is of General level. A write-up missing any of them can't be compared
 * and doesn't.
 *
 * @param {import("../../types.js").SpellRecord} r The write-up.
 * @param {import("../../types.js").CompendiaDoc} d The Item.
 * @returns {boolean} Whether they agree.
 */
const sameSpell = (r, d) =>
  !!r.technique &&
  !!r.form &&
  (r.general || !!d.system.general || r.level !== null) &&
  !contradicts(r, d);

/** @type {import("../../types.js").Kind} */
const spells = {
  name: "spells",
  source: {
    extract: extractSpells,
    editions: FIFTH_EDITION,
    precedence: applyPrecedence,
  },
  report: spellReport,

  /**
   * Finds arm5e-compendia's Item for every spell written up in the books (see `itemResolver`). A write-up
   * refused the Item of its name is recorded in `disagreeing` only when it contradicts that Item; one too
   * incomplete to compare isn't a disagreement.
   *
   * @param {import("../../types.js").PlanContext} ctx Planning inputs (uses `cfg`, `md`, `compendiaDir`).
   * @returns {import("../../types.js").KindPlan} The plan, with `matches`, `itemOf` and `disagreeing`.
   */
  plan({ cfg, md, compendiaDir }) {
    const { records } = extractRecords(spells, cfg, md);
    let docs = [];
    if (hasCompendiaPack(compendiaDir, "spells"))
      docs = loadCompendia(compendiaDir, "spells", "spell");
    else
      console.warn(
        `! no arm5e-compendia at ${compendiaDir}: no spell is linked to its Item`,
      );
    const { matches } = matchSpells(
      records,
      docs.filter((d) => !bookFlag(d)),
      cfg,
    );
    const disagreeing = new Map();
    const resolve = itemResolver({
      docs,
      matches,
      typeOf: () => "spell",
      agrees: sameSpell,
      disagreeing: {
        set: (r, d) => contradicts(r, d) && disagreeing.set(r, d),
      },
    });
    const itemOf = (r) => (r.kind === "spell" ? resolve(r) : null);
    console.log(
      `spells: ${records.length} extracted, ${records.filter(itemOf).length} with an arm5e-compendia Item`,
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
   * Registers link targets: each spell's write-up in its book, and every arm5e-compendia spell by name,
   * with its Arts and level, for mentions. A reprint without an Item of its own gets the Item of the
   * printing it repeats, unless it states other Arts or another level than that Item (then it is added to
   * the plan's `disagreeing`).
   *
   * @param {import("../targets.js").ItemTargets} t Link targets being built.
   * @param {import("../../types.js").KindPlan} plan This kind's plan.
   */
  registerTargets(t, { records, docs, itemOf, disagreeing, bookOf }) {
    const spellAt = new Map();
    const docAt = new Map();
    for (const r of [...records].sort(
      (a, b) => Number(!!a.fromStatBlock) - Number(!!b.fromStatBlock),
    )) {
      const d = itemOf(r);
      if (!d) continue;
      setFirst(spellAt, `${r.book}|${r.indexKey}`, compendiaUuid(d));
      setFirst(docAt, `${r.book}|${r.indexKey}`, d);
    }
    for (const r of records) {
      const k = `${r.book}|${r.indexKey}`;
      if (!r.reprintOf?.book || spellAt.has(k)) continue;
      const d = docAt.get(`${r.reprintOf.book}|${r.indexKey}`);
      if (!d) continue;
      if (contradicts(r, d)) disagreeing.set(r, d);
      else setFirst(spellAt, k, compendiaUuid(d));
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
    for (const d of docs) {
      t.name("spell", d.system.indexKey || indexKey(d.name), {
        uuid: compendiaUuid(d),
        book: bookOf(d),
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
