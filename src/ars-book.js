/**
 * The `@ArsBook` enricher: links between the books, whichever module holds each book. Runs inside Foundry VTT.
 *
 * Syntax (the label in braces is optional):
 * - `@ArsBook[<book>]{Label}`: the book (its JournalEntry).
 * - `@ArsBook[<book>.<pageId>]{Label}`: a page of it.
 * - `@ArsBook[<book>.<pageId>#<heading> p=41]{Label}`: a heading on that page, on printed page 41.
 * - `... alt=<book>.<pageId>#<heading>`: a book to fall back to (ArM5 and the Definitive Edition).
 *
 * The converter writes these instead of `@UUID` links because a UUID names the module, and books are grouped
 * into modules separately. Each module lists its books in its module.json (`flags["arm5e-books"].books`), so
 * the link is resolved when the page is shown:
 * - book installed: a normal Foundry content link (a click opens the page and scrolls to the heading);
 * - not installed, but the fallback is: a link to the fallback, with a tooltip saying so;
 * - neither: plain text (the label, else the book title and printed page), with a tooltip citing book and
 *   printed page and saying whether the book is not installed or its page was not found.
 *
 * @module src/ars-book
 */

/**
 * A parsed link target.
 *
 * @typedef {object} ArsBookTarget
 * @property {string} book Book id.
 * @property {string|null} page JournalEntryPage id, or null for the whole book.
 * @property {string|null} anchor Heading slug to scroll to, or null.
 */

/**
 * The enabled books, built from `config/books.json` by `tools/module/bundle.js`: book id -> title, arm5e
 * source key and JournalEntry id.
 *
 * @typedef {{books: Object<string, {title: string, source: string|null, entry: string}>}} ArsBookCatalog
 */

const ENRICHER_ID = "arm5e-books-ars-book";
const FLAG = "arm5e-books";
/**
 * Matches a link target: a book id, optionally `.` and a 16-character page id, optionally `#` and a heading
 * slug, e.g. "core.AbCdEfGhIjKlMnOp#pilum-of-fire".
 */
const TARGET = /^([^.#\s]+)(?:\.([A-Za-z0-9]{16}))?(?:#(\S+))?$/;

/** Resolves and renders `@ArsBook` links. */
export class ArsBook {
  /**
   * The book catalog, set by `register`.
   *
   * @type {ArsBookCatalog}
   */
  static catalog = { books: {} };
  static #installed = null;

  /**
   * Stores the catalog and registers the enricher with Foundry (once).
   *
   * @param {ArsBookCatalog} catalog The bundle's book catalog.
   */
  static register(catalog) {
    ArsBook.catalog = catalog;
    const enrichers = CONFIG.TextEditor.enrichers;
    if (enrichers.some((e) => e.id === ENRICHER_ID)) return;
    enrichers.push({
      id: ENRICHER_ID,
      pattern: /@ArsBook\[([^\]]+)\](?:\{([^}]+)\})?/g,
      enricher: (match) => ArsBook.#enrich(match),
    });
  }

  /**
   * Books in active modules: book id -> the module and journal pack that hold it. The first active module that
   * lists a book wins. Modules can't change without a reload, so this is cached.
   *
   * @type {Map<string, {module: string, pack: string}>}
   */
  static get installed() {
    if (!ArsBook.#installed) {
      ArsBook.#installed = new Map();
      for (const module of game.modules) {
        const flags = module.active && module.flags?.[FLAG];
        if (!flags?.books) continue;
        for (const book of flags.books) {
          if (!ArsBook.#installed.has(book))
            ArsBook.#installed.set(book, {
              module: module.id,
              pack: flags.pack ?? "books",
            });
        }
      }
    }
    return ArsBook.#installed;
  }

  /**
   * Parses the text between the brackets: a target, then space-separated `key=value` options (`p`, `alt`).
   *
   * @param {string} raw Text inside the brackets.
   * @returns {{target: ArsBookTarget|null, printed: string|null, alt: ArsBookTarget|null}} The target, the
   *   printed page from `p=`, and the fallback target from `alt=`.
   */
  static parse(raw) {
    const [first, ...rest] = raw.trim().split(/\s+/);
    const options = Object.fromEntries(rest.map((part) => part.split("=")));
    return {
      target: ArsBook.#target(first),
      printed: options.p ?? null,
      alt: options.alt ? ArsBook.#target(options.alt) : null,
    };
  }

  /**
   * Parses one target (see `TARGET`).
   *
   * @param {string|undefined} text Target text.
   * @returns {ArsBookTarget|null} The target, or null when it doesn't parse.
   */
  static #target(text) {
    const m = text?.match(TARGET);
    return m ? { book: m[1], page: m[2] ?? null, anchor: m[3] ?? null } : null;
  }

  /**
   * UUID of a target in an installed module, without the heading.
   *
   * @param {ArsBookTarget|null} target Target to look up.
   * @returns {string|null} The JournalEntry or JournalEntryPage UUID, or null when the book isn't installed or
   *   isn't in the catalog.
   */
  static uuid(target) {
    const where = target && ArsBook.installed.get(target.book);
    const entry = target && ArsBook.catalog.books[target.book]?.entry;
    if (!where || !entry) return null;
    const page = target.page ? `.JournalEntryPage.${target.page}` : "";
    return `Compendium.${where.module}.${where.pack}.JournalEntry.${entry}${page}`;
  }

  /**
   * Title of a book in the catalog.
   *
   * @param {string} book Book id.
   * @returns {string} The title, or the id when the catalog doesn't have it.
   */
  static title(book) {
    return ArsBook.catalog.books[book]?.title ?? book;
  }

  /**
   * Builds the element for one match: a content link to the target, else to the fallback, else a plain-text
   * citation (see the module description). "Not found" in the tooltip means a book was installed but
   * `fromUuid` found no document for its UUID.
   *
   * @param {RegExpMatchArray} match Enricher match: `[1]` the bracket text, `[2]` the label, if any.
   * @returns {Promise<HTMLElement>} An anchor, or a span with the `unavailable` class.
   */
  static async #enrich(match) {
    const { target, printed, alt } = ArsBook.parse(match[1]);
    const label = match[2] ?? null;
    let missing = false;

    for (const t of [target, alt]) {
      const uuid = ArsBook.uuid(t);
      if (!uuid) continue;
      const doc = await fromUuid(uuid);
      if (!doc) {
        missing = true;
        continue;
      }
      const a = doc.toAnchor({
        name: label ?? undefined,
        dataset: { hash: t.anchor ?? undefined },
      });
      if (t !== target) {
        a.classList.add("ars-book-fallback");
        a.dataset.tooltip = `${ArsBook.title(target.book)} isn't installed: showing ${ArsBook.title(t.book)}`;
      }
      return a;
    }

    const cite = [ArsBook.title(target?.book), printed ? `p. ${printed}` : null]
      .filter(Boolean)
      .join(", ");
    const span = document.createElement("span");
    span.classList.add("ars-book-ref", "unavailable");
    span.dataset.tooltip = `${cite} (${missing ? "not found" : "not installed"})`;
    span.textContent = label ?? cite;
    return span;
  }
}
