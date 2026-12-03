/**
 * Review report for extracted Abilities, optionally compared with arm5e-compendia.
 *
 * @module kinds/abilities/report
 */
import { readJson, readJsonIfExists } from "../../lib/config.js";
import { configPath } from "../../lib/paths.js";
import { markdownCell } from "../../lib/text.js";
import { loadCompendia } from "../compendia.js";
import { compendiaAbilityRefs, matchAbilities } from "./match.js";
import { abilityKeyResolver } from "./items.js";

/**
 * Writes the Markdown report: counts and categories, the comparison with arm5e-compendia, the key and option each
 * shipped Ability gets (new options are what Virtue effects must match), the Virtue effects in
 * `config/virtue-effects.json` whose Ability option no Ability (ours or arm5e-compendia's) has, the issues, and a
 * per-book table.
 *
 * @param {object} input Extraction results.
 * @param {import("../../types.js").AbilityRecord[]} input.records Every extracted record.
 * @param {object[]} input.perBook Per-book counts from `extractRecords`.
 * @param {string|null} input.compendia arm5e-compendia checkout, or null to skip the comparison.
 * @param {import("../../types.js").BooksConfig} input.cfg Books config.
 * @param {{counts: object}|null} input.resolved What precedence reported, or null.
 * @returns {string} The report.
 */
export function abilityReport({ records, perBook, compendia, cfg, resolved }) {
  const out = ["# Ability extraction report", ""];
  out.push(
    `${records.length} Abilities; ${records.filter((r) => r.issues.length).length} with issues.`,
    "",
  );
  if (resolved)
    out.push(
      `Definitive Edition precedence: ${resolved.counts.de} take the DE's text/category; ` +
        `${resolved.counts.unchanged} match it already; ${resolved.counts.decidedByName} got their category from a same-named entry.`,
      "",
    );

  const docs = compendia
    ? loadCompendia(compendia, "abilities", "ability")
    : [];
  const resolve = abilityKeyResolver(
    docs,
    null,
    compendia ? compendiaAbilityRefs(compendia) : [],
  );
  const cats = {};
  for (const r of records)
    cats[r.category ?? "(none)"] = (cats[r.category ?? "(none)"] ?? 0) + 1;
  out.push(
    "## Categories",
    "",
    ...Object.entries(cats).map(([c, n]) => `- ${c}: ${n}`),
    "",
  );

  let shipped = records;
  if (compendia) {
    const { matches, notFound, unmapped } = matchAbilities(records, docs, cfg);
    const have = new Set(matches.values());
    shipped = records.filter((r) => !have.has(r));
    out.push(
      "## Compared with arm5e-compendia",
      "",
      `- ${docs.length} compendia Abilities; ${matches.size} matched by book and name.`,
      `- ${notFound.length} compendia Abilities not found in their book by us.`,
      `- ${unmapped.length} whose \`source\` names no known book.`,
      `- ${shipped.length} extracted Abilities not in compendia: what the modules would ship.`,
      "",
    );
    if (notFound.length)
      out.push(
        "### Not found",
        "",
        ...notFound.map((d) => `- ${d.name} (${d.book})`),
        "",
      );
  }

  const how = {};
  const rows = [];
  for (const r of shipped) {
    const k = resolve(r);
    how[k?.how ?? "unresolved"] = (how[k?.how ?? "unresolved"] ?? 0) + 1;
    rows.push(
      `| ${markdownCell(r.name)} | ${r.book} | ${r.category ?? ""} | ${k ? `\`${k.key}\`` : "**none**"} | ${k?.option ? `\`${k.option}\`` : ""} | ${k?.how ?? ""} |`,
    );
  }
  out.push(
    "## Key and option (shipped Abilities)",
    "",
    ...Object.entries(how).map(([h, n]) => `- ${h}: ${n}`),
    "",
    "| Ability | Book | Category | Key | Option | From |",
    "| --- | --- | --- | --- | --- | --- |",
    ...rows,
    "",
  );

  const effects = readJsonIfExists(configPath("virtue-effects.json"), {
    effects: {},
  }).effects;
  const catalogue = readJson(configPath("arm5e-effect-types.json")).types;
  const known = new Set([
    ...docs
      .filter((d) => d.system.option)
      .map((d) => `${d.system.key}_${d.system.option}`),
    ...records
      .map((r) => resolve(r))
      .filter((k) => k?.option)
      .map((k) => `${k.key}_${k.option}`),
  ]);
  const orphans = [];
  for (const [vk, v] of Object.entries(effects))
    for (const e of v.effects)
      for (const c of e.changes) {
        if (!c.option) continue;
        const key = catalogue[c.type].subtypes[c.subtype].key
          .split(".")[3]
          .split("_")[0];
        if (!known.has(`${key}_${c.option}`))
          orphans.push(`- ${vk}: \`${key}_${c.option}\``);
      }
  out.push(
    `## Virtue effects whose Ability option matches no Ability (${orphans.length})`,
    "",
    ...orphans,
    "",
  );

  out.push(
    "## Issues",
    "",
    ...records
      .filter((r) => r.issues.length)
      .map(
        (r) =>
          `- ${r.name} (${r.book}, line ${r.line}): ${r.issues.join("; ")}`,
      ),
    "",
  );
  out.push(
    "## Per book",
    "",
    "| Book | Abilities | Issues | Skipped |",
    "| --- | --- | --- | --- |",
    ...perBook
      .filter((b) => b.count || b.unnamed)
      .map((b) => `| ${b.book.id} | ${b.count} | ${b.issues} | ${b.unnamed} |`),
    "",
  );
  return out.join("\n");
}
