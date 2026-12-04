/**
 * Where the journals can link to each Item: spells, base effects, Virtues and Flaws, Abilities, library
 * books and enchanted devices, all in arm5e-compendia. Each kind registers its Items here
 * (`registerTargets`); `journal/item-links.js` and `journal/render.js` ask for the target of a write-up or
 * of a mention.
 *
 * Every book module requires arm5e-compendia, so a link can't point into a module that isn't installed.
 * When several Items answer a name, they are ranked; see `ItemTargets`.
 *
 * @module kinds/targets
 */
import {
  indexKey,
  DE_SOURCE,
  FIFTH_EDITION,
  TECHNIQUES,
  FORMS,
} from "./arm5e.js";
import { MODULE_SCOPE, compendiaUuid } from "../lib/foundry.js";

/** Editions whose books get mentions linked: older editions' rules differ. */
const MENTION_EDITIONS = new Set(FIFTH_EDITION);

/**
 * arm5e-compendia's placeholder words in Item names: the "Art" of "Puissant (Art)", the "Type" of
 * "Craft: (Type)", the "Realm" of "Student of (Realm)". Other parentheses name something specific
 * ("Greater Immunity (Deprivation)", "Driven (Major)").
 */
const PLACEHOLDER =
  /^(?:art|form|ability|ability's name|characteristic|type|beings?|realm|land|terrain|gild|role|religion|weapon's type|legal forum|organisation|language's name|cult's name|mystery cult|area|topic's name|subject|commodity|faculty)$/i;
const ARTS = Object.values({ ...TECHNIQUES, ...FORMS }).map((n) =>
  n.toLowerCase(),
);
const CHARACTERISTICS = [
  "intelligence",
  "perception",
  "strength",
  "stamina",
  "presence",
  "communication",
  "dexterity",
  "quickness",
];
/**
 * Whether an index key is an Art, alone or after "art-" ("art-perdo", from "Puissant Art (Perdo)").
 *
 * @param {string} k Index key.
 * @returns {boolean} True for an Art.
 */
const isArt = (k) => ARTS.includes(k.replace(/^arts?-/, ""));
/**
 * Whether an index key starts with "art", "arts" or an Art's name, so can't be an Ability.
 *
 * @param {string} k Index key.
 * @returns {boolean} True when it mentions an Art.
 */
const mentionsArt = (k) =>
  /^arts?(?:-|$)/.test(k) || ARTS.some((a) => k === a || k.startsWith(`${a}-`));
/**
 * What a typed placeholder may stand for, tested on the index key the template captured. "Puissant Art
 * (Perdo)" fits "Puissant (Art)"; "Puissant Brawl" fits "Puissant (Ability)" but not "Puissant (Art)";
 * "Puissant Art (Perdo) (free Virtue)" fits neither. Other placeholders take anything.
 */
const FITS = {
  art: isArt,
  form: (k) => ARTS.slice(5).includes(k),
  characteristic: (k) => CHARACTERISTICS.includes(k),
  ability: (k) => !mentionsArt(k),
  "ability's name": (k) => !mentionsArt(k),
};

/**
 * Sets `map[k]` to `v` unless `k` is set already or `v` is empty: the first source of a UUID wins.
 *
 * @param {Map<string, string>} map Key -> UUID.
 * @param {string} k Key.
 * @param {string|null|undefined} v UUID.
 * @returns {void}
 */
export function setFirst(map, k, v) {
  if (v && !map.has(k)) map.set(k, v);
}

/**
 * Registers an arm5e-compendia Virtue/Flaw or Ability under its name ("Reckless - Major") and, when its
 * `indexKey` begins that name, under the `indexKey` too ("reckless"). Other `indexKey`s are upstream slips
 * (its "Rebellious - Major" has "higher-purpose") and are ignored. An Item named apart from its write-up
 * ("(Faerie) Summoning", printed as "Summoning") is also registered under the printed name's key, from
 * `flags["arm5e-books"].key`: for its own book only, unless its name begins with the printed one ("Ceremony -
 * Minor", which makes a bare "Ceremony" in another book as unsure as any sized pair).
 *
 * @param {ItemTargets} t The targets.
 * @param {"vf"|"ability"} kind Name space to register in.
 * @param {import("../types.js").CompendiaDoc} d The arm5e-compendia document.
 * @param {string|null|undefined} book Id of the book the document belongs to, if any.
 * @param {string|null|undefined} [templateBook] The same for the document's template ("Puissant (Art)"), when
 *   less is sure of it: a book known only from the document's `source` ranks an exact name, not every name
 *   its placeholder fits ("(Type) Controlling" would take Hedge Magic's "Affinity with Controlling").
 * @returns {void}
 */
export function compendiaName(t, kind, d, book, templateBook = book) {
  const own = indexKey(d.name.replace(/\*+$/, ""));
  const candidate = {
    uuid: compendiaUuid(d),
    book: book ?? null,
    de: d.system.source === DE_SOURCE,
    item: d.name,
  };
  t.name(kind, own, candidate, d.name, templateBook ?? null);
  const key = d.system.indexKey;
  if (key && key !== own && own.startsWith(key)) t.name(kind, key, candidate);
  const printed = d.flags?.[MODULE_SCOPE]?.key;
  if (printed && printed !== own && printed !== key)
    t.name(kind, printed, {
      ...candidate,
      ownOnly: !own.startsWith(printed),
    });
}

/**
 * Registers the Item of a write-up under the write-up's name, for that book only: a mention of the name in
 * the book means the thing the book writes up, whichever book the Item is filed under ("Ceremony" in
 * Realms of Power: Faerie is the Minor Virtue, whose Item has Ancient Magic as its source).
 *
 * @param {ItemTargets} t The targets.
 * @param {"vf"|"ability"} kind Name space to register in.
 * @param {import("../types.js").KindRecord} r The write-up.
 * @param {import("../types.js").CompendiaDoc|null} d Its arm5e-compendia Item, if any.
 * @returns {void}
 */
export function writeUpName(t, kind, r, d) {
  if (!d) return;
  t.name(kind, r.indexKey, {
    uuid: compendiaUuid(d),
    book: r.book,
    de: d.system.source === DE_SOURCE,
    item: d.name,
    ownOnly: true,
  });
}

/**
 * The template an Item name with one placeholder stands for: "Puissant (Art)" -> `{re: /^puissant-(.+)$/,
 * fits}`, matched against index keys ("puissant-ignem"), with `fits` checking what was captured. Names
 * with no placeholder or several get no template, nor does "(Area) Lore" and the like, since "<anything>
 * Lore" is as often a Realm, Organisation or other Lore.
 *
 * @param {string} name Item name as written; trailing asterisks are ignored.
 * @returns {{re: RegExp, fits: (key: string) => boolean}|null} The template, or null.
 */
export function template(name) {
  const parts = name
    .replace(/\*+$/, "")
    .trim()
    .split(/(\([^)]*\))/);
  const word = (p) => p.slice(1, -1).trim().toLowerCase();
  const placeholders = parts.filter(
    (p, i) => i % 2 && PLACEHOLDER.test(word(p)),
  );
  if (placeholders.length !== 1) return null;
  const re = new RegExp(
    `^${parts
      .map((p, i) =>
        i % 2 && PLACEHOLDER.test(word(p)) ? "(.+)" : indexKey(p),
      )
      .filter(Boolean)
      .join("-")}$`,
  );
  if (re.source === "^(.+)-lore$") return null;
  return { re, fits: FITS[word(placeholders[0])] ?? (() => true) };
}

