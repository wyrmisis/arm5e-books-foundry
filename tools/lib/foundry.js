/**
 * Foundry document plumbing shared by the journal and Item builders: the module flag scope, the `_stats`
 * block, compendium UUIDs, unpacked file names, and `PackDocs`, which collects an Item pack's folders
 * and documents.
 *
 * @module lib/foundry
 */
import { stableId } from "./ids.js";

/** @typedef {import("../types.js").FoundryDoc} FoundryDoc */

/** Flag scope for our data on generated documents and in module.json: `flags["arm5e-books"]`. */
export const MODULE_SCOPE = "arm5e-books";
/** Package id of arm5e-compendia: the module every book module requires, and whose Items we link to. */
export const COMPENDIA = "arm5e-compendia";

/**
 * `_stats` stamped on every generated document (journal entries and pages, folders, Items), in the shape
 * foundryvtt-cli writes when it unpacks a pack. Copy it per document (`{ ...STATS }`).
 */
export const STATS = {
  compendiumSource: null,
  duplicateSource: null,
  exportSource: null,
  coreVersion: "14.371",
  systemId: "arm5e",
  systemVersion: null,
  createdTime: null,
  modifiedTime: null,
  lastModifiedBy: null,
};

/**
 * UUID of an Item in a module's compendium pack.
 *
 * @param {string} module Package id.
 * @param {string} pack Pack name.
 * @param {string} id Item `_id`.
 * @returns {string} `Compendium.<module>.<pack>.Item.<id>`.
 */
export const itemUuid = (module, pack, id) =>
  `Compendium.${module}.${pack}.Item.${id}`;
/**
 * UUID of an arm5e-compendia Item.
 *
 * @param {import("../types.js").CompendiaDoc} doc The document, with its `pack`.
 * @returns {string} The UUID.
 */
export const compendiaUuid = (doc) => itemUuid(COMPENDIA, doc.pack, doc._id);

/**
 * File name for a document in an unpacked pack directory: `<name>_<_id>.json`, with every character
 * other than ASCII letters, digits and Cyrillic replaced by `_`, as foundryvtt-cli's extractPack names
 * files. Unlike extractPack, the name part is cut to 80 characters: names can be whole sentences (base
 * effects), and file names must stay well under the 255-byte limit.
 *
 * @param {FoundryDoc} doc The document.
 * @returns {string} The file name.
 */
export function fileName(doc) {
  return `${doc.name.replace(/[^a-zA-Z0-9А-я]/g, "_").slice(0, 80)}_${doc._id}.json`;
}

/**
 * Which module ships each book.
 *
 * @param {{modules: import("../types.js").ModuleDef[]}} modules The modules config (only `modules` is read).
 * @returns {Map<string, string>} Book id -> module id.
 */
export function moduleOfBook(modules) {
  return new Map(modules.modules.flatMap((m) => m.books.map((b) => [b, m.id])));
}

/**
 * The documents of one Item pack for one module, folders included, in the order they are to be written.
 *
 * Folder ids are `stableId("folder|<pack>|<key>")`, so they are stable across builds and the same key
 * means the same folder. A folder is pushed onto `docs` when it is first asked for, so folders come in
 * creation order, interleaved with the Items added in between.
 *
 * Book folders (one top-level folder per book, named after it) are only made when the pack's records span
 * more than one book; with a single book, `bookFolder` returns null and Items sit at the top level.
 * With `sortBookFolders`, book folders are sorted by the books' order in `books` (`sort` 100, 200, …);
 * otherwise they all get `sort` 0.
 */
export class PackDocs {
  /** @type {FoundryDoc[]} Folders and Items, in insertion order. */
  docs = [];
  #folders = new Map();
  #pack;
  #sorting;
  #books;
  #bookFolders;
  #sortBookFolders;

  /**
   * Starts an empty pack.
   *
   * @param {string} pack Pack name, part of every folder's id key.
   * @param {object} options
   * @param {import("../types.js").Book[]} options.books The module's books, in order.
   * @param {import("../types.js").KindRecord[]} options.records The records the pack will hold; only their
   *   books are looked at, to decide whether to make book folders.
   * @param {string} [options.sorting] Default Foundry folder sorting: "a" (alphabetical) or "m" (manual).
   * @param {boolean} [options.sortBookFolders] Give book folders `sort` values in book order, instead of 0.
   */
  constructor(
    pack,
    { books, records, sorting = "a", sortBookFolders = false },
  ) {
    this.#pack = pack;
    this.#sorting = sorting;
    this.#books = books;
    this.#bookFolders = new Set(records.map((r) => r.book)).size > 1;
    this.#sortBookFolders = sortBookFolders;
  }

  /**
   * Gets or creates a folder. The first call for a `key` creates the folder and appends it to `docs`;
   * later calls return the same id and ignore their other arguments.
   *
   * @param {string} name Folder name.
   * @param {string|null} parent `_id` of the parent folder, or null for the top level.
   * @param {string} key Key unique within the pack; the folder's id is derived from it.
   * @param {object} [options]
   * @param {number} [options.sort] Foundry `sort` value.
   * @param {string} [options.sorting] How the folder sorts its contents: "a" or "m"; defaults to the pack's.
   * @returns {string} The folder's `_id`.
   */
  folder(name, parent, key, { sort = 0, sorting = this.#sorting } = {}) {
    if (!this.#folders.has(key)) {
      const _id = stableId(`folder|${this.#pack}|${key}`);
      const doc = {
        _id,
        name,
        type: "Item",
        folder: parent,
        description: "",
        sorting,
        sort,
        color: null,
        flags: { [MODULE_SCOPE]: { generated: true } },
        _stats: { ...STATS },
        _key: `!folders!${_id}`,
      };
      this.#folders.set(key, doc);
      this.docs.push(doc);
    }
    return this.#folders.get(key)._id;
  }

  /**
   * The top-level folder for a book (keyed by the book id), or null when the pack doesn't use book folders.
   *
   * @param {string} bookId Book id; must be one of the module's books.
   * @returns {string|null} The folder's `_id`, or null.
   */
  bookFolder(bookId) {
    if (!this.#bookFolders) return null;
    const index = this.#books.findIndex((b) => b.id === bookId);
    return this.folder(this.#books[index].title, null, bookId, {
      sort: this.#sortBookFolders ? (index + 1) * 100 : 0,
    });
  }

  /**
   * Appends a document (an Item) to `docs`.
   *
   * @param {FoundryDoc} doc The document.
   */
  add(doc) {
    this.docs.push(doc);
  }
}
