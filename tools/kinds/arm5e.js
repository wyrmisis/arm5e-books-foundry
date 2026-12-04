/**
 * Vocabulary of the arm5e system (its `module/config.js` and `lang/en.json`) and of the books, needed to
 * turn book text into system data: Art codes, Range/Duration/Target keys and their magnitudes, and the
 * `indexKey` slug that matches records across books and against arm5e-compendia.
 *
 * @module kinds/arm5e
 */

/** Book id of Ars Magica Definitive Edition, whose printing of a rule wins over earlier ones. */
export const DE = "arm5-de";
/** Book id of the ArM5 Core Rules, superseded by the Definitive Edition. */
export const CORE = "arm5-core";
/** arm5e `system.source` key of the Definitive Edition, as arm5e-compendia documents carry it. */
export const DE_SOURCE = "ArM5Def";
/**
 * Edition folders (`config/books.json`) whose books are extracted and whose mentions are linked:
 * older editions' rules don't map onto 5th edition parameters.
 */
export const FIFTH_EDITION = ["Core Rules", "5th Edition"];

/** Technique code -> name. The codes are arm5e's keys. */
export const TECHNIQUES = {
  cr: "Creo",
  in: "Intellego",
  mu: "Muto",
  pe: "Perdo",
  re: "Rego",
};
/** Form code -> name. The codes are arm5e's keys. */
export const FORMS = {
  an: "Animal",
  aq: "Aquam",
  au: "Auram",
  co: "Corpus",
  he: "Herbam",
  ig: "Ignem",
  im: "Imaginem",
  me: "Mentem",
  te: "Terram",
  vi: "Vim",
};
const ART_BY_NAME = Object.fromEntries(
  Object.entries({ ...TECHNIQUES, ...FORMS }).map(([code, name]) => [
    name.toLowerCase(),
    code,
  ]),
);

/**
 * Art code for an Art's name or code: "Auram" or "Au" -> "au".
 *
 * @param {string} text Art name or two-letter code, any case.
 * @returns {string|null} The code, or null if `text` isn't an Art.
 */
export function artCode(text) {
  const t = text.trim().toLowerCase();
  if (TECHNIQUES[t] || FORMS[t]) return t;
  return ART_BY_NAME[t] ?? null;
}

/**
 * Splits a spell's Arts as printed into Technique, Form and requisites:
 * "Mu(Re)Co(Te)(Ig)" -> `{technique: "mu", form: "co", requisites: ["re", "te", "ig"]}`.
 *
 * Requisites written after a space are normalised first: "(Animal, Herbam, Terram)" and "(AnHeTe)" both
 * become "(An)(He)(Te)". Then a parenthesised code is a requisite; an unbracketed one is the Technique if
 * none is set yet, else the Form, else a requisite.
 *
 * @param {string} text Arts part of a level line, e.g. "ReCo (Animal, Herbam, Terram)".
 * @returns {{technique: string|null, form: string|null, requisites: string[], unknown: string[]}} The codes;
 *   `unknown` lists two-letter codes that aren't Arts (they are dropped from `requisites`).
 */
export function parseArts(text) {
  text = text.replace(/\(((?:[A-Z][a-z]){2,})\)/g, (_all, codes) =>
    codes
      .match(/[A-Z][a-z]/g)
      .map((c) => `(${c})`)
      .join(""),
  );
  text = text.replace(
    /\(([A-Z][a-z]+(?:,\s*[A-Z][a-z]+)*)\)/g,
    (all, names) => {
      const codes = names.split(/,\s*/).map((n) => artCode(n));
      return codes.every(Boolean)
        ? codes.map((c) => `(${c[0].toUpperCase()}${c[1]})`).join("")
        : all;
    },
  );
  let technique = null,
    form = null;
  const requisites = [];
  for (const m of text.matchAll(/(\()?([A-Z][a-z])\)?/g)) {
    const code = m[2].toLowerCase();
    if (m[1]) requisites.push(code);
    else if (!technique && TECHNIQUES[code]) technique = code;
    else if (!form && FORMS[code]) form = code;
    else requisites.push(code);
  }
  const unknown = [technique, form, ...requisites].filter(
    (c) => c && !TECHNIQUES[c] && !FORMS[c],
  );
  return {
    technique,
    form,
    requisites: requisites.filter((c) => TECHNIQUES[c] || FORMS[c]),
    unknown,
  };
}

/**
 * Book wording of a Range -> arm5e key (`ARM5E.magic.ranges`). Keys are normalised by `norm`; several books
 * abbreviate ("Per").
 */
