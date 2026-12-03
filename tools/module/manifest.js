/**
 * A module's `module.json`: its packs with labels and banners, the Compendium sidebar folders it sits in, and
 * its relationships (it requires arm5e-compendia and recommends the modules whose Items its journals link
 * to).
 *
 * @module module/manifest
 */
import { COMPENDIA, MODULE_SCOPE, moduleOfBook } from "../lib/foundry.js";
import { JOURNAL_PACK, packNamed } from "./packs.js";
import { folderColour, SIDEBAR_FOLDER_COLOUR } from "./banners.js";

/**
 * A pack's label: the module's short label, then ": <pack title>" for an Item pack ("Fifth Edition: Spells").
 */
const packLabel = (pack, label) =>
  pack.title ? `${label}: ${pack.title}` : label;

/**
 * Other modules this module's journals link into, with link counts. `@UUID` links to their Items break when
 * the module isn't installed; `@ArsBook` links to their books fall back to plain text. Links to this module
 * and to arm5e-compendia aren't counted.
 *
 * @param {import("../types.js").ModuleDef} m The module.
 * @param {import("../types.js").ModulesConfig} modules Modules config.
 * @param {Array<import("../types.js").FoundryDoc & {pages: object[]}>} entries The module's JournalEntry
 *   documents.
 * @returns {Map<string, {items: number, books: number}>} Module id -> `@UUID` links to its Items and
 *   `@ArsBook` links to its books.
 */
export function linkedModules(m, modules, entries) {
  const moduleOf = moduleOfBook(modules);
  const found = new Map();
  const add = (mod, kind) => {
    if (!mod || mod === m.id || mod === COMPENDIA) return;
    if (!found.has(mod)) found.set(mod, { items: 0, books: 0 });
    found.get(mod)[kind]++;
  };
  for (const e of entries)
    for (const p of e.pages) {
      for (const [, mod] of p.text.content.matchAll(
        /@UUID\[Compendium\.([^.\]]+)\./g,
      ))
        add(mod, "items");
      for (const [, book] of p.text.content.matchAll(/@ArsBook\[([^.#\s\]]+)/g))
        add(moduleOf.get(book), "books");
    }
  return found;
}

/**
 * Manifest relationships: the arm5e system; arm5e-compendia required, since the books link to its Items; and
 * every module whose Items the journals link to recommended, sorted by title, with the link count as the
 * reason. Modules linked to only by `@ArsBook` aren't recommended.
 *
 * @param {import("../types.js").ModuleDef} m The module.
 * @param {import("../types.js").ModulesConfig} modules Every module.
 * @param {Map<string, {items: number, books: number}>} linked Linked module id -> link counts (`linkedModules`).
 * @returns {object} The manifest's `relationships`.
 */
function relationships(m, modules, linked) {
  const title = (id) => modules.modules.find((x) => x.id === id)?.title ?? id;
  const recommends = [...linked]
    .filter(([, n]) => n.items > 0)
    .sort(([a], [b]) => title(a).localeCompare(title(b)))
    .map(([id, n]) => ({
      id,
      type: "module",
      reason: `Links to ${n.items} of its game document${n.items === 1 ? "" : "s"} (spells, Virtues, Abilities…)`,
    }));
  return {
    systems: [{ id: "arm5e", type: "system" }],
    requires: [
      {
        id: COMPENDIA,
        type: "module",
        reason:
          "The books link to its spells, Virtues and Flaws, Abilities and base effects",
      },
    ],
    ...(recommends.length ? { recommends } : {}),
  };
}

/**
 * The module's manifest. Its packs sit in the Compendium sidebar under <packFolder> › <edition folder> ›
 * <module label>, one folder per module so a book is easy to find, each folder a step darker
 * (`folderColour`).
 *
 * @param {import("../types.js").ModuleDef} m The module.
 * @param {import("../types.js").ModulesConfig} modules Modules config.
 * @param {import("../types.js").BooksConfig} cfg Books config.
 * @param {string[]} packNames Names of the packs it ships, in order.
 * @param {Object<string, string>} [bannerPaths] Pack name -> banner path, from `shipBanners`.
 * @param {Map<string, {items: number, books: number}>} [linked] Linked modules, from `linkedModules`.
 * @returns {object} The `module.json` contents.
 */
export function manifest(
  m,
  modules,
  cfg,
  packNames,
  bannerPaths = {},
  linked = new Map(),
) {
  const titles = m.books.map((id) => cfg.books.find((b) => b.id === id).title);
  const label = m.title.replace(/^Ars Magica:\s*/, "");
  return {
    id: m.id,
    title: m.title,
    description: `The Ars Magica Open License text of ${titles.join(", ")}, as compendium journals for the arm5e system.`,
    version: modules.version,
    compatibility: { minimum: "14", verified: "14" },
    relationships: relationships(m, modules, linked),
    esmodules: ["scripts/arm5e-books.js"],
    packs: packNames.map((name) => ({
      name,
      label: packLabel(packNamed(name), label),
      type: packNamed(name).type,
      path: `packs/${name}`,
      ...(bannerPaths[name] ? { banner: bannerPaths[name] } : {}),
      system: "arm5e",
      ownership: { PLAYER: "OBSERVER", ASSISTANT: "OWNER" },
      flags: {},
    })),
    packFolders: [
      {
        name: modules.packFolder,
        sorting: "a",
        color: folderColour(SIDEBAR_FOLDER_COLOUR, 0),
        packs: [],
        folders: [
          {
            name: m.folder,
            sorting: "a",
            color: folderColour(SIDEBAR_FOLDER_COLOUR, 1),
            packs: [],
            folders: [
              {
                name: label,
                sorting: "a",
                color: folderColour(SIDEBAR_FOLDER_COLOUR, 2),
                packs: packNames,
                folders: [],
              },
            ],
          },
        ],
      },
    ],
    license: "LICENSE.md",
    flags: { [MODULE_SCOPE]: { books: m.books, pack: JOURNAL_PACK.name } },
  };
}
