/**
 * The compendium packs a module ships: only the journal pack. Spells, Virtues, Abilities and the other
 * game documents live in arm5e-compendia, and the journals link to them there.
 *
 * @module module/packs
 */

/**
 * The journal pack: one JournalEntry per book.
 *
 * @type {import("../types.js").PackDef}
 */
export const JOURNAL_PACK = {
  name: "books",
  type: "JournalEntry",
  title: null,
  banner: "red",
};

/**
 * Every pack a module ships.
 *
 * @type {import("../types.js").PackDef[]}
 */
export const PACKS = [JOURNAL_PACK];

/**
 * The pack of that name.
 *
 * @param {string} name Pack name.
 * @returns {import("../types.js").PackDef|undefined} The pack, if there is one.
 */
export const packNamed = (name) => PACKS.find((p) => p.name === name);
