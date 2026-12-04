/**
 * The script bundle every module ships: `src/` built once with Vite into `build/bundle`, and each module gets
 * a copy.
 *
 * @module module/bundle
 */
import fs from "node:fs";
import path from "node:path";
import { build as viteBuild } from "vite";
import { REPO, BUILD_DIR } from "../lib/paths.js";

/**
 * Builds `src/index.js` with Vite as one unminified ES module, `arm5e-books.js`, and copies `src/styles.css`
 * beside it as `arm5e-books.css`. `__ARM5E_BOOKS_VERSION__` is defined as the version.
 *
 * @param {string} version Modules' version, from `config/modules.json`.
 * @returns {Promise<string>} The output directory.
 */
export async function bundle(version) {
  const outDir = path.join(BUILD_DIR, "bundle");
  await viteBuild({
    configFile: false,
    root: REPO,
    logLevel: "warn",
    define: { __ARM5E_BOOKS_VERSION__: JSON.stringify(version) },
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
