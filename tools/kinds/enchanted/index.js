/**
 * The enchanted kind: enchanted devices curated in `config/enchanted-items.json` (see `./load.js`), shipped
 * as arm5e "item" Items with their enchantments in the enchanted pack.
 *
 * @module kinds/enchanted/index
 */
import { deviceItemId } from "./items.js";
import { loadEnchantedItems } from "./load.js";

/**
 * The enchanted kind.
 *
 * @type {import("../../types.js").Kind}
 */
const enchanted = {
  name: "enchanted",
  pack: "enchanted",

  /**
   * Loads and checks the curated devices; every device that passes ships. Logs a summary (devices, rejected,
   * on hold, automated effects and how many of those the book's own sum doesn't explain, text-only effects)
   * and every rejected entry.
   *
   * @param {import("../../types.js").PlanContext} ctx Planning inputs.
   * @param {import("../../types.js").BooksConfig} ctx.cfg Books config.
   * @param {import("markdown-it").default} ctx.md Markdown parser.
   * @returns {import("../../types.js").KindPlan} `records` and `ship` (the same list), and no docs.
   */
  plan({ cfg, md }) {
    const { records, rejected, held } = loadEnchantedItems(cfg, md);
    const effects = records.reduce((t, r) => t + r.effects.length, 0);
    const flagged = records.reduce(
      (t, r) => t + r.effects.filter((e) => !e.check.ok).length,
      0,
    );
    const text = records.reduce((t, r) => t + r.effectText.length, 0);
    console.log(
      `enchanted: ${records.length + rejected.length + held.length} devices, ${rejected.length} rejected by the checks, ` +
        `${held.length} on hold, ${records.length} to ship with ${effects} automated effects (${flagged} whose book sum doesn't add up) ` +
        `and ${text} text-only effects in ${records.filter((r) => r.effectText.length).length} devices`,
    );
    for (const { entry, problems } of rejected)
      console.warn(
        `  ! ${entry.book}:${entry.line} ${entry.name}: ${problems.join("; ")}`,
      );
    return { ship: records, records, docs: [] };
  },

  /**
   * Registers each shipped device as a definition on its line, for the journals to link.
   *
   * @param {import("../targets.js").ItemTargets} t Link targets.
   * @param {import("../../types.js").KindPlan} plan This kind's plan.
   * @param {import("../../types.js").DeviceRecord[]} plan.ship The records to ship.
   * @param {import("../../types.js").OurUuid} ours UUID of an Item in our own packs.
   */
  registerTargets(t, { ship }, ours) {
    for (const r of ship)
      t.define(r.book, {
        kind: "device",
        name: r.name,
        uuid: ours(r.book, deviceItemId(r)),
        anchor: null,
        line: r.line,
      });
  },
};

/** The enchanted devices kind. */
export default enchanted;
