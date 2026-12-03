/**
 * The library kind: summae and tractatus curated in `config/library-books.json` (see `./load.js`), shipped as
 * arm5e "book" Items in the library pack.
 *
 * @module kinds/library/index
 */
import { loadCorrections } from "../../lib/config.js";
import { indexKey, DE, CORE } from "../arm5e.js";
import { hasCompendiaPack, loadCompendia } from "../compendia.js";
import { libraryItemId, shipsLibraryItem } from "./items.js";
import { loadLibrary, topicResolver } from "./load.js";

/**
 * The library kind.
 *
 * @type {import("../../types.js").Kind}
 */
const library = {
  name: "library",
  pack: "library",

  /**
   * Loads and checks the curated entries and works out which to ship. Topic subjects resolve against the
   * abilities and spells plans (so abilities and spells must be planned first): an Ability we ship wins over
   * the arm5e keys, and a spell mastery takes its Arts from arm5e-compendia's spells, then from our extracted
   * ones. Not shipped: books arm5e-compendia's equipment pack already has (matched by name without its " - …"
   * suffix), and Core Rules books the Definitive Edition reprints. `ship` may still hold records with no
   * resolved topic; `registerTargets` and the pack builder skip those. Logs a summary and every rejected
   * entry.
   *
   * @param {import("../../types.js").PlanContext} ctx Planning inputs.
   * @param {import("../../types.js").BooksConfig} ctx.cfg Books config.
   * @param {import("markdown-it").default} ctx.md Markdown parser.
   * @param {string} ctx.compendiaDir arm5e-compendia checkout; may not exist.
   * @param {Object<string, import("../../types.js").KindPlan>} ctx.plans Earlier plans; needs `abilities` and
   *   `spells`.
   * @returns {import("../../types.js").KindPlan} `records` (every entry that passed the checks), `ship`, and
   *   no docs.
   */
  plan({ cfg, md, compendiaDir, plans: { abilities, spells } }) {
    const spellArts = new Map();
    for (const d of spells.docs)
      spellArts.set(d.system.indexKey || indexKey(d.name), {
        technique: d.system.technique.value,
        form: d.system.form.value,
      });
    for (const r of spells.records)
      if (r.technique && r.form && !spellArts.has(r.indexKey))
        spellArts.set(r.indexKey, { technique: r.technique, form: r.form });
    const ours = new Map();
    for (const r of abilities.ship) {
      const k = abilities.resolve(r);
      if (k && !ours.has(r.indexKey))
        ours.set(r.indexKey, { key: k.key, option: k.option ?? "" });
    }
    const { records, rejected, unresolved } = loadLibrary(
      cfg,
      md,
      topicResolver(
        abilities.resolve,
        ours,
        spellArts,
        loadCorrections().librarySubject ?? {},
      ),
    );
    const have = new Set();
    if (hasCompendiaPack(compendiaDir, "equipment")) {
      for (const d of loadCompendia(compendiaDir, "equipment", "book"))
        have.add(indexKey(d.name.replace(/\s+-\s+.*$/, "")));
    }
    const de = new Set(
      records.filter((r) => r.book === DE).map((r) => r.indexKey),
    );
    const ship = records.filter(
      (r) => !have.has(r.indexKey) && !(r.book === CORE && de.has(r.indexKey)),
    );
    console.log(
      `library: ${records.length + rejected.length} entries, ${rejected.length} rejected by the checks, ` +
        `${records.length - ship.length} already in arm5e-compendia or the DE, ${ship.length} to ship` +
        (unresolved.length ? `, ${unresolved.length} topic(s) unresolved` : ""),
    );
    for (const { entry, problems } of rejected)
      console.warn(
        `  ! ${entry.book}:${entry.line} ${entry.title}: ${problems.join("; ")}`,
      );
    return { ship, records, docs: [] };
  },

  /**
   * Registers each shipped book that has a resolved topic as a definition on its line, for the journals to
   * link.
   *
   * @param {import("../targets.js").ItemTargets} t Link targets.
   * @param {import("../../types.js").KindPlan} plan This kind's plan.
   * @param {import("../../types.js").LibraryRecord[]} plan.ship The records to ship.
   * @param {import("../../types.js").OurUuid} ours UUID of an Item in our own packs.
   */
  registerTargets(t, { ship }, ours) {
    for (const r of ship.filter(shipsLibraryItem))
      t.define(r.book, {
        kind: "book",
        name: r.name,
        uuid: ours(r.book, libraryItemId(r)),
        anchor: null,
        line: r.line,
      });
  },
};

/** The library kind. */
export default library;