const RANGES = {
  per: "personal",
  personal: "personal",
  touch: "touch",
  eye: "eye",
  voice: "voice",
  sight: "sight",
  arc: "arc",
  "arcane connection": "arc",
  road: "road",
  symbol: "symbol",
  presence: "presence",
  communion: "communion",
  prop: "prop",
  crossroads: "cross",
  "water-way": "ww",
  line: "line",
  "road network": "network",
  network: "network",
  veil: "veil",
  "veil of death": "veil",
  unlimited: "unlimited",
  ground: "ground",
  special: "special",
};
/** Book wording of a Duration -> arm5e key (`ARM5E.magic.durations`), abbreviations ("Mom") included. */
const DURATIONS = {
  mom: "moment",
  momentary: "moment",
  conc: "conc",
  concentration: "conc",
  diam: "diam",
  diameter: "diam",
  sun: "sun",
  ring: "ring",
  moon: "moon",
  year: "year",
  "year +1": "year+1",
  "year + 1": "year+1",
  "year and a day": "year+1",
  special: "special",
  fire: "fire",
  bargain: "bargain",
  condition: "condition",
  held: "held",
  while: "while",
  hidden: "hidden",
  aura: "aura",
  recitation: "recitation",
  office: "office",
  devotion: "devotion",
  sabbath: "sabbath",
  40: "holy40",
  "forty days": "holy40",
  fast: "fast",
  grace: "grace",
  if: "if",
  focus: "focus",
  geas: "geas",
  faerie: "faerie",
  cursed: "cursed",
  forsaken: "forsaken",
  storm: "storm",
  performance: "perf",
  perf: "perf",
  dream: "dream",
  minutes: "minutes",
  hours: "hours",
  "arcane ring": "arcr",
  days: "days",
  signs: "sign",
  event: "event",
  rune: "rune",
  season: "season",
  "hour +1": "hour+1",
  "hour + 1": "hour+1",
  "19 years": "19year",
  symbol: "symbol",
  "midday/midnight": "mm",
};
/** Book wording of a Target -> arm5e key (`ARM5E.magic.targets`), abbreviations ("Ind") included. */
const TARGETS = {
  ind: "ind",
  individual: "ind",
  circle: "circle",
  part: "part",
  group: "group",
  room: "room",
  struct: "struct",
  structure: "struct",
  bound: "bound",
  boundary: "bound",
  special: "special",
  taste: "taste",
  touch: "touch",
  smell: "smell",
  hearing: "hearing",
  vision: "sight",
  sight: "sight",
  bloodline: "bloodline",
  flavor: "flavor",
  texture: "texture",
  scent: "scent",
  sound: "sound",
  spectacle: "spectacle",
  symbol: "symbol",
  sin: "sin",
  faith: "faith",
  dominion: "dominion",
  community: "community",
  medium: "medium",
  passion: "passion",
  "body of water": "bw",
  "body-of-water": "bw",
  dream: "dream",
  "arcane circle": "carc",
  road: "road",
  "road network": "network",
  "unborn child": "unborn",
  unborn: "unborn",
  inscription: "inscription",
};

/**
 * The tables above extended, in place, with non-standard abbreviations seen in the books ("Pers", "Dia",
 * "Str").
 */
Object.assign(RANGES, { pers: "personal", arcane: "arc" });
Object.assign(DURATIONS, {
  spec: "special",
  dia: "diam",
  con: "conc",
  "year+1": "year+1",
});
Object.assign(TARGETS, { str: "struct", spec: "special", circ: "circle" });

/**
 * Text for a table lookup: lower case, without Markdown emphasis, single-spaced, no trailing ".:;".
 *
 * @param {string} s Text as printed.
 * @returns {string} The normalised text.
 */
const norm = (s) =>
  s
    .toLowerCase()
    .replace(/\\?[*_]/g, "")
    .replace(/\s+/g, " ")
    .replace(/[.:;]+$/, "")
    .trim();
/**
 * A lookup in `table`: the text as written, then without a trailing parenthesised or bracketed note
 * ("Ind (+1 Size)" -> "ind").
 *
 * @param {Object<string, string>} table Wording -> arm5e key.
 * @returns {(s: string) => string|null} Text -> key, or null.
 */
const lookup = (table) => (s) => {
  const n = norm(s);
  return table[n] ?? table[norm(n.replace(/\s*[([].*$/, ""))] ?? null;
};
/**
 * arm5e Range key for a Range as printed ("Touch", "Arc").
 *
 * @type {(text: string) => string|null}
 */
export const rangeKey = lookup(RANGES);
/**
 * arm5e Duration key for a Duration as printed ("Sun", "Year +1").
 *
 * @type {(text: string) => string|null}
 */
export const durationKey = lookup(DURATIONS);
/**
 * arm5e Target key for a Target as printed ("Ind", "Boundary").
 *
 * @type {(text: string) => string|null}
 */
export const targetKey = lookup(TARGETS);

/**
 * arm5e-compendia's `indexKey` slug of a name (its `scripts/FileTools.js` slugify): accents and punctuation
 * dropped, lower case, words joined by single hyphens. "Wizard's Communion" -> "wizards-communion".
 *
 * @param {*} name The name; converted to a string.
 * @returns {string} The key.
 */
export function indexKey(name) {
  return String(name)
    .normalize("NFKD")
    .replace(/[̀-ͯ]/g, "")
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9 -]/g, "")
    .replace(/\s+/g, "-")
    .replace(/-+/g, "-");
}
