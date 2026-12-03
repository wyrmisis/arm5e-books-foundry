/**
 * The `@ArsTable` enricher: rolls on a RollTable the Ars Magica way. Runs inside Foundry VTT.
 *
 * Syntax (the label in braces is optional):
 * - `@ArsTable[<RollTable UUID>]{Label}`
 * - `@ArsTable[<RollTable UUID> die=stress botchDice=2 modifier="Risk Modifier"]{Label}`
 *
 * Foundry's own table roll uses the table's bare formula, so it can't add a modifier, can't tell a botch from
 * a zero (the arm5e system scores both as 0 and records botches in `roll.botches`), and silently rerolls
 * totals that fall between ranges. This enricher:
 * - asks for the modifier (and the botch dice, for a stress die) before rolling;
 * - on a botch, takes the result at -(number of botches), so a botch row is a range below zero, e.g.
 *   [-999, -1];
 * - otherwise looks the total up itself; a total no result covers is reported in chat, not rerolled.
 *
 * Settings, first one found wins:
 * 1. written in the enricher (`key=value`, the same syntax as core's `@Embed`);
 * 2. the table's flags: `flags["arm5e-books"].roll = {die, modifier, botchDice}`;
 * 3. the table's own formula (no modifier; a stress die only if the formula has one, e.g. "1ds").
 *
 * The settings:
 * - `die`: "simple" (rolled as 1d10) or "stress" (rolled as `<botchDice>ds`).
 * - `modifier`: label of the modifier to ask for, e.g. "Risk Modifier". Omit it (or set it to false) to not
 *   ask, unless the die is a stress die.
 * - `botchDice`: default number of botch dice for a stress die (1).
 *
 * @module src/ars-table
 */

/**
 * Roll settings, from the enricher or the table's flags (see the module description).
 *
 * @typedef {object} ArsTableSettings
 * @property {"simple"|"stress"} [die] Die to roll instead of the table's formula.
 * @property {string|false} [modifier] Label of the modifier to ask for.
 * @property {number} [botchDice] Default number of botch dice for a stress die.
 */
const MODULE_SCOPE = "arm5e-books";
const ENRICHER_ID = "arm5e-books-ars-table";
/** Settings an enricher may carry; they are copied to the link's `data-` attributes. */
const KEYS = ["die", "modifier", "botchDice"];

