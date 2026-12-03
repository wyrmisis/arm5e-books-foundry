/**
 * Extracted spells -> arm5e spell Items, foldered Book › Form › Technique Form and sorted by level inside
 * each folder.
 *
 * @module kinds/spells/items
 */
import { stableId } from "../../lib/ids.js";
import { MODULE_SCOPE, STATS } from "../../lib/foundry.js";
import { IMPACTS, TECHNIQUES, FORMS, requisiteFlags } from "../arm5e.js";
import { addMagnitudes } from "./extract.js";

/**
 * Whether a record can become an Item the system can use: a spell (not an item effect, not a Grand
 * Grimoire reprint) with Technique, Form, a level (or General) and recognised Range, Duration and Target.
 *
 * @param {import("../../types.js").SpellRecord} r Spell record.
 * @returns {boolean} True when it can be shipped.
 */
export function shippable(r) {
  return (
    r.kind === "spell" &&
    !r.reprintOf &&
    r.technique &&
    r.form &&
    (r.general || r.level !== null) &&
    r.range.key &&
    r.duration.key &&
    r.target.key
  );
}

/**
 * The `baseLevel` and `complexity` that make arm5e's `computeLevel()` land on the printed level: base +
 * Range + Duration + Target + size + complexity, in magnitudes. The book's other modifiers ("+1 Rego
 * requisite", "+2 intense heat"…) all end up in complexity.
 *
 * The magnitudes from the base are searched fewest first (0, +1, -1, +2, …, never below -10): below level
 * 5 a negative count bottoms out at 1, so a search from -10 would answer "-10" for level 1 from base 1.
 * Without a base note the base is the lowest of 1-5, 10, 15, … 105 that reaches the level with no
 * complexity, else 1 (noted "base level inferred"). If the level can't be reached from the base, complexity
 * is 0 and the note says so.
 *
 * General spells are different: the sheet shows base + R/D/T, and the caster picks the level with
 * `levelOffset`. Their `level` is that sum, raised to 20 for rituals as `computeLevel` does (a Ritual, a
 * Duration above Moon, Target Boundary, or a level above 50).
 *
 * @param {import("../../types.js").SpellRecord} r Spell record (after precedence).
 * @returns {{baseLevel: number, complexity: number, levelOffset: number, level?: number, note?: string}}
 *   The system fields, `level` for General spells, and a review note when something was guessed.
 */
export function levelData(r) {
  const rdt =
    (IMPACTS.range[r.range.key] ?? 0) +
    (IMPACTS.duration[r.duration.key] ?? 0) +
    (IMPACTS.target[r.target.key] ?? 0);
  const fixed = rdt + (r.targetSize ?? 0);
  if (r.general) {
    const baseLevel = r.baseLevel ?? 1;
    let level = addMagnitudes(baseLevel, fixed);
    const ritual =
      r.ritual ||
      (IMPACTS.duration[r.duration.key] ?? 0) > 3 ||
      r.target.key === "bound" ||
      level > 50;
    if (ritual && level < 20) level = 20;
    return { baseLevel, complexity: 0, levelOffset: 0, level };
  }
  const target = r.level;
  const reach = (base) => {
    for (let k = 0; k <= 30; k++)
      for (const n of k ? [k, -k] : [0])
        if (n >= -10 && addMagnitudes(base, n) === target) return n;
    return null;
  };
  let baseLevel = r.baseLevel;
  let note;
  if (baseLevel === null) {
    const bases = [
      1,
      2,
      3,
      4,
      5,
      ...Array.from({ length: 20 }, (_, i) => 10 + i * 5),
    ];
    baseLevel = bases.find((b) => reach(b) === fixed) ?? 1;
    note = "base level inferred";
  }
  const n = reach(baseLevel);
  if (n === null)
    return {
      baseLevel,
      complexity: 0,
      levelOffset: 0,
      note: "level unreachable from base",
    };
  return { baseLevel, complexity: n - fixed, levelOffset: 0, note };
}

