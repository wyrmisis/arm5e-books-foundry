/**
 * Builds one Foundry module: converts its books into the journal pack, and adds the script bundle, licence,
 * banner and manifest.
 *
 * @module module/build-module
 */
import fs from "node:fs";
import path from "node:path";
import { compilePack } from "@foundryvtt/foundryvtt-cli";
import { convertBook } from "../journal/convert.js";
import { writeJson } from "../lib/config.js";
import { fileName } from "../lib/foundry.js";
import { BOOKS_DIR, BUILD_DIR } from "../lib/paths.js";
import { shipBanners } from "./banners.js";
import { manifest } from "./manifest.js";
import { JOURNAL_PACK } from "./packs.js";

/** What the build has linked so far, across modules, for `checkItemLinks`. */
export class BuildState {
  /**
   * Every `@UUID` target the journals link to -> id of the first book that links to it.
   *
   * @type {Map<string, string>}
   */
  journalUuids = new Map();
}

/**
 * Builds one module into `<outRoot>/<id>/`, replacing what was there:
 *
 *     module.json                 manifest
 *     packs/books                 LevelDB journal pack, one JournalEntry per book
 *     scripts/arm5e-books.js      the shared bundle from src/
 *     styles/arm5e-books.css
 *     assets/banners/             banner of its pack (WebP or PNG)
 *     LICENSE.md                  the books' licence
 *
 * The unpacked JSON behind the pack goes in `build/modules/<id>/books/`, cleared first. Records the
 * journals' `@UUID` targets in `ctx.state`.
 *
 * @param {import("../types.js").ModuleDef} m The module.
 * @param {import("../types.js").ModulesConfig} modules Modules config.
 * @param {import("../types.js").BooksConfig} cfg Books config.
 * @param {import("../types.js").ConvertContext} ctx Conversion context; needs `state` and `banners`.
 * @param {string} bundleDir Output directory of `bundle`.
 * @param {string} outRoot Directory the modules go in.
 * @returns {Promise<Object<string, number>>} Link counts, for the build log.
 */
export async function buildModule(m, modules, cfg, ctx, bundleDir, outRoot) {
  const { state } = ctx;
  const dir = path.join(outRoot, m.id);
  const src = path.join(BUILD_DIR, "modules", m.id, JOURNAL_PACK.name);
  fs.rmSync(dir, { recursive: true, force: true });
  fs.rmSync(path.join(BUILD_DIR, "modules", m.id), {
    recursive: true,
    force: true,
  });
  fs.mkdirSync(src, { recursive: true });
  for (const dirName of ["scripts", "styles", "packs", "assets"])
    fs.mkdirSync(path.join(dir, dirName), { recursive: true });

  const counts = {};
  const entries = [];
  for (const id of m.books) {
    const book = cfg.books.find((b) => b.id === id);
    const { entry, linkCounts } = convertBook(book, null, ctx);
    entries.push(entry);
    writeJson(path.join(src, fileName(entry)), entry);
    for (const p of entry.pages)
      for (const [, uuid] of p.text.content.matchAll(/@UUID\[([^\]]+)\]/g))
        if (!state.journalUuids.has(uuid)) state.journalUuids.set(uuid, id);
    for (const [k, n] of Object.entries(linkCounts))
      counts[k] = (counts[k] ?? 0) + n;
  }
  await compilePack(src, path.join(dir, "packs", JOURNAL_PACK.name));
  const packNames = [JOURNAL_PACK.name];

  fs.copyFileSync(
    path.join(bundleDir, "arm5e-books.js"),
    path.join(dir, "scripts/arm5e-books.js"),
  );
  fs.copyFileSync(
    path.join(bundleDir, "arm5e-books.css"),
    path.join(dir, "styles/arm5e-books.css"),
  );
  fs.copyFileSync(
    path.join(BOOKS_DIR, "LICENSE.md"),
    path.join(dir, "LICENSE.md"),
  );
  const bannerPaths = shipBanners(m, dir, packNames, ctx.banners);
  writeJson(
    path.join(dir, "module.json"),
    manifest(m, modules, cfg, packNames, bannerPaths),
  );
  return counts;
}
