/**
 * Shared JSDoc type definitions for the build tools. This module has no runtime code;
 * other files refer to these types with `import("../types.js").Name`.
 *
 * @module types
 */

/**
 * One book from `config/books.json`, with the file's `defaults` merged in by `loadConfig`.
 *
 * @typedef {object} Book
 * @property {string} id Stable book id, used in Foundry IDs, links and `config/modules.json`.
 * @property {string} file Markdown path, relative to the `books/` submodule.
 * @property {string} title The book's title; also the JournalEntry name.
 * @property {string|null} source Key of `ARM5E.generic.sourcesTypes` in the arm5e system, if it has one.
 * @property {string} folder Edition folder, e.g. "Core Rules", "5th Edition", "4th Edition".
 * @property {boolean} enabled Whether the book is converted and shipped.
 * @property {{chapterLevel: number, sectionLevel: number|null}} split Heading levels that start a page and an indented sub-page.
 * @property {{sections: string[], drop: string[]}} frontMatter Front-matter sections gathered into the Summary page, and those dropped.
 * @property {string[]} [aliases] Other titles the book is cited by.
 * @property {string} [notes] Free-form notes for maintainers.
 */

/**
 * `config/books.json` after `loadConfig`.
 *
 * @typedef {object} BooksConfig
 * @property {string[]} folders Edition folders, in sidebar order.
 * @property {string[]} externalTitles Titles of books outside the collection; citations of them are unlinked.
 * @property {Object<string, string[]>} fallbacks Book id -> book ids to fall back to when it isn't installed.
 * @property {{split: object, frontMatter: object}} defaults Defaults merged into each book's `split` and `frontMatter`.
 * @property {Book[]} books Every book, enabled or not.
 */

/**
 * One Foundry module from `config/modules.json`.
 *
 * @typedef {object} ModuleDef
 * @property {string} id Foundry package id, e.g. "arm5e-books-core".
 * @property {string} title Package title.
 * @property {string} folder Sidebar folder the module's packs go in.
 * @property {string[]} books Ids of the books the module ships.
 */

/**
 * `config/modules.json`.
 *
 * @typedef {object} ModulesConfig
 * @property {string} version Version stamped on every module.
 * @property {string} packFolder Top-level compendium sidebar folder.
 * @property {ModuleDef[]} modules Every module to build.
 */

/**
 * Hand-made fixes from `config/corrections.json`, keyed `"<book>|<indexKey>"` unless noted.
 *
 * @typedef {object} Corrections
 * @property {Object<string, string>} [virtueKind] "virtue" or "flaw" where the book doesn't say.
 * @property {Object<string, string>} [abilityCategory] Ability category where the book doesn't say.
 * @property {Object<string, string>} [guidelineTechnique] Technique for a guideline section, keyed `"<book>|<section>"`.
 * @property {Object<string, Array<[number, number]>>} [itemEffects] Book id -> line ranges that hold enchanted-item effects, not spells.
 */

/**
 * Fields every extracted or curated record has.
 *
 * @typedef {object} KindRecord
 * @property {string} kind Record kind, e.g. "spell", "virtue", "flaw", "ability", "baseEffect".
 * @property {string} name Name as printed.
 * @property {string} indexKey Normalised name (see `indexKey` in kinds/arm5e.js), used to match records across books.
 * @property {string} book Id of the book it comes from.
 * @property {string|null} source arm5e source key of that book.
 * @property {string|null} anchor Slug of the heading it sits under.
 * @property {string|null} page Printed page number, from the nearest page marker above it.
 * @property {number} line 1-based line in the book's Markdown file.
 * @property {string[]} [issues] Problems found while parsing; the reports list them.
 * @property {string[]} [notes] How a field was decided (corrections, precedence) when not read from the text.
 */

/**
 * A spell (or a spell found in a stat block) from `kinds/spells/extract.js`. `kind` is "spell", or "effect"
 * for an effect block (a power or enchantment) that is parsed like a spell but isn't one.
 *
 * @typedef {KindRecord & {
 *   technique: string|null, form: string|null, requisites: string[], level: number|null, general: boolean,
 *   ritual: boolean, range: object, duration: object, target: object, baseLine: string|null, penText: string|null,
 *   baseLevel: number|null, modifiers: object[], complexity: number, targetSize: number, description: string,
 *   reprintOf: {title: string, page: string|null, book?: string}|null, fromStatBlock?: boolean,
 *   revisedBy?: {book: string, page: string|null, anchor: string|null}, printed?: object, printedIssues?: string[]
 * }} SpellRecord
 */

/**
 * A base-effect guideline from `kinds/guidelines/extract.js`.
 *
 * @typedef {KindRecord & {
 *   technique: string|null, form: string|null, level: number, general: boolean, generic: boolean|null,
 *   section: string|null, order: number, unlabelled: boolean, supersededBy?: string, duplicate?: boolean
 * }} GuidelineRecord
 */

/**
 * A Virtue or Flaw from `kinds/virtues/extract.js` (`kind` is "virtue" or "flaw", or null if undecided).
 *
 * @typedef {KindRecord & {
 *   impact: string, typeText: string, type: string, tainted: boolean, description: string,
 *   revisedBy?: object, printed?: object
 * }} VirtueRecord
 */

/**
 * An Ability from `kinds/abilities/extract.js`.
 *
 * @typedef {KindRecord & {
 *   category: string|null, categoryText: string|null, asterisked: boolean, accelerated: boolean,
 *   fromVirtue: boolean, specialties: string, description: string, grantedBy?: object,
 *   revisedBy?: object, printed?: object
 * }} AbilityRecord
 */

