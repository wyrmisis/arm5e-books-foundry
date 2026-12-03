/**
 * Enchanted devices from `config/enchanted-items.json`, checked against the books. The effect blocks are
 * parsed by code (`kinds/spells/extract.js` finds them, `./enchantments.js` reads their item modifiers and
 * fits them to arm5e's level formula); which effects make up which device, and the device's name, prose and
 * kind, were drafted by agents and reviewed. This module checks every device against the book so that nothing
 * ships that the book doesn't say (see `checkDevice`). An effect that can't be automated, and a block listed
 * in `textEffects`, ships as the book's own write-up in the device's description instead of as enchantment
 * data.
 *
 * File format: `{"devices": DeviceEntry[], "skipped": [...]}`. `skipped` (candidates
 * reviewed and left out, with a reason) and each device's `notes` are for maintainers and never read.
 *
 * @module kinds/enchanted/load
 */
import fs from "node:fs";
import { readBook, readJson } from "../../lib/config.js";
import { configPath } from "../../lib/paths.js";
import {
  BookContext,
  rawSpan,
  plainSpan,
  renderDescription,
} from "../context.js";
import { renderText, unquote } from "../../lib/text.js";
import { indexKey } from "../arm5e.js";
import { extractSpells } from "../spells/extract.js";
import { enchantmentLevel } from "./enchantments.js";

/**
 * One device of `config/enchanted-items.json`.
 *
 * @typedef {object} DeviceEntry
 * @property {string} book Id of the book it is in.
 * @property {number} line 1-based line of the device in the book's Markdown.
 * @property {string} name The device's name; the Item's name.
 * @property {string} description The book's own words about it, as Markdown; may be empty.
 * @property {number[]} effects 1-based heading lines of its effect blocks, each one the spell extractor
 *   parsed as an item effect; required, but may be empty when `textEffects` has lines. A line may belong to
 *   several devices (an effect shared by a set of devices).
 * @property {number[]} [textEffects] 1-based heading lines of effect blocks the parser doesn't read; they
 *   ship as the book's text in the description.
 * @property {"lesser"|"major"|"charged"|"talisman"|null} state Kind of device, or null when the book doesn't
 *   say.
 * @property {string|null} stateText The words that state the kind ("Talisman", "invested device").
 * @property {number} [stateLine] 1-based line that states the kind for a whole list ("Some popular charged
 *   items are:"); `stateText` is looked for there.
 * @property {number|null} quantity How many there are, if the book says.
 * @property {string|null} material Material as printed ("flint", "silver"); mapped to arm5e's base by
 *   `materialKey`.
 * @property {string|null} size Size as printed; mapped by `sizeKey`.
 * @property {string} [hold] Why the device is kept in the file but not shipped (not Hermetic, incomplete).
 * @property {string} [notes] Reviewer's notes; never shipped.
 */

/** @typedef {import("../../types.js").DeviceRecord} DeviceRecord */

/**
 * An effect block found by the spell extractor (`kind` "effect"), with its Pen line.
 *
 * @typedef {import("../../types.js").SpellRecord & {penText: string|null}} EffectRecord
 */

/** Default path of the curated devices. */
const CONFIG = configPath("enchanted-items.json");

/** `plainSpan` that also drops heading `#`s, so a name matches its heading. */
const plain = (t) => plainSpan(t, { stripHashes: true });

/** Device kinds an entry may give: arm5e's `ARM5E.lab.enchantment.state` keys other than "prepared". */
const STATES = ["lesser", "major", "charged", "talisman"];
/**
 * arm5e material bases (`ARM5E.lab.enchantment.materialBase`) from the words a book uses, most valuable
 * first; the first pattern that matches wins ("silver and wood" is base6).
 */
const MATERIALS = [
  [/\b(?:priceless)\b/, "base20"],
  [/\b(?:diamond|ruby|emerald|sapphire|precious gem)/, "base15"],
  [
    /\b(?:semi-precious|amber|jade|jet|pearl|crystal|amethyst|garnet|coral|agate|lapis)/,
    "base12",
  ],
  [/\bgold/, "base10"],
  [/\bsilver/, "base6"],
  [
    /\b(?:base metal|iron|bronze|copper|brass|steel|lead|tin|pewter)\b/,
    "base5",
  ],
  [/\b(?:hard stone|granite|marble|basalt)\b/, "base4"],
  [/\b(?:bone|soft stone|ivory|horn|clay|chalk|antler|tooth|teeth)\b/, "base3"],
  [/\b(?:wood|wooden|oak|ash|yew|leather|hide|parchment)\b/, "base2"],
  [/\b(?:cloth|glass|linen|silk|wool|paper|thread)\b/, "base1"],
];
/** arm5e size multipliers (`ARM5E.lab.enchantment.sizeMultiplier`) by the word a book uses. */
const SIZES = {
  tiny: "tiny",
  small: "small",
  medium: "medium",
  large: "large",
  huge: "huge",
};
/**
 * arm5e material base for a material as printed.
 *
 * @param {string|null} s Material as printed.
 * @returns {string|null} The key ("base10" for gold), or null if absent or not recognised.
 */