/**
 * Stable `_id` of a spell's Item, from its book, anchor and index key.
 *
 * @param {import("../../types.js").SpellRecord} r Spell record.
 * @returns {string} The id.
 */
export const spellItemId = (r) =>
  stableId(`spell|${r.book}|${r.anchor}|${r.indexKey}`);

/**
 * A spell record -> arm5e spell Item. Only the book's words go in the description: its text, then its own
 * "(Base …)" line. Flags record the book and anchor, a revising printing (`revisedBy`, `revisedFields`) and
 * anything to review.
 *
 * @param {import("../../types.js").SpellRecord} r Spell record (after precedence).
 * @param {object} options Placement.
 * @param {string} options.folder Folder id.
 * @param {number} options.sort Sort value within the folder.
 * @returns {import("../../types.js").FoundryDoc} The Item.
 */
export function spellItem(r, { folder, sort }) {
  const _id = spellItemId(r);
  const lv = levelData(r);
  const level = r.general ? lv.level : r.level;
  const base = r.baseLine ? `<p>${r.baseLine}</p>` : "";
  return {
    _id,
    name: r.name,
    type: "spell",
    img: `systems/arm5e/assets/magic/${r.form}.png`,
    system: {
      technique: { value: r.technique },
      form: { value: r.form },
      baseLevel: lv.baseLevel,
      range: { value: r.range.key },
      duration: { value: r.duration.key },
      target: { value: r.target.key },
      complexity: lv.complexity,
      ritual: r.ritual,
      "technique-req": requisiteFlags(r.requisites, TECHNIQUES),
      "form-req": requisiteFlags(r.requisites, FORMS),
      description: `${r.description.replace(/<br\s*\/?>\s*<\/p>/g, "</p>")}${base}`,
      source: r.source ?? "custom",
      page: Number(r.page) || 0,
      indexKey: r.indexKey,
      targetSize: r.targetSize ?? 0,
      enhancingRequisite: 0,
      general: r.general,
      levelOffset: lv.levelOffset,
      baseEffectDescription: "",
      applyFocus: false,
      bonus: 0,
      bonusDesc: "",
      xp: 0,
      masteryAbilities: "",
      level,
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
        ...(r.revisedBy
          ? {
              revisedBy: r.revisedBy,
              revisedFields: Object.keys(r.printed ?? {}),
            }
          : {}),
        ...(lv.note || r.issues.length
          ? { review: [lv.note, ...r.issues].filter(Boolean) }
          : {}),
      },
    },
    _stats: { ...STATS, systemVersion: "3.0.1.23" },
    _key: `!items!${_id}`,
  };
}

/**
 * Adds spells to a pack, foldered [Book ›] Form › Technique Form. Inside each Technique Form folder
 * General spells come first, then by level, then by name.
 *
 * @param {import("../../lib/foundry.js").PackDocs} pack The pack's documents.
 * @param {import("../../types.js").SpellRecord[]} spells Records to ship in this module.
 * @returns {void}
 */
export function addSpells(pack, spells) {
  const groups = new Map();
  for (const r of spells) {
    const top = pack.bookFolder(r.book);
    const formFolder = pack.folder(FORMS[r.form], top, `${r.book}|${r.form}`);
    const tefo = pack.folder(
      `${TECHNIQUES[r.technique]} ${FORMS[r.form]}`,
      formFolder,
      `${r.book}|${r.form}|${r.technique}`,
      { sorting: "m" },
    );
    if (!groups.has(tefo)) groups.set(tefo, []);
    groups.get(tefo).push(r);
  }
  for (const [tefo, rs] of groups) {
    rs.sort(
      (a, b) =>
        (a.general ? -1 : a.level) - (b.general ? -1 : b.level) ||
        a.name.localeCompare(b.name),
    );
    rs.forEach((r, i) =>
      pack.add(spellItem(r, { folder: tefo, sort: (i + 1) * 100 })),
    );
  }
}
