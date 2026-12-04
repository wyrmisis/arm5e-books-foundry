/**
 * Reading arm5e-compendia's Items from a checkout's `unpacked/<pack>/` JSON, and finding the Item for a
 * write-up in a book. The book modules ship no Items: every Item link goes to arm5e-compendia.
 *
 * @module kinds/compendia
 */
import fs from "node:fs";
import path from "node:path";
import { readJson } from "../lib/config.js";
import { MODULE_SCOPE } from "../lib/foundry.js";
import { DE_SOURCE, indexKey } from "./arm5e.js";

/** @typedef {import("../types.js").CompendiaDoc} CompendiaDoc */

/**
 * arm5e-compendia's documents of one type, or several, from one pack. Each gets a non-enumerable `pack`
 * property, for building its UUID without writing it back out.
 *
 * @param {string} dir arm5e-compendia checkout.
 * @param {string} pack Pack name, e.g. "spells".
 * @param {string|string[]} type Document type(s) to keep, e.g. "spell" or ["virtue", "flaw"].
 * @returns {CompendiaDoc[]} The documents that have a `system`, in directory order.
 * @throws {Error} When the pack directory doesn't exist (check with `hasCompendiaPack`).
 */
export function loadCompendia(dir, pack, type) {
  const types = [type].flat();
  const packDir = path.join(dir, "unpacked", pack);
  return fs
    .readdirSync(packDir)
    .filter((f) => f.endsWith(".json"))
    .map((f) => readJson(path.join(packDir, f)))
    .filter((d) => types.includes(d.type) && d.system)
    .map((d) =>
      Object.defineProperty(d, "pack", { value: pack, enumerable: false }),
    );
}

/**
 * Whether an arm5e-compendia checkout has a pack.
 *
 * @param {string} dir arm5e-compendia checkout; may not exist.
 * @param {string} pack Pack name.
 * @returns {boolean} True when `<dir>/unpacked/<pack>` exists.
 */
export function hasCompendiaPack(dir, pack) {
  return fs.existsSync(path.join(dir, "unpacked", pack));
}

/**
 * Maps arm5e-compendia's `system.source` to a book id. Its sources are inconsistent ("Rop:M", "Hooks", full
 * titles), so a source matches a book's arm5e source key or its title, compared without accents, case or
 * dashes, with a couple of aliases for the rest.
 *
 * @param {import("../types.js").BooksConfig} cfg Books config.
 * @returns {(source: string|null|undefined) => string|null} Source -> book id, or null if unknown.
 */
export function sourceResolver(cfg) {
  const norm = (s) =>
    s
      .normalize("NFKD")
      .replace(/[̀-ͯ]/g, "")
      .toLowerCase()
      .replace(/[—–-]/g, " ")
      .replace(/\s+/g, " ")
      .trim();
  const byKey = new Map();
  for (const b of cfg.books) {
    if (b.source) byKey.set(norm(b.source), b.id);
    byKey.set(norm(b.title), b.id);
  }
  const aliases = {
    hooks: "hooks",
    "through the aegis": "through-the-aegis-developed-covenants",
  };
  return (source) =>
    source ? (byKey.get(norm(source)) ?? aliases[norm(source)] ?? null) : null;
}

/**
 * The book an arm5e-compendia Item was written up from, for the Items that came from these books
 * (`flags["arm5e-books"].book`).
 *
 * @param {CompendiaDoc} d The document.
 * @returns {string|null} Book id, or null for an Item arm5e-compendia had before.
 */
export const bookFlag = (d) => d.flags?.[MODULE_SCOPE]?.book ?? null;

/**
 * An index key for comparing names across printings: "and" and repeated dashes dropped.
 *
 * @param {string|null|undefined} k Index key.
 * @returns {string} The loose key.
 */
export const looseKey = (k) =>
  String(k ?? "")
    .replace(/(^|-)and(?=-|$)/g, "$1")
    .replace(/-+/g, "-")
    .replace(/^-|-$/g, "");

/**
 * Loose key of an arm5e-compendia Item: from its `indexKey`, else its name without trailing asterisks.
 *
 * @param {CompendiaDoc} d The document.
 * @returns {string} The loose key.
 */
export const docKey = (d) =>
  looseKey(d.system.indexKey || indexKey(d.name.replace(/\*+$/, "")));

/**
 * Builds the lookup from an arm5e-compendia Item to the book it belongs to, for ranking the Items a name
 * could mean: the book of the write-up it was matched to, else the book it came from (`bookFlag`), else,
 * unless `strict`, the book its `system.source` names.
 *
 * @param {Map<CompendiaDoc, import("../types.js").KindRecord>} matches Item -> the record it is.
 * @param {import("../types.js").BooksConfig} cfg Books config.
 * @returns {(d: CompendiaDoc, strict?: boolean) => string|null} Item -> book id, or null.
 */
