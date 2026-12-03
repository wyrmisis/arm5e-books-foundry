/**
 * The compendium packs a module can ship: the journal pack and one Item pack per group of kinds, each with
 * its label, banner colour and how its documents are built. A module ships an Item pack only when it has
 * records for it.
 *
 * @module module/packs
 */
import { PackDocs } from "../lib/foundry.js";
import { KINDS } from "../kinds/registry.js";
import { addSpells } from "../kinds/spells/items.js";
import { addBaseEffects } from "../kinds/guidelines/items.js";
import { virtuePackDocs } from "../kinds/virtues/items.js";
import { abilityPackDocs } from "../kinds/abilities/items.js";
import { libraryPackDocs } from "../kinds/library/items.js";
import { enchantedPackDocs } from "../kinds/enchanted/items.js";

/**
 * The journal pack: one JournalEntry per book.
 *
 * @type {import("../types.js").PackDef}
 */
export const JOURNAL_PACK = {
  name: "books",
  type: "JournalEntry",
  title: null,
  banner: "red",
};

/**
 * The Item packs, in the order a module lists them. Spells and base effects share the spells pack. Each
 * pack's `kinds` is filled in below from the kinds whose `pack` names it.
 *
 * @type {import("../types.js").PackDef[]}
 */
export const ITEM_PACKS = [
  {
    name: "spells",
    type: "Item",
    title: "Spells",
    banner: "cobalt",
    docs: ({ spells, guidelines }, books) => {
      const pack = new PackDocs("spells", {
        books,
        records: [...spells, ...guidelines],
      });
      addSpells(pack, spells);
      addBaseEffects(pack, guidelines);
      return pack.docs;
    },
    counts: ({ spells, guidelines }) => ({
      ...(spells.length ? { spells: spells.length } : {}),
      ...(guidelines.length ? { baseEffects: guidelines.length } : {}),
    }),
  },
  {
    name: "virtues",
    type: "Item",
    title: "Virtues & Flaws",
    banner: "purple",
    docs: ({ virtues }, books, plans) =>
      virtuePackDocs(virtues, books, plans.virtues.effectsFor),
    counts: ({ virtues }) => ({ virtues: virtues.length }),
  },
  {
    name: "abilities",
    type: "Item",
    title: "Abilities",
    banner: "green",
    docs: ({ abilities }, books, plans) =>
      abilityPackDocs(abilities, books, plans.abilities.resolve),
    counts: ({ abilities }) => ({ abilities: abilities.length }),
  },
  {
    name: "library",
    type: "Item",
    title: "Library",
    banner: "orange",
    docs: ({ library }, books) => libraryPackDocs(library, books),
    counts: (slices, docs) => ({
      library: docs.filter((d) => d.type === "book").length,
    }),
  },
  {
    name: "enchanted",
    type: "Item",
    title: "Enchanted Items",
    banner: "phthalo",
    docs: ({ enchanted }, books) => enchantedPackDocs(enchanted, books),
    counts: ({ enchanted }) => ({ enchanted: enchanted.length }),
  },
];

for (const pack of ITEM_PACKS)
  pack.kinds = KINDS.filter((k) => k.pack === pack.name).map((k) => k.name);

/**
 * Every pack: the journal pack, then the Item packs.
 *
 * @type {import("../types.js").PackDef[]}
 */
export const PACKS = [JOURNAL_PACK, ...ITEM_PACKS];

/**
 * The pack of that name.
 *
 * @param {string} name Pack name.
 * @returns {import("../types.js").PackDef|undefined} The pack, if there is one.
 */
export const packNamed = (name) => PACKS.find((p) => p.name === name);
