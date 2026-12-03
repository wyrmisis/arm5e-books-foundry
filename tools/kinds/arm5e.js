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
 * Magnitudes each Range, Duration and Target key adds to a spell's level: arm5e 3.0.1.23's
 * `ARM5E.magic.ranges/durations/targets[key].impact`.
 *
 * @type {{range: Object<string, number>, duration: Object<string, number>, target: Object<string, number>}}
 */
export const IMPACTS = {
  range: {
    personal: 0,
    touch: 1,
    eye: 1,
    voice: 2,
    sight: 3,
    arc: 4,
    special: 0,
    road: 2,
    symbol: 4,
    presence: 2,
    communion: 4,
    prop: 1,
    cross: 2,
    ww: 3,
    line: 3,
    network: 4,
    veil: 3,
    unlimited: 6,
    ground: 4,
    other: 0,
  },
  duration: {
    moment: 0,
    conc: 1,
    diam: 1,
    sun: 2,
    ring: 2,
    moon: 3,
    year: 4,
    special: 0,
    fire: 3,
    bargain: 3,
    condition: 4,
    "year+1": 4,
    held: 1,
    while: 1,
    mm: 2,
    not: 2,
    symbol: 4,
    hidden: 4,
    aura: 4,
    recitation: 1,
    office: 1,
    devotion: 2,
    sabbath: 2,
    holy40: 3,
    fast: 3,
    grace: 4,
    if: 0,
    focus: 1,
    geas: 2,
    "hour+1": 2,
    faerie: 4,
    cursed: 2,
    forsaken: 4,
    storm: 1,
    perf: 1,
    dream: 1,
    minutes: 1,
    hours: 2,
    arcr: 3,
    days: 3,
    sign: 4,
    event: 0,
    rune: 3,
    "19year": 5,
    other: 0,
    season: 2,
  },
  target: {
    ind: 0,
    circle: 0,
    part: 1,
    group: 2,
    room: 2,
    struct: 3,
    bound: 4,
    special: 0,
    taste: 0,
    touch: 1,
    smell: 2,
    hearing: 3,
    sight: 4,
    bloodline: 3,
    flavor: 0,
    texture: 1,
    scent: 2,
    sound: 3,
    spectacle: 4,
    symbol: 4,
    sin: 0,
    faith: 2,
    dominion: 4,
    community: 4,
    medium: 1,
    passion: 2,
    bw: 3,
    dream: 0,
    carc: 1,
    road: 2,
    network: 4,
    unborn: 0,
    inscription: 0,
    other: 0,
  },
};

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

/**
 * arm5e's `technique-req` / `form-req` shape: every code of `table` mapped to whether it is a requisite.
 *
 * @param {string[]} codes Requisite Art codes.
 * @param {Object<string, string>} table `TECHNIQUES` or `FORMS`.
 * @returns {Object<string, boolean>} Code -> is a requisite.
 */
export const requisiteFlags = (codes, table) =>
  Object.fromEntries(Object.keys(table).map((c) => [c, codes.includes(c)]));
