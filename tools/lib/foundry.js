/**
 * Foundry document plumbing: the module flag scope, the `_stats` block, compendium UUIDs and unpacked file
 * names.
 *
 * @module lib/foundry
 */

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
