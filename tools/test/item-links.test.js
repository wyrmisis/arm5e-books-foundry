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
import { renderPage, VF_LIST_HEADING } from "../journal/render.js";
import { virtueListLinker } from "../kinds/virtues/list-links.js";
import {
  ItemTargets,
  compendiaName,
  headingNames,
  template,
  writeUpName,
} from "../kinds/targets.js";
import { itemResolver } from "../kinds/compendia.js";
import { linkSpellMentions, linkStatLists } from "../journal/item-links.js";
import { indexKey } from "../kinds/arm5e.js";

const md = createMarkdown();
const PILUM = "Compendium.arm5e-compendia.spells.Item.pilumpilumpilum1";
const OURS = "Compendium.arm5e-compendia.spells.Item.oursoursoursours";
const AEGIS = "Compendium.arm5e-compendia.spells.Item.aegisaegisaegis1";

function targets() {
  const t = new ItemTargets(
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
    uuid: "Compendium.arm5e-compendia.spells.Item.deaegisdeaegisde",
    book: "a",
    technique: "re",
    form: "vi",
    level: null,
    general: true,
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

test("the Item written up from the book beats another printing's", () => {
  const t = targets();
  t.spell("pilum-of-fire", {
    uuid: OURS,
    book: "a",
    technique: "cr",
    form: "ig",
    level: 20,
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
      uuid: "Compendium.arm5e-compendia.library.Item.blueblueblueblue",
      anchor: null,
      line: line("The Blue Book"),
    });
    t.define(bookId, {
      kind: "book",
      name: "The Red Book",
      uuid: "Compendium.arm5e-compendia.library.Item.redredredredredr",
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
    /<h2 id="pilum-of-fire"[^>]*>Pilum of Fire<\/h2>\n<p class="ars-item-link">@UUID\[Compendium\.arm5e-compendia\.spells\.Item\.oursoursoursours\]\{Pilum of Fire\}<\/p>/,
  );
  assert.match(
    html,
    /<strong>@UUID\[Compendium\.arm5e-compendia\.library\.Item\.blueblueblueblue\]\{The Blue Book\}:<\/strong>/,
  );
  assert.match(
    html,
    /<h3 id="the-red-book">The Red Book<\/h3>\n<p class="ars-item-link">@UUID\[Compendium\.arm5e-compendia\.library\.Item\.redredredredredr\]\{The Red Book\}/,
  );
  assert.match(html, /Mages fear <em>Pilum of Fire<\/em>/);
  assert.doesNotMatch(render("old"), /Mages fear <em>@UUID/);
});

const VF = (id) =>
  `Compendium.arm5e-compendia.virtues.Item.${id.padEnd(16, "x")}`;

function vfTargets() {
  const t = new ItemTargets(new Map([["b", { folder: "5th Edition" }]]));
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

test("an Item named apart from its write-up answers to the printed name in its own book only", () => {
  const t = new ItemTargets(
    new Map(["faerie", "tales"].map((b) => [b, { folder: "5th Edition" }])),
  );
  const doc = (name, id, flags = {}) => ({
    _id: id.padEnd(16, "x"),
    pack: "virtues",
    name,
    flags: { "arm5e-books": flags },
    system: { indexKey: indexKey(name), source: "X" },
  });
  compendiaName(t, "vf", doc("Summoning", "goetic"), null);
  compendiaName(
    t,
    "vf",
    doc("(Faerie) Summoning", "faerie", { key: "summoning" }),
    "faerie",
  );
  assert.equal(t.resolveNamed("vf", "faerie", "Summoning"), VF("faerie"));
  assert.equal(t.resolveNamed("vf", "tales", "Summoning"), VF("goetic"));
  compendiaName(t, "vf", doc("Ceremony", "major"), null);
  compendiaName(
    t,
    "vf",
    doc("Ceremony - Minor", "minor", { key: "ceremony" }),
    "faerie",
  );
  assert.equal(t.resolveNamed("vf", "faerie", "Ceremony"), VF("minor"));
  assert.equal(t.resolveNamed("vf", "tales", "Ceremony"), null);
});

test('"&" and "and" are one name; a write-up names its Item in its own book only', () => {
  const t = new ItemTargets(
    new Map(["core", "tales"].map((b) => [b, { folder: "5th Edition" }])),
  );
  const law = {
    _id: "law".padEnd(16, "x"),
    pack: "virtues",
    name: "Civil & Canon Law",
    system: { indexKey: "civil-canon-law", source: "X" },
  };
  compendiaName(t, "ability", law, null);
  assert.equal(
    t.resolveNamed("ability", "tales", "Civil and Canon Law"),
    VF("law"),
  );
  const minor = {
    _id: "minor".padEnd(16, "x"),
    pack: "virtues",
    name: "Higher Purpose - Minor",
    system: { indexKey: "higher-purpose-minor", source: "X" },
  };
  compendiaName(t, "vf", minor, null);
  writeUpName(t, "vf", { book: "core", indexKey: "higher-purpose" }, minor);
  assert.equal(t.resolveNamed("vf", "core", "Higher Purpose"), VF("minor"));
  assert.equal(t.resolveNamed("vf", "tales", "Higher Purpose"), null);
});

test("a write-up's Item: by name before a copied index key, and by the rules it states", () => {
  const doc = (name, key, impact, extra = {}) => ({
    _id: indexKey(name).slice(0, 16).padEnd(16, "x"),
    name,
    type: "flaw",
    system: { indexKey: key, source: "X", impact: { value: impact } },
    ...extra,
  });
  const docs = [
    doc("Careless Sorcerer", "careless-sorcerer", "minor"),
    doc("Reckless - Major", "reckless", "major"),
    doc("Reckless - Minor", "reckless", "minor"),
    doc("(Faerie) Summoning", "faerie-summoning", "major", {
      flags: { "arm5e-books": { book: "faerie", key: "summoning" } },
    }),
    doc("Summoning", "summoning", "major"),
  ];
  const disagreeing = new Map();
  const itemOf = itemResolver({
    docs,
    matches: new Map(),
    typeOf: () => "flaw",
    agrees: (r, d) => r.impact === d.system.impact.value,
    disagreeing,
  });
  const rec = (book, key, impact) => ({ book, indexKey: key, impact });
  assert.equal(itemOf(rec("b", "reckless", "minor")).name, "Reckless - Minor");
  assert.equal(
    itemOf(rec("faerie", "summoning", "major")).name,
    "(Faerie) Summoning",
  );
  const major = rec("b", "careless-sorcerer", "major");
  assert.equal(itemOf(major), null);
  assert.equal(disagreeing.get(major).name, "Careless Sorcerer");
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

test("Virtue/Flaw lists: under one size, under a choice of sizes (the sized Items first), and when nothing is found", () => {
  for (const h of [
    "Hermetic, Major",
    "Personality, Major or Minor",
    "Minor Flaws",
  ])
    assert.match(h, VF_LIST_HEADING);
  for (const h of ["Virtues (Minor)", "Minor Magical Focus"])
    assert.doesNotMatch(h, VF_LIST_HEADING);

  const doc = (name, _id) => ({
    name,
    _id,
    pack: "flaws",
    system: { indexKey: indexKey(name), source: "ArM5Def" },
  });
  const docs = [
    doc("Ambitious - Major", "a1"),
    doc("Ambitious - Minor", "a2"),
    doc("Driven (Major)", "d1"),
    doc("Lost Love", "l1"),
    doc("Weak Magic - Major", "w1"),
    doc("Obsessed", "o0"),
    doc("Obsessed - Major", "o1"),
    doc("Obsessed - Minor", "o2"),
  ];
  const list = virtueListLinker({ records: [], docs, itemOf: () => null });
  const book = { id: "b" };
  const uuid = (id) => `@UUID\\[Compendium\\.[\\w-]+\\.flaws\\.Item\\.${id}\\]`;
  const names = (...all) => all.map((name) => ({ name, anchor: null }));

  assert.match(
    list(book, names("Weak Magic", "Ambitious", "Unknown"), "Hermetic, Major"),
    new RegExp(
      `^<div class="ars-vf-list"><ul><li>${uuid("w1")}\\{Weak Magic\\}</li><li>${uuid("a1")}\\{Ambitious\\}</li><li>Unknown</li></ul></div>$`,
    ),
  );
  assert.match(
    list(
      book,
      names("Ambitious", "Driven", "Lost Love", "Obsessed", "Unknown"),
      "Personality, Major or Minor",
    ),
    new RegExp(
      `^<div class="ars-vf-list ars-vf-list-sized"><ul>` +
        `<li>Ambitious: <span class="ars-vf-sizes">${uuid("a1")}\\{Major\\} ${uuid("a2")}\\{Minor\\}</span></li>` +
        `<li>Driven: <span class="ars-vf-sizes">${uuid("d1")}\\{Major\\}</span></li>` +
        `<li>${uuid("l1")}\\{Lost Love\\}</li>` +
        `<li>Obsessed: <span class="ars-vf-sizes">${uuid("o1")}\\{Major\\} ${uuid("o2")}\\{Minor\\}</span></li>` +
        `<li>Unknown</li></ul></div>$`,
    ),
  );
  assert.equal(
    list(book, names("Unknown", "Another"), "Personality, Major or Minor"),
    null,
  );
});
