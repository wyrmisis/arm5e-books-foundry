/**
 * Foundry documents for the journals: the edition folders, and one JournalEntry per book with a text page per
 * converted page. IDs are stable (derived from book id and page slug), so rebuilding doesn't change them.
 *
 * @module journal/emit
 */
import { stableId, entryKey, pageKey, folderKey } from "../lib/ids.js";
import { MODULE_SCOPE, STATS } from "../lib/foundry.js";

/**
 * Builds the JournalEntry folder for a top-level book folder (e.g. "5th Edition").
 *
 * @param {string} name Folder name; also what its id is derived from.
 * @param {number} sort Sort value in the sidebar.
 * @returns {import("../types.js").FoundryDoc} The Folder document, flagged as generated.
 */
export function buildFolder(name, sort) {
  const _id = stableId(folderKey(name));
  return {
    name,
    type: "JournalEntry",
    folder: null,
    _id,
    description: "",
    sorting: "a",
    sort,
    color: null,
    flags: { [MODULE_SCOPE]: { generated: true } },
    _stats: { ...STATS },
    _key: `!folders!${_id}`,
  };
}

/**
 * Builds the JournalEntry for one book. Pages keep the given order (sort 1000, 2000, …).
 *
 * @param {import("../types.js").Book} book The book.
 * @param {Array<{page: import("../lib/parse.js").Page, html: string}>} pages Each page with its rendered HTML,
 *   in order.
 * @param {string|null} folderId Id of the folder to put the entry in, or null.
 * @returns {import("../types.js").FoundryDoc} The JournalEntry, its pages embedded.
 */
export function buildEntry(book, pages, folderId) {
  const _id = stableId(entryKey(book.id));
  return {
    name: book.title,
    pages: pages.map(({ page, html }, i) =>
      buildPage(book, _id, page, html, i),
    ),
    folder: folderId,
    ownership: { default: 0 },
    flags: {
      [MODULE_SCOPE]: {
        book: book.id,
        source: book.source ?? null,
        file: book.file,
      },
    },
    _stats: { ...STATS },
    _id,
    sort: 0,
    categories: [],
    _key: `!journal!${_id}`,
  };
}

/**
 * Builds one text page of a book's JournalEntry. Section pages get a level-2 title, so Foundry indents them
 * under their chapter.
 *
 * @param {import("../types.js").Book} book The book.
 * @param {string} entryId Id of the book's JournalEntry.
 * @param {import("../lib/parse.js").Page} page The page.
 * @param {string} html Its rendered HTML.
 * @param {number} index Position in the book, from 0.
 * @returns {object} The JournalEntryPage.
 */
function buildPage(book, entryId, page, html, index) {
  const _id = stableId(pageKey(book.id, page.slug));
  return {
    sort: (index + 1) * 1000,
    name: page.name,
    type: "text",
    _id,
    system: {},
    title: { show: true, level: page.titleLevel },
    image: {},
    text: { format: 1, content: html },
    video: { controls: true, volume: 0.5 },
    src: null,
    ownership: { default: -1 },
    flags: { [MODULE_SCOPE]: { anchor: page.slug, kind: page.kind } },
    _stats: { ...STATS },
    category: null,
    _key: `!journal.pages!${entryId}.${_id}`,
  };
}
