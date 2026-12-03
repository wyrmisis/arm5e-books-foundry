/**
 * Hermetic guidelines -> arm5e baseEffect Items, in the spells pack's Base Effects folders.
 *
 * @module kinds/guidelines/items
 */
import { stableId } from "../../lib/ids.js";
import { MODULE_SCOPE, STATS } from "../../lib/foundry.js";
import { TECHNIQUES, FORMS, requisiteFlags } from "../arm5e.js";

/**
 * Stable `_id` of a base effect Item: one per guideline, and per Form for "(Form)" lists.
 *
 * @param {import("../../types.js").GuidelineRecord} r Guideline record.
 * @returns {string} The id.
 */
export const baseEffectId = (r) =>
  stableId(
    `baseEffect|${r.book}|${r.anchor}|${r.order}|${r.technique}${r.form}`,
  );

/**
 * A guideline -> arm5e baseEffect Item, shaped like arm5e-compendia's: the name is the guideline's text as
 * printed, the description empty, General guidelines at base level 1. Flags record the book and anchor,
 * General and any-Form guidelines, and anything to review.
 *
 * @param {import("../../types.js").GuidelineRecord} r Guideline record.
 * @param {object} options Placement.
 * @param {string} options.folder Folder id.
 * @param {number} options.sort Sort value within the folder.
 * @returns {import("../../types.js").FoundryDoc} The Item.
 */
export function baseEffectItem(r, { folder, sort }) {
  const _id = baseEffectId(r);
  return {
    _id,
    name: r.name,
    type: "baseEffect",
    img: "icons/commodities/materials/parchment-secrets.webp",
    system: {
      technique: { value: r.technique },
      "technique-req": requisiteFlags([], TECHNIQUES),
      form: { value: r.form },
      "form-req": requisiteFlags([], FORMS),
      baseEffectDescription: "",
      baseLevel: r.level,
      description: "",
      source: r.source ?? "custom",
      page: Number(r.page) || 0,
      indexKey: "",
      review_status: "toReview",
      reviewer: "",
      credits: "",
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
        ...(r.general ? { general: true } : {}),
        ...(r.generic ? { anyForm: true } : {}),
        ...(r.issues.length ? { review: r.issues } : {}),
      },
    },
    _stats: { ...STATS, systemVersion: "3.0.1.23" },
    _key: `!items!${_id}`,
  };
}

/**
 * Adds base effects to a pack, foldered [Book ›] Base Effects › Technique Form. Inside each folder they go
 * by level, General first within a level, then in the book's order.
 *
 * @param {import("../../lib/foundry.js").PackDocs} pack The pack's documents.
 * @param {import("../../types.js").GuidelineRecord[]} guidelines Records to ship in this module.
 * @returns {void}
 */
export function addBaseEffects(pack, guidelines) {
  const baseGroups = new Map();
  for (const r of guidelines) {
    const top = pack.bookFolder(r.book);
    const base = pack.folder("Base Effects", top, `${r.book}|base-effects`);
    const tefo = pack.folder(
      `${TECHNIQUES[r.technique]} ${FORMS[r.form]}`,
      base,
      `${r.book}|base-effects|${r.technique}${r.form}`,
      { sorting: "m" },
    );
    if (!baseGroups.has(tefo)) baseGroups.set(tefo, []);
    baseGroups.get(tefo).push(r);
  }
  for (const [tefo, rs] of baseGroups) {
    rs.sort(
      (a, b) =>
        a.level - b.level ||
        Number(b.general) - Number(a.general) ||
        a.line - b.line ||
        a.order - b.order,
    );
    rs.forEach((r, i) =>
      pack.add(baseEffectItem(r, { folder: tefo, sort: (i + 1) * 100 })),
    );
  }
}
