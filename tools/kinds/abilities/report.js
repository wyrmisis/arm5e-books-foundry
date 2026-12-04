/**
 * Review report for extracted Abilities, optionally compared with arm5e-compendia.
 *
 * @module kinds/abilities/report
 */
import { markdownCell } from "../../lib/text.js";
import { loadCompendia } from "../compendia.js";
import { matchAbilities } from "./match.js";

/**
 * Writes the Markdown report: counts and categories, the comparison with arm5e-compendia, the issues, and a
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
  const cats = {};
  for (const r of records)
    cats[r.category ?? "(none)"] = (cats[r.category ?? "(none)"] ?? 0) + 1;
  out.push(
    "## Categories",
    "",
    ...Object.entries(cats).map(([c, n]) => `- ${c}: ${n}`),
    "",
  );

  if (compendia) {
    const { matches, notFound, unmapped } = matchAbilities(records, docs, cfg);
    const have = new Set(matches.values());
    out.push(
      "## Compared with arm5e-compendia",
      "",
      `- ${docs.length} compendia Abilities; ${matches.size} matched by book and name.`,
      `- ${notFound.length} compendia Abilities not found in their book by us.`,
      `- ${unmapped.length} whose \`source\` names no known book.`,
      `- ${records.filter((r) => !have.has(r)).length} extracted Abilities not in compendia.`,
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
