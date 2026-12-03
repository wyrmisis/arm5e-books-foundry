/**
 * Review report for extracted spells (`tools/extract.js spells`): issues, precedence, per-book counts and,
 * given an arm5e-compendia checkout, how the extraction compares with its spells.
 *
 * @module kinds/spells/report
 */
import { markdownCell } from "../../lib/text.js";
import { loadCompendia } from "../compendia.js";
import { matchSpells } from "./match.js";

/** Fields compared between our records and arm5e-compendia's matching spells. */
const COMPARED = [
  "technique",
  "form",
  "level",
  "ritual",
  "range",
  "duration",
  "target",
  "baseLevel",
  "complexity",
  "requisites",
  "page",
];

/**
 * Our record's `COMPARED` fields in arm5e-compendia's terms.
 *
 * @param {import("../../types.js").SpellRecord} r Spell record.
 * @returns {object} Field -> value.
 */
function ours(r) {
  return {
    technique: r.technique,
    form: r.form,
    level: r.general ? "general" : r.level,
    ritual: r.ritual,
    range: r.range.key,
    duration: r.duration.key,
    target: r.target.key,
    baseLevel: r.baseLevel,
    complexity: r.complexity,
    requisites: [...r.requisites].sort().join(","),
    page: r.page === null ? null : Number(r.page),
  };
}
/**
 * An arm5e-compendia spell's `COMPARED` fields, requisites as a sorted comma-separated list.
 *
 * @param {import("../../types.js").CompendiaDoc} d arm5e-compendia spell.
 * @returns {object} Field -> value.
 */
function theirs(d) {
  const s = d.system;
  const req = [
    ...Object.entries(s["technique-req"] ?? {}),
    ...Object.entries(s["form-req"] ?? {}),
  ]
    .filter(([, v]) => v)
    .map(([k]) => k)
    .sort()
    .join(",");
  return {
    technique: s.technique?.value,
    form: s.form?.value,
    level: s.general ? "general" : s.level,
    ritual: !!s.ritual,
    range: s.range?.value,
    duration: s.duration?.value,
    target: s.target?.value,
    baseLevel: s.baseLevel,
    complexity: s.complexity ?? 0,
    requisites: req,
    page: s.page ?? null,
  };
}

/**
 * The spell extraction report, in Markdown. Issues are tallied with quoted text and numbers masked, so
 * similar issues count together.
 *
 * @param {object} input Report inputs.
 * @param {import("../../types.js").SpellRecord[]} input.records Every extracted spell.
 * @param {object[]} input.perBook Per-book counts from `extractRecords`.
 * @param {string|null} [input.compendia] arm5e-compendia checkout to compare with, if any.
 * @param {import("../../types.js").BooksConfig} input.cfg Books config.
 * @param {ReturnType<typeof import("./precedence.js").applyPrecedence>|null} input.resolved What
 *   `applyPrecedence` returned.
 * @returns {string} The report.
 */
