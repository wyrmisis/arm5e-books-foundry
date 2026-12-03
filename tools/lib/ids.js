/**
 * Deterministic Foundry document ids, and the keys the journal documents' ids are derived from.
 *
 * @module lib/ids
 */
import { createHash } from "node:crypto";

/** Characters of a Foundry document id (ids are 16 of them). */
const ALPHABET =
  "abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789";

/**
 * Foundry-style 16-character id derived from a string key (SHA-1, each byte mapped into `ALPHABET`).
 * The same key always yields the same id, so rebuilding does not churn ids and links between documents
 * stay valid.
 *
 * @param {string} key Any string that identifies the document.
 * @returns {string} The id.
 */
export function stableId(key) {
  const bytes = createHash("sha1").update(key, "utf8").digest();
  let id = "";
  for (let i = 0; i < 16; i++) id += ALPHABET[bytes[i] % ALPHABET.length];
  return id;
}

/**
 * Id key of a book's JournalEntry.
 *
 * @param {string} bookId Book id.
 * @returns {string} `book|<bookId>`.
 */
export const entryKey = (bookId) => `book|${bookId}`;
/**
 * Id key of a journal page.
 *
 * @param {string} bookId Book id.
 * @param {string} slug Slug of the page's heading.
 * @returns {string} `book|<bookId>|page|<slug>`.
 */
export const pageKey = (bookId, slug) => `book|${bookId}|page|${slug}`;
/**
 * Id key of a journal edition folder (e.g. "5th Edition"). Folders inside Item packs use their own
 * scheme (see `PackDocs` in lib/foundry.js).
 *
 * @param {string} name Folder name.
 * @returns {string} `folder|<name>`.
 */
export const folderKey = (name) => `folder|${name}`;
