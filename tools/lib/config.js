/**
 * Reading and writing JSON, loading the files in `config/` (books, modules, corrections), and reading a
 * book's Markdown from the `books/` submodule.
 *
 * @module lib/config
 */
import fs from "node:fs";
import path from "node:path";
import { BOOKS_DIR, configPath } from "./paths.js";

/**
 * Reads and parses a JSON file.
 *
 * @param {string} file Path to the file.
 * @returns {*} The parsed value.
 */
export function readJson(file) {
  return JSON.parse(fs.readFileSync(file, "utf8"));
}

/**
 * Writes a value as JSON, indented two spaces, with a trailing newline.
 *
 * @param {string} file Path to write.
 * @param {*} value Value to serialise.
 */
export function writeJson(file, value) {
  fs.writeFileSync(file, `${JSON.stringify(value, null, 2)}\n`);
}

/**
 * Reads a JSON file, or returns `fallback` when the file doesn't exist.
 *
 * @param {string} file Path to the file.
 * @param {*} fallback Value to return when the file is missing.
 * @returns {*} The parsed value or `fallback`.
 */
export function readJsonIfExists(file, fallback) {
  return fs.existsSync(file) ? readJson(file) : fallback;
}

/**
 * Loads `config/books.json`, merging the file's `defaults.split` and `defaults.frontMatter` into each
 * book (a book's own settings win, key by key). The `defaults` key stays on the result.
 *
 * @param {string} [file] Path to the books config.
 * @returns {import("../types.js").BooksConfig} The config, with every book's settings resolved.
 */
export function loadConfig(file = configPath("books.json")) {
  const cfg = readJson(file);
  cfg.books = cfg.books.map((b) => ({
    ...b,
    split: { ...cfg.defaults.split, ...b.split },
    frontMatter: { ...cfg.defaults.frontMatter, ...b.frontMatter },
  }));
  return cfg;
}

/**
 * Loads `config/modules.json`.
 *
 * @param {string} [file] Path to the modules config.
 * @returns {import("../types.js").ModulesConfig} The modules config.
 */
export function loadModules(file = configPath("modules.json")) {
  return readJson(file);
}

/**
 * Loads `config/corrections.json` (hand-made fixes, keyed `"<book>|<indexKey>"`), or `{}` if it doesn't
 * exist.
 *
 * @param {string} [file] Path to the corrections file.
 * @returns {import("../types.js").Corrections} The corrections.
 */
export function loadCorrections(file = configPath("corrections.json")) {
  return readJsonIfExists(file, {});
}

/**
 * Reads a book's Markdown source from the `books/` submodule.
 *
 * @param {import("../types.js").Book} book The book; its `file` is relative to `books/`.
 * @returns {string} The Markdown.
 */
export function readBook(book) {
  return fs.readFileSync(path.join(BOOKS_DIR, book.file), "utf8");
}
