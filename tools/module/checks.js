/**
 * Build-time sanity checks: the module list against the books config, and the journals' Item links against
 * what was shipped.
 *
 * @module module/checks
 */
import { COMPENDIA } from "../lib/foundry.js";

/**
 * Checks that modules list only enabled books and no book is in two modules; warns about an enabled book in
 * no module.
 *
 * @param {import("../types.js").ModulesConfig} modules Modules config.
 * @param {import("../types.js").BooksConfig} cfg Books config.
 * @throws {Error} If a module lists a book that isn't enabled, or a book is in two modules.
 */
export function checkModules(modules, cfg) {
  const enabled = new Set(cfg.books.filter((b) => b.enabled).map((b) => b.id));
  const shippedBy = new Map();
  for (const m of modules.modules) {
    for (const id of m.books) {
      if (!enabled.has(id))
        throw new Error(
          `${m.id}: book "${id}" is not an enabled book in config/books.json`,
        );
      if (shippedBy.has(id))
        throw new Error(
          `book "${id}" is in both ${shippedBy.get(id)} and ${m.id}`,
        );
      shippedBy.set(id, m.id);
    }
  }
  for (const id of enabled)
    if (!shippedBy.has(id))
      console.warn(`! book "${id}" is enabled but in no module`);
}

/**
 * Checks that every `@UUID` link the journals make names an Item: one arm5e-compendia has, or one this build
 * shipped. Links into modules not built this run can't be checked and pass; a UUID that isn't a compendium
 * Item UUID fails. Only warns, listing the first 20 broken links; logs a count when all are fine.
 *
 * @param {import("./build-module.js").BuildState} state What the build shipped and linked.
 * @param {import("../types.js").ModuleDef[]} selected The modules built this run.
 * @param {import("../types.js").CompendiaDoc[]} compendiaDocs Every arm5e-compendia document the kinds
 *   loaded.
 */
export function checkItemLinks(state, selected, compendiaDocs) {
  const theirs = new Set(
    compendiaDocs.map((d) => `${COMPENDIA}.${d.pack}.${d._id}`),
  );
  const built = new Set(selected.map((m) => m.id));
  const broken = [];
  for (const [uuid, book] of state.journalUuids) {
    const m = uuid.match(
      /^Compendium\.([^.]+)\.([^.]+)\.Item\.([A-Za-z0-9]{16})$/,
    );
    if (!m) {
      broken.push(`${book}: ${uuid}`);
      continue;
    }
    const [, mod, pack, id] = m;
    if (
      mod === COMPENDIA
        ? !theirs.has(`${mod}.${pack}.${id}`)
        : built.has(mod) && !state.shippedItems.has(`${mod}.${pack}.${id}`)
    ) {
      broken.push(`${book}: ${uuid}`);
    }
  }
  if (broken.length) {
    console.warn(`! ${broken.length} journal @UUID link(s) without a target:`);
    for (const b of broken.slice(0, 20)) console.warn(`  ${b}`);
  } else {
    console.log(
      `item links: all ${state.journalUuids.size} distinct @UUID targets exist`,
    );
  }
}
