#!/usr/bin/env node
/**
 * Builds the Foundry modules listed in `config/modules.json`.
 *
 *     node tools/build.js [--module <id>]... [--out <dir>] [--compendia <dir>]
 *
 *     --module     Build only this module (repeatable; default: every module). Links still resolve
 *                  against every enabled book and every module's Items. An unknown id is an error.
 *     --out        Output directory (default: dist/). Each module goes in <out>/<id>/.
 *     --compendia  arm5e-compendia checkout (default: ../arm5e-compendia). Items it already has aren't
 *                  shipped, and links go to its copies; without a checkout nothing is held back as
 *                  already in arm5e-compendia.
 *
 * Ability Items get the arm5e system's icon for their key when the system install at
 * `~/.local/share/FoundryVTT/Data/systems/arm5e` has it, and a fallback icon otherwise (no flag).
 *
 * Per module, in <out>/<id>/:
 * - `module.json`: the manifest;
 * - `packs/books`: LevelDB pack, one JournalEntry per book;
 * - `packs/<name>` for each Item pack (spells, virtues, abilities, library, enchanted) the module has
 *   records for; packs with none are left out;
 * - `scripts/arm5e-books.js` and `styles/arm5e-books.css`: the shared bundle built from src/;
 * - `assets/banners/`: the compendium banners of its packs;
 * - `LICENSE.md`: the books' licence, copied from the books submodule.
 *
 * The unpacked pack JSON is kept in build/modules/<id>/, and a report of the journals' Item links is
 * written to build/item-links.md.
 *
 * @module build
 */
import fs from "node:fs";
import path from "node:path";
import { buildIndex } from "./journal/convert.js";
import { virtueListLinker } from "./kinds/virtues/list-links.js";
import { KINDS, planKinds, itemTargets } from "./kinds/registry.js";
import { isMain, parseArgs } from "./lib/cli.js";
import { loadConfig, loadModules } from "./lib/config.js";
import { createMarkdown } from "./lib/parse.js";
import {
  BUILD_DIR,
  DIST_DIR,
  DEFAULT_COMPENDIA_DIR,
  DEFAULT_SYSTEM_DIR,
} from "./lib/paths.js";
import { prepareBanners } from "./module/banners.js";
import { BuildState, buildModule } from "./module/build-module.js";
import { buildCatalog, bundle } from "./module/bundle.js";
import { checkItemLinks, checkModules } from "./module/checks.js";
import { itemLinkReport } from "./module/item-link-report.js";

/** Command-line options; see the file header. */
const OPTIONS = {
  out: { type: "path", default: DIST_DIR },
  compendia: { type: "path", default: DEFAULT_COMPENDIA_DIR },
  module: { type: "list", key: "modules" },
};

/**
 * Runs the build: checks `config/modules.json` against the books (every enabled book in exactly one
 * module), indexes every book's anchors for links, bundles src/ once, plans every kind (extract, match
 * against arm5e-compendia, decide what ships), prepares the Virtue/Flaw list linker, banners and Item link
 * targets, builds each selected module, checks that every journal `@UUID` link has a target, and writes
 * build/item-links.md.
 *
 * @returns {Promise<void>}
 * @throws {Error} On an unknown `--module` id, an unknown argument, or an inconsistent modules config.
 */
async function main() {
  const args = parseArgs(process.argv.slice(2), OPTIONS);
  const cfg = loadConfig();
  const modules = loadModules();
  checkModules(modules, cfg);
  const selected = args.modules.length
    ? modules.modules.filter((m) => args.modules.includes(m.id))
    : modules.modules;
  const unknown = args.modules.filter(
    (id) => !modules.modules.some((m) => m.id === id),
  );
  if (unknown.length)
    throw new Error(`Unknown module(s): ${unknown.join(", ")}`);

  const md = createMarkdown();
  const { index, parsed } = buildIndex(cfg, md);
  const bundleDir = await bundle(buildCatalog(cfg), modules.version);
  const plans = planKinds({
    cfg,
    md,
    compendiaDir: args.compendia,
    systemDir: DEFAULT_SYSTEM_DIR,
  });
  const vfList = virtueListLinker(modules, plans.virtues);
  const banners = prepareBanners();
  const items = itemTargets({ modules, cfg, plans });
  const state = new BuildState();
  for (const m of selected) {
    const counts = await buildModule(
      m,
      modules,
      cfg,
      { md, index, parsed, plans, vfList, banners, items, state },
      bundleDir,
      args.out,
    );
    console.log(
      `${m.id}: ${m.books.length} book(s), links ${JSON.stringify(counts)}`,
    );
  }
  checkItemLinks(
    state,
    selected,
    KINDS.flatMap((k) => plans[k.name].docs),
  );
  const report = path.join(BUILD_DIR, "item-links.md");
  fs.writeFileSync(report, itemLinkReport(items, cfg, selected));
  console.log(`Item links report: ${report}`);
  console.log(
    `Built ${selected.length} module(s) v${modules.version} in ${args.out}`,
  );
}

if (isMain(import.meta.url)) await main();
