/**
 * Review report for extracted Virtues and Flaws, optionally compared with arm5e-compendia.
 *
 * @module kinds/virtues/report
 */
import { markdownCell } from "../../lib/text.js";
import { loadCompendia } from "../compendia.js";
import { matchVirtues } from "./match.js";

/** Fields compared with each matched arm5e-compendia document: field -> getter for the document's value. */
const COMPARED = {
  impact: (d) => d.system.impact?.value,
  type: (d) => d.system.type,
  page: (d) => d.system.page,
};

/**
 * Writes the Markdown report: counts, type text -> type key, a per-book table, the comparison with
 * arm5e-compendia (matches, entries we didn't find, field disagreements) and the entries with issues.
 *
 * With arm5e-compendia, an undecided record whose `indexKey` names a compendia entry first takes that entry's
 * kind. This changes the records in place, before matching.
 *
 * @param {object} input Extraction results.
 * @param {import("../../types.js").VirtueRecord[]} input.records Every extracted record.
 * @param {object[]} input.perBook Per-book counts from `extractRecords`.
 * @param {string|null} input.compendia arm5e-compendia checkout, or null to skip the comparison.
 * @param {import("../../types.js").BooksConfig} input.cfg Books config.
 * @param {{counts: object}|null} input.resolved What precedence reported, or null.
 * @returns {string} The report.
 */
export function virtueReport({ records, perBook, compendia, cfg, resolved }) {
  const out = ["# Virtue and Flaw extraction report", ""];
  const n = (k) => records.filter((r) => r.kind === k).length;
  out.push(
    `${records.length} entries: ${n("virtue")} Virtues, ${n("flaw")} Flaws, ${n(null)} undecided; ` +
      `${records.filter((r) => r.issues.length).length} with issues.`,
    "",
  );
  if (resolved)
    out.push(
      `Definitive Edition precedence: ${resolved.counts.de} entries take the DE's text/cost/type; ` +
        `${resolved.counts.unchanged} match it already.`,
      "",
    );

  const typeCounts = {};
  for (const r of records)
    typeCounts[`${r.typeText} -> ${r.type}`] =
      (typeCounts[`${r.typeText} -> ${r.type}`] ?? 0) + 1;
  out.push(
    "## Type text -> system type",
    "",
    "| Text -> key | Count |",
    "| --- | --- |",
    ...Object.entries(typeCounts)
      .sort((a, b) => b[1] - a[1])
      .map(([k, c]) => `| ${markdownCell(k)} | ${c} |`),
    "",
  );

  let compare = null;
  if (compendia) {
    const docs = [
      ...loadCompendia(compendia, "virtues", ["virtue", "flaw"]),
      ...loadCompendia(compendia, "flaws", ["virtue", "flaw"]),
    ];
    const byName = new Map(
      docs.map((d) => [d.system.indexKey || d.name, d.type]),
    );
    for (const r of records.filter((r) => !r.kind && byName.has(r.indexKey))) {
      r.kind = byName.get(r.indexKey);
      r.issues = r.issues.filter((i) => !i.startsWith("Virtue or Flaw?"));
      r.notes.push("Virtue/Flaw from arm5e-compendia's entry of the same name");
    }
    const { matches, notFound, unmapped } = matchVirtues(records, docs, cfg);
    const matched = new Set(matches.values());
    compare = {
      docs: docs.length,
      matches,
      notFound,
      unmapped,
      newOnes: records.filter((r) => !matched.has(r)),
      diffs: {},
      samples: {},
    };
    for (const [d, r] of matches)
      for (const [f, get] of Object.entries(COMPARED)) {
        const a = f === "page" ? Number(r.page) : r[f];
        if (String(a ?? "") === String(get(d) ?? "")) continue;
        compare.diffs[f] = (compare.diffs[f] ?? 0) + 1;
        (compare.samples[f] ??= []).push(
          `${r.name} (${r.book}): ours \`${a}\`, theirs \`${get(d)}\``,
        );
      }
  }

  out.push(
    "## Per book",
    "",
    "| Book | Entries | Virtues | Flaws | Undecided | Not virtues (skipped) |" +
      (compare ? " In compendia | Matched | New |" : ""),
    "| --- | --- | --- | --- | --- | --- |" +
      (compare ? " --- | --- | --- |" : ""),
  );
  for (const { book, count, unnamed } of perBook) {
    if (!count && !unnamed) continue;
    const rs = records.filter((r) => r.book === book.id);
    let row = `| ${book.id} | ${count} | ${rs.filter((r) => r.kind === "virtue").length} | ${rs.filter((r) => r.kind === "flaw").length} | ${rs.filter((r) => !r.kind).length} | ${unnamed} |`;
    if (compare) {
      const theirs =
        [...compare.matches.keys()].filter(
          (d) => compare.matches.get(d).book === book.id,
        ).length + compare.notFound.filter((d) => d.book === book.id).length;
      row += ` ${theirs} | ${rs.filter((r) => [...compare.matches.values()].includes(r)).length} | ${compare.newOnes.filter((r) => r.book === book.id).length} |`;
    }
    out.push(row);
  }
  out.push("");

  if (compare) {
    out.push(
      "## Compared with arm5e-compendia",
      "",
      `- ${compare.docs} compendia Virtues/Flaws; ${compare.matches.size} matched by book, kind and name.`,
      `- ${compare.notFound.length} compendia entries not found in their book by us.`,
      `- ${compare.unmapped.length} compendia entries whose \`source\` names no known book.`,
      `- ${compare.newOnes.length} extracted entries not in compendia: what the modules would ship.`,
      "",
      "| Field | Disagreements |",
      "| --- | --- |",
      ...Object.keys(COMPARED).map(
        (f) => `| ${f} | ${compare.diffs[f] ?? 0} |`,
      ),
      "",
    );
    for (const [f, s] of Object.entries(compare.samples))
      out.push(
        `### ${f} (first 15)`,
        "",
        ...s.slice(0, 15).map((x) => `- ${x}`),
        "",
      );
    out.push(
      "### Compendia entries we didn't find (first 60)",
      "",
      ...compare.notFound
        .slice(0, 60)
        .map((d) => `- ${d.name} (${d.type}, ${d.book}, p. ${d.system.page})`),
      "",
    );
  }
  out.push(
    "## Undecided or with issues (first 80)",
    "",
    ...records
      .filter((r) => r.issues.length)
      .slice(0, 80)
      .map(
        (r) =>
          `- **${r.name}** (${r.book}, line ${r.line}, *${r.impact}, ${r.typeText}*): ${r.issues.join("; ")}`,
      ),
    "",
  );
  return `${out.join("\n")}\n`;
}
