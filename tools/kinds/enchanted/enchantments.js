/**
 * Enchanted-item effects to arm5e `enchantment` effect fields. The spell extractor finds the effect blocks (a
 * spell-like block with a Penetration line, item modifiers in its Base note, a "*Final Level*" line, …):
 *
 *     ##### Movement of the Toys
 *     ReHe 20<br>
 *     Pen +0, unlimited uses/day<br>          <- penText: Penetration and uses (before or after R/D/T)
 *     R: Per, D: Diam, T: Ind<br>
 *     Enchants the wooden parts of the toys ...
 *     (Base 3, +1 Diam, +2 Group, +10 levels unlimited uses per day)
 *
 * arm5e computes an enchantment's level (`computeLevel` in the system's module/helpers/magic.js) as
 *
 *     base + Range + Duration + Target + complexity + size      (in magnitudes, see addMagnitudes)
 *     + uses per day (the effectfrequency key is the levels it adds) + Penetration / 2 (odd rounded up)
 *     + 5 if the item maintains concentration
 *     + 3 each for an environmental trigger, a linked trigger and a restriction
 *
 * The item modifiers are read from the Pen line and the Base note (`itemModifiers`); the spell part gets the
 * rest of the printed level, and `enchantmentLevel` says whether the book's own sum adds up.
 *
 * @module kinds/enchanted/enchantments
 */
import { IMPACTS } from "../arm5e.js";
import { addMagnitudes } from "../spells/extract.js";

/**
 * Uses per day -> arm5e `effectfrequency` key (`ARM5E.lab.enchantment.effectUses`), which is also the levels
 * it adds.
 */
const USES = {
  1: "0",
  2: "1",
  3: "2",
  6: "3",
  12: "4",
  24: "5",
  50: "6",
  unlimited: "10",
};
/** Numbers spelt out in uses-per-day phrases. */
const WORDS = {
  one: 1,
  once: 1,
  two: 2,
  twice: 2,
  three: 3,
  six: 6,
  twelve: 12,
  "twenty-four": 24,
  fifty: 50,
};

/** Text without HTML tags, Markdown emphasis or backslashes, whitespace collapsed. */
const strip = (s) =>
  s
    .replace(/<[^>]+>/g, "")
    .replace(/[*_\\]/g, "")
    .replace(/\s+/g, " ")
    .trim();

/**
 * Uses per day named in a phrase: "unlimited uses/day", "24 uses per day", "two uses/day", "3/day", "6 times
 * a day", "usable 6 times a day" (and the misprint "3/say").
 *
 * @param {string} text The phrase.
 * @returns {number|"unlimited"|null} The uses, "unlimited", or null if none is named.
 */
function usesIn(text) {
  const t = text.toLowerCase();
  if (/\bunlimited\b/.test(t)) return "unlimited";
  const m = t.match(
    /\b(\d+|one|once|two|twice|three|six|twelve|twenty-four|fifty)\s*(?:uses?|times)?\s*(?:\/|per|a)\s*(?:day|say)\b|\b(\d+)\s+uses?\s+per\s+day|usable\s+(\d+)\s+times\s+a\s+day/,
  );
  if (!m) return null;
  const v = m[1] ?? m[2] ?? m[3];
  return Number(v) || WORDS[v] || null;
}

/**
 * Reads the item part of an effect from its Pen line and Base note (its modifiers, split on semicolons):
 * - uses per day from the Pen line, else the Base note; a "constant" effect with none named gets 2 (its usual
 *   "2/day plus a trigger at sunrise and sunset"). A count arm5e has no choice for is an issue.
 * - Penetration from the Pen line ("Pen +12", "Pen: 0", "0 Penetration"), or from the Base note only when
 *   there is no Pen line; odd values are rounded up, as `computeLevel` does.
 * - whether the item maintains concentration;
 * - linked trigger, restriction and environmental trigger (a trigger, sunrise/sunset or "constant") as the
 *   Base note's own phrase: the first modifier of each, from after its last "+N levels for", without a stray
 *   ")" and what follows or an unclosed "(…" tail. Failing those, a constant effect takes the Pen line's
 *   "Constant Effect", if it has one, as its environmental trigger.
 *
 * `itemLevels` is what those fields add to the level by arm5e's formula. `itemMods` are the Base note's
 * modifiers that are item modifiers with a leading "+N", and `noteItemLevels` their sum, to check the fields
 * against the book.
 *
 * @param {import("./load.js").EffectRecord} e The effect.
 * @returns {{effectfrequency: string, penetration: number, maintainConc: boolean,
 *   environmentalTrigger: string, linkedTrigger: string, restrictedUse: string, itemLevels: number,
 *   itemMods: string[], noteItemLevels: number, charged: boolean, issues: string[]}} The sheet fields, the
 *   levels they add, and problems found.
 */
