/**
 * Snapshots the arm5e system's Active Effect catalogue (`ACTIVE_EFFECTS_TYPES`) into
 * config/arm5e-effect-types.json, and its Ability list (`ALL_ABILITIES`) into config/arm5e-abilities.json,
 * with English labels, so the build can check effects and Abilities without a Foundry install. Re-run when
 * the system updates.
 *
 *     node tools/snapshot-effect-types.js [--system <dir>]
 *
 *     --system  arm5e system install, the `systems/arm5e` directory
 *               (default: ~/.local/share/FoundryVTT/Data/systems/arm5e).
 *
 * @module snapshot-effect-types
 */
import fs from "node:fs";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { parseArgs } from "./lib/cli.js";
import { readJson } from "./lib/config.js";
import { DEFAULT_SYSTEM_DIR, configPath } from "./lib/paths.js";

const { system: SYSTEM } = parseArgs(process.argv.slice(2), {
  system: { type: "path", default: DEFAULT_SYSTEM_DIR },
});
const OUT = configPath("arm5e-effect-types.json");

/**
 * Minimal stand-ins for Foundry's `game`, `foundry` and `CONFIG` globals, so the system's modules can be
 * imported under Node: they only touch these inside the functions this script calls.
 */
const id = (x) => x;
globalThis.game = { i18n: { localize: id, format: id } };
globalThis.foundry = { utils: {} };
globalThis.CONFIG = { ARM5E: {} };

const mod = await import(
  pathToFileURL(path.join(SYSTEM, "module/constants/activeEffectsTypes.js"))
    .href
);
mod.addActiveEffectsDefinitions();
const system = readJson(path.join(SYSTEM, "system.json"));
const lang = readJson(path.join(SYSTEM, "lang/en.json"));
/**
 * English label for a localisation key from the system's lang/en.json (a dotted path, or a flat key),
 * falling back to the key itself; "" when there is no key.
 *
 * @param {string|undefined} key Localisation key.
 * @returns {string} The label.
 */
const label = (key) =>
  key
    ? (key.split(".").reduce((o, k) => o?.[k], lang) ?? lang[key] ?? key)
    : "";

/** Legacy numeric change modes -> Foundry v14 change types, as the system's effect sheet converts them. */
const TYPES = ["custom", "multiply", "add", "downgrade", "upgrade", "override"];

const types = {};
for (const [k, t] of Object.entries(mod.ACTIVE_EFFECTS_TYPES)) {
  types[k] = {
    label: label(t.mnemonic),
    category: t.category,
    tags: t.tags ?? [],
    subtypes: Object.fromEntries(
      Object.entries(t.subtypes ?? {}).map(([s, d]) => [
        s,
        {
          label: label(d.mnemonic),
          key: d.key,
          type: d.type ?? TYPES[d.mode] ?? "add",
          default: d.default ?? null,
          ...(d.option ? { option: d.option } : {}),
        },
      ]),
    ),
  };
}
fs.writeFileSync(
  OUT,
  `${JSON.stringify({ system: "arm5e", systemVersion: system.version, types }, null, 1)}\n`,
);
console.log(
  `${Object.keys(types).length} effect types, ${Object.values(types).reduce((n, t) => n + Object.keys(t.subtypes).length, 0)} subtypes -> ${OUT}`,
);

const { ARM5E } = await import(
  pathToFileURL(path.join(SYSTEM, "module/config.js")).href
);
/**
 * Abilities: key -> `{label, category, option?}`; `option` is the default option, or true when the
 * Ability takes one without a default. Entries without a category (category headers) are skipped.
 */
const abilities = Object.fromEntries(
  Object.entries(ARM5E.ALL_ABILITIES)
    .filter(([, a]) => a.category)
    .map(([k, a]) => [
      k,
      {
        label: label(a.mnemonic),
        category: a.category,
        ...(a.option ? { option: a.optionDefault ?? true } : {}),
      },
    ]),
);
fs.writeFileSync(
  configPath("arm5e-abilities.json"),
  `${JSON.stringify({ system: "arm5e", systemVersion: system.version, abilities }, null, 1)}\n`,
);
console.log(
  `${Object.keys(abilities).length} abilities -> ${configPath("arm5e-abilities.json")}`,
);