export function spellReport({ records, perBook, compendia, cfg, resolved }) {
  const out = ["# Spell extraction report", ""];
  const issueCounts = {};
  for (const r of records)
    for (const i of r.issues) {
      const k = i.replace(/"[^"]*"/g, '"…"').replace(/\d+/g, "N");
      issueCounts[k] = (issueCounts[k] ?? 0) + 1;
    }
  const reprints = records.filter((r) => r.reprintOf).length;
  out.push(
    `${records.length} spells (${reprints} Grand Grimoire reprints), ${records.filter((r) => r.issues.length).length} with issues.`,
    "",
  );

  if (resolved) {
    const { counts, unlinked } = resolved;
    const revised = records.filter((r) => r.revisedBy);
    const fieldCounts = {};
    for (const r of revised)
      for (const f of Object.keys(r.printed))
        fieldCounts[f] = (fieldCounts[f] ?? 0) + 1;
    out.push(
      "## Precedence (Definitive Edition, then Grand Grimoire, then the original)",
      "",
      `- ${counts.de} spells differ from their Definitive Edition printing and take its rules and text.`,
      `- ${counts.grandGrimoire} spells differ from their Grand Grimoire reprint and take its rules and text.`,
      `- ${counts.unchanged} have a later printing that matches their own (wording aside).`,
      `- ${counts.fromStatBlocks} spells made from a Grand Grimoire reprint for a book that only lists them in a stat block.`,
      `- ${unlinked.length} Grand Grimoire reprints couldn't be linked to their original.`,
      "",
      "Fields changed by a later printing:",
      "",
      "| Field | Spells |",
      "| --- | --- |",
      ...Object.entries(fieldCounts)
        .sort((a, b) => b[1] - a[1])
        .map(([f, n]) => `| ${f} | ${n} |`),
      "",
      "Non-text changes (first 40):",
      "",
      ...revised
        .filter((r) => Object.keys(r.printed).some((f) => f !== "description"))
        .slice(0, 40)
        .map(
          (r) =>
            `- ${r.name} (${r.book} p. ${r.page} -> ${r.revisedBy.book} p. ${r.revisedBy.page}): ` +
            Object.entries(r.printed)
              .filter(([f]) => f !== "description")
              .map(
                ([f, v]) =>
                  `${f} ${JSON.stringify(v?.key ?? v)} -> ${JSON.stringify(r[f]?.key ?? r[f])}`,
              )
              .join(", "),
        ),
      "",
      "Unlinked reprints (first 30):",
      "",
      ...unlinked
        .slice(0, 30)
        .map(
          (r) =>
            `- ${r.name} (Source: ${r.reprintOf.title}, ${r.reprintOf.page}${r.reprintOf.book ? "" : "; book not recognised"})`,
        ),
      "",
    );
  }

  out.push("## Issues", "", "| Issue | Count |", "| --- | --- |");
  for (const [k, n] of Object.entries(issueCounts).sort((a, b) => b[1] - a[1]))
    out.push(`| ${markdownCell(k)} | ${n} |`);
  out.push("");
  const unrecognised = {};
  for (const r of records)
    for (const i of r.issues) {
      const m = i.match(/^(\w+) "(.*)" not recognised$/);
      if (m)
        unrecognised[`${m[1]}: ${m[2]}`] =
          (unrecognised[`${m[1]}: ${m[2]}`] ?? 0) + 1;
    }
  if (Object.keys(unrecognised).length) {
    out.push(
      "### Unrecognised parameter text",
      "",
      "| Text | Count |",
      "| --- | --- |",
    );
    for (const [k, n] of Object.entries(unrecognised)
      .sort((a, b) => b[1] - a[1])
      .slice(0, 60))
      out.push(`| ${markdownCell(k)} | ${n} |`);
    out.push("");
  }

  let compare = null;
  if (compendia) {
    const theirsAll = loadCompendia(compendia, "spells", "spell");
    const { matches, notFound, unmapped } = matchSpells(
      records,
      theirsAll,
      cfg,
    );
    compare = {
      matched: matches.size,
      unmapped: unmapped.map((d) => `${d.name} (${d.system.source})`),
      notFound: notFound.map((d) => ({
        book: d.book,
        name: d.name,
        page: d.system.page,
      })),
      diffs: {},
      diffSamples: {},
      perBook: {},
    };
    const matchedRecords = new Set(matches.values());
    for (const d of [...matches.keys(), ...notFound]) {
      const book = matches.get(d)?.book ?? d.book;
      const pb = (compare.perBook[book] ??= { theirs: 0, matched: 0 });
      pb.theirs++;
      if (matches.has(d)) pb.matched++;
    }
    for (const [d, r] of matches) {
      const a = ours(r),
        b = theirs(d);
      for (const f of COMPARED) {
        if (String(a[f] ?? "") === String(b[f] ?? "")) continue;
        compare.diffs[f] = (compare.diffs[f] ?? 0) + 1;
        (compare.diffSamples[f] ??= []).push(
          `${r.name} (${r.book}): ours \`${a[f]}\`, theirs \`${b[f]}\``,
        );
      }
    }
    compare.newOnes = records.filter(
      (r) => !r.reprintOf && !matchedRecords.has(r),
    );
    compare.theirsTotal = theirsAll.length;
  }

  out.push(
    "## Per book",
    "",
    "| Book | Spells | With issues | Item effects set aside | R/D/T lines skipped (no heading) |" +
      (compare ? " In compendia | Matched | New |" : ""),
    "| --- | --- | --- | --- | --- |" + (compare ? " --- | --- | --- |" : ""),
  );
  for (const { book, count, issues, unnamed, effects } of perBook) {
    if (!count && !unnamed) continue;
    let row = `| ${book.id} | ${count} | ${issues} | ${effects} | ${unnamed} |`;
    if (compare) {
      const pb = compare.perBook[book.id] ?? { theirs: 0, matched: 0 };
      row += ` ${pb.theirs} | ${pb.matched} | ${compare.newOnes.filter((r) => r.book === book.id).length} |`;
    }
    out.push(row);
  }
  out.push("");

  if (compare) {
    out.push(
      "## Compared with arm5e-compendia",
      "",
      `- ${compare.theirsTotal} compendia spells; ${compare.matched} matched by book + indexKey (or a close name with the same Technique and Form).`,
      `- ${compare.notFound.length} compendia spells not found in their book by us.`,
      `- ${compare.unmapped.length} compendia spells whose \`source\` names no known book.`,
      `- ${compare.newOnes.length} extracted spells (excluding Grand Grimoire reprints) not in compendia: these are what the book modules would ship.`,
      "",
    );
    out.push(
      "### Field disagreements on matched spells",
      "",
      "| Field | Count |",
      "| --- | --- |",
    );
    for (const f of COMPARED) out.push(`| ${f} | ${compare.diffs[f] ?? 0} |`);
    out.push("");
    for (const f of COMPARED) {
      if (!compare.diffSamples[f]) continue;
      out.push(
        `#### ${f} (first 15)`,
        "",
        ...compare.diffSamples[f].slice(0, 15).map((s) => `- ${s}`),
        "",
      );
    }
    out.push(
      "### Compendia spells we didn't find (first 60)",
      "",
      ...compare.notFound
        .slice(0, 60)
        .map((n) => `- ${n.name} (${n.book}, p. ${n.page})`),
      "",
    );
    out.push(
      "### Compendia sources not mapped to a book",
      "",
      ...compare.unmapped.slice(0, 30).map((n) => `- ${n}`),
      "",
    );
  }

  out.push("## Spells with issues (first 80)", "");
  for (const r of records.filter((r) => r.issues.length).slice(0, 80)) {
    out.push(
      `- **${r.name}** (${r.book}, line ${r.line}): ${r.issues.join("; ")}`,
    );
  }
  return `${out.join("\n")}\n`;
}
