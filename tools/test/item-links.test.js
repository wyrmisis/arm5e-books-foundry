/**
 * Tests of the Item links in the journals: which headings write an Item up, which Item a name resolves to
 * (the book's own first; placeholder templates such as "Puissant (Art)"; ambiguous names not at all), and how
 * definitions, italic spell names, stat-block spell entries and stat-block Virtue/Flaw and Ability lists are
 * linked. A stat-block spell entry links when its Arts agree and so does its level, unless some printing of the
 * spell says it is General; an italic mention isn't linked again when the spell is already linked on the page.
 *
 * @module test/item-links.test
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { createMarkdown, parseBook } from "../lib/parse.js";
import { renderPage } from "../journal/render.js";
import { ItemTargets, headingNames, template } from "../kinds/targets.js";
import { linkSpellMentions, linkStatLists } from "../journal/item-links.js";
import { indexKey } from "../kinds/arm5e.js";

const md = createMarkdown();
const PILUM = "Compendium.arm5e-compendia.spells.Item.pilumpilumpilum1";
const OURS = "Compendium.mod-a.spells.Item.oursoursoursours";
const AEGIS = "Compendium.arm5e-compendia.spells.Item.aegisaegisaegis1";

function targets() {
  const t = new ItemTargets(
    new Map([
      ["a", "mod-a"],
      ["b", "mod-b"],
    ]),
    new Map([
      ["a", { folder: "5th Edition" }],
      ["b", { folder: "5th Edition" }],
      ["old", { folder: "4th Edition" }],
    ]),
  );
  t.spell("pilum-of-fire", {
    uuid: PILUM,
    technique: "cr",
    form: "ig",
    level: 20,
  });
  t.spell("titanomachy", {
    uuid: "Compendium.arm5e-compendia.spells.Item.titanotitanotita",
    technique: "re",
    form: "te",
    level: 30,
  });
  t.spell("evil-eye", {
    uuid: "Compendium.arm5e-compendia.spells.Item.evileyeevileyeev",
    technique: "pe",
    form: "co",
    level: 10,
  });
  t.spell("aegis-of-the-hearth", {
    uuid: AEGIS,
    technique: "re",
    form: "vi",
    level: 30,
  });
  return t;
}

function mentions(text, t = targets(), seen = new Set()) {
  const inline = md.parseInline(text, {})[0];
  const log = [];
  linkSpellMentions(inline, "b", t, inline.constructor, {
    seen,
    count: (k, name) => log.push([k, name]),
  });
  return { text: inline.children.map((c) => c.content ?? "").join(""), log };
}

test("item headings: the Item's own heading, with or without a qualifier", () => {
  assert.ok(headingNames("Pilum of Fire", "Pilum of Fire"));
  assert.ok(headingNames("Mythic Blood (Minor)", "Mythic Blood"));
  assert.ok(headingNames("Wizard's Communion", "Wizard’s Communion"));
  assert.ok(!headingNames("Level 20", "Pilum of Fire"));
});

test("italic spell names link; labels, one-word names and repeats don't", () => {
  assert.equal(
    mentions("As *Pilum of Fire*, but hotter.").text,
    `As @UUID[${PILUM}]{Pilum of Fire}, but hotter.`,
  );
  assert.equal(
    mentions("*Evil Eye:* causes mischief").text,
    "Evil Eye: causes mischief",
  );
  assert.equal(mentions("his *Titanomachy* poem").text, "his Titanomachy poem");
  const seen = new Set();
  mentions("*Pilum of Fire*", targets(), seen);
  assert.equal(
    mentions("again *Pilum of Fire*", targets(), seen).text,
    "again Pilum of Fire",
  );
});

test("punctuation inside the italics stays outside the link", () => {
  assert.equal(
    mentions("cast *Pilum of Fire,* then ran").text,
    `cast @UUID[${PILUM}]{Pilum of Fire}, then ran`,
  );
});

test("stat-block entries link when the Arts and level agree", () => {
  assert.equal(
    mentions("Spells Known: Pilum of Fire (CrIg 20/+26), Other Spell (MuTe 5)")
      .text,
    `Spells Known: @UUID[${PILUM}]{Pilum of Fire} (CrIg 20/+26), Other Spell (MuTe 5)`,
  );
  assert.equal(
    mentions("Pilum of Fire (Creo Ignem 20)").text,
    `@UUID[${PILUM}]{Pilum of Fire} (Creo Ignem 20)`,
  );
  assert.equal(
    mentions("Pilum of Fire (PeIg 20)").text,
    "Pilum of Fire (PeIg 20)",
  );
  assert.equal(
    mentions("Pilum of Fire (CrIg 25)").text,
    "Pilum of Fire (CrIg 25)",
  );
  const t = targets();
  t.spell("aegis-of-the-hearth", {
    uuid: "Compendium.mod-a.spells.Item.deaegisdeaegisde",
    book: "a",
    technique: "re",
    form: "vi",
    level: null,
    general: true,
    ours: true,
  });
  assert.equal(
    mentions("Aegis of the Hearth (ReVi 40/+12)", t).text,
    `@UUID[${AEGIS}]{Aegis of the Hearth} (ReVi 40/+12)`,
  );
  assert.equal(
    mentions("Aegis of the Hearth (ReVi 40/+12)").text,
    "Aegis of the Hearth (ReVi 40/+12)",
  );
});

test("text inside links and generated link text is left alone", () => {
  assert.equal(mentions("[*Pilum of Fire*](#pilum-of-fire)").log.length, 0);
});

test("the book's own Item beats arm5e-compendia's, which beats another module's", () => {
  const t = targets();
  t.spell("pilum-of-fire", {
    uuid: OURS,
    book: "a",
    technique: "cr",
    form: "ig",
    level: 20,
    ours: true,
  });
  assert.equal(t.resolveSpell("a", "Pilum of Fire"), OURS);
  assert.equal(t.resolveSpell("b", "Pilum of Fire"), PILUM);
});

const BOOK = `# The Book

<a id="page-1"></a>

# Spells

### Pilum of Fire

R: Voice, D: Mom, T: Ind<br>
A jet of fire.

### Library

**The Blue Book:** Summa on Magic Theory, Level 5, Quality 10.

#### The Red Book

Summa on Ignem, Level 6, Quality 8.

Mages fear *Pilum of Fire*.
`;

test("definitions go under their heading, or on their line; mentions only in recent editions", () => {
  const settings = {
    split: { chapterLevel: 1, sectionLevel: 2 },
    frontMatter: { sections: [], drop: [] },
  };
  const parsed = parseBook(BOOK, settings, md);
  const page = parsed.pages.find((p) => p.name === "Spells");
  const line = (s) => BOOK.split("\n").findIndex((l) => l.includes(s)) + 1;
  const render = (bookId) => {
    const t = targets();
    t.spell("pilum-of-fire", {
      uuid: OURS,
      book: bookId,
      technique: "cr",
      form: "ig",
      level: 20,
      ours: true,
    });
    t.define(bookId, {
      kind: "spell",
      name: "Pilum of Fire",
      uuid: OURS,
      anchor: "pilum-of-fire",
      line: line("R: Voice"),
    });
    t.define(bookId, {
      kind: "book",
      name: "The Blue Book",
      uuid: "Compendium.mod-a.library.Item.blueblueblueblue",
      anchor: null,
      line: line("The Blue Book"),
    });
    t.define(bookId, {
      kind: "book",
      name: "The Red Book",
      uuid: "Compendium.mod-a.library.Item.redredredredredr",
      anchor: null,
      line: line("Summa on Ignem"),
    });
    const links = {
      book: { id: bookId, file: "x.md" },
      index: { resolve: () => ({ kind: "external" }) },
      count: () => {},
    };
    return renderPage(md, parsed.tokens, parsed.headings, page, links, {
      items: t,
    });
  };
  const html = render("a");
  assert.match(
    html,
    /<h2 id="pilum-of-fire">Pilum of Fire<\/h2>\n<p class="ars-item-link">@UUID\[Compendium\.mod-a\.spells\.Item\.oursoursoursours\]\{Pilum of Fire\}<\/p>/,
  );
  assert.match(
    html,
    /<strong>@UUID\[Compendium\.mod-a\.library\.Item\.blueblueblueblue\]\{The Blue Book\}:<\/strong>/,
  );
  assert.match(
    html,
    /<h3 id="the-red-book">The Red Book<\/h3>\n<p class="ars-item-link">@UUID\[Compendium\.mod-a\.library\.Item\.redredredredredr\]\{The Red Book\}/,
  );
  assert.match(html, /Mages fear <em>Pilum of Fire<\/em>/);
  assert.doesNotMatch(render("old"), /Mages fear <em>@UUID/);
});

const VF = (id) =>
  `Compendium.arm5e-compendia.virtues.Item.${id.padEnd(16, "x")}`;

function vfTargets() {
  const t = new ItemTargets(
    new Map([["b", "mod-b"]]),
    new Map([["b", { folder: "5th Edition" }]]),
  );
  const add = (kind, name, id, extra = {}) =>
    t.name(
      kind,
      indexKey(name.replace(/\*+$/, "")),
      { uuid: VF(id), item: name, de: true, ...extra },
      name,
    );
  add("vf", "Puissant (Art)", "puissantart");
  add("vf", "Puissant (Ability)", "puissantability");
  add("vf", "Great (Characteristic)", "great");
  add("vf", "Wealthy", "wealthy");
  add("vf", "Greater Immunity (Deprivation)", "immunity");
  add("vf", "Driven (Major)", "drivenmajor");
  add("vf", "Driven (Minor)", "drivenminor");
  t.name("vf", "driven", {
    uuid: VF("drivenmajor"),
    item: "Driven (Major)",
    de: true,
  });
  t.name("vf", "driven", {
    uuid: VF("drivenminor"),
    item: "Driven (Minor)",
    de: true,
  });
  add("ability", "Awareness", "awareness");
  add("ability", "Craft: (Type)", "craft");
  add("ability", "(Area) Lore", "arealore");
  return t;
}

function statLists(text, t = vfTargets()) {
  const inline = md.parseInline(text, {})[0];
  linkStatLists(inline, "b", t, inline.constructor, {
    seen: new Set(),
    count: () => {},
  });
  return inline.children
    .map((c) =>
      c.type === "softbreak"
        ? "\n"
        : c.type.startsWith("strong")
          ? "**"
          : (c.content ?? ""),
    )
    .join("");
}

test("placeholder templates: typed, and never over-broad", () => {
  assert.equal(template("Puissant (Art)").re.source, "^puissant-(.+)$");
  assert.equal(template("Driven (Major)"), null);
  assert.equal(template("Greater Immunity (Deprivation)"), null);
  assert.equal(template("(Area) Lore"), null);
  const t = vfTargets();
  assert.equal(t.resolveNamed("vf", "b", "Puissant Ignem"), VF("puissantart"));
  assert.equal(
    t.resolveNamed("vf", "b", "Puissant Art (Perdo)"),
    VF("puissantart"),
  );
  assert.equal(
    t.resolveNamed("vf", "b", "Puissant Brawl"),
    VF("puissantability"),
  );
  assert.equal(t.resolveNamed("vf", "b", "Great Strength"), VF("great"));
  assert.equal(t.resolveNamed("vf", "b", "Great Weapon"), null);
  assert.equal(t.resolveNamed("vf", "b", "Greater Immunity (Fire)"), null);
  assert.equal(t.resolveNamed("ability", "b", "Divine Lore"), null);
});

test("a name two different Items answer to isn't linked", () => {
  assert.equal(vfTargets().resolveNamed("vf", "b", "Driven"), null);
});

test("stat-block Virtue/Flaw and Ability lines link each entry they can", () => {
  assert.equal(
    statLists(
      "Virtues and Flaws: Puissant Ignem, Wealthy; Driven (Learn all, at once)",
    ),
    `Virtues and Flaws: @UUID[${VF("puissantart")}]{Puissant Ignem}, @UUID[${VF("wealthy")}]{Wealthy}; Driven (Learn all, at once)`,
  );
  assert.equal(
    statLists(
      "**Abilities:** Awareness 3 (alertness, searching), Craft: Woodworking 2 (chairs)\nSize: 0",
    ),
    `**Abilities:** @UUID[${VF("awareness")}]{Awareness} 3 (alertness, searching), @UUID[${VF("craft")}]{Craft: Woodworking} 2 (chairs)\nSize: 0`,
  );
  assert.equal(
    statLists("He has Abilities beyond Awareness."),
    "He has Abilities beyond Awareness.",
  );
});

test("a book link to the heading an Item is written up under goes to the Item", () => {
  const t = targets();
  t.define("a", {
    kind: "spell",
    name: "Pilum of Fire",
    uuid: OURS,
    anchor: "pilum-of-fire",
    line: 3,
  });
  assert.equal(t.atHeading("a", "pilum-of-fire", "Pilum of Fire"), OURS);
  assert.equal(t.atHeading("a", "pilum-of-fire", "page 41"), null);
  assert.equal(t.atHeading("a", "level-20", "Pilum of Fire"), null);
});
