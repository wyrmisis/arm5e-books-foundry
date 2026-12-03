/**
 * The list of Item kinds, and the passes that run over all of them: extraction by name, planning what to
 * ship, and registering every kind's Items as link targets for the journals.
 *
 * @module kinds/registry
 */
import { itemUuid, moduleOfBook } from "../lib/foundry.js";
import { extractRecords } from "./extract.js";
import { ItemTargets } from "./targets.js";
import spells from "./spells/index.js";
import guidelines from "./guidelines/index.js";
import virtues from "./virtues/index.js";
import abilities from "./abilities/index.js";
import library from "./library/index.js";
import enchanted from "./enchanted/index.js";

/**
 * Every Item kind. The order is load-bearing:
 * - `planKinds` plans them in this order, and a kind's `plan` can read the plans made before it through
 *   `ctx.plans` (library uses spells' and abilities');
 * - `itemTargets` registers link targets in this order, and `ItemTargets` breaks ties between equally
 *   ranked candidates by registration order.
 *
 * @type {import("../types.js").Kind[]}
 */
export const KINDS = [
  spells,
  guidelines,
  virtues,
  abilities,
  library,
  enchanted,
];
/**
 * The kinds read from the books (those with a `source`), as `tools/extract.js` offers them.
 *
 * @type {import("../types.js").Kind[]}
 */
export const EXTRACTABLE = KINDS.filter((k) => k.source);

/**
 * The extractable kind with a name.
 *
 * @param {string} name Kind name, e.g. "spells".
 * @returns {import("../types.js").Kind} The kind.
 * @throws {Error} When no extractable kind has that name.
 */
export function kindNamed(name) {
  const kind = EXTRACTABLE.find((k) => k.name === name);
  if (!kind) throw new Error(`Unknown kind: ${name}`);
  return kind;
}

/**
 * Extracts a kind by name; see `extractRecords`.
 *
 * @param {string} name Kind name.
 * @param {import("../types.js").BooksConfig} cfg Books config.
 * @param {import("markdown-it").default} md Markdown parser.
 * @param {string[]} [only=[]] Book ids to extract instead of the enabled books.
 * @returns {import("../types.js").ExtractResult} Records, per-book counts and the precedence result.
 * @throws {Error} When no extractable kind has that name.
 */
export function extractKind(name, cfg, md, only = []) {
  return extractRecords(kindNamed(name), cfg, md, only);
}

/**
 * Plans every kind, in `KINDS` order; each sees the plans made so far as `ctx.plans`.
 *
 * @param {Omit<import("../types.js").PlanContext, "plans">} ctx Plan inputs.
 * @returns {Object<string, import("../types.js").KindPlan>} Kind name -> plan.
 */
export function planKinds(ctx) {
  const plans = {};
  for (const kind of KINDS) plans[kind.name] = kind.plan({ ...ctx, plans });
  return plans;
}

/**
 * Builds the journals' Item link targets: each kind, in `KINDS` order, registers its Items, with UUIDs in
 * our modules built from the kind's `pack` and the module that ships the book.
 *
 * @param {object} input Inputs.
 * @param {import("../types.js").ModulesConfig} input.modules Modules config.
 * @param {import("../types.js").BooksConfig} input.cfg Books config.
 * @param {Object<string, import("../types.js").KindPlan>} input.plans Every kind's plan, from `planKinds`.
 * @returns {import("./targets.js").ItemTargets} The targets.
 */
export function itemTargets({ modules, cfg, plans }) {
  const moduleOf = moduleOfBook(modules);
  const ours = (pack, book, id) =>
    moduleOf.has(book) ? itemUuid(moduleOf.get(book), pack, id) : null;
  const t = new ItemTargets(moduleOf, new Map(cfg.books.map((b) => [b.id, b])));
  for (const kind of KINDS)
    kind.registerTargets(t, plans[kind.name], (book, id) =>
      ours(kind.pack, book, id),
    );
  return t;
}
