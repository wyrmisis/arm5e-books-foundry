/**
 * Library books (summae and tractatus) from `config/library-books.json`, checked against the books. The books
 * describe them every which way ("*The Bible*: Summa, Theology (Level 10, Quality 3)", "four tractatus of
 * Quality 8", "Clouds of Thunderous Might Spell Mastery Quality 9"), so they aren't parsed: the entries were
 * drafted by agents from candidate lines and reviewed, and this module checks each against the book's
 * Markdown so that nothing ships that the book doesn't say (see `checkEntry`), then resolves each topic's
 * subject to an Art, an Ability or a spell.
 *
 * File format: `{"entries": LibraryEntry[], "skipped": [...]}`. `skipped` (candidate lines
 * reviewed and left out, with a reason) and each entry's `notes` are for maintainers and never read.
 *
 * @module kinds/library/load
 */
import fs from "node:fs";
import { readBook, readJson } from "../../lib/config.js";
import { configPath } from "../../lib/paths.js";
import {
  BookContext,
  rawSpan,
  plainSpan,
  renderDescription,
} from "../context.js";
import { TECHNIQUES, FORMS, indexKey } from "../arm5e.js";

/**
 * One topic of a library entry.
 *
 * @typedef {object} LibraryTopic
 * @property {"Summa"|"Tractatus"} type Kind of book.
 * @property {string} subject Subject as printed: an Art, an Ability (a trailing "(…)" is taken as the book's
 *   specialty), or a spell's name for a mastery tractatus.
 * @property {number|null} level Summa Level; ignored for a tractatus.
 * @property {number} quality Quality.
 * @property {number} [subjectLine] 1-based line that states the subject for a whole list ("Animal Handling is
 *   the preeminent Ability…"); the subject is looked for there instead of in the description.
 * @property {boolean} [mastery] The subject is a spell: a Spell Mastery tractatus.
 */

/**
 * One entry of `config/library-books.json`.
 *
 * @typedef {object} LibraryEntry
 * @property {string} book Id of the book it is in.
 * @property {number} line 1-based line of the entry in the book's Markdown.
 * @property {string} title The book's title; the Item's name.
 * @property {string|null} [author] Author as printed.
 * @property {number} [authorLine] 1-based line that names the author for a whole list (a heading "Works of
 *   Gregory of Tours").
 * @property {string|null} [language] Language as printed.
 * @property {number} [languageLine] 1-based line that states the language for a whole list ("in Classical
 *   Greek unless noted otherwise").
 * @property {string} description The book's own words about it, as Markdown; shipped as the Item's
 *   description.
 * @property {LibraryTopic[]} topics What it teaches; one book can hold several.
 * @property {string} [notes] Reviewer's notes; never shipped.
 */

/** @typedef {import("../../types.js").LibraryRecord} LibraryRecord */

/**
 * Library topic resolution: an Art, an arm5e Ability key/option, or a spell for mastery, with `how` it was
 * found.
 *
 * @typedef {{category: "art", art: string, how: string}
 *   | {category: "ability", key: string, option: string, how: string}
 *   | {category: "mastery", spellName: string, spellTech: string, spellForm: string, how: string}
 * } ResolvedTopic
 */

/**
 * The abilities plan's `resolve`, called with just a name: the arm5e Ability key/option and how it was found.
 *
 * @callback AbilityResolver
 * @param {{name: string, indexKey: string, category: null}} record The subject as a bare Ability record.
 * @returns {{key: string, option?: string, how: string}|null} The key/option, or null.
 */

/** Default path of the curated entries. */
const CONFIG = configPath("library-books.json");

/**
 * Checks one entry against its book. Text is compared after `plainSpan` (no Markdown emphasis, links, HTML,
 * page markers or blockquote marks; whitespace collapsed; lower case) unless noted. The checks:
 * - `line` is a line of the book (if not, that is the only problem reported);
 * - `title` appears within the window from 5 lines above `line` to 12 below;
 * - `description` is non-empty and a verbatim span of that window (compared after `rawSpan`: Markdown kept,
 *   blockquote marks, comments and page markers dropped, whitespace collapsed);
 * - `author` and `language`, if given, appear in that window, or on `authorLine`/`languageLine` and the line
 *   after when those are given;
 * - there is at least one topic, and for each: `type` is "Summa" or "Tractatus"; `quality` is an integer that
 *   appears as a whole number in the description; for a Summa, so does `level`; and `subject` appears in the
 *   description, or on `subjectLine` and the line after when that is given.
 *
 * @param {LibraryEntry} e The entry.
 * @param {string[]} lines The book's Markdown lines.
 * @returns {string[]} The problems found; empty when the entry is sound.
 */
