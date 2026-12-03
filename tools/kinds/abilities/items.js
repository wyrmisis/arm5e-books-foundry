/**
 * Extracted Abilities -> arm5e ability Items, foldered [Book ›] category and sorted by name.
 *
 * The system identifies an Ability by `key`, plus `option` for keys that take one (Supernatural, Craft, Dead
 * Language, ...); Virtue effects find it by "<key>_<option>", so these must agree everywhere. `abilityKeyResolver`
 * works them out.
 *
 * @module kinds/abilities/items
 */
import fs from "node:fs";
import path from "node:path";
import { stableId } from "../../lib/ids.js";
import { readJson } from "../../lib/config.js";
import { configPath } from "../../lib/paths.js";
import { squash } from "../../lib/text.js";
import { MODULE_SCOPE, STATS, PackDocs } from "../../lib/foundry.js";
import { indexKey } from "../arm5e.js";

/** @typedef {import("../../types.js").AbilityRecord} AbilityRecord */

/**
 * What `abilityKeyResolver` gives a record.
 *
 * @typedef {object} ResolvedKey
 * @property {string} key arm5e ability key, e.g. "craft", "supernatural".
 * @property {string} option The key's option ("" for keys without one), e.g. "Runes".
 * @property {string} img Item icon path.
 * @property {"corrections"|"arm5e-compendia"|"arm5e-compendia effect"|"system"|"generic"|"template"|
 *   "catch-all"} how Which rule gave the key; shipped as `flags["arm5e-books"].keyFrom`.
 * @property {string|null} category The key's category in `config/arm5e-abilities.json` (which may be
 *   "altTechnique" or "altForm"), or null if it has none; for "catch-all", the record's category.
 */

/** arm5e ability category -> folder name; the order is the folders' order. */
export const CATEGORY_LABELS = {
  general: "General",
  academic: "Academic",
  arcane: "Arcane",
  martial: "Martial",
  supernaturalCat: "Supernatural",
  mystery: "Mystery",
};
/** Category -> the system's catch-all key for an Ability it doesn't know. General and Mystery have none. */
const CATCH_ALL = {
  supernaturalCat: "supernatural",
  arcane: "arcaneAbility",
  academic: "academicAbility",
  martial: "martialAbility",
};
/** Icons for keys the system has no icon file for. */
const ICON_FALLBACK = {
  supernatural: "icons/svg/aura.svg",
  arcaneAbility: "systems/arm5e/assets/icons/abilities/magicTheory.svg",
  academicAbility: "systems/arm5e/assets/icons/abilities/artesLib.svg",
  martialAbility: "systems/arm5e/assets/icons/abilities/singleWeapon.svg",
};
/**
 * The system's keys that take a name as option, with how a name fits them: "Craft: Runes", "Dead Language
 * (Avestan)", "Theology: Islam", "Islamic Law". The captured group is the option, before `optionFromName`.
 */
const TEMPLATES = [
  ["craft", /^craft\s*[:(\s]\s*(.+?)\)?$/i],
  ["profession", /^profession\s*[:(\s]\s*(.+?)\)?$/i],
  ["organizationLore", /^organization lore\s*[:(]\s*(.+?)\)?$/i],
  ["deadLanguage", /^dead language\s*[:(]\s*(.+?)\)?$/i],
  ["livingLanguage", /^(?:living language|speak)\s*[:(]\s*(.+?)\)?$/i],
  ["theology", /^theology\s*[:(]\s*(.+?)\)?$/i],
  ["law", /^law\s*[:(]\s*(.+?)\)?$|^(.+?)\s+law$/i],
  ["areaLore", /^area lore\s*[:(]\s*(.+?)\)?$/i],
];
/**
 * Generic write-ups standing for a family of Abilities ("(Dead Language)", "(Organization) Lore", "Craft (Type)"):
 * the key, with the system's placeholder option.
 */
const GENERIC = [
  ["deadLanguage", /^\(dead language\)$/i],
  ["livingLanguage", /^\(living language\)$/i],
  ["cult", /^\(mystery cult\) lore$/i],
  ["organizationLore", /^\(organization\) lore$/i],
  ["areaLore", /^\(area\) lore$/i],
  ["craft", /^craft \(type\)$/i],
  ["profession", /^profession \(type\)$/i],
];
/**
 * Normalises an `indexKey` so that "Civil & Canon Law" and "Civil and Canon Law" are the same Ability: drops
 * "and" words and stray hyphens.
 *
 * @param {string} k An `indexKey`.
 * @returns {string} The normalised key.
 */
