/**
 * The kinds whose write-ups arm5e-compendia records itself: library books and enchanted devices. Each of
 * their Items came from a passage of a book and carries where (`flags["arm5e-books"]`: `book`, `line`), so
 * the books need no extraction of their own to link the passage to the Item.
 *
 * @module kinds/written-up
 */
import { MODULE_SCOPE, compendiaUuid } from "../lib/foundry.js";
import { hasCompendiaPack, loadCompendia } from "./compendia.js";

/**
 * A kind read from one arm5e-compendia pack.
 *
 * @param {string} name Kind name.
 * @param {string} pack arm5e-compendia pack.
 * @param {string} type Item type in that pack.
 * @param {string} kind Kind of write-up, for the definitions: "book" or "device".
 * @returns {import("../types.js").Kind} The kind.
 */
function writtenUp(name, pack, type, kind) {
  return {
    name,

    /**
     * Loads the pack's Items.
     *
     * @param {import("../types.js").PlanContext} ctx Planning inputs (uses `compendiaDir`).
     * @returns {import("../types.js").KindPlan} The plan: no records, the pack's Items.
     */
    plan({ compendiaDir }) {
      const docs = hasCompendiaPack(compendiaDir, pack)
        ? loadCompendia(compendiaDir, pack, type)
        : [];
      const placed = docs.filter((d) => d.flags?.[MODULE_SCOPE]?.line);
      console.log(
        `${name}: ${docs.length} arm5e-compendia Items, ${placed.length} written up in a book`,
      );
      return { records: [], docs };
    },

    /**
     * Registers each Item's write-up: the line of its book it came from.
     *
     * @param {import("./targets.js").ItemTargets} t Link targets being built.
     * @param {import("../types.js").KindPlan} plan This kind's plan.
     */
    registerTargets(t, { docs }) {
      for (const d of docs) {
        const from = d.flags?.[MODULE_SCOPE];
        if (!from?.book || !from.line) continue;
        t.define(from.book, {
          kind,
          name: d.name,
          uuid: compendiaUuid(d),
          anchor: null,
          line: from.line,
        });
      }
    },
  };
}

/** Library books: arm5e "book" Items in the Books folder of arm5e-compendia's equipment pack. */
export const library = writtenUp("library", "equipment", "book", "book");
/** Enchanted devices: arm5e "item" Items in arm5e-compendia's enchanted-items pack. */
export const enchanted = writtenUp(
  "enchanted",
  "enchanted-items",
  "item",
  "device",
);