export function itemModifiers(e) {
  const issues = [];
  const pen = strip(e.penText ?? "");
  const mods = e.modifiers
    .flatMap((m) => m.split(/\s*;\s*/))
    .map(strip)
    .filter(Boolean);
  const lead = (m) =>
    Number(m.match(/^(?:modifications:?\s*)?[+]\s?(\d+)/i)?.[1] ?? NaN);
  const out = {
    effectfrequency: "0",
    penetration: 0,
    maintainConc: false,
    environmentalTrigger: "",
    linkedTrigger: "",
    restrictedUse: "",
    itemLevels: 0,
    itemMods: [],
    noteItemLevels: 0,
    charged: /\bcharged\b/i.test(pen),
  };

  const constant =
    /\bconstant\b/i.test(pen) || mods.some((m) => /\bconstant\b/i.test(m));
  let uses = usesIn(pen) ?? mods.map(usesIn).find(Boolean) ?? null;
  if (uses === null && constant) uses = 2;
  if (uses !== null) {
    const key = USES[uses];
    if (key === undefined)
      issues.push(`${uses} uses per day isn't one of arm5e's choices`);
    else out.effectfrequency = key;
  }

  const pm = pen.match(
    /\bpen(?:etration)?\s*:?\s*[+]?\s*(\d+)|(\d+)\s+penetration/i,
  );
  if (pm) out.penetration = Number(pm[1] ?? pm[2]);
  else if (!pen) {
    const bm = mods
      .map((m) =>
        m.match(
          /penetration(?:\s+(?:total\s+)?of)?\s+(\d+)|(\d+)\s+penetration/i,
        ),
      )
      .find(Boolean);
    if (bm) out.penetration = Number(bm[1] ?? bm[2]);
  }
  if (out.penetration % 2) out.penetration += 1;

  if (
    /maintains?\s+concentration/i.test(pen) ||
    mods.some((m) => /maintains?\s+concentration/i.test(m))
  )
    out.maintainConc = true;

  const phrase = (m) => {
    let t = m
      .replace(/^.*[+]\s?\d+\s*(?:lvls?\.?|levels?)?\s*(?:for\s+)?/i, "")
      .replace(/^modifications:?\s*/i, "");
    const close = t.indexOf(")");
    if (close >= 0 && !t.slice(0, close).includes("(")) t = t.slice(0, close);
    t = t.replace(/\s*\([^)]*$/, "").replace(/[\s.;,]+$/, "");
    return t.trim();
  };
  for (const m of mods) {
    if (/linked\s+trigger/i.test(m)) out.linkedTrigger ||= phrase(m);
    else if (/restrict/i.test(m)) out.restrictedUse ||= phrase(m);
    else if (
      /trigger|tripper|sunrise|sunset|\bconstant\b/i.test(m) &&
      !/linked/i.test(m)
    )
      out.environmentalTrigger ||= phrase(m);
  }
  if (constant && !out.environmentalTrigger)
    out.environmentalTrigger =
      constant && /\bconstant\b/i.test(pen)
        ? (pen.match(/constant effect/i)?.[0] ?? "")
        : "";

  out.itemLevels =
    Number(out.effectfrequency) +
    out.penetration / 2 +
    (out.maintainConc ? 5 : 0) +
    3 *
      [out.environmentalTrigger, out.linkedTrigger, out.restrictedUse].filter(
        Boolean,
      ).length;
  const itemish =
    /uses?|\/\s*day|\/say|per day|times a day|unlimited|penetration|concentration|trigger|tripper|sunrise|sunset|constant|restrict|charge/i;
  out.itemMods = mods.filter((m) => itemish.test(m) && !Number.isNaN(lead(m)));
  out.noteItemLevels = out.itemMods.reduce((t, m) => t + lead(m), 0);
  out.issues = issues;
  return out;
}

