/**
 * Tests of the book conversion: GitHub-style slugs and stable ids, splitting a book into pages, page rendering
 * (heading levels and ids, page markers, sidebars, initials, tables, spanning headings), book links and their `@ArsBook` text (page
 * markers, cross-book links, fallbacks, citations of other books), and the roll cells of tools/draft-tables.js.
 * Most tests use small Markdown samples; the conversion tests also read the books/ submodule.
 *
 * @module test/books.test
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { githubSlug, Slugger } from "../lib/slug.js";
import { stableId } from "../lib/ids.js";
import { createMarkdown, parseBook } from "../lib/parse.js";
import { renderPage } from "../journal/render.js";
import { convertBook } from "../journal/convert.js";
import { loadConfig } from "../lib/config.js";

const cfg = loadConfig();
const book = (id) => cfg.books.find((b) => b.id === id);
const settings = {
  split: cfg.defaults.split,
  frontMatter: cfg.defaults.frontMatter,
};

test("GitHub slugs match the books' own anchors", () => {
  assert.equal(
    githubSlug("Construction: Earth Jacketed In Stone"),
    "construction-earth-jacketed-in-stone",
  );
  assert.equal(
    githubSlug("Technology’s Transformative Nature"),
    "technologys-transformative-nature",
  );
  assert.equal(
    githubSlug("Chapter Two: The Fourth Estate"),
    "chapter-two-the-fourth-estate",
  );
  assert.equal(githubSlug("A — B"), "a--b");
});

test("repeated headings get -1, -2 suffixes", () => {
  const s = new Slugger();
  assert.deepEqual(
    ["Introduction", "Introduction", "Introduction"].map((t) => s.slug(t)),
    ["introduction", "introduction-1", "introduction-2"],
  );
});

test("IDs are deterministic, 16 chars, Foundry alphabet", () => {
  const a = stableId("book|tme");
  assert.equal(a, stableId("book|tme"));
  assert.notEqual(a, stableId("book|hooks"));
  assert.match(a, /^[A-Za-z0-9]{16}$/);
});

const SAMPLE = `# The Book

Back cover.

## Markdown Version Specifics

Attribution.

## Contents

- [Chapter One](#chapter-one)

<!-- p. 1 --><a id="page-1"></a>

# Chapter One

Intro text.

### Intro Sub

<!-- p. 2 --><a id="page-2"></a>

## Section A

Text A.

<!-- p. 3 --><a id="page-3"></a>

More A.

### Detail

> ### Insert
>
> Insert text.

## Section A

Duplicate name.
`;

test("default split: summary, chapter, sections; Contents dropped", () => {
  const md = createMarkdown();
  const { tokens, headings, pages } = parseBook(SAMPLE, settings, md);
  assert.deepEqual(
    pages.map((p) => [p.kind, p.name, p.slug, p.titleLevel]),
    [
      ["summary", "Summary", "the-book", 1],
      ["chapter", "Chapter One", "chapter-one", 1],
      ["section", "Section A", "section-a", 2],
      ["section", "Section A", "section-a-1", 2],
    ],
  );
  const summary = renderPage(md, tokens, headings, pages[0]);
  assert.match(summary, /<h2 id="markdown-version-specifics">/);
  assert.doesNotMatch(summary, /Contents|chapter-one/);
});

test("headings shift up and keep their ids; markers removed", () => {
  const md = createMarkdown();
  const { tokens, headings, pages } = parseBook(SAMPLE, settings, md);
  const chapter = renderPage(md, tokens, headings, pages[1]);
  assert.match(chapter, /<h2 id="intro-sub">Intro Sub<\/h2>/);
  assert.doesNotMatch(chapter, /<h1|Chapter One<\/h|page-1|<!--/);
  const section = renderPage(md, tokens, headings, pages[2]);
  assert.match(section, /<h2 id="detail">Detail<\/h2>/);
  assert.match(
    section,
    /<aside class="ars-sidebar[^"]*">\s*<h2 id="insert">Insert<\/h2>/,
  );
  assert.doesNotMatch(section, /Section A<\/h/);
});

test("page markers map to the heading that starts the page, else the previous heading", () => {
  const { pageMarkers } = parseBook(SAMPLE, settings);
  const m = Object.fromEntries(
    pageMarkers.map((x) => [x.anchor, [x.headingSlug, x.page.slug]]),
  );
  assert.deepEqual(m["page-1"], ["chapter-one", "chapter-one"]);
  assert.deepEqual(m["page-2"], ["section-a", "section-a"]);
  assert.deepEqual(m["page-3"], ["section-a", "section-a"]);
});

test("single-H1 book (Living Covenant): front matter stays in summary, H2s are chapters", () => {
  const { entry } = convertBook(book("living-covenant"), null);
  assert.equal(entry.pages[0].name, "Summary");
  assert.equal(entry.pages[1].name, "Semita Errabunda");
  assert.ok(entry.pages.slice(1).every((p) => p.title.level === 1));
  assert.match(entry.pages[0].text.content, /id="markdown-version-specifics"/);
  assert.doesNotMatch(entry.pages[0].text.content, /id="contents"/);
});

test("pilot conversion is stable across runs and keys match ids", () => {
  const a = convertBook(book("transforming-mythic-europe"), "folder").entry;
  const b = convertBook(book("transforming-mythic-europe"), "folder").entry;
  assert.deepEqual(a, b);
  assert.equal(a._key, `!journal!${a._id}`);
  for (const p of a.pages)
    assert.equal(p._key, `!journal.pages!${a._id}.${p._id}`);
  assert.equal(new Set(a.pages.map((p) => p._id)).size, a.pages.length);
  assert.deepEqual(
    a.pages.slice(0, 3).map((p) => p.name),
    ["Summary", "Chapter One: Introduction", "Planning for Long Sagas"],
  );
});

import { LinkIndex } from "../journal/links.js";
import { buildIndex } from "../journal/convert.js";

const LINKED = `# Other Book

## Contents

- [Chapter X](#chapter-x)

# Chapter X

<!-- p. 9 --><a id="page-9"></a>

## Topic

See [page 3](#page-3), [Detail](#detail), [**ArM5** page 1](<Core.md#saga-speed>),
[Off](<Disabled.md#x>), [Nowhere](#no-such-anchor), [Web](https://example.com) and [TOC](#contents).
`;

function linkedSetup() {
  const md = createMarkdown();
  const index = new LinkIndex({ fallbacks: { core: ["de"] } });
  const sample = { id: "sample", file: "reviewed/Sample.md", enabled: true };
  const other = { id: "other", file: "reviewed/Other.md", enabled: true };
  const core = { id: "core", file: "reviewed/Core.md", enabled: true };
  const disabled = { id: "off", file: "reviewed/Disabled.md", enabled: false };
  const parsedSample = parseBook(SAMPLE, settings, md);
  index.addBook(sample, parsedSample);
  index.addBook(
    core,
    parseBook(
      "# Core\n\n# Rules\n\n## Sagas\n\n### Saga Speed\n\nText.\n",
      settings,
      md,
    ),
  );
  index.addBook(disabled, parseBook("# Off\n\n# X\n", settings, md));
  const de = { id: "de", file: "reviewed/DE.md", enabled: true };
  index.addBook(
    de,
    parseBook(
      '# DE\n\n# Rules\n\n## Sagas\n\n<!-- p. 12 --><a id="page-12"></a>\n\n### Saga Speed\n\nText.\n',
      settings,
      md,
    ),
  );
  const parsedOther = parseBook(LINKED, settings, md);
  index.addBook(other, parsedOther);
  return { md, index, sample, other, parsedOther };
}

test("resolve: page markers, headings, cross-book, disabled, external", () => {
  const { index, sample } = linkedSetup();
  const pageA = stableId("book|sample|page|section-a");
  assert.deepEqual(index.resolve("#page-3", sample).ref, {
    book: "sample",
    page: pageA,
    anchor: null,
    printed: "3",
  });
  assert.deepEqual(index.resolve("#detail", sample).ref, {
    book: "sample",
    page: pageA,
    anchor: "detail",
    printed: "3",
  });
  assert.deepEqual(index.resolve("#chapter-one", sample).ref, {
    book: "sample",
    page: stableId("book|sample|page|chapter-one"),
    anchor: null,
    printed: "1",
  });
  assert.equal(index.resolve("Core.md#saga-speed", sample).kind, "cross");
  assert.deepEqual(index.resolve("Core.md", sample).ref, { book: "core" });
  assert.equal(index.resolve("Disabled.md#x", sample).kind, "disabled");
  assert.equal(index.resolve("Missing.md#x", sample).kind, "unknown-book");
  assert.equal(index.resolve("#nope", sample).kind, "missing-anchor");
  assert.equal(index.resolve("https://example.com", sample).kind, "external");
  assert.deepEqual(index.resolve("#contents", sample).ref, { book: "sample" });
});

test("resolve: fallback book with the same heading (ArM5 -> DE)", () => {
  const { index, sample } = linkedSetup();
  const res = index.resolve("Core.md#saga-speed", sample);
  assert.deepEqual(res.alt, {
    book: "de",
    page: stableId("book|de|page|sagas"),
    anchor: "saga-speed",
    printed: "12",
  });
  assert.equal(index.resolve("#detail", sample).alt, null);
});

test("rendered links: @ArsBook with plain label; unresolved unwrapped keeping formatting", () => {
  const { md, index, other, parsedOther } = linkedSetup();
  const counts = {};
  const topic = parsedOther.pages.find((p) => p.slug === "topic");
  const html = renderPage(md, parsedOther.tokens, parsedOther.headings, topic, {
    book: other,
    index,
    count: (k) => (counts[k] = (counts[k] ?? 0) + 1),
  });
  const corePage = stableId("book|core|page|sagas");
  const dePage = stableId("book|de|page|sagas");
  assert.ok(
    html.includes(
      `@ArsBook[core.${corePage}#saga-speed alt=de.${dePage}#saga-speed]{ArM5 page 1}`,
    ),
    html,
  );
  assert.match(html, /<a href="https:\/\/example\.com">Web<\/a>/);
  assert.match(html, /,\s+Off, Nowhere,/);
  assert.doesNotMatch(html, /href="(#|(?!https?:)[^"]*\.md)/);
  assert.deepEqual(counts, {
    "missing-anchor": 3,
    cross: 1,
    disabled: 1,
    external: 1,
    internal: 1,
  });
});

test("every @ArsBook in the output points at an existing book, page and anchor", () => {
  const cfg2 = loadConfig();
  const { index, parsed } = buildIndex(cfg2);
  const pages = new Map();
  const entries = cfg2.books
    .filter((b) => b.enabled)
    .map((b) => convertBook(b, null, { index, parsed }).entry);
  const books = new Set(entries.map((e) => e.flags["arm5e-books"].book));
  for (const e of entries)
    for (const p of e.pages)
      pages.set(`${e.flags["arm5e-books"].book}.${p._id}`, p.text.content);
  const check = (target) => {
    const [, book, page, anchor] = target.match(
      /^([^.#\s]+)(?:\.([A-Za-z0-9]{16}))?(?:#(\S+))?$/,
    );
    assert.ok(books.has(book), `unknown book ${book}`);
    if (!page) return;
    assert.ok(pages.has(`${book}.${page}`), `missing page ${book}.${page}`);
    if (anchor)
      assert.ok(
        pages.get(`${book}.${page}`).includes(`id="${anchor}"`),
        `missing #${anchor} in ${book}.${page}`,
      );
  };
  let n = 0;
  for (const html of pages.values()) {
    for (const [, inner] of html.matchAll(/@ArsBook\[([^\]]+)\]/g)) {
      n++;
      const [target, ...opts] = inner.split(" ");
      check(target);
      for (const o of opts) if (o.startsWith("alt=")) check(o.slice(4));
    }
    assert.doesNotMatch(html, /@UUID\[/);
    assert.doesNotMatch(html, /href="(#|(?!https?:)[^"]*\.md)/);
  }
  assert.ok(n > 50);
});

import { normalizeTitle } from "../journal/links.js";

test("title normalisation ignores case, punctuation, the/revised/edition, &", () => {
  assert.equal(
    normalizeTitle("Realms of Power: The Divine Revised Edition,"),
    normalizeTitle("Realms of Power: Divine"),
  );
  assert.equal(
    normalizeTitle("Lion & Lily"),
    normalizeTitle("The Lion and the Lily"),
  );
  assert.equal(
    normalizeTitle("House of Hermes: Societates"),
    normalizeTitle("Houses of Hermes: Societates"),
  );
});

test("italic book citation before an in-book page link is retargeted, external ones unlinked", () => {
  const md = createMarkdown();
  const index = new LinkIndex({ externalTitles: ["The Mythic Seas"] });
  const rop = {
    id: "rop",
    file: "reviewed/Ars Magica 5e - Realms of Power - Magic.md",
    title: "Realms of Power: Magic",
    enabled: true,
  };
  const here = {
    id: "here",
    file: "reviewed/Here.md",
    title: "Here",
    enabled: true,
  };
  const ropSrc =
    '# Realms of Power: Magic\n\n# Chapter\n\n## Auras\n\n<!-- p. 41 --><a id="page-41"></a>\n\n### Aura Rules\n\nText.\n';
  const hereSrc = `# Here\n\n# Chapter\n\n## Sec\n\n<!-- p. 41 --><a id="page-41"></a>\n\n### Local\n\nSee *Realms of Power:* *Magic*, [page 41](#page-41); *The Mythic Seas*, [page 41](#page-41); *Local*, [page 41](#page-41).\n`;
  index.addBook(rop, parseBook(ropSrc, settings, md), ropSrc);
  const parsedHere = parseBook(hereSrc, settings, md);
  index.addBook(here, parsedHere, hereSrc);
  const sec = parsedHere.pages.find((p) => p.slug === "sec");
  const html = renderPage(md, parsedHere.tokens, parsedHere.headings, sec, {
    book: here,
    index,
    count: () => {},
  });
  const ropPage = stableId("book|rop|page|auras");
  assert.ok(
    html.includes(
      `<em>Magic</em>, @ArsBook[rop.${ropPage}#aura-rules p=41 title=&quot;Realms of Power: Magic&quot;]{page 41}`,
    ),
    html,
  );
  assert.match(html, /<em>The Mythic Seas<\/em>, page 41;/);
  assert.match(
    html,
    /<em>Local<\/em>, @ArsBook\[here\.\w{16}#local p=41\]\{page 41\}/,
  );
  assert.deepEqual(
    index.citations.map((c) => [c.cited, c.action]),
    [
      ["Realms of Power: Magic", "retargeted"],
      ["The Mythic Seas", "unlinked"],
    ],
  );
});

test("draft tables: roll cells", async () => {
  const { parseRollCell } = await import("../draft-tables.js");
  assert.deepEqual(parseRollCell("**Botch**"), "botch");
  assert.deepEqual(parseRollCell("0 or Botch"), "botch");
  assert.deepEqual(parseRollCell("2–4"), [2, 4]);
  assert.deepEqual(parseRollCell("12+"), [12, 999]);
  assert.deepEqual(parseRollCell("18 or higher"), [18, 999]);
  assert.deepEqual(parseRollCell("1 or less"), [-999, 1]);
  assert.deepEqual(parseRollCell("7"), [7, 7]);
  assert.equal(parseRollCell("Wolf"), null);
});

test("sidebars: a heading-led blockquote becomes an aside, floated only when short with text to wrap", () => {
  const md = createMarkdown();
  const long = "Main text that runs beside the sidebar. ".repeat(20);
  const src =
    `# Book\n\n# Chapter\n\n${long}\n\n> ### Short Insert\n>\n> ${"Insert text. ".repeat(10)}\n\n${long}\n\n> Just a quotation.\n\n` +
    `> ### Long Insert\n>\n> ${"Insert text. ".repeat(200)}\n\n${long}\n\n> ### Last Insert\n>\n> A line.\n`;
  const { tokens, headings, pages } = parseBook(src, settings, md);
  const html = renderPage(md, tokens, headings, pages[1]);
  assert.match(html, /^<div class="ars-page ars-page-chapter">/);
  assert.match(
    html,
    /<aside class="ars-sidebar ars-sidebar-float">\s*<h2 id="short-insert">/,
  );
  assert.match(
    html,
    /<aside class="ars-sidebar ars-sidebar-wide">\s*<h2 id="long-insert">/,
  );
  assert.match(html, /<aside class="ars-sidebar">\s*<h2 id="last-insert">/);
  assert.match(html, /<blockquote>\s*<p>Just a quotation/);
});

test("initials: the chapter's first prose paragraph, and each sidebar's", () => {
  const md = createMarkdown();
  const prose =
    "Lorem ipsum dolor sit amet, consectetur adipiscing elit. ".repeat(5);
  const src =
    `# Book\n\n# Chapter\n\n*An italic epigraph that goes on for a good long while, long enough to count.* ${prose}\n\n${prose}\n\n` +
    `> ### Insert\n>\n> **Label:** text\n>\n> ${prose}\n\n## Sub\n\n${prose}\n`;
  const { tokens, headings, pages } = parseBook(src, settings, md);
  const html = renderPage(md, tokens, headings, pages[1]);
  assert.equal(html.match(/ars-initial-illuminated/g).length, 1);
  assert.match(
    html,
    /<\/em>[^<]*<\/p>\s*<p class="ars-initial ars-initial-illuminated">Lorem/,
  );
  assert.match(
    html,
    /<p><strong>Label:<\/strong> text<\/p>\s*<p class="ars-initial ars-initial-rubric">Lorem/,
  );
});

test("tables: wrapped, wide ones marked, bulleted cells split into entries", () => {
  const md = createMarkdown();
  const src =
    "# Book\n\n# Chapter\n\n" +
    "| Level | Guideline |\n|---|---|\n| 1 | • One sense<br>• Two senses |\n| 2 | Pick one.<br>• This<br>• That |\n| 3 | Plain<br>lines |\n\n" +
    "| A | B | C | D |\n|---|---|---|---|\n| 1 | 2 | 3 | 4 |\n";
  const { tokens, headings, pages } = parseBook(src, settings, md);
  const html = renderPage(md, tokens, headings, pages[1]);
  assert.match(
    html,
    /<div class="ars-table">\s*<table>[\s\S]*?<\/table>\s*<\/div>/,
  );
  assert.match(html, /<div class="ars-table ars-table-wide">\s*<table>/);
  assert.match(
    html,
    /<td><span class="ars-cell-item">One sense<\/span><span class="ars-cell-item">Two senses<\/span><\/td>/,
  );
  assert.match(
    html,
    /<td>Pick one\.<span class="ars-cell-item">This<\/span><span class="ars-cell-item">That<\/span><\/td>/,
  );
  assert.match(html, /<td>Plain<br>lines<\/td>/);
});

test("headings that group others or head long prose span the columns, with their siblings", () => {
  const md = createMarkdown();
  const prose =
    "Lorem ipsum dolor sit amet, consectetur adipiscing elit. ".repeat(30);
  const src =
    `# Book\n\n# Chapter\n\n## Section\n\n### Guidelines\n\nText.\n\n### Spells\n\n#### Level 10\n\n##### A Spell\n\nText.\n\n` +
    `> ##### Insert\n>\n> ###### Deeper\n>\n> Text.\n\n#### Level 20\n\nText.\n\n## Entries\n\n### One\n\nText.\n\n### Two\n\nText.\n\n` +
    `## Prose\n\n### First\n\n${prose}\n\n### Second\n\n${prose}\n`;
  const { tokens, headings, pages } = parseBook(src, settings, md);
  const html = renderPage(md, tokens, headings, pages[2]);
  for (const id of ["guidelines", "spells", "level-10", "level-20"])
    assert.match(html, new RegExp(`id="${id}" class="ars-heading-span"`));
  assert.match(html, /<h4 id="a-spell">/);
  assert.match(html, /id="insert">/);
  assert.doesNotMatch(
    renderPage(md, tokens, headings, pages[3]),
    /ars-heading-span/,
  );
  const sections = renderPage(md, tokens, headings, pages[4]);
  assert.equal(sections.match(/ars-heading-span/g).length, 2);
});

test("flows: the text between spanning blocks is gathered, cut into parts, and left alone when short", () => {
  const md = createMarkdown();
  const para =
    "Lorem ipsum dolor sit amet, consectetur adipiscing elit. ".repeat(10);
  const src =
    `# Book\n\n# Chapter\n\n## Section\n\n${para}\n\n### Entry\n\n${para}\n\n### Table Follows\n\nA short line.\n\n` +
    `| A | B |\n|---|---|\n| 1 | 2 |\n\n${`${para}\n\n`.repeat(4)}### Brief\n\nA brief entry.\n\n---\n\nShort.\n\n### Last\n\n` +
    `## Long\n\n${`${para}\n\n`.repeat(2)}### One\n\n${para}\n\n### Two\n\n${`${para}\n\n`.repeat(4)}`;
  const { tokens, headings, pages } = parseBook(src, settings, md);
  const html = renderPage(md, tokens, headings, pages[2]);
  assert.match(
    html,
    /^<div class="ars-page ars-page-section">\s*<div class="ars-flow">\s*<p>Lorem[\s\S]*?<h2 id="entry">Entry<\/h2>\s*<p>Lorem[^<]*<\/p>\s*<\/div>\s*<h2 id="table-follows">/,
  );
  assert.match(
    html,
    /<\/div>\s*<h2 id="table-follows">Table Follows<\/h2>\s*<p>A short line\.<\/p>\s*<div class="ars-table">/,
  );
  assert.match(
    html,
    /<\/table>\s*<\/div>\s*<div class="ars-flow">\s*<div class="ars-flow-part">\s*(?:<p>Lorem[^<]*<\/p>\s*){3}<\/div>\s*<div class="ars-flow-part">\s*<p>Lorem[^<]*<\/p>\s*<h2 id="brief">Brief<\/h2>\s*<p>A brief entry\.<\/p>\s*<\/div>\s*<\/div>\s*<hr>\s*<p>Short\.<\/p>\s*<h2 id="last">Last<\/h2>\s*<\/div>$/,
  );
  const long = renderPage(md, tokens, headings, pages[3]);
  assert.match(
    long,
    /^<div class="ars-page ars-page-section">\s*<div class="ars-flow">\s*<div class="ars-flow-part">\s*(?:<p>Lorem[^<]*<\/p>\s*){2}<\/div>\s*<div class="ars-flow-part">\s*<h2 id="one">One<\/h2>\s*<p>Lorem[^<]*<\/p>\s*<h2 id="two">Two<\/h2>\s*<p>Lorem[^<]*<\/p>\s*<\/div>\s*<\/div>\s*<div class="ars-flow">\s*(?:<p>Lorem[^<]*<\/p>\s*){3}<\/div>\s*<\/div>$/,
  );
});
