/**
 * Enchanted device records to arm5e "item" Items in the "enchanted" state with their effects embedded, for
 * the enchanted pack, foldered [book ›] chapter and sorted by name.
 *
 * @module kinds/enchanted/items
 */
import { stableId } from "../../lib/ids.js";
import { MODULE_SCOPE, STATS, PackDocs } from "../../lib/foundry.js";
import { TECHNIQUES, FORMS, requisiteFlags } from "../arm5e.js";

/** @typedef {import("../../types.js").DeviceRecord} DeviceRecord */

/**
 * Stable Item `_id` of a device record, from its book, line and indexKey.
 *
 * @param {DeviceRecord} r The record.
 * @returns {string} The 16-character id.
 */
export const deviceItemId = (r) =>
  stableId(`device|${r.book}|${r.line}|${r.indexKey}`);

/**
 * One automated effect in the shape of the system's `enchantments.effects[]` entries, in the device's single
 * capacity. The description is only the book's words: its text, then its own "(Base …)" line. Base level,
 * complexity and the item fields (uses per day, Penetration, concentration, triggers) come from the effect's
 * `check` (`enchantmentLevel`).
 *
 * @param {object} e A parsed effect of the device, with its `check`.
 * @param {string} receptacleId `_id` of the device's capacity the effect sits in.
 * @returns {object} The effect entry.
 */
function effect(e, receptacleId) {
  const c = e.check;
  const it = c.item;
  const base = e.baseLine ? `<p>${e.baseLine}</p>` : "";
  return {
    name: e.name,
    type: "enchantment",
    img: `systems/arm5e/assets/magic/${e.form}.png`,
    receptacleId,
    system: {
      description: `${e.description.replace(/<br\s*\/?>\s*<\/p>/g, "</p>")}${base}`,
      source: e.source ?? "custom",
      page: Number(e.page) || 0,
      indexKey: e.indexKey,
      review_status: "toReview",
      reviewer: "",
      credits: "",
      technique: { value: e.technique },
      "technique-req": requisiteFlags(e.requisites, TECHNIQUES),
      form: { value: e.form },
      "form-req": requisiteFlags(e.requisites, FORMS),
      range: { value: e.range.key },
      duration: { value: e.duration.key },
      target: { value: e.target.key },
      targetSize: e.targetSize ?? 0,
      complexity: c.complexity,
      enhancingRequisite: 0,
      general: false,
      levelOffset: 0,
      baseLevel: c.baseLevel,
      baseEffectDescription: "",
      bonus: 0,
      bonusDesc: "",
      effectfrequency: it.effectfrequency,
      penetration: it.penetration,
      maintainConc: it.maintainConc,
      environmentalTrigger: it.environmentalTrigger,
      restrictedUse: it.restrictedUse,
      linkedTrigger: it.linkedTrigger,
      charges: 0,
      hidden: false,
    },
  };
}

/**
 * The arm5e "item" Item for a device. Its description is the book's words about it followed by the write-ups
 * of the effects that aren't automated. Only what the book gives is set; the rest keep the system's defaults:
 * kind "lesser" when unprinted, one capacity of size "tiny" and material "base1" unless the book names them
 * (prepared for a major item or talisman). Every effect's issues and warnings, and every text-only effect, go
 * in the module flags' `review`.
 *
 * @param {DeviceRecord} r The record.
 * @param {object} placement Where it goes.
 * @param {string|null} placement.folder Folder `_id`.
 * @param {number} placement.sort Sort value.
 * @returns {import("../../types.js").FoundryDoc} The Item.
 */
export function deviceItem(r, { folder, sort }) {
  const _id = deviceItemId(r);
  const capacityId = stableId(`capacity|${_id}`);
  const review = r.effects.flatMap((e) =>
    [...e.check.issues, ...(e.check.warnings ?? [])].map(
      (i) => `${e.name}: ${i}`,
    ),
  );
  for (const t of r.effectText ?? [])
    review.push(`${t.name}: not automated, text only (${t.reason})`);
  return {
    _id,
    name: r.name,
    type: "item",
    img: "icons/commodities/treasure/token-engraved-blue-glowing.webp",
    system: {
      description: [r.description, ...(r.effectText ?? []).map((t) => t.html)]
        .filter(Boolean)
        .join("\n"),
      source: r.source ?? "custom",
      page: Number(r.page) || 0,
      indexKey: r.indexKey,
      review_status: "toReview",
      reviewer: "",
      credits: "",
      quantity: r.quantity ?? 1,
      weight: 0,
      cost: { value: "n-a", amount: 0 },
      carried: false,
      state: "enchanted",
      enchantments: {
        author: "",
        year: 1220,
        season: "spring",
        attunementVisible: true,
        preparedBy: null,
        locked: false,
        state: r.state ?? "lesser",
        bonuses: [],
        aspects: [],
        capacities: [
          {
            id: capacityId,
            sizeMultiplier: r.size ?? "tiny",
            materialBase: r.material ?? "base1",
            desc: "",
            prepared: r.state === "major" || r.state === "talisman",
          },
        ],
        compounded: true,
        capacityMode: "sum",
        effects: r.effects.map((e) => effect(e, capacityId)),
      },
    },
    effects: [],
    folder,
    sort,
    ownership: { default: 0 },
    flags: {
      [MODULE_SCOPE]: {
        generated: true,
        book: r.book,
        anchor: r.anchor,
        ...(review.length ? { review } : {}),
      },
    },
    _stats: { ...STATS, systemVersion: "3.0.1.23" },
    _key: `!items!${_id}`,
  };
}

/**
 * The enchanted pack's documents for one module: an Item per device, sorted by name, in a folder per chapter,
 * under a folder per book when the records come from more than one book.
 *
 * @param {DeviceRecord[]} records The module's device records.
 * @param {import("../../types.js").Book[]} books The module's books, in order.
 * @returns {import("../../types.js").FoundryDoc[]} Folders and Items.
 */
export function enchantedPackDocs(records, books) {
  const pack = new PackDocs("enchanted", { books, records });
  for (const r of [...records].sort((a, b) => a.name.localeCompare(b.name))) {
    const top = pack.bookFolder(r.book);
    const f = r.chapter
      ? pack.folder(r.chapter, top, `${r.book}|${r.chapter}`)
      : top;
    pack.add(deviceItem(r, { folder: f, sort: 0 }));
  }
  return pack.docs;
}