export function checkEntry(e, lines) {
  const p = [];
  if (!Number.isInteger(e.line) || e.line < 1 || e.line > lines.length)
    return ["bad line"];
  const window = lines.slice(Math.max(0, e.line - 6), e.line + 12).join("\n");
  const rawWin = rawSpan(window),
    plainWin = plainSpan(window);
  if (!e.title || !plainWin.includes(plainSpan(e.title)))
    p.push("title not in the book near its line");
  if (!e.description || !rawWin.includes(rawSpan(e.description)))
    p.push("description not a verbatim span");
  const authorWin = Number.isInteger(e.authorLine)
    ? plainSpan(lines.slice(e.authorLine - 1, e.authorLine + 1).join("\n"))
    : plainWin;
  if (e.author && !authorWin.includes(plainSpan(e.author)))
    p.push("author not in the book at its line");
  const langWin = Number.isInteger(e.languageLine)
    ? plainSpan(lines.slice(e.languageLine - 1, e.languageLine + 1).join("\n"))
    : plainWin;
  if (e.language && !langWin.includes(plainSpan(e.language)))
    p.push("language not in the book at its line");
  if (!e.topics?.length) p.push("no topics");
  const desc = plainSpan(e.description ?? "");
  for (const t of e.topics ?? []) {
    if (!["Summa", "Tractatus"].includes(t.type))
      p.push(`topic type ${t.type}`);
    if (
      !Number.isInteger(t.quality) ||
      !new RegExp(`(?<!\\d)${t.quality}(?!\\d)`).test(desc)
    )
      p.push(`Quality ${t.quality} not in the description`);
    if (
      t.type === "Summa" &&
      (!Number.isInteger(t.level) ||
        !new RegExp(`(?<!\\d)${t.level}(?!\\d)`).test(desc))
    )
      p.push(`Level ${t.level} not in the description`);
    const subjWin = Number.isInteger(t.subjectLine)
      ? plainSpan(lines.slice(t.subjectLine - 1, t.subjectLine + 1).join("\n"))
      : desc;
    if (!t.subject || !subjWin.includes(plainSpan(t.subject)))
      p.push(
        `subject "${t.subject}" not in the description${t.subjectLine ? " or at its line" : ""}`,
      );
  }
  return p;
}

/** Technique or Form code ("cr", "an") for an Art's full name, any case; null if it isn't one. */
const artCode = (s) =>
  Object.entries({ ...TECHNIQUES, ...FORMS }).find(
    ([, n]) => n.toLowerCase() === s.toLowerCase(),
  )?.[0] ?? null;

/**
 * Makes the function that resolves a topic's subject, trying in order:
 * 1. `aliases` (`librarySubject` in `config/corrections.json`) for subjects the rules below can't place
 *    ("Latin", "Goetic Summoning"), by the subject as written or without a trailing "(…)";
 * 2. for a mastery topic, the spell of that name (with or without a leading "The"), and nothing else;
 * 3. an Art by its full name;
 * 4. an Ability, by the subject as written and then without a trailing "(…)" ("Philosophiae (natural
 *    philosophy)": the parenthesis is the book's specialty): first one we ship, then `resolveAbility`'s
 *    answer unless that is only the catch-all.
 *
 * @param {AbilityResolver} resolveAbility The abilities plan's `resolve`.
 * @param {Map<string, {key: string, option: string}>} ourAbilities indexKey -> key/option of the Abilities we
 *   ship.
 * @param {Map<string, {technique: string, form: string}>} spells indexKey -> Arts of every known spell.
 * @param {Object<string, {art?: string, key?: string, option?: string}>} [aliases] Subject -> Art or Ability.
 * @returns {(topic: LibraryTopic) => ResolvedTopic|null} The resolver; null when a subject can't be placed.
 */
