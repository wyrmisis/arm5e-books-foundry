/**
 * Builds one Foundry module: converts its books into the journal pack, writes its Item packs, and adds the
 * script bundle, licence, banners and manifest.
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
import { colourFolders, shipBanners } from "./banners.js";
import { linkedModules, manifest } from "./manifest.js";
import { JOURNAL_PACK, ITEM_PACKS } from "./packs.js";

/** What the build has shipped and linked so far, across modules, for `checkItemLinks`. */
export class BuildState {
  /**
   * Every Item shipped this run, as "<module>.<pack>.<id>".
   *
   * @type {Set<string>}
   */
  shippedItems = new Set();
  /**
   * Every `@UUID` target the journals link to -> id of the first book that links to it.
   *
   * @type {Map<string, string>}
   */
  journalUuids = new Map();
}

/**
 * Colours the pack's folders, records its Items in `state.shippedItems`, writes the documents as unpacked
 * JSON into `src` (emptied first) and compiles them into `<dir>/packs/<name>`.
 *
 * @param {BuildState} state Build state; Items are added to `shippedItems`.
 * @param {import("../types.js").FoundryDoc[]} docs The pack's folders and Items.
 * @param {string} src Directory for the unpacked JSON (`build/modules/<module>/<pack>`).
 * @param {string} dir The module's output directory.
 * @param {string} name Pack name.
 * @returns {Promise<void>}
 */
async function writePack(state, docs, src, dir, name) {
  colourFolders(docs, name);
  for (const d of docs)
    if (d._key?.startsWith("!items!"))
      state.shippedItems.add(`${path.basename(dir)}.${name}.${d._id}`);
  fs.rmSync(src, { recursive: true, force: true });
  fs.mkdirSync(src, { recursive: true });
  for (const d of docs) writeJson(path.join(src, fileName(d)), d);
  await compilePack(src, path.join(dir, "packs", name));
}

/**
 * Builds one module into `<outRoot>/<id>/`, replacing what was there:
 *
 *     module.json                 manifest
 *     packs/books                 LevelDB journal pack, one JournalEntry per book
 *     packs/<pack>                each Item pack it has records for (spells, virtues, abilities,
 *                                 library, enchanted)
 *     scripts/arm5e-books.js      the shared bundle from src/
 *     styles/arm5e-books.css
 *     assets/banners/             banners of its packs (WebP or PNG)
 *     LICENSE.md                  the books' licence
 *
 * The unpacked JSON behind each pack goes in `build/modules/<id>/<pack>/`, cleared first so packs it no
 * longer ships go too. Records the journals' `@UUID` targets in `ctx.state`.
 *
 * @param {import("../types.js").ModuleDef} m The module.
 * @param {import("../types.js").ModulesConfig} modules Modules config.
 * @param {import("../types.js").BooksConfig} cfg Books config.
 * @param {import("../types.js").ConvertContext} ctx Conversion context; needs `state`, `plans` and `banners`.
 * @param {string} bundleDir Output directory of `bundle`.
 * @param {string} outRoot Directory the modules go in.
 * @returns {Promise<Object<string, number>>} Link counts and Item counts, for the build log.
 */
export async function buildModule(m, modules, cfg, ctx, bundleDir, outRoot) {
  const { state, plans } = ctx;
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

  const books = m.books.map((id) => cfg.books.find((b) => b.id === id));
  for (const pack of ITEM_PACKS) {
    const slices = Object.fromEntries(
      pack.kinds.map((k) => [
        k,
        plans[k].ship.filter((r) => m.books.includes(r.book)),
      ]),
    );
    if (!Object.values(slices).some((s) => s.length)) continue;
    const docs = pack.docs(slices, books, plans);
    await writePack(
      state,
      docs,
      path.join(BUILD_DIR, "modules", m.id, pack.name),
      dir,
      pack.name,
    );
    packNames.push(pack.name);
    Object.assign(counts, pack.counts(slices, docs));
  }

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
    manifest(
      m,
      modules,
      cfg,
      packNames,
      bannerPaths,
      linkedModules(m, modules, entries),
    ),
  );
  return counts;
}
