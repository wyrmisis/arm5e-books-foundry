/**
 * Extracted Virtues and Flaws -> arm5e virtue/flaw Items, foldered [Book ›] Virtues|Flaws › Type and sorted
 * Major, Minor, Free, then by name.
 *
 * @module kinds/virtues/items
 */
import { stableId } from "../../lib/ids.js";
import { MODULE_SCOPE, STATS, PackDocs } from "../../lib/foundry.js";

/** @typedef {import("../../types.js").VirtueRecord} VirtueRecord */

/** arm5e Virtue/Flaw type key -> folder name; the order is the folders' order. */
export const TYPE_LABELS = {
  hermetic: "Hermetic",
  supernatural: "Supernatural",
  general: "General",
  social: "Social Status",
  story: "Story",
  personality: "Personality",
  heroic: "Heroic",
  child: "Child",
  other: "Other",
};
const IMPACT_ORDER = { major: 0, minor: 1, free: 2 };

/**
 * Whether a record can become an Item: its kind is decided and it has a cost.
 *
 * @param {VirtueRecord} r The record.
 * @returns {boolean} True if it can ship.
 */
export function shippableVirtue(r) {
  return (r.kind === "virtue" || r.kind === "flaw") && !!r.impact;
}

/**
 * Picks the arm5e Virtue/Flaw icon name: "tainted" for Tainted entries, the type's own icon where the system has
 * one, else the general Virtue or Flaw icon.
 *
 * @param {VirtueRecord} r The record.
 * @returns {string} Icon file name under `systems/arm5e/assets/icons/VF/`, without `.svg`.
 */
function icon(r) {
  if (r.tainted) return "tainted";
  if (r.type === "general")
    return r.kind === "virtue" ? "generalVirtue" : "generalFlaw";
  return [
    "hermetic",
    "supernatural",
    "social",
    "story",
    "personality",
    "heroic",
    "child",
  ].includes(r.type)
    ? r.type
    : r.kind === "virtue"
      ? "generalVirtue"
      : "generalFlaw";
}

/**
 * Stable Item `_id` for a record, from its kind, book, anchor and `indexKey`.
 *
 * @param {VirtueRecord} r The record.
 * @returns {string} The 16-character id.
 */
export const virtueItemId = (r) =>
  stableId(`${r.kind}|${r.book}|${r.anchor}|${r.indexKey}`);

/**
 * Builds the virtue/flaw Item for a record. The description is the book's text only (cost and type are in their
 * own fields); review issues and DE revisions go in `flags["arm5e-books"]`.
 *
 * @param {VirtueRecord} r The record, after corrections and precedence.
 * @param {object} options Placement and effects.
 * @param {string|null} options.folder Folder `_id`.
 * @param {number} options.sort Sort value within the folder.
 * @param {object[]} [options.effects] ActiveEffect data (from `loadVirtueEffects`); ids are added here.
 * @returns {import("../../types.js").FoundryDoc} The Item.
 */
export function virtueItem(r, { folder, sort, effects = [] }) {
  const _id = virtueItemId(r);
  return {
    _id,
    name: r.name,
    type: r.kind,
    img: `systems/arm5e/assets/icons/VF/${icon(r)}.svg`,
    system: {
      description: r.description,
      source: r.source ?? "custom",
      page: Number(r.page) || 0,
      type: r.type,
      impact: { value: r.impact },
      indexKey: r.indexKey,
      review_status: "toReview",
      reviewer: "",
      hidden: false,
      tainted: !!r.tainted,
    },
    effects: effects.map((e, i) => ({
      ...e,
      _id: stableId(`effect|${_id}|${i}`),
      origin: null,
      _key: `!items.effects!${_id}.${stableId(`effect|${_id}|${i}`)}`,
    })),
    folder,
    sort,
    ownership: { default: 0 },
    flags: {
      [MODULE_SCOPE]: {
        generated: true,
        book: r.book,
        anchor: r.anchor,
        ...(r.revisedBy
          ? {
              revisedBy: r.revisedBy,
              revisedFields: Object.keys(r.printed ?? {}),
            }
          : {}),
        ...(r.issues.length ? { review: r.issues } : {}),
      },
    },
    _stats: { ...STATS, systemVersion: "3.0.1.23" },
    _key: `!items!${_id}`,
  };
}

/**
 * Builds every document (folders and Items) of one module's Virtues & Flaws pack. Book folders appear only when
 * the module ships more than one book's records.
 *
 * @param {VirtueRecord[]} records The records the module ships.
 * @param {import("../../types.js").Book[]} books The module's books, in folder order.
 * @param {(record: VirtueRecord) => object[]} [effectsFor] ActiveEffect data for a record, from
 *   `loadVirtueEffects`.
 * @returns {import("../../types.js").FoundryDoc[]} Folders and Items.
 */
export function virtuePackDocs(records, books, effectsFor = () => []) {
  const pack = new PackDocs("virtues", {
    books,
    records,
    sorting: "m",
    sortBookFolders: true,
  });
  const typeOrder = Object.keys(TYPE_LABELS);
  const groups = new Map();
  for (const r of records) {
    const top = pack.bookFolder(r.book);
    const kind = pack.folder(
      r.kind === "virtue" ? "Virtues" : "Flaws",
      top,
      `${r.book}|${r.kind}`,
      { sort: r.kind === "virtue" ? 100 : 200 },
    );
    const type = pack.folder(
      TYPE_LABELS[r.type] ?? "Other",
      kind,
      `${r.book}|${r.kind}|${r.type}`,
      { sort: (typeOrder.indexOf(r.type) + 1) * 100 },
    );
    if (!groups.has(type)) groups.set(type, []);
    groups.get(type).push(r);
  }
  for (const [type, rs] of groups) {
    rs.sort(
      (a, b) =>
        IMPACT_ORDER[a.impact] - IMPACT_ORDER[b.impact] ||
        a.name.localeCompare(b.name),
    );
    rs.forEach((r, i) =>
      pack.add(
        virtueItem(r, {
          folder: type,
          sort: (i + 1) * 100,
          effects: effectsFor(r),
        }),
      ),
    );
  }
  return pack.docs;
}
