/**
 * Reading what arm5e-compendia already has, from a checkout's `unpacked/<pack>/` JSON. Book modules only
 * ship what it lacks, and link to its copies of the rest.
 *
 * @module kinds/compendia
 */
import fs from "node:fs";
import path from "node:path";
import { readJson } from "../lib/config.js";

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
