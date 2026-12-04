#!/usr/bin/env node
/**
 * Builds the Foundry modules listed in `config/modules.json`.
 *
 *     node tools/build.js [--module <id>]... [--out <dir>] [--compendia <dir>] [--repo <owner/name>]
 *                         [--version <version>]
 *
 *     --module     Build only this module (repeatable; default: every module). Links still resolve
 *                  against every enabled book. An unknown id is an error.
 *     --out        Output directory (default: dist/). Each module goes in <out>/<id>/.
 *     --compendia  arm5e-compendia checkout (default: ../arm5e-compendia). The modules hold journals
 *                  only: every spell, Virtue, Flaw, Ability, library book and enchanted device a book
 *                  writes up is linked to its Item there. Without a checkout no Item is linked.
 *     --repo       GitHub repository the modules are released from, e.g. "owner/arm5e-books". Adds to
 *                  each manifest the links Foundry installs and updates from: `url`, `manifest` (the
 *                  latest release's `<id>.json`) and `download` (`<id>.zip` of the release tagged
 *                  `v<version>`). Without it the manifests have none, as for a local build.
 *     --version    Version stamped on every module instead of the one in `config/modules.json`, e.g.
 *                  "0.1.0-pre.3" for a prerelease.
 *
 * Per module, in <out>/<id>/:
 * - `module.json`: the manifest;
 * - `packs/books`: LevelDB pack, one JournalEntry per book;
 * - `scripts/arm5e-books.js` and `styles/arm5e-books.css`: the shared bundle built from src/;
 * - `assets/banners/`: the compendium banner of its pack;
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
import { BUILD_DIR, DIST_DIR, DEFAULT_COMPENDIA_DIR } from "./lib/paths.js";
import { BuildState, buildModule } from "./module/build-module.js";
import { bundle } from "./module/bundle.js";
import { checkItemLinks, checkModules } from "./module/checks.js";
import { itemLinkReport } from "./module/item-link-report.js";

/** Command-line options; see the file header. */
const OPTIONS = {
  out: { type: "path", default: DIST_DIR },
  compendia: { type: "path", default: DEFAULT_COMPENDIA_DIR },
  module: { type: "list", key: "modules" },
  repo: {},
  version: {},
};

/**
 * Runs the build: checks `config/modules.json` against the books (every enabled book in exactly one
 * module), indexes every book's anchors for links, bundles src/ once, plans every kind (extract, and find
 * each write-up's Item in arm5e-compendia), prepares the Virtue/Flaw list linker and Item link
 * targets, builds each selected module, checks that every journal `@UUID` link names an arm5e-compendia
 * Item, and writes build/item-links.md.
 *
 * @returns {Promise<void>}
 * @throws {Error} On an unknown `--module` id, an unknown argument, or an inconsistent modules config.
 */
async function main() {
  const args = parseArgs(process.argv.slice(2), OPTIONS);
  const cfg = loadConfig();
  const modules = loadModules();
  if (args.version) modules.version = args.version;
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
  const bundleDir = await bundle(modules.version);
  const plans = planKinds({ cfg, md, compendiaDir: args.compendia });
  const vfList = virtueListLinker(plans.virtues);
  const items = itemTargets({ cfg, plans });
  const state = new BuildState();
  for (const m of selected) {
    const counts = await buildModule(
      m,
      modules,
      cfg,
      {
        md,
        index,
        parsed,
        plans,
        vfList,
        items,
        state,
        repo: args.repo,
      },
      bundleDir,
      args.out,
    );
    console.log(
      `${m.id}: ${m.books.length} book(s), links ${JSON.stringify(counts)}`,
    );
  }
  checkItemLinks(
    state,
    KINDS.flatMap((k) => plans[k.name].docs),
  );
  const report = path.join(BUILD_DIR, "item-links.md");
  fs.writeFileSync(report, itemLinkReport(items, cfg, selected, plans));
  console.log(`Item links report: ${report}`);
  console.log(
    `Built ${selected.length} module(s) v${modules.version} in ${args.out}`,
  );
}

if (isMain(import.meta.url)) await main();