/**
 * Fits an effect to arm5e's level formula and checks it against the printed level. As for spells (`levelData`
 * in kinds/spells/items.js), the printed level wins:
 * 1. the spell part is the printed level less `itemLevels`;
 * 2. with no base printed ("Base effect" for Vim, or no note), the base is the lowest of 1–5, 10, 15, … 105
 *    that reaches the spell part with no complexity, else the lowest that reaches it at all, else 1; an
 *    unprinted base is always an issue;
 * 3. `n`, the magnitudes from base to spell part, is found by trying 0, ±1, ±2 … up to +30 (never below −10),
 *    fewest first, with `addMagnitudes`;
 * 4. complexity is `n` less Range, Duration, Target and size.
 * The Base note's own magnitudes (every signed number in modifiers that aren't item modifiers, except "+N
 * levels" and a number explaining another, as in "+2 for up to +15 damage") must equal `n`, else it is an
 * issue; a printed base is needed for that check. The item fields not matching the Base note's item modifiers
 * is only a warning.
 *
 * `held` says why the effect can't ship as enchantment data (uses per day arm5e has no choice for, no printed
 * level, R/D/T or Arts not recognised, a base below 1, a spell part the base can't reach); it then ships as
 * the book's text. `ok`: nothing is held, the computed level equals the printed one, and there are no issues.
 *
 * @param {import("./load.js").EffectRecord} e The effect.
 * @returns {{item: ReturnType<typeof itemModifiers>, baseLevel?: number, complexity?: number,
 *   computed?: number, level?: number, ok: boolean, held: string|null, issues: string[], warnings: string[],
 *   note?: string}} The fit; `note` is "base level inferred" when no base was printed.
 */
export function enchantmentLevel(e) {
  const item = itemModifiers(e);
  const issues = [...item.issues];
  const rdt =
    (IMPACTS.range[e.range.key] ?? 0) +
    (IMPACTS.duration[e.duration.key] ?? 0) +
    (IMPACTS.target[e.target.key] ?? 0);
  const fixed = rdt + (e.targetSize ?? 0);
  if (item.issues.length)
    return { item, issues, ok: false, held: item.issues[0], warnings: [] };
  if (
    e.level === null ||
    !e.range.key ||
    !e.duration.key ||
    !e.target.key ||
    !e.technique ||
    !e.form
  ) {
    const why =
      e.level === null ? "no printed level" : "R/D/T or Arts not recognised";
    return {
      item,
      issues: [...issues, why],
      ok: false,
      held: why,
      warnings: [],
    };
  }
  const spellPart = e.level - item.itemLevels;
  const noteMagnitudes = e.modifiers
    .flatMap((m) => m.split(/\s*;\s*/))
    .map(strip)
    .filter((m) => !item.itemMods.includes(m))
    .reduce((t, m) => {
      for (const v of m.matchAll(
        /(?:^|[\s(])([+\-–−])\s?(\d+)\b(\s*l(?:e)?v(?:e)?ls?\b)?/g,
      )) {
        if (
          v[3] ||
          /\b(?:to|of|by|at|with|gives?|grants?)\s*$/i.test(
            m.slice(0, v.index + 1),
          )
        )
          continue;
        t += (v[1] === "+" ? 1 : -1) * Number(v[2]);
      }
      return t;
    }, 0);
  const reach = (base) => {
    for (let m = 0; m <= 30; m++)
      for (const k of m ? [m, -m] : [0])
        if (k >= -10 && addMagnitudes(base, k) === spellPart) return k;
    return null;
  };
  let baseLevel = e.baseLevel;
  let note;
  if (baseLevel === null) {
    const bases = [
      1,
      2,
      3,
      4,
      5,
      ...Array.from({ length: 20 }, (_, i) => 10 + i * 5),
    ];
    baseLevel =
      bases.find((b) => reach(b) === fixed) ??
      bases.find((b) => reach(b) !== null) ??
      1;
    note = "base level inferred";
    issues.push("no base level printed");
  }
  if (baseLevel < 1) {
    const why = `base ${baseLevel}: arm5e's base level is 1 at least`;
    return {
      item,
      baseLevel,
      issues: [...issues, why],
      ok: false,
      held: why,
      warnings: [],
    };
  }
  const n = reach(baseLevel);
  if (n === null) {
    const why = `spell part ${spellPart} (level ${e.level} − item ${item.itemLevels}) unreachable from base ${baseLevel}`;
    return {
      item,
      baseLevel,
      issues: [...issues, why],
      ok: false,
      held: why,
      warnings: [],
    };
  }
  const complexity = n - fixed;
  if (!note && noteMagnitudes !== n)
    issues.push(
      `Base note's magnitudes (${noteMagnitudes}) ≠ the ${n} the level needs`,
    );
  const warnings =
    item.itemMods.length && item.noteItemLevels !== item.itemLevels
      ? [
          `Base note's item modifiers (+${item.noteItemLevels}) ≠ fields (+${item.itemLevels})`,
        ]
      : [];
  const computed =
    addMagnitudes(baseLevel, fixed + complexity) + item.itemLevels;
  return {
    item,
    baseLevel,
    complexity,
    computed,
    level: e.level,
    ok: computed === e.level && issues.length === 0,
    held: null,
    issues,
    warnings,
    note,
  };
}