/**
 * @typedef {object} Candidate
 * @property {string} uuid The Item's UUID.
 * @property {string|null} book Id of the book the Item was written up from or matched to, if any.
 * @property {boolean} [de] From the Definitive Edition.
 * @property {string} [item] The Item's name, to tell different Items under one key apart.
 * @property {boolean} [ownOnly] The Item answers to this name in its own `book` only: elsewhere the name
 *   means the Item that has it ("Summoning" is "(Faerie) Summoning" in Realms of Power: Faerie alone).
 * @property {string} [technique] Spells: Technique code.
 * @property {string} [form] Spells: Form code.
 * @property {number|null} [level] Spells: level.
 * @property {boolean} [general] Spells: a General spell.
 */

/**
 * @typedef {object} Definition
 * @property {string} kind "spell", "baseEffect", "virtue", "flaw", "ability", "book" or "device".
 * @property {string} name The Item's name.
 * @property {string} uuid The Item's UUID.
 * @property {string|null} anchor The heading the write-up sits under, or null for a write-up on a line.
 * @property {number} line 1-based line of the write-up.
 */

/**
 * Link targets for the journals: write-ups (definitions) per book, and the names Items can be mentioned by.
 *
 * When several Items answer a name, the one linked from a book is ranked:
 * 1. the book's own (the Item written up from it, or matched to it);
 * 2. the Definitive Edition's;
 * 3. the others.
 * Equal ranks go to the first registered (`KINDS` order, then each kind's registration order). Names
 * can also match a placeholder template ("Puissant (Art)" answers "Puissant Ignem"). Virtue/Flaw and
 * Ability names whose best candidates are different Items ("Driven": Driven (Major) or Driven (Minor))
 * stay unlinked.
 */
