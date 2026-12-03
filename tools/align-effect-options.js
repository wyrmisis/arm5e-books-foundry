/**
 * Makes the Ability options in config/virtue-effects.json match the Abilities that exist: an effect
 * boosting `<key>_<option>` only applies if an Ability has exactly that key and option. For each option
 * that matches nothing, looks for an Ability (arm5e-compendia's, then ours) whose option is the same apart
 * from case and punctuation ("weal" / "Weal"), under the same key or another key the same effect field
 * exists for (per config/arm5e-effect-types.json), and rewrites the effect to it. Prints what changed and
 * what still matches nothing. Re-run after the Ability extraction changes.
 *
 *     node tools/align-effect-options.js [--compendia <dir>]
 *
 *     --compendia  arm5e-compendia checkout (default: ../arm5e-compendia); its abilities pack is required.
 *
 * @module align-effect-options
 */
import fs from "node:fs";
import { createMarkdown } from "./lib/parse.js";
import { loadConfig, readJson } from "./lib/config.js";
import { parseArgs } from "./lib/cli.js";
import { squash } from "./lib/text.js";
import { DEFAULT_COMPENDIA_DIR, configPath } from "./lib/paths.js";
import { extractKind } from "./kinds/registry.js";
import { loadCompendia } from "./kinds/compendia.js";
import { compendiaAbilityRefs } from "./kinds/abilities/match.js";
import { abilityKeyResolver } from "./kinds/abilities/items.js";

const { compendia } = parseArgs(process.argv.slice(2), {
  compendia: { type: "path", default: DEFAULT_COMPENDIA_DIR },
});
const file = configPath("virtue-effects.json");

const { records } = extractKind("abilities", loadConfig(), createMarkdown());
const docs = loadCompendia(compendia, "abilities", "ability");
const resolve = abilityKeyResolver(docs, null, compendiaAbilityRefs(compendia));
/**
 * Ability options that exist, by squashed option: arm5e-compendia's Abilities first, then the keys and
 * options our extracted Abilities resolve to.
 *
 * @type {Map<string, Array<{key: string, option: string}>>}
 */
const known = new Map();
const add = (key, option) => {
  if (!option) return;
  const list =
    known.get(squash(option)) ??
    known.set(squash(option), []).get(squash(option));
  if (!list.some((x) => x.key === key)) list.push({ key, option });
};
for (const d of docs) add(d.system.key, d.system.option);
for (const r of records) {
  const k = resolve(r);
  if (k) add(k.key, k.option);
}

const cat = readJson(configPath("arm5e-effect-types.json")).types;
/**
 * Effect field template (e.g. `system.bonuses.skills.areaLore_#OPTION#.bonus`) -> the first effect
 * type/subtype that writes it, to move an effect to the same field under another Ability key.
 *
 * @type {Map<string, {type: string, subtype: string}>}
 */
const byTemplate = new Map();
for (const [t, T] of Object.entries(cat))
  for (const [s, d] of Object.entries(T.subtypes))
    if (!byTemplate.has(d.key)) byTemplate.set(d.key, { type: t, subtype: s });

const map = readJson(file);
const changed = [],
  still = [];
for (const [vk, v] of Object.entries(map.effects))
  for (const e of v.effects)
    for (const c of e.changes) {
      if (!c.option) continue;
      const tmpl = cat[c.type].subtypes[c.subtype].key;
      const key = tmpl.split(".")[3].split("_")[0];
      const cands = known.get(squash(c.option)) ?? [];
      const same = cands.find((x) => x.key === key);
      if (same) {
        if (same.option !== c.option) {
          changed.push(`${vk}: ${key}_${c.option} -> ${key}_${same.option}`);
          c.option = same.option;
        }
        continue;
      }
      const other = cands.find((x) =>
        byTemplate.has(tmpl.replace(`${key}_`, `${x.key}_`)),
      );
      if (other) {
        const to = byTemplate.get(tmpl.replace(`${key}_`, `${other.key}_`));
        changed.push(
          `${vk}: ${c.type}.${c.subtype} ${key}_${c.option} -> ${to.type}.${to.subtype} ${other.key}_${other.option}`,
        );
        Object.assign(c, to, { option: other.option });
        continue;
      }
      still.push(`${vk}: ${key}_${c.option}`);
    }
fs.writeFileSync(file, `${JSON.stringify(map, null, 1)}\n`);
console.log(`aligned ${changed.length}:`);
for (const c of changed) console.log(`  ${c}`);
console.log(`still matching no Ability ${still.length}:`);
for (const c of still) console.log(`  ${c}`);
