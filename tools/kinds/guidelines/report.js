/**
 * Report for `tools/extract.js guidelines`: what was found, what arm5e-compendia already has (and where it
 * disagrees with the book), and the guidelines arm5e-compendia lacks.
 *
 * @module kinds/guidelines/report
 */
import path from "node:path";
import { loadCompendia } from "../compendia.js";
import { matchGuidelines } from "./match.js";
import { TECHNIQUES, FORMS } from "../arm5e.js";

/**
 * The guideline extraction report, in Markdown. Without an arm5e-compendia checkout nothing counts as
 * already there.
 *
 * @param {object} input Report inputs.
 * @param {import("../../types.js").GuidelineRecord[]} input.records Every extracted guideline.
 * @param {object[]} input.perBook Per-book counts from `extractRecords`.
 * @param {string|null} [input.compendia] arm5e-compendia checkout to compare with, if any.
 * @param {{core: number, dup: number}} input.resolved What `applyGuidelinePrecedence` returned.
 * @returns {string} The report.
 */
export function guidelineReport({ records, perBook, compendia, resolved }) {
  const out = [];
  const live = records.filter((r) => !r.supersededBy && !r.duplicate);
  const matches = compendia
    ? matchGuidelines(
        live,
        loadCompendia(path.resolve(compendia), "spells", "baseEffect"),
      )
    : new Map();
  const lacking = live.filter((r) => !matches.has(r) && r.technique && r.form);
  const arts = (r) => `${TECHNIQUES[r.technique] ?? "?"} ${FORMS[r.form]}`;
  const lvl = (r) => (r.general ? "General" : `Level ${r.level}`);
  out.push("# Hermetic guidelines (base effects)", "");
  out.push(
    `${records.length} extracted; ${resolved.core} from the Core Rules, superseded by the Definitive Edition; ` +
      `${resolved.dup} printed twice in a book; ${matches.size} in arm5e-compendia; ${lacking.length} not.`,
    "",
  );
  out.push(
    "## Per book",
    "",
    "| Book | Extracted | In compendia | Not in compendia |",
    "|---|---|---|---|",
  );
  for (const { book, count } of perBook) {
    if (!count) continue;
    const mine = live.filter((r) => r.book === book.id);
    out.push(
      `| ${book.title} | ${count} | ${mine.filter((r) => matches.has(r)).length} | ${lacking.filter((r) => r.book === book.id).length} |`,
    );
  }
  const differs = [...matches].filter(([, m]) => m.differs);
  out.push(
    "",
    `## Same text, different Arts or level in arm5e-compendia (${differs.length})`,
    "",
    "Probably slips in arm5e-compendia.",
    "",
  );
  for (const [r, m] of differs)
    out.push(
      `- ${r.book} p. ${r.page}: ${arts(r)} ${lvl(r)}: "${r.name}" (${m.differs})`,
    );
  out.push("", `## Not in arm5e-compendia (${lacking.length})`, "");
  let last = null;
  for (const r of lacking) {
    if (r.book !== last) out.push("", `### ${r.book}`, "");
    last = r.book;
    out.push(
      `- p. ${r.page}, ${arts(r)}${r.generic ? " (any Form)" : ""}, ${lvl(r)}: ${r.name}`,
    );
  }
  const issues = records.filter((r) => r.issues.length);
  out.push("", `## Issues (${issues.length})`, "");
  for (const r of issues)
    out.push(`- ${r.book} line ${r.line}: ${r.issues.join("; ")}`);
  return `${out.join("\n")}\n`;
}
