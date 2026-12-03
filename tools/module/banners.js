/**
 * Compendium banners and folder colours. Each pack type has a 290x70 sidebar banner,
 * `assets/banner-<colour>.png`: colour variants of a slice of Owen Jones' *The Grammar of Ornament* (1856,
 * public domain). They ship as WebP when ImageMagick is available, else as PNG. Folder colours step down from
 * a base colour in HSL, losing 0.1 of saturation and lightness per level: the Compendium sidebar folders
 * start from crimson, the folders inside a pack from its banner's colour.
 *
 * @module module/banners
 */
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { REPO, BUILD_DIR } from "../lib/paths.js";
import { PACKS, packNamed } from "./packs.js";

/** Crimson: the top Compendium sidebar folder's colour, from which its subfolders step down. */
export const SIDEBAR_FOLDER_COLOUR = "#db143c";
/** Each banner's main colour, as hex: the base of the folder colours in a pack with that banner. */
const BANNER_HEX = {
  red: "#c03b2d",
  purple: "#7d3c98",
  green: "#3a8a46",
  cobalt: "#2a5cb8",
  phthalo: "#12708a",
  orange: "#d4601a",
};

/**
 * A colour stepped `depth` levels down: saturation and lightness (HSL) each reduced by 0.1 per level, not
 * below 0.
 *
 * @param {string} hex Base colour, "#rrggbb".
 * @param {number} depth Levels down; 0 is the colour itself.
 * @returns {string} The colour, "#rrggbb".
 */
export function folderColour(hex, depth) {
  const [r, g, b] = [1, 3, 5].map(
    (i) => parseInt(hex.slice(i, i + 2), 16) / 255,
  );
  const max = Math.max(r, g, b),
    min = Math.min(r, g, b),
    l = (max + min) / 2,
    d = max - min;
  const s = d === 0 ? 0 : d / (1 - Math.abs(2 * l - 1));
  const h =
    d === 0
      ? 0
      : max === r
        ? ((g - b) / d + 6) % 6
        : max === g
          ? (b - r) / d + 2
          : (r - g) / d + 4;
  const S = Math.max(0, s - 0.1 * depth),
    L = Math.max(0, l - 0.1 * depth);
  const C = (1 - Math.abs(2 * L - 1)) * S,
    X = C * (1 - Math.abs((h % 2) - 1)),
    m = L - C / 2;
  const [R, G, B] = [
    [C, X, 0],
    [X, C, 0],
    [0, C, X],
    [0, X, C],
    [X, 0, C],
    [C, 0, X],
  ][Math.floor(h) % 6];
  return `#${[R, G, B]
    .map((v) =>
      Math.round((v + m) * 255)
        .toString(16)
        .padStart(2, "0"),
    )
    .join("")}`;
}

/**
 * Colours a pack's Folder documents in place by their depth, from the pack's banner colour (top-level folders
 * get the colour itself).
 *
 * @param {import("../types.js").FoundryDoc[]} docs The pack's documents; only folders (`_key` "!folders!…")
 *   change.
 * @param {string} name Pack name.
 */
export function colourFolders(docs, name) {
  const base = BANNER_HEX[packNamed(name).banner];
  const folders = new Map(
    docs.filter((d) => d._key?.startsWith("!folders!")).map((d) => [d._id, d]),
  );
  for (const f of folders.values()) {
    let depth = 0;
    for (let p = f.folder; p; p = folders.get(p)?.folder) depth++;
    f.color = folderColour(base, depth);
  }
}

/**
 * Prepares one banner file per colour used by `PACKS` in `build/banners`: a WebP (quality 90) converted with
 * ImageMagick's `magick`, or the PNG from `assets/` as it is. After the first failed conversion (`magick`
 * missing or failing) it warns once and ships that banner and the rest as PNG.
 *
 * @returns {Map<string, string>} Banner colour -> path of the file to ship.
 * @throws {Error} If a banner PNG is missing from `assets/`.
 */
export function prepareBanners() {
  const out = path.join(BUILD_DIR, "banners");
  fs.rmSync(out, { recursive: true, force: true });
  fs.mkdirSync(out, { recursive: true });
  const files = new Map();
  let webp = true;
  for (const colour of new Set(PACKS.map((p) => p.banner))) {
    const png = path.join(REPO, "assets", `banner-${colour}.png`);
    if (!fs.existsSync(png)) throw new Error(`missing ${png}`);
    if (webp) {
      try {
        execFileSync(
          "magick",
          [png, "-quality", "90", path.join(out, `${colour}.webp`)],
          { stdio: "pipe" },
        );
        files.set(colour, path.join(out, `${colour}.webp`));
        continue;
      } catch {
        webp = false;
        console.warn(
          "! ImageMagick (magick) not found or failed: shipping the banners as PNG",
        );
      }
    }
    files.set(colour, png);
  }
  return files;
}

/**
 * Copies the banners of a module's packs into its `assets/banners`.
 *
 * @param {import("../types.js").ModuleDef} m The module.
 * @param {string} dir The module's output directory.
 * @param {string[]} packNames Names of the packs it ships.
 * @param {Map<string, string>} banners Banner colour -> file, from `prepareBanners`.
 * @returns {Object<string, string>} Pack name -> banner path from Foundry's Data folder
 *   (`modules/<id>/assets/banners/<file>`), for the manifest.
 */
export function shipBanners(m, dir, packNames, banners) {
  fs.mkdirSync(path.join(dir, "assets/banners"), { recursive: true });
  const paths = {};
  for (const name of packNames) {
    const file = banners.get(packNamed(name).banner);
    fs.copyFileSync(
      file,
      path.join(dir, "assets/banners", path.basename(file)),
    );
    paths[name] = `modules/${m.id}/assets/banners/${path.basename(file)}`;
  }
  return paths;
}