/**
 * What `extractRecords` returns.
 *
 * @typedef {object} ExtractResult
 * @property {KindRecord[]} records Every record from every matching book, after corrections and precedence.
 * @property {Array<{book: Book, count: number, issues: number, unnamed: number, effects: number}>} perBook Per-book counts for the reports.
 * @property {object|null} resolved What the kind's precedence step returned (counts; spells also list `unlinked`
 *   reprints), or null without one.
 */

/**
 * How an extractable kind reads the books.
 *
 * @typedef {object} KindSource
 * @property {(book: Book, src: string, md: import("markdown-it").default) => object} extract Parses one book;
 *   returns `{[kind.name]: records, unnamed: [], effects?: []}`.
 * @property {string[]} editions Edition folders the kind is extracted from.
 * @property {(records: KindRecord[], corrections: Corrections) => void} [correct] Applies `config/corrections.json` in place.
 * @property {(records: KindRecord[], cfg: BooksConfig, helpers: {locate: Function}) => object} [precedence]
 *   Settles fields across books (the Definitive Edition wins) in place; returns counts.
 */

/**
 * The inputs to `Kind.plan`.
 *
 * @typedef {object} PlanContext
 * @property {BooksConfig} cfg Books config.
 * @property {import("markdown-it").default} md Markdown parser.
 * @property {string} compendiaDir arm5e-compendia checkout; may not exist.
 * @property {Object<string, KindPlan>} plans Plans of the kinds planned so far (earlier in `KINDS`).
 */

/**
 * What a kind found: the write-ups in the books and the arm5e-compendia Items they are. Every plan has
 * `records` and `docs`; kinds add their own fields (spells/virtues/abilities: `matches` and `itemOf`;
 * guidelines: `matchOf`).
 *
 * @typedef {object} KindPlan
 * @property {KindRecord[]} records Every record of the kind (none for the kinds read from arm5e-compendia: library, enchanted).
 * @property {CompendiaDoc[]} docs The kind's arm5e-compendia documents (empty without a checkout).
 * @property {Map<CompendiaDoc, KindRecord>} [matches] arm5e-compendia document -> the record it is, for the
 *   documents arm5e-compendia had before the books' Items joined it.
 * @property {(record: KindRecord) => CompendiaDoc|null} [itemOf] Record -> its arm5e-compendia Item (see
 *   `itemResolver` in kinds/compendia.js).
 * @property {(doc: CompendiaDoc, strict?: boolean) => string|null} [bookOf] Item -> id of the book it belongs to (see `bookResolver` in
 *   kinds/compendia.js).
 * @property {Map<KindRecord, CompendiaDoc>} [disagreeing] Spells, Virtues and Flaws: write-ups left without a link
 *   because they state other rules than the arm5e-compendia Item of their name -> that Item.
 * @property {Map<KindRecord, {doc: CompendiaDoc, differs?: string}>} [matchOf] Guidelines only: record -> its arm5e-compendia base effect.
 */

/**
 * One Item kind. Each `kinds/<name>/index.js` default-exports one; `kinds/registry.js` lists them in planning order.
 *
 * @typedef {object} Kind
 * @property {string} name Kind name; also the key of its plan.
 * @property {KindSource} [source] How it is extracted from the books (absent for the kinds read from
 *   arm5e-compendia: library, enchanted).
 * @property {(ctx: PlanContext) => KindPlan} plan Finds the arm5e-compendia Item of each write-up; logs a one-line summary.
 * @property {(targets: import("./kinds/targets.js").ItemTargets, plan: KindPlan) => void} registerTargets
 *   Registers the kind's arm5e-compendia Items as link targets for the journals.
 * @property {(input: {records: KindRecord[], perBook: object[], compendia: string|null, cfg: BooksConfig, resolved: object|null}) => string} [report]
 *   Markdown report for `tools/extract.js`.
 */

/**
 * An arm5e-compendia document, as read from its `unpacked/<pack>` JSON, with a non-enumerable `pack`.
 *
 * @typedef {object & {_id: string, name: string, type: string, system: object, pack: string}} CompendiaDoc
 */

/**
 * A Foundry document in the foundryvtt-cli unpacked format (`_id`, `_key`, …).
 *
 * @typedef {object & {_id: string, name: string, _key: string}} FoundryDoc
 */

/**
 * One row of the pack table in `module/packs.js`.
 *
 * @typedef {object} PackDef
 * @property {string} name Pack name (its directory under `packs/`).
 * @property {"JournalEntry"} type Document type.
 * @property {string|null} title Label suffix after the module's label; null for the journals.
 * @property {string} banner Banner colour (`assets/banner-<colour>.png`).
 */

/**
 * Everything `convertBook` and `buildModule` need besides the book.
 *
 * @typedef {object} ConvertContext
 * @property {import("markdown-it").default} [md] Markdown parser (one is made if absent).
 * @property {import("./journal/links.js").LinkIndex} [index] Anchors of every book; without it links aren't rewritten.
 * @property {Map<string, import("./lib/parse.js").ParsedBook>} [parsed] Book id -> `parseBook` result, to avoid parsing twice.
 * @property {Function} [vfList] Virtue/Flaw list linker from `kinds/virtues/list-links.js`.
 * @property {import("./kinds/targets.js").ItemTargets} [items] Link targets for Items.
 * @property {Object<string, KindPlan>} [plans] Build only: every kind's plan.
 * @property {import("./module/build-module.js").BuildState} [state] Build only: what has been linked so far.
 * @property {string|null} [repo] Build only: GitHub repository ("owner/name") the modules are released from.
 */

export {};