export const nameKey = (k) =>
  k
    .replace(/(^|-)and(?=-|$)/g, "$1")
    .replace(/-+/g, "-")
    .replace(/^-|-$/g, "");
/**
 * Makes an option from a name: accents stripped, anything but letters and digits dropped ("Chthonic Magic" ->
 * "ChthonicMagic").
 *
 * @param {string} name The name.
 * @returns {string} The option.
 */
export const optionFromName = (name) =>
  name
    .normalize("NFKD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/[^A-Za-z0-9]+/g, "");

/**
 * Makes the resolver that gives each Ability record its arm5e key and option. The first rule that applies wins
 * (the `how` it reports in brackets):
 *
 * 1. `config/corrections.json` `abilityKey` (as the record's `keyOverride`) fixed it by hand ("corrections").
 * 2. arm5e-compendia has an Ability of that name, from any book: its key and option, and its icon
 *    ("arm5e-compendia").
 * 3. One of arm5e-compendia's Virtue/Flaw effects names the Ability by option (`arcaneAbility_chthonic-magic`
 *    for Chthonic Magic): that key and option, so the effect applies ("arm5e-compendia effect").
 * 4. The name is one of the system's own Abilities without an option ("Second Sight"): that key, no option
 *    ("system").
 * 5. The name is a generic write-up (`GENERIC`, "Craft (Type)"): that key with the system's placeholder option
 *    ("generic").
 * 6. The name fits one of the system's templates (`TEMPLATES`): that key, option from the name ("template").
 *    Only when the book's category agrees with the key's: "Craft Amulets" is Supernatural, not a Craft
 *    (Organization Lore keeps the template whatever category the book gives it).
 * 7. The category's catch-all key (supernatural, arcaneAbility, academicAbility, martialAbility), option from
 *    the whole name ("catch-all").
 *
 * Names are compared with {@link nameKey}, and effect options by letters and digits only. The system's Abilities
 * come from `config/arm5e-abilities.json`.
 *
 * @param {import("../../types.js").CompendiaDoc[]} compendiaDocs arm5e-compendia ability documents (every book);
 *   those without a key are ignored.
 * @param {string|null} [systemDir] arm5e system install, to check icon files exist; without it every key is
 *   assumed to have one.
 * @param {Array<{key: string, option: string}>} [effectRefs] Abilities named by arm5e-compendia's Virtue effects
 *   (from `compendiaAbilityRefs`).
 * @returns {(record: AbilityRecord) => ResolvedKey|null} The resolver; null when no rule applies (a General or
 *   Mystery Ability, or no category, that nothing else knows).
 */
export function abilityKeyResolver(
  compendiaDocs,
  systemDir = null,
  effectRefs = [],
) {
  const sys = readJson(configPath("arm5e-abilities.json")).abilities;
  const byName = new Map();
  for (const d of compendiaDocs) {
    if (!d.system?.key) continue;
    for (const k of [d.system.indexKey, indexKey(d.name)].filter(Boolean))
      if (!byName.has(nameKey(k))) byName.set(nameKey(k), d);
  }
  const byLabel = new Map(
    Object.entries(sys)
      .filter(([, a]) => !a.option)
      .map(([k, a]) => [nameKey(indexKey(a.label)), k]),
  );
  const iconFor = (key) => {
    const f = `systems/arm5e/assets/icons/abilities/${key}.svg`;
    if (
      !systemDir ||
      fs.existsSync(
        path.join(systemDir, "assets/icons/abilities", `${key}.svg`),
      )
    )
      return f;
    return ICON_FALLBACK[key] ?? "icons/svg/aura.svg";
  };
  const category = (key) => sys[key]?.category ?? null;
  const byEffect = new Map();
  for (const ref of effectRefs)
    if (!byEffect.has(squash(ref.option)))
      byEffect.set(squash(ref.option), ref);
  return (r) => {
    if (r.keyOverride)
      return {
        ...r.keyOverride,
        img: iconFor(r.keyOverride.key),
        how: "corrections",
        category: category(r.keyOverride.key),
      };
    const d = byName.get(nameKey(r.indexKey));
    if (d)
      return {
        key: d.system.key,
        option: d.system.option ?? "",
        img: d.img ?? iconFor(d.system.key),
        how: "arm5e-compendia",
        category: category(d.system.key),
      };
    const ref = byEffect.get(squash(r.name));
    if (ref)
      return {
        key: ref.key,
        option: ref.option,
        img: iconFor(ref.key),
        how: "arm5e-compendia effect",
        category: category(ref.key),
      };
    const own = byLabel.get(nameKey(r.indexKey));
    if (own)
      return {
        key: own,
        option: "",
        img: iconFor(own),
        how: "system",
        category: category(own),
      };
    for (const [key, re] of GENERIC) {
      if (re.test(r.name))
        return {
          key,
          option: sys[key].option,
          img: iconFor(key),
          how: "generic",
          category: category(key),
        };
    }
    for (const [key, re] of TEMPLATES) {
      if (
        r.category &&
        r.category !== sys[key].category &&
        key !== "organizationLore"
      )
        continue;
      const m = r.name.match(re);
      if (m)
        return {
          key,
          option: optionFromName(m[1] ?? m[2]),
          img: iconFor(key),
          how: "template",
          category: category(key),
        };
    }
    const key = CATCH_ALL[r.category];
    if (key)
      return {
        key,
        option: optionFromName(r.name),
        img: ICON_FALLBACK[key] ?? iconFor(key),
        how: "catch-all",
        category: r.category,
      };
    return null;
  };
}

/**
 * Stable Item `_id` for a record, from its book, anchor and `indexKey`.
 *
 * @param {AbilityRecord} r The record.
 * @returns {string} The 16-character id.
 */
export const abilityItemId = (r) =>
  stableId(`ability|${r.book}|${r.anchor}|${r.indexKey}`);

/**
 * Builds the ability Item for a record. The description is the book's text only; the specialties, the
 * untrained-use asterisk, where the key came from, review issues and DE revisions go in `flags["arm5e-books"]`.
 *
 * @param {AbilityRecord} r The record, after corrections and precedence.
 * @param {ResolvedKey} resolved Its key, option and icon.
 * @param {object} options Placement.
 * @param {string|null} options.folder Folder `_id`.
 * @param {number} options.sort Sort value within the folder.
 * @returns {import("../../types.js").FoundryDoc} The Item.
 */
export function abilityItem(r, resolved, { folder, sort }) {
  const _id = abilityItemId(r);
  return {
    _id,
    name: r.name,
    type: "ability",
    img: resolved.img,
    system: {
      description: r.description,
      source: r.source ?? "custom",
      page: Number(r.page) || 0,
      indexKey: r.indexKey,
      review_status: "toReview",
      reviewer: "",
      key: resolved.key,
      option: resolved.option,
      accelerated: !!r.accelerated,
    },
    effects: [],
    folder,
    sort,
    ownership: { default: 0 },
    flags: {
      [MODULE_SCOPE]: {
        generated: true,
        book: r.book,
        anchor: r.anchor,
        keyFrom: resolved.how,
        ...(r.fromVirtue ? { fromVirtue: true } : {}),
        ...(r.specialties ? { specialties: r.specialties } : {}),
        ...(r.asterisked ? { asterisked: true } : {}),
        ...(r.revisedBy
          ? {
              revisedBy: r.revisedBy,
              revisedFields: Object.keys(r.printed ?? {}),
            }
          : {}),
        ...(r.issues.length ? { review: r.issues } : {}),
      },
    },
    _stats: { ...STATS, systemVersion: "3.0.1.23" },
    _key: `!items!${_id}`,
  };
}

/**
 * Builds every document (folders and Items) of one module's Abilities pack. Each Item goes in its book's folder
 * (only when the module ships more than one book's records), then its category's: the book's category, else the
 * key's, with the system's "altTechnique"/"altForm" filed as Supernatural.
 *
 * @param {AbilityRecord[]} records The records the module ships; each must resolve to a key.
 * @param {import("../../types.js").Book[]} books The module's books, in folder order.
 * @param {(record: AbilityRecord) => ResolvedKey|null} resolve The key resolver from the abilities plan.
 * @returns {import("../../types.js").FoundryDoc[]} Folders and Items.
 */
export function abilityPackDocs(records, books, resolve) {
  const pack = new PackDocs("abilities", {
    books,
    records,
    sortBookFolders: true,
  });
  const order = Object.keys(CATEGORY_LABELS);
  for (const r of [...records].sort((a, b) => a.name.localeCompare(b.name))) {
    const top = pack.bookFolder(r.book);
    const k = resolve(r);
    const c =
      r.category ??
      (k.category === "altTechnique" || k.category === "altForm"
        ? "supernaturalCat"
        : k.category);
    const cat = pack.folder(CATEGORY_LABELS[c], top, `${r.book}|${c}`, {
      sort: (order.indexOf(c) + 1) * 100,
    });
    pack.add(abilityItem(r, k, { folder: cat, sort: 0 }));
  }
  return pack.docs;
}
