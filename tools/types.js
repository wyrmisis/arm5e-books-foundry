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
 * @property {Object<string, {key: string, option?: string}>} [abilityKey] arm5e ability key/option to use.
 * @property {Object<string, string>} [guidelineTechnique] Technique for a guideline section, keyed `"<book>|<section>"`.
 * @property {Object<string, {art?: string, key?: string, option?: string}>} [librarySubject] Library topic subject -> Art or Ability.
 * @property {Object<string, Array<[number, number]>>} [itemEffects] Book id -> line ranges that hold enchanted-item effects, not spells.
 */

/**
 * Fields every extracted or curated record has.
 *
 * @typedef {object} KindRecord
 * @property {string} kind Record kind, e.g. "spell", "virtue", "flaw", "ability", "baseEffect", "library", "device".
 * @property {string} name Name as printed.
 * @property {string} indexKey Normalised name (see `indexKey` in kinds/arm5e.js), used to match records across books.
 * @property {string} book Id of the book it comes from.
 * @property {string|null} source arm5e source key of that book.
 * @property {string|null} anchor Slug of the heading it sits under.
 * @property {string|null} page Printed page number, from the nearest page marker above it.
 * @property {number} line 1-based line in the book's Markdown file.
 * @property {string[]} [issues] Problems found while parsing; shipped Items carry them as review flags.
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
 *   keyOverride?: {key: string, option?: string}, revisedBy?: object, printed?: object
 * }} AbilityRecord
 */

/**
 * A library book (summa or tractatus) from `config/library-books.json`, checked against the text.
 *
 * @typedef {KindRecord & {
 *   chapter: string|null, author: string|null, language: string|null, description: string,
 *   topics: Array<object & {resolved: object|null}>
 * }} LibraryRecord
 */

/**
 * An enchanted device from `config/enchanted-items.json`, checked against the text.
 *
 * @typedef {KindRecord & {
 *   chapter: string|null, description: string, state: string|null, quantity: number|null,
 *   material: string|null, size: string|null, effects: object[], effectText: object[]
 * }} DeviceRecord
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
 * @property {string} systemDir arm5e system install; used to check that Ability icon files exist.
 * @property {Object<string, KindPlan>} plans Plans of the kinds planned so far (earlier in `KINDS`).
 */

/**
 * What a kind ships. Every plan has `records`, `ship` and `docs`; kinds add their own fields
 * (spells/virtues/abilities: `matches`; guidelines: `matchOf`; abilities: `resolve`; virtues: `effectsFor`).
 *
 * @typedef {object} KindPlan
 * @property {KindRecord[]} records Every record of the kind.
 * @property {KindRecord[]} ship The records to ship as Items in our packs.
 * @property {CompendiaDoc[]} docs The kind's arm5e-compendia documents (empty without a checkout).
 * @property {Map<CompendiaDoc, KindRecord>} [matches] arm5e-compendia document -> the record it is.
 * @property {Map<KindRecord, {doc: CompendiaDoc, differs?: string}>} [matchOf] Guidelines only: record -> its arm5e-compendia base effect.
 * @property {(record: AbilityRecord) => {key: string, option?: string, how: string, category?: string|null, img?: string}|null} [resolve]
 *   Abilities only: the arm5e ability key/option for a record.
 * @property {(record: VirtueRecord) => object[]} [effectsFor] Virtues only: Active Effects for a Virtue/Flaw Item.
 */

/**
 * Builds the UUID of an Item in the module that ships `book`, in the kind's own pack.
 *
 * @callback OurUuid
 * @param {string} book Book id.
 * @param {string} id Item `_id`.
 * @returns {string|null} The UUID, or null when no module ships the book.
 */

/**
 * One Item kind. Each `kinds/<name>/index.js` default-exports one; `kinds/registry.js` lists them in planning order.
 *
 * @typedef {object} Kind
 * @property {string} name Kind name; also the key of its plan and of its slice of a pack.
 * @property {string} pack Name of the compendium pack its Items go in.
 * @property {KindSource} [source] How it is extracted from the books (absent for curated kinds: library, enchanted).
 * @property {(ctx: PlanContext) => KindPlan} plan Works out what to ship; logs a one-line summary.
 * @property {(targets: import("./kinds/targets.js").ItemTargets, plan: KindPlan, ours: OurUuid) => void} registerTargets
 *   Registers the kind's Items as link targets for the journals.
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
 * @property {"JournalEntry"|"Item"} type Document type.
 * @property {string|null} title Label suffix after the module's label, e.g. "Spells"; null for the journals.
 * @property {string} banner Banner colour (`assets/banner-<colour>.png`); also the base of its folder colours.
 * @property {string[]} [kinds] Item packs: the kinds whose records go in it (from each kind's `pack`).
 * @property {(slices: Object<string, KindRecord[]>, books: Book[], plans: Object<string, KindPlan>) => FoundryDoc[]} [docs]
 *   Item packs: the pack's documents (folders and Items) for one module.
 * @property {(slices: Object<string, KindRecord[]>, docs: FoundryDoc[]) => Object<string, number>} [counts]
 *   Item packs: counts for the build log.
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
 * @property {Map<string, string>} [banners] Build only: banner colour -> prepared image file.
 * @property {import("./module/build-module.js").BuildState} [state] Build only: what has been shipped and linked so far.
 */

export {};
