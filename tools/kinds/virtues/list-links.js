/**
 * Links the entries of the books' Virtue/Flaw lists ("Hermetic, Major", "Common Flaws") to Items.
 *
 * @module kinds/virtues/list-links
 */
import { compendiaUuid, itemUuid, moduleOfBook } from "../../lib/foundry.js";
import { escapeHtml } from "../../lib/text.js";
import { indexKey, DE_SOURCE } from "../arm5e.js";
import { virtueItemId } from "./items.js";

/**
 * Makes the linker that turns a Virtue/Flaw list under its heading into a list of `@UUID` links.
 *
 * Each entry is looked up, first that applies:
 * 1. Its link's heading anchor ("[Latent Magical Ability](#latent-magic-ability)"), if it has one, in the same
 *    book. An anchor two Items share (an entry printed in two sizes) maps to null and is left to the name lookup.
 * 2. By name: as written, without a trailing parenthesis ("Puissant Ability (x2)", "Faerie Blood (Bloodcap)"),
 *    and without anything after a colon ("Time of Power: New Moon"), all with trailing asterisks dropped. Under a
 *    heading ending in a size ("Supernatural, Major") those names are then tried with " - Major", for entries
 *    printed in two sizes ("Amorphous - Major"). For each name in turn: the book's own Item, or arm5e-compendia's
 *    copy of the book's entry; then an Item we ship for another book in the same module; then arm5e-compendia's
 *    entry of that name, the Definitive Edition's first.
 *
 * It never links to an Item in another of our modules, so the list doesn't depend on a module that may not be
 * installed.
 *
 * @param {import("../../types.js").ModulesConfig} modules Modules config, to find the module of each book.
 * @param {import("../../types.js").KindPlan} plan The virtues plan (`ship`, `records`, `docs`, `matches`).
 * @returns {(book: import("../../types.js").Book|null, items: Array<{name: string, anchor: string|null}>,
 *   heading?: string) => string|null} Given the book, the list's entries (name, and link `href` if any) and the
 *   heading text: `<div class="ars-vf-list"><ul><li>@UUID[uuid]{Name}</li>...</ul></div>`, with entries that
 *   found no Item as plain escaped text; or null when no entry was found (then it isn't a Virtue/Flaw list after
 *   all) or there is no book.
 */
export function virtueListLinker(modules, { ship, records, docs, matches }) {
  const moduleOf = moduleOfBook(modules);
  const ourUuid = (r) =>
    itemUuid(moduleOf.get(r.book), "virtues", virtueItemId(r));
  const ours = new Map(
    ship.map((r) => [`${r.book}|${r.indexKey}`, ourUuid(r)]),
  );
  const docOf = new Map([...matches].map(([d, r]) => [r, d]));
  const theirs = new Map(
    records
      .filter((r) => docOf.has(r))
      .map((r) => [`${r.book}|${r.indexKey}`, compendiaUuid(docOf.get(r))]),
  );
  const byAnchor = new Map();
  for (const r of records) {
    const uuid =
      ours.get(`${r.book}|${r.indexKey}`) ??
      theirs.get(`${r.book}|${r.indexKey}`);
    const k = `${r.book}|${r.anchor}`;
    if (uuid) byAnchor.set(k, byAnchor.has(k) ? null : uuid);
  }
  const byName = new Map();
  for (const d of [...docs].sort(
    (a, b) => (b.system.source === DE_SOURCE) - (a.system.source === DE_SOURCE),
  )) {
    const k = d.system.indexKey || indexKey(d.name);
    if (!byName.has(k)) byName.set(k, compendiaUuid(d));
  }
  const find = (book, name, anchor = null, size = null) => {
    const a = anchor?.startsWith("#")
      ? byAnchor.get(`${book.id}|${anchor.slice(1)}`)
      : null;
    if (a) return a;
    const bare = name.replace(/\*+$/, "").trim();
    const names = [
      bare,
      bare.replace(/\s*\([^)]*\)\s*$/, ""),
      bare.replace(/:.*$/, ""),
    ];
    if (size) names.push(...names.map((n) => `${n} - ${size}`));
    const keys = [...new Set(names.map(indexKey))];
    for (const k of keys) {
      const own = ours.get(`${book.id}|${k}`) ?? theirs.get(`${book.id}|${k}`);
      if (own) return own;
      const mod = moduleOf.get(book.id);
      const sibling = [...ours].find(
        ([key, uuid]) =>
          key.endsWith(`|${k}`) && uuid.startsWith(`Compendium.${mod}.`),
      );
      if (sibling) return sibling[1];
      if (byName.has(k)) return byName.get(k);
    }
    return null;
  };
  return (book, items, heading = "") => {
    if (!book) return null;
    const size = heading.match(/,\s*(Major|Minor|Free)\s*$/i)?.[1] ?? null;
    const uuids = items.map(({ name, anchor }) =>
      find(book, name, anchor, size),
    );
    if (!uuids.some(Boolean)) return null;
    const lis = items.map(({ name }, i) =>
      uuids[i]
        ? `<li>@UUID[${uuids[i]}]{${name}}</li>`
        : `<li>${escapeHtml(name)}</li>`,
    );
    return `<div class="ars-vf-list"><ul>${lis.join("")}</ul></div>`;
  };
}