export class ItemTargets {
  #books;
  #definitions = new Map();
  #named = { spell: new Map(), vf: new Map(), ability: new Map() };
  #templates = { spell: [], vf: [], ability: [] };
  /**
   * What the journal renderer linked, and how (`{book, how, kind, name, uuid, …}`), for the item-link
   * report. Filled by `journal/render.js`, not by this class.
   *
   * @type {object[]}
   */
  log = [];

  /**
   * @param {Map<string, import("../types.js").Book>} books Book id -> book.
   */
  constructor(books) {
    this.#books = books;
  }

  /**
   * Records a write-up of an Item in a book. Ignored without a UUID; the same Item at the same place is
   * kept once (a Virtue that comes in two sizes shares a heading and an Item).
   *
   * @param {string} book Book id.
   * @param {Definition} def The write-up; `uuid` may be missing.
   * @returns {void}
   */
  define(book, def) {
    if (!def.uuid) return;
    if (!this.#definitions.has(book)) this.#definitions.set(book, []);
    const list = this.#definitions.get(book);
    if (
      !list.some(
        (d) =>
          d.uuid === def.uuid && d.line === def.line && d.anchor === def.anchor,
      )
    )
      list.push(def);
  }

  /**
   * Registers a name an Item can be mentioned by. Ignored without a UUID or key.
   *
   * @param {"spell"|"vf"|"ability"} kind Name space.
   * @param {string} key Index key of the name.
   * @param {Candidate} candidate The Item.
   * @param {string|null} [name=null] The Item's name as written: a placeholder in it ("Puissant (Art)")
   *   also registers a template ("Puissant Ignem").
   * @param {string|null} [templateBook] The Item's book for the template, when it differs from the
   *   candidate's.
   * @returns {void}
   */
  name(kind, key, candidate, name = null, templateBook = candidate.book) {
    if (!candidate.uuid || !key) return;
    const map = this.#named[kind];
    const k = kind === "spell" ? key : andless(key);
    if (!map.has(k)) map.set(k, []);
    map.get(k).push(candidate);
    const tpl = name && template(name);
    if (tpl)
      this.#templates[kind].push({
        ...tpl,
        candidate: { ...candidate, book: templateBook },
      });
  }

  /**
   * Shorthand for `name("spell", key, candidate)`.
   *
   * @param {string} key Index key of the spell's name.
   * @param {Candidate} candidate The Item.
   * @returns {void}
   */
  spell(key, candidate) {
    this.name("spell", key, candidate);
  }

  /**
   * The Item write-ups in a book.
   *
   * @param {string} book Book id.
   * @returns {Definition[]} The write-ups, in registration order.
   */
  definitions(book) {
    return this.#definitions.get(book) ?? [];
  }

  /**
   * The Item written up under a heading of a book whose name is `label`, for a book link such as
   * "[Pilum of Fire](#pilum-of-fire)": the link goes to the spell, not its heading.
   *
   * @param {string} book Book id.
   * @param {string|null} anchor Heading anchor.
   * @param {string|null} label Link text.
   * @returns {string|null} The Item's UUID, or null.
   */
  atHeading(book, anchor, label) {
    if (!anchor || !label) return null;
    return (
      this.definitions(book).find(
        (d) => d.anchor === anchor && headingNames(label, d.name),
      )?.uuid ?? null
    );
  }

  /**
   * Whether mentions are linked in a book: only in 5th edition books (Core Rules and 5th Edition folders).
   *
   * @param {string} book Book id.
   * @returns {boolean} True to link mentions.
   */
  mentionsIn(book) {
    return MENTION_EDITIONS.has(this.#books.get(book)?.folder);
  }

  /**
   * Rank of a candidate linked from `book`, lower first: 0 the book's own, 1 the Definitive Edition's,
   * 2 the others.
   *
   * @param {string} book Book id.
   * @param {Candidate} c Candidate.
   * @returns {number} The rank.
   */
  #rank(book, c) {
    if (c.book === book) return 0;
    return c.de ? 1 : 2;
  }

  /**
   * The UUID of the best-ranked candidate; a stable sort, so the first registered wins a tie.
   *
   * @param {string} book Book id.
   * @param {Candidate[]|undefined} list Candidates.
   * @returns {string|null} The UUID, or null for no candidates.
   */
  #best(book, list) {
    if (!list?.length) return null;
    return [...list].sort(
      (a, b) => this.#rank(book, a) - this.#rank(book, b),
    )[0].uuid;
  }

  /**
   * The spell a book means by a name. With Arts printed beside the name ("Pilum of Fire (CrIg 20)"), the
   * candidates must have the same Technique and Form, and the same level (when both give one) unless one
   * of them is General: a General spell is printed at whatever level the character knows it, and
   * arm5e-compendia doesn't always mark a spell General (its Aegis of the Hearth is level 30), so one
   * candidate saying so is enough.
   *
   * @param {string} book Book id.
   * @param {string} name Spell name as printed.
   * @param {{technique: string, form: string, level?: number|null}|null} [arts=null] Arts and level
   *   printed with the name.
   * @returns {string|null} The spell's UUID, or null.
   */
  resolveSpell(book, name, arts = null) {
    let list = this.#named.spell.get(indexKey(name));
    if (!list) return null;
    if (arts) {
      list = list.filter(
        (c) => c.technique === arts.technique && c.form === arts.form,
      );
      const general = list.some((c) => c.general);
      if (!general)
        list = list.filter(
          (c) =>
            arts.level == null ||
            c.level == null ||
            Number(c.level) === Number(arts.level),
        );
    }
    return this.#best(book, list);
  }

  /**
   * A Virtue/Flaw or Ability by name: by exact index key, else by the placeholder templates it fits.
   * Ambiguous names stay unlinked.
   *
   * @param {"vf"|"ability"} kind Name space.
   * @param {string} book Book id.
   * @param {string} name Name as printed; trailing asterisks are ignored.
   * @returns {string|null} The Item's UUID, or null.
   */
  resolveNamed(kind, book, name) {
    const key = indexKey(name.replace(/\*+$/, ""));
    if (!key) return null;
    const exact = this.#named[kind]
      .get(andless(key))
      ?.filter((c) => !c.ownOnly || c.book === book);
    if (exact?.length) return this.#unambiguous(book, exact);
    const fits = this.#templates[kind].filter((x) => {
      const m = key.match(x.re);
      return m && x.fits(m[1]);
    });
    return this.#unambiguous(
      book,
      fits.map((x) => x.candidate),
    );
  }

  /**
   * The best candidate's UUID, unless the candidates of its rank are differently named Items ("Driven":
   * Driven (Major) or Driven (Minor)).
   *
   * @param {string} book Book id.
   * @param {Candidate[]} list Candidates.
   * @returns {string|null} The UUID, or null.
   */
  #unambiguous(book, list) {
    const uuid = this.#best(book, list);
    if (!uuid) return null;
    const top = this.#rank(
      book,
      list.find((c) => c.uuid === uuid),
    );
    const names = new Set(
      list
        .filter((c) => this.#rank(book, c) === top)
        .map((c) => indexKey(c.item ?? "")),
    );
    return names.size === 1 ? uuid : null;
  }
}

