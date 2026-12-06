/**
 * Links the entries of the books' Virtue/Flaw lists ("Hermetic, Major", "Common Flaws") to Items.
 *
 * @module kinds/virtues/list-links
 */
import { compendiaUuid } from "../../lib/foundry.js";
import { escapeHtml } from "../../lib/text.js";
import { indexKey, DE_SOURCE } from "../arm5e.js";

/** The size or sizes that end a list's heading ("Hermetic, Major", "Personality, Major or Minor"), in group 1. */
const LIST_SIZES =
  /,\s*((?:Major|Minor|Free)(?:\s+or\s+(?:Major|Minor|Free))*)\s*$/i;

/**
 * Makes the linker that turns a Virtue/Flaw list under its heading into a list of `@UUID` links.
 *
 * Each entry is looked up, first that applies:
 * 1. Its link's heading anchor ("[Latent Magical Ability](#latent-magic-ability)"), if it has one, in the same
 *    book. An anchor two Items share (an entry printed in two sizes) maps to null and is left to the name lookup.
 * 2. By name: as written, without a trailing parenthesis ("Puissant Ability (x2)", "Faerie Blood (Bloodcap)"),
 *    and without anything after a colon ("Time of Power: New Moon"), all with trailing asterisks dropped. Under a
 *    heading ending in a size ("Supernatural, Major") those names are then tried with " - Major", for entries
 *    printed in two sizes ("Amorphous - Major"). For each name in turn: the Item of the book's own entry; then
 *    arm5e-compendia's Item of that name, the Definitive Edition's first. A name the book writes up itself
 *    without an Item (its printing disagrees with the Item of that name) is left as text.
 *
 * Under a heading that gives a choice of sizes ("Personality, Major or Minor") an entry is looked up in each
 * size first ("Ambitious - Major", "Ambitious - Minor"), and listed as its name and a link to each Item, named
 * by its size. An entry with fewer than two such Items is looked up as above, and failing that listed with the
 * one size found.
 *
 * @param {import("../../types.js").KindPlan} plan The virtues plan (`records`, `docs`, `itemOf`).
 * @returns {(book: import("../../types.js").Book|null, items: Array<{name: string, anchor: string|null}>,
 *   heading?: string) => string|null} Given the book, the list's entries (name, and link `href` if any) and the
 *   heading text: `<div class="ars-vf-list"><ul><li>@UUID[uuid]{Name}</li>...</ul></div>`, with entries of
 *   several sizes as `<li>Name: <span class="ars-vf-sizes">@UUID[uuid]{Major} @UUID[uuid]{Minor}</span></li>`
 *   (the list then has the class `ars-vf-list-sized` too) and entries that found no Item as plain escaped
 *   text; or null when no entry was found (then it isn't a Virtue/Flaw list after
 *   all) or there is no book.
 */
export function virtueListLinker({ records, docs, itemOf }) {
  const own = new Map();
  const byAnchor = new Map();
  for (const r of records) {
    const d = itemOf(r);
    const k = `${r.book}|${r.indexKey}`;
    if (!own.has(k) || (d && !own.get(k)))
      own.set(k, d ? compendiaUuid(d) : null);
  }
  for (const r of records) {
    const uuid = own.get(`${r.book}|${r.indexKey}`);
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
  /** The names an entry may go by: as written, without a trailing parenthesis, without what follows a colon. */
  const variants = (name) => {
    const bare = name.replace(/\*+$/, "").trim();
    return [
      bare,
      bare.replace(/\s*\([^)]*\)\s*$/, ""),
      bare.replace(/:.*$/, ""),
    ];
  };
  const lookup = (book, names) => {
    for (const k of new Set(names.map(indexKey))) {
      if (own.has(`${book.id}|${k}`)) return own.get(`${book.id}|${k}`);
      if (byName.has(k)) return byName.get(k);
    }
    return null;
  };
  const sized = (name, size) => variants(name).map((n) => `${n} - ${size}`);
  const find = (book, name, anchor = null, size = null) => {
    const a = anchor?.startsWith("#")
      ? byAnchor.get(`${book.id}|${anchor.slice(1)}`)
      : null;
    if (a) return a;
    const names = variants(name);
    return lookup(book, size ? [...names, ...sized(name, size)] : names);
  };
  return (book, items, heading = "") => {
    if (!book) return null;
    const sizes = heading.match(LIST_SIZES)?.[1].split(/\s+or\s+/i) ?? [];
    const choice = sizes.length > 1;
    let found = false;
    let pairs = false;
    const lis = items.map(({ name, anchor }) => {
      const each = choice
        ? sizes.flatMap((size) => {
            const uuid = lookup(book, sized(name, size));
            return uuid ? [`@UUID[${uuid}]{${size}}`] : [];
          })
        : [];
      const uuid =
        each.length > 1
          ? null
          : find(book, name, anchor, choice ? null : sizes[0]);
      if (uuid) {
        found = true;
        return `<li>@UUID[${uuid}]{${name}}</li>`;
      }
      if (!each.length) return `<li>${escapeHtml(name)}</li>`;
      found = pairs = true;
      return `<li>${escapeHtml(name)}: <span class="ars-vf-sizes">${each.join(" ")}</span></li>`;
    });
    const cls = pairs ? "ars-vf-list ars-vf-list-sized" : "ars-vf-list";
    return found ? `<div class="${cls}"><ul>${lis.join("")}</ul></div>` : null;
  };
}