export const materialKey = (s) =>
  s ? (MATERIALS.find(([re]) => re.test(s.toLowerCase()))?.[1] ?? null) : null;
/**
 * arm5e size for a size as printed.
 *
 * @param {string|null} s Size as printed ("Small").
 * @returns {string|null} The key ("small"), or null if absent or not recognised.
 */
export const sizeKey = (s) =>
  s ? (SIZES[s.toLowerCase().trim()] ?? null) : null;

/** A Markdown heading line, also inside a blockquote: "##### Movement of the Toys", "> #### Ward". */
const HEADING = /^(?:\s*>\s?)*#{1,6}\s+\S/;

/**
 * The book's write-up of an effect as HTML: its heading as an `<h4>`, then the lines up to the next heading
 * (at most 40) as printed (Arts and level, Pen, R/D/T, text, Base note), without blockquote marks, comments
 * or page markers.
 *
 * @param {import("markdown-it").default} md Markdown parser.
 * @param {string[]} lines The book's Markdown lines.
 * @param {number} line 1-based line of the effect's heading.
 * @returns {string} HTML.
 */
export function effectTextHtml(md, lines, line) {
  const out = [lines[line - 1]];
  for (
    let i = line;
    i < lines.length && i < line + 40 && !HEADING.test(lines[i]);
    i++
  )
    out.push(lines[i]);
  const text = out
    .map(unquote)
    .join("\n")
    .replace(/<!--[\s\S]*?-->|<a id="page-[^"]+"><\/a>/g, "")
    .replace(/^#{1,6}\s+/, "#### ")
    .trimEnd();
  return renderText(md, text);
}

/**
 * Checks one device against its book. Text is compared after `plain` (no Markdown emphasis or heading marks,
 * links, HTML, page markers or blockquote marks; whitespace collapsed; lower case) unless noted. The checks:
 * - `line` is a line of the book (if not, that is the only problem reported);
 * - `name` appears within the window from 3 lines above `line` to 10 below;
 * - `description` is a string and, if not empty, a verbatim span (compared after `rawSpan`: Markdown kept,
 *   blockquote marks, comments and page markers dropped, whitespace collapsed) of the device's span: from 3
 *   lines above `line` to 30 below the last of `line` and its `effects` (`textEffects` don't extend it);
 * - `state`, if not null, is one of `STATES` and its `stateText` appears in that span, or on `stateLine` and
 *   the line after when that is given;
 * - `material` and `size`, if given, appear in that span;
 * - there is at least one effect or text effect;
 * - every `textEffects` line is a heading, and every `effects` line is an effect the spell extractor parsed.
 *
 * @param {DeviceEntry} d The device.
 * @param {string[]} lines The book's Markdown lines.
 * @param {Map<number, EffectRecord>} effectAt The book's parsed effects by 1-based line.
 * @returns {string[]} The problems found; empty when the device is sound.
 */
export function checkDevice(d, lines, effectAt) {
  const p = [];
  if (!Number.isInteger(d.line) || d.line < 1 || d.line > lines.length)
    return ["bad line"];
  const win = plain(
    lines.slice(Math.max(0, d.line - 4), d.line + 10).join("\n"),
  );
  if (!d.name || !win.includes(plain(d.name)))
    p.push("name not in the book near its line");
  const last = Math.max(d.line, ...(d.effects ?? []));
  const spanLines = lines.slice(Math.max(0, d.line - 4), last + 30).join("\n");
  if (
    typeof d.description !== "string" ||
    (d.description && !rawSpan(spanLines).includes(rawSpan(d.description)))
  )
    p.push("description not a verbatim span");
  const near = plain(spanLines);
  const stateWin = Number.isInteger(d.stateLine)
    ? plain(lines.slice(d.stateLine - 1, d.stateLine + 1).join("\n"))
    : near;
  if (
    d.state != null &&
    (!STATES.includes(d.state) ||
      !d.stateText ||
      !stateWin.includes(plain(d.stateText)))
  )
    p.push(
      `state "${d.state}" not stated near the device${d.stateLine ? " or at its stateLine" : ""}`,
    );
  for (const f of ["material", "size"])
    if (d[f] && !near.includes(plain(d[f])))
      p.push(`${f} not in the book near the device`);
  if (!d.effects?.length && !d.textEffects?.length) p.push("no effects");
  for (const l of d.textEffects ?? [])
    if (!HEADING.test(lines[l - 1] ?? ""))
      p.push(`textEffects line ${l} is not a heading`);
  for (const l of d.effects ?? [])
    if (!effectAt.has(l)) p.push(`line ${l} is not a parsed effect`);
  return p;
}

/**
 * Loads the curated devices and turns each that passes `checkDevice` into a record. A device with `hold` is
 * set aside before any check; one whose book isn't in `config/books.json` is rejected. Each effect is fitted
 * by `enchantmentLevel` and carries the result as `check`; one it holds (can't be automated) moves to
 * `effectText`, with the `textEffects`, each with the reason and the book's write-up as HTML, in line order.
 * The record's folder chapter, anchor and page come from the headings and page markers above its line; its
 * description is rendered to HTML without list bullets or heading marks.
 *
 * @param {import("../../types.js").BooksConfig} cfg Books config.
 * @param {import("markdown-it").default} md Markdown parser.
 * @param {string} [file] Path of the devices file; a missing file means no devices.
 * @returns {{records: DeviceRecord[], rejected: Array<{entry: DeviceEntry, problems: string[]}>,
 *   held: Array<{entry: DeviceEntry, effects: string[]}>}} Records of the sound devices, the devices that
 *   failed a check, and those on hold (`effects` holds "hold: <reason>").
 */
export function loadEnchantedItems(cfg, md, file = CONFIG) {
  if (!fs.existsSync(file)) return { records: [], rejected: [], held: [] };
  const { devices } = readJson(file);
  const books = new Map();
  const bookOf = (id) => {
    if (!books.has(id)) {
      const book = cfg.books.find((b) => b.id === id);
      if (!book) {
        books.set(id, null);
        return null;
      }
      const src = readBook(book);
      const effects = extractSpells(book, src, md).effects;
      books.set(id, {
        ctx: new BookContext(book, src, md),
        effectAt: new Map(effects.map((e) => [e.line, e])),
      });
    }
    return books.get(id);
  };
  const records = [],
    rejected = [],
    held = [];
  for (const d of devices) {
    if (d.hold) {
      held.push({ entry: d, effects: [`hold: ${d.hold}`] });
      continue;
    }
    const b = bookOf(d.book);
    if (!b) {
      rejected.push({ entry: d, problems: ["unknown book"] });
      continue;
    }
    const problems = checkDevice(d, b.ctx.lines, b.effectAt);
    if (problems.length) {
      rejected.push({ entry: d, problems });
      continue;
    }
    const all = d.effects.map((l) => ({
      ...b.effectAt.get(l),
      check: enchantmentLevel(b.effectAt.get(l)),
    }));
    const effects = all.filter((e) => !e.check.held);
    const effectText = [
      ...all
        .filter((e) => e.check.held)
        .map((e) => ({ line: e.line, name: e.name, reason: e.check.held })),
      ...(d.textEffects ?? []).map((l) => ({
        line: l,
        name: unquote(b.ctx.lines[l - 1])
          .replace(/^#{1,6}\s+/, "")
          .replace(/[*_]/g, "")
          .trim(),
        reason: "not parsed",
      })),
    ]
      .sort((x, y) => x.line - y.line)
      .map((t) => ({ ...t, html: effectTextHtml(md, b.ctx.lines, t.line) }));
    records.push({
      kind: "device",
      name: d.name,
      indexKey: indexKey(d.name),
      book: d.book,
      source: b.ctx.book.source ?? null,
      anchor: b.ctx.headingsAbove(d.line - 1).nearest?.slug ?? null,
      page: b.ctx.pageAt(d.line - 1),
      line: d.line,
      chapter: b.ctx.chapterAt(d.line - 1),
      description: d.description ? renderDescription(md, d.description) : "",
      state: d.state ?? null,
      quantity: d.quantity ?? null,
      material: materialKey(d.material),
      size: sizeKey(d.size),
      effects,
      effectText,
    });
  }
  return { records, rejected, held };
}
