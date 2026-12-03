/**
 * The script bundle every module ships: `src/` built once with Vite into `build/bundle`, and each module gets
 * a copy.
 *
 * @module module/bundle
 */
import fs from "node:fs";
import path from "node:path";
import { build as viteBuild } from "vite";
import { stableId, entryKey } from "../lib/ids.js";
import { REPO, BUILD_DIR } from "../lib/paths.js";

/**
 * The book catalogue built into the bundle, so `@ArsBook` can find a book's journal entry and cite books that
 * aren't installed.
 *
 * @param {import("../types.js").BooksConfig} cfg Books config.
 * @returns {{books: Object<string, {title: string, source: string|null, entry: string}>}} Every enabled book
 *   by id: its title, arm5e source key and JournalEntry `_id`.
 */
export function buildCatalog(cfg) {
  const books = {};
  for (const b of cfg.books.filter((b) => b.enabled)) {
    books[b.id] = {
      title: b.title,
      source: b.source ?? null,
      entry: stableId(entryKey(b.id)),
    };
  }
  return { books };
}

/**
 * Builds `src/index.js` with Vite as one unminified ES module, `arm5e-books.js`, and copies `src/styles.css`
 * beside it as `arm5e-books.css`. The catalogue is served as the virtual module
 * `virtual:arm5e-books-catalog`, and `__ARM5E_BOOKS_VERSION__` is defined as the version.
 *
 * @param {{books: Object<string, object>}} catalog The catalogue, from `buildCatalog`.
 * @param {string} version Modules' version, from `config/modules.json`.
 * @returns {Promise<string>} The output directory.
 */
export async function bundle(catalog, version) {
  const outDir = path.join(BUILD_DIR, "bundle");
  await viteBuild({
    configFile: false,
    root: REPO,
    logLevel: "warn",
    define: { __ARM5E_BOOKS_VERSION__: JSON.stringify(version) },
    plugins: [
      {
        name: "arm5e-books-catalog",
        resolveId: (id) =>
          id === "virtual:arm5e-books-catalog" ? "\0arm5e-books-catalog" : null,
        load: (id) =>
          id === "\0arm5e-books-catalog"
            ? `export default ${JSON.stringify(catalog)};`
            : null,
      },
    ],
    build: {
      outDir,
      emptyOutDir: true,
      minify: false,
      lib: {
        entry: path.join(REPO, "src/index.js"),
        formats: ["es"],
        fileName: () => "arm5e-books.js",
      },
    },
  });
  fs.copyFileSync(
    path.join(REPO, "src/styles.css"),
    path.join(outDir, "arm5e-books.css"),
  );
  return outDir;
}
