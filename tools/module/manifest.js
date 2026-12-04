/**
 * A module's `module.json`: its journal pack with label and banner, the Compendium sidebar folders it sits
 * in, the books it holds (for the `@ArsBook` enricher), and its relationships (it requires arm5e-compendia).
 *
 * @module module/manifest
 */
import { COMPENDIA, MODULE_SCOPE } from "../lib/foundry.js";
import { entryKey, stableId } from "../lib/ids.js";
import { JOURNAL_PACK, packNamed } from "./packs.js";
import { folderColour, SIDEBAR_FOLDER_COLOUR } from "./banners.js";

/**
 * A pack's label: the module's short label, then ": <pack title>" when the pack has a title.
 */
const packLabel = (pack, label) =>
  pack.title ? `${label}: ${pack.title}` : label;

/**
 * Manifest relationships: the arm5e system, and arm5e-compendia required. The journals link to its spells,
 * Virtues, Flaws, Abilities and other Items, and it provides the `@ArsBook` enricher behind every link from
 * one book to another.
 *
 * @returns {object} The manifest's `relationships`.
 */
function relationships() {
  return {
    systems: [{ id: "arm5e", type: "system" }],
    requires: [
      {
        id: COMPENDIA,
        type: "module",
        reason:
          "The books link to its spells, Virtues and Flaws, Abilities and other game documents, and it shows the links between books",
      },
    ],
  };
}

/**
 * Where Foundry installs and updates a module from, when it is released on GitHub: each release has, per
 * module, the manifest as `<id>.json` and the module as `<id>.zip`. `manifest` follows the latest release, so
 * Foundry sees updates; `download` is the zip of the release tagged `v<version>`.
 *
 * @param {string} id Module id.
 * @param {string} version Modules' version.
 * @param {string|null} repo GitHub repository, "owner/name"; null when the build isn't for a release.
 * @returns {{url?: string, manifest?: string, download?: string}} The manifest's links; empty without `repo`.
 */
function releaseLinks(id, version, repo) {
  if (!repo) return {};
  const url = `https://github.com/${repo}`;
  return {
    url,
    manifest: `${url}/releases/latest/download/${id}.json`,
    download: `${url}/releases/download/v${version}/${id}.zip`,
  };
}

/**
 * The module's manifest. Its pack sits in the Compendium sidebar under <packFolder> › <edition folder> ›
 * <module label>, one folder per module so a book is easy to find, each folder a step darker
 * (`folderColour`).
 *
 * `flags["arm5e-books"]` lists the module's books for arm5e-compendia's `@ArsBook` enricher: the journal
 * pack, and each book's title and JournalEntry id by book id.
 *
 * @param {import("../types.js").ModuleDef} m The module.
 * @param {import("../types.js").ModulesConfig} modules Modules config.
 * @param {import("../types.js").BooksConfig} cfg Books config.
 * @param {string[]} packNames Names of the packs it ships, in order.
 * @param {Object<string, string>} [bannerPaths] Pack name -> banner path, from `shipBanners`.
 * @param {string|null} [repo] GitHub repository the modules are released from, for `releaseLinks`.
 * @returns {object} The `module.json` contents.
 */
export function manifest(
  m,
  modules,
  cfg,
  packNames,
  bannerPaths = {},
  repo = null,
) {
  const titles = m.books.map((id) => cfg.books.find((b) => b.id === id).title);
  const label = m.title.replace(/^Ars Magica:\s*/, "");
  return {
    id: m.id,
    title: m.title,
    description: `The Ars Magica Open License text of ${titles.join(", ")}, as compendium journals for the arm5e system.`,
    version: modules.version,
    ...releaseLinks(m.id, modules.version, repo),
    compatibility: { minimum: "14", verified: "14" },
    relationships: relationships(),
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
    flags: {
      [MODULE_SCOPE]: {
        pack: JOURNAL_PACK.name,
        books: Object.fromEntries(
          m.books.map((id, i) => [
            id,
            { title: titles[i], entry: stableId(entryKey(id)) },
          ]),
        ),
      },
    },
  };
}