/** Registers `@ArsTable` and rolls on tables for it. */
export class TableRoller {
  /** Registers the enricher with Foundry (once), with a click handler added when it is rendered. */
  static register() {
    const enrichers = CONFIG.TextEditor.enrichers;
    if (enrichers.some((e) => e.id === ENRICHER_ID)) return;
    enrichers.push({
      id: ENRICHER_ID,
      pattern: /@ArsTable\[([^\]]+)\](?:\{([^}]+)\})?/g,
      enricher: (match, options) => TableRoller.#enrich(match, options),
      onRender: (element) => TableRoller.#activate(element),
    });
  }

  /**
   * Builds the clickable link for one match. The settings written in the enricher go in `data-` attributes;
   * without a UUID the link is marked `broken`.
   *
   * @param {RegExpMatchArray} match Enricher match: `[1]` the bracket text, `[2]` the label, if any.
   * @param {object} options Foundry's enrichment options.
   * @param {foundry.abstract.Document} [options.relativeTo] Document relative UUIDs are resolved against.
   * @returns {Promise<HTMLAnchorElement>} The link; its text is the label, else the table's name, else "Roll".
   */
  static async #enrich(match, options) {
    const config =
      foundry.applications.ux.TextEditor.implementation._parseEmbedConfig(
        match[1],
        {
          relative: options.relativeTo,
        },
      );
    const a = document.createElement("a");
    a.classList.add("ars-table-roll");
    if (!config.uuid) {
      a.classList.add("broken");
      a.innerHTML = `<i class="fa-solid fa-link-slash"></i> ${foundry.utils.escapeHTML(match[2] ?? match[1])}`;
      return a;
    }
    a.dataset.uuid = config.uuid;
    for (const key of KEYS)
      if (key in config) a.dataset[key] = String(config[key]);
    const name =
      match[2] ?? fromUuidSync(config.uuid, { strict: false })?.name ?? "Roll";
    a.dataset.tooltip = "Roll on this table";
    a.innerHTML = `<i class="fa-solid fa-dice-d10"></i> ${foundry.utils.escapeHTML(name)}`;
    return a;
  }

  /**
   * Makes a rendered link roll its table when clicked.
   *
   * @param {HTMLElement} element The enriched element.
   */
  static #activate(element) {
    const a = element.querySelector("a.ars-table-roll[data-uuid]");
    a?.addEventListener("click", (event) => {
      event.preventDefault();
      event.stopPropagation();
      TableRoller.roll(a.dataset.uuid, TableRoller.#fromDataset(a.dataset));
    });
  }

  /**
   * Reads the settings back from the link's `data-` attributes; a modifier of "false" turns the question off.
   *
   * @param {DOMStringMap} dataset The link's dataset.
   * @returns {ArsTableSettings} Only the settings the link carries.
   */
  static #fromDataset(dataset) {
    const settings = {};
    if (dataset.die) settings.die = dataset.die;
    if (dataset.modifier)
      settings.modifier =
        dataset.modifier === "false" ? false : dataset.modifier;
    if (dataset.botchDice) settings.botchDice = Number(dataset.botchDice);
    return settings;
  }

  /**
   * Rolls on a table: settles the settings, asks for the modifier and botch dice if there is anything to ask,
   * rolls, and draws the result for the total, or for -(number of botches) on a botch.
   *
   * The roll uses the system's roll class (`CONFIG.Dice.rolls[0]`, else `Roll`), which knows about botches.
   * `roll.total` is read before `roll.botches`: the system's roll sets `botches` while computing the total.
   *
   * @param {string} uuid RollTable UUID.
   * @param {ArsTableSettings} [settings] Settings from the enricher; they override the table's flags.
   * @param {object} [options] Options.
   * @param {boolean} [options.ask] Show the dialog when there is anything to ask (default true).
   * @returns {Promise<{roll: Roll, results: TableResult[]}|null>} What `RollTable#draw` returns; when no result
   *   covers the roll, the roll and an empty list (the roll is posted to chat saying so); null when there is no
   *   RollTable at `uuid` (with a warning) or the dialog was closed.
   */
  static async roll(uuid, settings = {}, { ask = true } = {}) {
    const table = await fromUuid(uuid);
    if (!(table instanceof foundry.documents.RollTable)) {
      ui.notifications.warn(`@ArsTable: no RollTable at ${uuid}`);
      return null;
    }
    const s = { ...(table.getFlag(MODULE_SCOPE, "roll") ?? {}), ...settings };
    const stress =
      s.die === "stress" || (!s.die && /\d*ds\b/.test(table.formula));
    let modifier = 0;
    let botchDice = Number(s.botchDice ?? 1);

    if (ask && (s.modifier || stress)) {
      const input = await TableRoller.#ask(
        table,
        s.modifier,
        stress,
        botchDice,
      );
      if (!input) return null;
      modifier = Number(input.modifier) || 0;
      if (stress) botchDice = Math.max(0, Number(input.botchDice) || 0);
    }

    let formula =
      s.die === "simple" ? "1d10" : stress ? `${botchDice}ds` : table.formula;
    if (modifier)
      formula += ` ${modifier < 0 ? "-" : "+"} ${Math.abs(modifier)}`;
    const RollClass = CONFIG.Dice.rolls[0] ?? Roll;
    const roll = await new RollClass(formula).evaluate();

    const total = roll.total;
    const botches = roll.botches ?? 0;
    const lookup = botches > 0 ? -botches : total;
    const results = table.getResultsForRoll(lookup);
    if (!results.length) {
      const what = botches > 0 ? `${botches} botch(es)` : `a total of ${total}`;
      await roll.toMessage({ flavor: `${table.name}: no result for ${what}` });
      return { roll, results };
    }
    return table.draw({ roll, results });
  }

  /**
   * Asks for the modifier and, for a stress die, the number of botch dice.
   *
   * @param {RollTable} table The table, for the dialog title.
   * @param {string|false|undefined} modifierLabel Label of the modifier field ("Modifier" if none).
   * @param {boolean} stress Whether a stress die is rolled.
   * @param {number} botchDice Default number of botch dice.
   * @returns {Promise<object|null>} The form's values (`modifier`, and `botchDice` for a stress die), or null
   *   if the dialog was closed.
   */
  static async #ask(table, modifierLabel, stress, botchDice) {
    const field = (name, label, value) =>
      `<div class="form-group"><label>${label}</label>` +
      `<div class="form-fields"><input type="number" name="${name}" value="${value}" step="1"></div></div>`;
    let content = `<p>${stress ? "Stress die" : "Simple die"}${modifierLabel ? ` + ${foundry.utils.escapeHTML(modifierLabel)}` : ""}</p>`;
    content += field(
      "modifier",
      modifierLabel ? foundry.utils.escapeHTML(modifierLabel) : "Modifier",
      0,
    );
    if (stress) content += field("botchDice", "Botch dice", botchDice);
    return foundry.applications.api.DialogV2.input({
      window: { title: table.name, icon: "fa-solid fa-dice-d10" },
      content,
      ok: { label: "Roll", icon: "fa-solid fa-dice-d10" },
      rejectClose: false,
    });
  }
}
