/**
 * GitHub-compatible heading slugs, mirroring the github-slugger package. The books' internal links
 * (e.g. `#saga-speed`, `#introduction-1`) were generated with that algorithm, so it is reproduced exactly.
 *
 * @module lib/slug
 */
/**
 * Characters dropped from a slug: everything except letters, combining marks, numbers, connector
 * punctuation (`_`), spaces and hyphens. Curly quotes, colons and em dashes go, so
 * "Hermes’ Portal: Part 1" slugs to "hermes-portal-part-1".
 */
const STRIP = /[^\p{L}\p{M}\p{N}\p{Pc} -]/gu;

/**
 * Slugs one heading's text, without de-duplication: lower-cased, `STRIP` characters removed, each space
 * replaced by a hyphen.
 *
 * @param {string} text Heading text.
 * @returns {string} The slug.
 */
export function githubSlug(text) {
  return text.toLowerCase().replace(STRIP, "").replace(/ /g, "-");
}

/**
 * Stateful slugger for one document: repeated headings get `-1`, `-2`, … suffixes in document order, the
 * way GitHub renders a Markdown file.
 */
export class Slugger {
  #seen = new Map();

  /**
   * Slugs the next heading, suffixing it if the slug has been seen before in this document.
   *
   * @param {string} text Heading text.
   * @returns {string} The unique slug.
   */
  slug(text) {
    const base = githubSlug(text);
    let result = base;
    while (this.#seen.has(result)) {
      const count = this.#seen.get(base) + 1;
      this.#seen.set(base, count);
      result = `${base}-${count}`;
    }
    this.#seen.set(result, 0);
    return result;
  }
}
