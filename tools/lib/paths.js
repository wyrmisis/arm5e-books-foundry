/**
 * Fixed paths: the repository and its build, dist, books and config directories, and the default
 * locations of the arm5e-compendia checkout and the arm5e system install.
 *
 * @module lib/paths
 */
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

/** Repository root (two levels up from this file). */
export const REPO = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  "../..",
);
/** `build/`: intermediate output (unpacked pack JSON, extract results, reports). Not committed. */
export const BUILD_DIR = path.join(REPO, "build");
/** `dist/`: the built modules, one directory per module id. Not committed. */
export const DIST_DIR = path.join(REPO, "dist");
/** `books/`: the submodule with the Markdown books. */
export const BOOKS_DIR = path.join(REPO, "books");
/** `config/`: hand-maintained JSON configuration. */
export const CONFIG_DIR = path.join(REPO, "config");
/** Default arm5e-compendia checkout: `../arm5e-compendia`, next to this repository. */
export const DEFAULT_COMPENDIA_DIR = path.resolve(REPO, "../arm5e-compendia");
/** Default arm5e system install: `~/.local/share/FoundryVTT/Data/systems/arm5e`. */
export const DEFAULT_SYSTEM_DIR = path.join(
  os.homedir(),
  ".local/share/FoundryVTT/Data/systems/arm5e",
);

/**
 * Path of a file in `config/`.
 *
 * @param {string} name File name, e.g. "books.json".
 * @returns {string} Absolute path.
 */
export const configPath = (name) => path.join(CONFIG_DIR, name);