/**
 * Index key ignoring apostrophes and asterisks ("Wizard’s Communion" = "Wizard's Communion").
 *
 * @param {*} s Name.
 * @returns {string} The key.
 */
/**
 * An index key without "and": "&" and "and" are the same name ("Civil & Canon Law").
 *
 * @param {string} key An index key.
 * @returns {string} The key without its "and"s; a key without one is returned as it is.
 */
const andless = (key) =>
  /(^|-)and(-|$)/.test(key)
    ? key
        .replace(/(^|-)and(?=-|$)/g, "$1")
        .replace(/-+/g, "-")
        .replace(/^-|-$/g, "")
    : key;

const looseKey = (s) =>
  indexKey(String(s).replace(/[’']/g, "").replace(/\*+/g, ""));

/**
 * Whether a heading is the write-up heading of an Item: the same name, or one extends the other by whole
 * words ("Mythic Blood (Minor)" for "Mythic Blood"). Apostrophes and asterisks are ignored.
 *
 * @param {string} heading Heading text.
 * @param {string} name Item name.
 * @returns {boolean} True when the heading names the Item.
 */
export function headingNames(heading, name) {
  const h = looseKey(heading),
    n = looseKey(name);
  return !!n && (h === n || h.startsWith(`${n}-`) || n.startsWith(`${h}-`));
}
