/**
 * Active Effects for Virtue and Flaw Items, from `config/virtue-effects.json`. The file is checked when it is
 * loaded, so a bad entry stops the build instead of shipping.
 *
 * File format:
 *
 * ```json
 * {
 *   "effects": {
 *     "tough": { "from": "arm5e-compendia", "effects": [
 *       { "name": "Soak +3", "changes": [{ "type": "vitals", "subtype": "soak", "value": 3 }] }] },
 *     "affinity-with-art": { "from": "drafted", "choice": "Change the Art (Creo here) to the one you chose.",
 *       "effects": [{ "name": "Affinity with Art",
 *         "changes": [{ "type": "affinity", "subtype": "cr", "value": 1.5 }] }] },
 *     "rop-faerie|summoning": { "from": "drafted", "review": "...", "effects": [...] }
 *   }
 * }
 * ```
 *
 * - Keys: an `indexKey` (every book's printing of the Virtue/Flaw gets the effects), or `"<book id>|<indexKey>"`
 *   (that book's printing only; it wins over the plain key).
 * - `effects`: a non-empty list. Each effect has a `name` and a non-empty `changes` list; a change is
 *   `{type, subtype, option?, value}`.
 * - `type`/`subtype` name an entry of the arm5e system's `ACTIVE_EFFECTS_TYPES`, as snapshotted in
 *   `config/arm5e-effect-types.json` by `tools/snapshot-effect-types.js`. The Foundry change key and change type
 *   come from that entry; `option` replaces the `#OPTION#` in its key
 *   (e.g. `system.bonuses.skills.law_#OPTION#.bonus`).
 * - `choice` (optional): for Virtues whose target the player picks. The effects are written with a stand-in
 *   target and the note goes in each effect's `flags["arm5e-books"].choice`, not its description: descriptions
 *   hold only the books' words.
 * - `from` ("arm5e-compendia", "arm5e-compendia, corrected" or "drafted") and `review` are notes for
 *   maintainers; the build doesn't read them.
 *
 * Each change is checked against the snapshot (see {@link checkVirtueEffects}): the type and subtype must exist,
 * the type must be tagged "character", `option` must be given exactly when the subtype takes one, and `value`
 * must be a boolean when the subtype's default is a boolean, a number otherwise.
 *
 * Some changes ship switched off (see `DISABLED`); the player can switch them on in the Item. The reason goes in
 * `flags["arm5e-books"].disabled`, never in text. An effect that mixes such changes with others is split in two,
 * so only the former are off.
 *
 * @module kinds/virtues/effects
 */
import fs from "node:fs";
import { readJson } from "../../lib/config.js";
import { configPath } from "../../lib/paths.js";
import { MODULE_SCOPE, STATS } from "../../lib/foundry.js";

/**
 * Changes whose effect ships switched off, each with the `reason` recorded in the effect's flags.
 * arm5e 3.0.1 adds a Warping Point at every natural aging roll while `bonuses.traits.aging` is non-zero (it
 * reads any aging bonus as a Longevity Ritual), so an aging bonus from a Virtue would warp the character.
 *
 * @type {Array<{test: (change: object) => boolean, reason: string}>}
 */
const DISABLED = [
  {
    test: (c) => c.type === "vitals" && c.subtype === "aging",
    reason: "aging-bonus-adds-warping",
  },
];

/**
 * Lists the problems in a parsed `config/virtue-effects.json` (format in the module description).
 *
 * @param {{effects?: Object<string, {effects: object[], choice?: string}>}} map The parsed file.
 * @param {{types: Object<string, {tags: string[], subtypes: Object<string, object>}>}} catalogue The parsed
 *   `config/arm5e-effect-types.json`.
 * @returns {string[]} One line per problem, e.g. `tough effect 1: unknown type "trait"`; empty when the file is
 *   valid.
 */
export function checkVirtueEffects(map, catalogue) {
  const problems = [];
  for (const [key, entry] of Object.entries(map.effects ?? {})) {
    if (!Array.isArray(entry.effects) || !entry.effects.length) {
      problems.push(`${key}: no effects`);
      continue;
    }
    entry.effects.forEach((e, i) => {
      const where = `${key} effect ${i + 1}`;
      if (!e.name) problems.push(`${where}: no name`);
      if (!e.changes?.length) problems.push(`${where}: no changes`);
      for (const c of e.changes ?? []) {
        const t = catalogue.types[c.type];
        const s = t?.subtypes[c.subtype];
        if (!t) {
          problems.push(`${where}: unknown type "${c.type}"`);
          continue;
        }
        if (!s) {
          problems.push(`${where}: unknown subtype "${c.type}.${c.subtype}"`);
          continue;
        }
        if (!t.tags.includes("character"))
          problems.push(`${where}: ${c.type} isn't a character effect`);
        if (s.option && !c.option)
          problems.push(
            `${where}: ${c.type}.${c.subtype} needs an option (${s.option})`,
          );
        if (!s.option && c.option)
          problems.push(`${where}: ${c.type}.${c.subtype} takes no option`);
        const want = typeof s.default === "boolean" ? "boolean" : "number";
        if (typeof c.value !== want)
          problems.push(
            `${where}: ${c.type}.${c.subtype} value should be a ${want}`,
          );
      }
    });
  }
  return problems;
}

