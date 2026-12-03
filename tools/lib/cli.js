/**
 * Command-line helpers shared by the tools' CLIs: a small `--flag value` argument parser and a check for
 * whether a module is the script being run.
 *
 * @module lib/cli
 */
import path from "node:path";
import { fileURLToPath } from "node:url";

/**
 * Whether the module at `url` is the script Node was started with (not imported by another).
 *
 * @param {string} url The module's `import.meta.url`.
 * @returns {boolean} True when it is `process.argv[1]`.
 */
export const isMain = (url) => process.argv[1] === fileURLToPath(url);

/**
 * Parses `--name value` style arguments against an option spec.
 *
 * Each key of `options` is a flag name (`--<name>`); its spec has:
 * - `type`: "path" (the value is resolved against the current directory), "list" (repeatable; values
 *   collect in an array), "flag" (takes no value; sets `true`), or anything else / absent for a plain
 *   string;
 * - `key`: the property name in the result, if not the flag name (e.g. `--book` collected as `books`);
 * - `default`: the value when the flag is absent, used as given (a "path" default is not resolved).
 *   Without one: `[]` for "list", `false` for "flag", `null` otherwise.
 *
 * Bare arguments (not starting with `--`) fill the `positional` names in order; a positional left out is
 * absent from the result, not null. There is no `--name=value` form.
 *
 * @param {string[]} argv Arguments, usually `process.argv.slice(2)`.
 * @param {Object<string, {type?: string, key?: string, default?: *}>} options Option spec, keyed by flag name.
 * @param {object} [settings]
 * @param {string[]} [settings.positional] Result keys for bare arguments, in order.
 * @param {string|null} [settings.usage] Usage line appended to the error message.
 * @returns {Object<string, *>} Parsed values, keyed by `key` or flag name, and by positional name.
 * @throws {Error} On an unknown `--flag`, a flag missing its value, or a bare argument when no positional is left
 *   to fill.
 */
export function parseArgs(
  argv,
  options,
  { positional = [], usage = null } = {},
) {
  const args = {};
  for (const [flag, o] of Object.entries(options)) {
    args[o.key ?? flag] =
      o.default ?? (o.type === "list" ? [] : o.type === "flag" ? false : null);
  }
  const rest = [...positional];
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    const o = a.startsWith("--") ? options[a.slice(2)] : null;
    if (!o) {
      if (!a.startsWith("--") && rest.length) {
        args[rest.shift()] = a;
        continue;
      }
      throw new Error(
        `Unknown argument: ${a}${usage ? `\nUsage: ${usage}` : ""}`,
      );
    }
    const key = o.key ?? a.slice(2);
    if (o.type === "flag") {
      args[key] = true;
      continue;
    }
    const raw = argv[++i];
    if (raw === undefined || raw.startsWith("--"))
      throw new Error(
        `Missing value for ${a}${usage ? `\nUsage: ${usage}` : ""}`,
      );
    const value = o.type === "path" ? path.resolve(raw) : raw;
    if (o.type === "list") args[key].push(value);
    else args[key] = value;
  }
  return args;
}