export function topicResolver(
  resolveAbility,
  ourAbilities,
  spells,
  aliases = {},
) {
  return (t) => {
    const alias =
      aliases[t.subject] ?? aliases[t.subject.replace(/\s*\([^)]*\)\s*$/, "")];
    if (alias)
      return alias.art
        ? { category: "art", art: alias.art, how: "corrections" }
        : {
            category: "ability",
            key: alias.key,
            option: alias.option ?? "",
            how: "corrections",
          };
    if (t.mastery) {
      const k = indexKey(t.subject);
      const s =
        spells.get(k) ??
        spells.get(`the-${k}`) ??
        spells.get(k.replace(/^the-/, ""));
      return s
        ? {
            category: "mastery",
            spellName: t.subject,
            spellTech: s.technique,
            spellForm: s.form,
            how: "spell",
          }
        : null;
    }
    const art = artCode(t.subject.trim());
    if (art) return { category: "art", art, how: "art" };
    for (const name of [t.subject, t.subject.replace(/\s*\([^)]*\)\s*$/, "")]) {
      const k = indexKey(name);
      if (ourAbilities.has(k))
        return {
          category: "ability",
          ...ourAbilities.get(k),
          how: "book Ability",
        };
      const r = resolveAbility({ name, indexKey: k, category: null });
      if (r && r.how !== "catch-all")
        return {
          category: "ability",
          key: r.key,
          option: r.option ?? "",
          how: r.how,
        };
    }
    return null;
  };
}

/**
 * Loads the curated entries and turns each that passes `checkEntry` into a record, its topics carrying their
 * resolution (`resolved`, null if unresolved). An entry whose book isn't in `config/books.json` is rejected.
 * The record's folder chapter, anchor and page come from the headings and page markers above its line; its
 * description is rendered to HTML without list bullets or heading marks.
 *
 * @param {import("../../types.js").BooksConfig} cfg Books config.
 * @param {import("markdown-it").default} md Markdown parser.
 * @param {(topic: LibraryTopic) => ResolvedTopic|null} resolveTopic Topic resolver, from `topicResolver`.
 * @param {string} [file] Path of the entries file; a missing file means no entries.
 * @returns {{records: LibraryRecord[], rejected: Array<{entry: LibraryEntry, problems: string[]}>,
 *   unresolved: Array<{entry: LibraryEntry, topic: LibraryTopic}>}} Records of the sound entries, the entries
 *   that failed a check, and the topics that didn't resolve.
 */
export function loadLibrary(cfg, md, resolveTopic, file = CONFIG) {
  if (!fs.existsSync(file))
    return { records: [], rejected: [], unresolved: [] };
  const { entries } = readJson(file);
  const contexts = new Map();
  const ctxOf = (id) => {
    if (!contexts.has(id)) {
      const book = cfg.books.find((b) => b.id === id);
      contexts.set(id, book ? new BookContext(book, readBook(book), md) : null);
    }
    return contexts.get(id);
  };
  const records = [],
    rejected = [],
    unresolved = [];
  for (const e of entries) {
    const ctx = ctxOf(e.book);
    if (!ctx) {
      rejected.push({ entry: e, problems: ["unknown book"] });
      continue;
    }
    const problems = checkEntry(e, ctx.lines);
    if (problems.length) {
      rejected.push({ entry: e, problems });
      continue;
    }
    const topics = e.topics.map((t) => ({ ...t, resolved: resolveTopic(t) }));
    for (const t of topics)
      if (!t.resolved) unresolved.push({ entry: e, topic: t });
    records.push({
      kind: "library",
      name: e.title,
      indexKey: indexKey(e.title),
      book: e.book,
      source: ctx.book.source ?? null,
      anchor: ctx.headingsAbove(e.line - 1).nearest?.slug ?? null,
      page: ctx.pageAt(e.line - 1),
      line: e.line,
      chapter: ctx.chapterAt(e.line - 1),
      author: e.author ?? null,
      language: e.language ?? null,
      description: renderDescription(md, e.description),
      topics,
    });
  }
  return { records, rejected, unresolved };
}