/**
 * Builds Foundry ActiveEffect data from one short-form effect. It has no `_id`, `_key` or `origin`: the Item adds
 * those. The effect transfers to the actor; it is disabled when any change matches `DISABLED`.
 *
 * @param {{name: string, changes: Array<{type: string, subtype: string, option?: string,
 *   value: number|boolean}>}} e The effect, as in the file.
 * @param {string|undefined} choice The entry's `choice` note, kept in `flags["arm5e-books"].choice`.
 * @param {object} catalogue The parsed `config/arm5e-effect-types.json`.
 * @returns {object} ActiveEffect data.
 */
function effectData(e, choice, catalogue) {
  const subtypes = e.changes.map(
    (c) => catalogue.types[c.type].subtypes[c.subtype],
  );
  const off = DISABLED.find((d) => e.changes.some(d.test));
  return {
    name: e.name,
    img: "icons/svg/aura.svg",
    type: "base",
    system: {
      changes: e.changes.map((c, i) => ({
        key: c.option
          ? subtypes[i].key.replace("#OPTION#", c.option)
          : subtypes[i].key,
        value: c.value,
        priority: null,
        type: subtypes[i].type,
      })),
    },
    disabled: !!off,
    duration: { value: null, units: "seconds", expiry: null, expired: false },
    description: "",
    tint: "#ffffff",
    transfer: true,
    statuses: [],
    sort: 0,
    start: null,
    showIcon: 1,
    folder: null,
    flags: {
      arm5e: {
        type: e.changes.map((c) => c.type),
        subtype: e.changes.map((c) => c.subtype),
        option: e.changes.map((c) => c.option ?? null),
      },
      ...(choice || off
        ? {
            [MODULE_SCOPE]: {
              ...(choice ? { choice } : {}),
              ...(off ? { disabled: off.reason } : {}),
            },
          }
        : {}),
    },
    _stats: { ...STATS, systemVersion: catalogue.systemVersion },
  };
}

/**
 * Splits each effect that mixes switched-off changes (see `DISABLED`) with others into two: the others under
 * the original name, and the switched-off ones as "<name>: aging". Other effects pass through unchanged.
 *
 * @param {object[]} effects Short-form effects of one entry.
 * @returns {object[]} The effects, split where needed.
 */
function splitDisabled(effects) {
  return effects.flatMap((e) => {
    const d = DISABLED.find((x) => e.changes.some(x.test));
    const rest = d ? e.changes.filter((c) => !d.test(c)) : [];
    if (!d || !rest.length) return [e];
    return [
      { ...e, changes: rest },
      { ...e, name: `${e.name}: aging`, changes: e.changes.filter(d.test) },
    ];
  });
}

/**
 * Loads and checks `config/virtue-effects.json` and builds every entry's ActiveEffect data once.
 *
 * @param {string} [file] The effects file; when it doesn't exist, no Virtue gets effects.
 * @param {string} [catalogueFile] The snapshot of the system's effect types.
 * @returns {(record: import("../../types.js").VirtueRecord) => object[]} The ActiveEffect data for a record: its
 *   `"<book>|<indexKey>"` entry, else its `indexKey` entry, else none. Each call returns a fresh copy.
 * @throws {Error} When the file has problems, listing them all.
 */
export function loadVirtueEffects(
  file = configPath("virtue-effects.json"),
  catalogueFile = configPath("arm5e-effect-types.json"),
) {
  if (!fs.existsSync(file)) return () => [];
  const map = readJson(file);
  const catalogue = readJson(catalogueFile);
  const problems = checkVirtueEffects(map, catalogue);
  if (problems.length)
    throw new Error(`config/virtue-effects.json:\n  ${problems.join("\n  ")}`);
  const built = new Map(
    Object.entries(map.effects).map(([k, v]) => [
      k,
      splitDisabled(v.effects).map((e) => effectData(e, v.choice, catalogue)),
    ]),
  );
  return (r) =>
    structuredClone(
      built.get(`${r.book}|${r.indexKey}`) ?? built.get(r.indexKey) ?? [],
    );
}
