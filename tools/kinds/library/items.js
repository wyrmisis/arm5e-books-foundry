/**
 * Library records to arm5e "book" Items for the library pack, foldered [book ›] chapter and sorted by title.
 *
 * @module kinds/library/items
 */
import { stableId } from "../../lib/ids.js";
import { MODULE_SCOPE, STATS, PackDocs } from "../../lib/foundry.js";

/** @typedef {import("../../types.js").LibraryRecord} LibraryRecord */

/**
 * Stable Item `_id` of a library record, from its book, line and indexKey.
 *
 * @param {LibraryRecord} r The record.
 * @returns {string} The 16-character id.
 */
export const libraryItemId = (r) =>
  stableId(`book|${r.book}|${r.line}|${r.indexKey}`);

/**
 * Whether a record becomes an Item: not when none of its topics resolved.
 *
 * @param {LibraryRecord} r The record.
 * @returns {boolean} True if at least one topic resolved.
 */
export const shipsLibraryItem = (r) => r.topics.some((t) => t.resolved);

/**
 * One resolved topic as an arm5e book topic. Only what the book prints is filled in (author and language from
 * the record, the Art/Ability/spell, Quality, and Level for a Summa); the rest keep the system's defaults.
 *
 * @param {object} t A topic of the record, with `resolved` set.
 * @param {import("../../types.js").LibraryRecord} r The library book it belongs to.
 * @returns {object} The arm5e topic.
 */
function topic(t, r) {
  const res = t.resolved;
  return {
    ...(r.author ? { author: r.author } : { author: "" }),
    ...(r.language ? { language: r.language } : { language: "" }),
    category: res.category,
    art: res.category === "art" ? res.art : null,
    key: res.category === "ability" ? res.key : null,
    option: res.category === "ability" ? res.option : null,
    name: "",
    spellName: res.category === "mastery" ? res.spellName : null,
    ...(res.category === "mastery"
      ? { spellTech: res.spellTech, spellForm: res.spellForm }
      : {}),
    labtext: null,
    labtextTitle: "",
    quality: t.quality,
    level: t.type === "Summa" ? t.level : 0,
    type: t.type,
  };
}

/**
 * The arm5e "book" Item for a record: the book's own words as description, one topic per resolved topic, and
 * flagged for review. Its module flags record how each topic was resolved (`topicsFrom`) and, under `review`,
 * any topics that weren't.
 *
 * @param {LibraryRecord} r The record; at least one topic should be resolved.
 * @param {object} placement Where it goes.
 * @param {string|null} placement.folder Folder `_id`.
 * @param {number} placement.sort Sort value.
 * @returns {import("../../types.js").FoundryDoc} The Item.
 */
export function libraryItem(r, { folder, sort }) {
  const _id = libraryItemId(r);
  const topics = r.topics.filter((t) => t.resolved);
  return {
    _id,
    name: r.name,
    type: "book",
    img: "icons/sundries/books/book-red-exclamation.webp",
    system: {
      description: r.description,
      source: r.source ?? "custom",
      page: Number(r.page) || 0,
      indexKey: r.indexKey,
      review_status: "toReview",
      reviewer: "",
      credits: "",
      author: null,
      year: null,
      season: null,
      language: null,
      topic: null,
      topics: topics.map((t) => topic(t, r)),
      state: "inert",
      enchantments: null,
      cost: { value: "n-a", amount: 0 },
      quantity: 1,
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
        topicsFrom: r.topics.map((t) => t.resolved?.how ?? "unresolved"),
        ...(topics.length < r.topics.length
          ? {
              review: [
                `${r.topics.length - topics.length} topic(s) not resolved: ${r.topics
                  .filter((t) => !t.resolved)
                  .map((t) => t.subject)
                  .join(", ")}`,
              ],
            }
          : {}),
      },
    },
    _stats: { ...STATS, systemVersion: "3.0.1.23" },
    _key: `!items!${_id}`,
  };
}

/**
 * The library pack's documents for one module: an Item per record with a resolved topic, sorted by name, in a
 * folder per chapter, under a folder per book when they come from more than one book.
 *
 * @param {LibraryRecord[]} records The module's library records.
 * @param {import("../../types.js").Book[]} books The module's books, in order.
 * @returns {import("../../types.js").FoundryDoc[]} Folders and Items.
 */
export function libraryPackDocs(records, books) {
  const ship = records.filter(shipsLibraryItem);
  const pack = new PackDocs("library", { books, records: ship });
  for (const r of [...ship].sort((a, b) => a.name.localeCompare(b.name))) {
    const top = pack.bookFolder(r.book);
    const f = r.chapter
      ? pack.folder(r.chapter, top, `${r.book}|${r.chapter}`)
      : top;
    pack.add(libraryItem(r, { folder: f, sort: 0 }));
  }
  return pack.docs;
}
