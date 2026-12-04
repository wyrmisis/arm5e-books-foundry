/**
 * The list of Item kinds, and the passes that run over all of them: extraction by name, finding each
 * write-up's arm5e-compendia Item, and registering those Items as link targets for the journals.
 *
 * @module kinds/registry
 */
import { extractRecords } from "./extract.js";
import { ItemTargets } from "./targets.js";
import spells from "./spells/index.js";
import guidelines from "./guidelines/index.js";
import virtues from "./virtues/index.js";
import abilities from "./abilities/index.js";
import { library, enchanted } from "./written-up.js";

/**
 * Every Item kind. The order is load-bearing: `planKinds` plans them in this order (a kind's `plan` can
 * read the plans made before it through `ctx.plans`), and `itemTargets` registers link targets in this
 * order, which is how `ItemTargets` breaks ties between equally ranked candidates.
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
 * Builds the journals' Item link targets: each kind, in `KINDS` order, registers arm5e-compendia's Items.
 *
 * @param {object} input Inputs.
 * @param {import("../types.js").BooksConfig} input.cfg Books config.
 * @param {Object<string, import("../types.js").KindPlan>} input.plans Every kind's plan, from `planKinds`.
 * @returns {import("./targets.js").ItemTargets} The targets.
 */
export function itemTargets({ cfg, plans }) {
  const t = new ItemTargets(new Map(cfg.books.map((b) => [b.id, b])));
  for (const kind of KINDS) kind.registerTargets(t, plans[kind.name]);
  return t;
}
