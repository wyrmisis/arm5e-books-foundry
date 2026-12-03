/**
 * Entry point bundled into every arm5e-books module (`scripts/arm5e-books.js`); runs inside Foundry VTT.
 *
 * Several of these modules can be active at once, each carrying its own copy of this bundle, possibly from
 * different releases. On load each copy registers itself in `globalThis.arm5eBooks.copies`, and the first
 * copy to load hooks Foundry's `init` (which runs after every module script has loaded). There the newest
 * copy wins: it installs the `@ArsBook` and `@ArsTable` enrichers and its stylesheet, and the others stay
 * idle. On equal versions the copy registered first wins.
 *
 * @module src/index
 */
import catalog from "virtual:arm5e-books-catalog";
import { ArsBook } from "./ars-book.js";
import { TableRoller } from "./ars-table.js";

const VERSION = __ARM5E_BOOKS_VERSION__;
const STYLESHEET = new URL(
  /* @vite-ignore */ "../styles/arm5e-books.css",
  import.meta.url,
).href;

const registry = (globalThis.arm5eBooks ??= { copies: [] });
registry.copies.push({ version: VERSION, install });

if (!registry.hooked) {
  registry.hooked = true;
  Hooks.once("init", () => {
    const newest = registry.copies.reduce((best, c) =>
      compareVersions(c.version, best.version) > 0 ? c : best,
    );
    newest.install();
  });
}

/**
 * Installs this copy of the bundle: registers both enrichers, adds the stylesheet, and publishes this copy's
 * `version`, `ArsBook`, `TableRoller` and `catalog` on `globalThis.arm5eBooks`.
 */
function install() {
  ArsBook.register(catalog);
  TableRoller.register();
  const link = document.createElement("link");
  link.rel = "stylesheet";
  link.href = STYLESHEET;
  document.head.append(link);
  Object.assign(registry, { version: VERSION, ArsBook, TableRoller, catalog });
  console.log(
    `arm5e-books | v${VERSION} active (bundle in use by${registry.copies.length} module(s))`,
  );
}

/**
 * Compares two dotted version strings numerically, part by part; missing parts count as 0.
 *
 * @param {string} a A version, e.g. "1.2.0".
 * @param {string} b Another version.
 * @returns {number} Negative if `a` is older, positive if newer, 0 if equal.
 */
function compareVersions(a, b) {
  const pa = String(a).split(".").map(Number);
  const pb = String(b).split(".").map(Number);
  for (let i = 0; i < Math.max(pa.length, pb.length); i++) {
    const d = (pa[i] || 0) - (pb[i] || 0);
    if (d) return d;
  }
  return 0;
}