export function bookResolver(matches, cfg) {
  const ofSource = sourceResolver(cfg);
  return (d, strict = false) =>
    matches.get(d)?.book ??
    bookFlag(d) ??
    (strict ? null : ofSource(d.system.source));
}

/**
 * Loose key of the write-up an arm5e-compendia Item stands for. It is the Item's own key (`docKey`), except
 * for an Item that had to take another name than its write-up's because a different thing has that name
 * already ("(Faerie) Summoning" beside the Goetic "Summoning"): such an Item records the write-up's key in
 * `flags["arm5e-books"].key`.
 *
 * @param {CompendiaDoc} d The document.
 * @returns {string} The loose key.
 */
export const writeUpKey = (d) =>
  looseKey(d.flags?.[MODULE_SCOPE]?.key) || docKey(d);

/**
 * Loose key of an arm5e-compendia Item's name, without trailing asterisks.
 *
 * @param {CompendiaDoc} d The document.
 * @returns {string} The loose key.
 */
const nameKey = (d) => looseKey(indexKey(d.name.replace(/\*+$/, "")));

/** The size at the end of a sized Item's name key: "Higher Purpose - Minor" answers to "higher-purpose". */
const SIZE_SUFFIX = /-(?:major|minor|free)$/;

/**
 * Builds the lookup from a book's write-up to its arm5e-compendia Item. In order:
 * 1. the Item that came from that write-up (`bookFlag`, same type and `writeUpKey`);
 * 2. the Item matched to it by the kind's matcher (an Item arm5e-compendia had before, from the same book);
 * 3. an Item other printings share, of that type and answering to that key: by `writeUpKey`, by name, or by
 *    name without its size ("Higher Purpose - Minor").
 *
 * The only Item matched in step 2 is the write-up's. Otherwise several Items can answer ("Reckless - Major"
 * and "Reckless - Minor" both have the key "reckless"), and the write-up's is the one whose rules it states
 * (`agrees`); when several do, the one with exactly its name, else the Definitive Edition's if it is the only
 * one. A printing that states the rules of none of the Items in step 3 (another level, another size of Flaw)
 * has no Item, and is added to `disagreeing`.
 *
 * @param {object} input Inputs.
 * @param {CompendiaDoc[]} input.docs Every arm5e-compendia Item of the kind.
 * @param {Map<CompendiaDoc, import("../types.js").KindRecord>} input.matches Item -> the record it is.
 * @param {(r: import("../types.js").KindRecord) => string} input.typeOf A record's Item type.
 * @param {(r: import("../types.js").KindRecord, d: CompendiaDoc) => boolean} [input.agrees] Whether a
 *   write-up states the same rules as an Item of its name; without it every write-up does.
 * @param {Map<import("../types.js").KindRecord, CompendiaDoc>} [input.disagreeing] Filled with the
 *   write-ups refused the Items of their name because `agrees` said no, each with one of those Items,
 *   for the link report.
 * @returns {(r: import("../types.js").KindRecord) => CompendiaDoc|null} Record -> its Item, or null.
 */
export function itemResolver({
  docs,
  matches,
  typeOf,
  agrees = () => true,
  disagreeing = new Map(),
}) {
  const own = new Map();
  const shared = new Map();
  const add = (map, k, d) => {
    if (!map.has(k)) map.set(k, []);
    if (!map.get(k).includes(d)) map.get(k).push(d);
  };
  for (const d of docs) {
    const k = `${d.type}|${writeUpKey(d)}`;
    const book = bookFlag(d);
    if (book && !own.has(`${book}|${k}`)) own.set(`${book}|${k}`, d);
    add(shared, k, d);
    add(shared, `${d.type}|${nameKey(d)}`, d);
    add(shared, `${d.type}|${nameKey(d).replace(SIZE_SUFFIX, "")}`, d);
  }
  const matched = new Map();
  for (const [d, r] of matches) add(matched, r, d);
  const pick = (r, list) => {
    const same = list.filter((d) => agrees(r, d));
    if (same.length === 1) return same[0];
    const named = same.filter((d) => nameKey(d) === looseKey(r.indexKey));
    if (named.length === 1) return named[0];
    const de = same.filter((d) => d.system.source === DE_SOURCE);
    return de.length === 1 ? de[0] : null;
  };
  return (r) => {
    const k = `${typeOf(r)}|${looseKey(r.indexKey)}`;
    const mine = own.get(`${r.book}|${k}`);
    if (mine) return mine;
    const same = matched.get(r) ?? [];
    if (same.length === 1) return same[0];
    const others = shared.get(k) ?? [];
    const d = pick(r, same) ?? pick(r, others);
    if (!d && others.length && !others.some((o) => agrees(r, o)))
      disagreeing.set(r, others[0]);
    return d;
  };
}
