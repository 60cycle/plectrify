/**
 * Reading a YouTube video as a jam track: what it is called, which key and
 * tempo it is in and which styles it names. Pure, so `ui/` tests it
 * (`jamTrackTitles.test.ts`); `jam-tracks.ts` is what feeds it.
 *
 * It reads words, it does not listen. The title comes first; a description
 * counts only where it labels a fact ("Key: Eb", "Tempo = 90 BPM"). A track
 * that states no key gets none, and nothing here fills a gap with a guess.
 */

/** What a video says about its track. */
export interface TrackFacts {
  name: string;
  styles: string[];
  key?: string;
  bpm?: number;
}

// ── Styles ────────────────────────────────────────────────────────────────

/** Style words, most specific first; every one that matches is kept, less the
    ones a compound already covers (see COVERED). Ids are `JAM_STYLES`'s. */
const STYLE_WORDS: readonly [id: string, words: RegExp][] = [
  ['blues-rock', /\bblues(y)?( hard| acid)? rock\b/],
  ['hard-rock', /\bhard rock\b/],
  ['classic-rock', /\bclassic (\w+ )?rock\b/],
  ['gypsy-jazz', /\b(gypsy jazz|manouche)\b/],
  ['bossa', /\bbossa\b/],
  ['blues', /\bblues(y)?\b/],
  ['rock', /\brock\b/],
  ['southern', /\bsouthern\b/],
  ['metal', /\bmetal\b/],
  ['funk', /\bfunk(y)?\b/],
  ['soul', /\bsoul(ful)?\b/],
  // "(swing 140 bpm)" and "(medium swing)" say jazz; "(Sultans of swing)" does not.
  ['jazz', /\bjazz(y)?\b|\((\w+[ /])?swing\b/],
  ['pop', /\bpop\b/],
  ['indie', /\bindie\b/],
  ['country', /\bcountry\b/],
  ['latin', /\b(latin|samba)\b/],
  ['reggae', /\breggae\b/],
  ['acoustic', /\bacoustic\b/],
  ['synthwave', /\bsynthwave\b/],
  ['psychedelic', /\bpsychedelic\b/],
  ['cinematic', /\bcinematic\b/],
  ['atmospheric', /\b(atmospheric|ambient|ethereal)\b/],
  ['ballad', /\bballade?\b/],
  ['groove', /\bgroov(e|y)\b/],
  ['chill', /\b(chill|mellow|laid back)\b/],
];

/** A compound says the plain words too, and the app knows that on its own. */
const COVERED: Record<string, readonly string[]> = {
  'blues-rock': ['blues', 'rock'],
  'hard-rock': ['rock'],
  'classic-rock': ['rock'],
  'gypsy-jazz': ['jazz'],
  bossa: ['jazz', 'latin'],
};

export function stylesInTitle(title: string): string[] {
  const text = title.toLowerCase();
  const found = STYLE_WORDS.filter(([, words]) => words.test(text)).map(([id]) => id);
  const covered = new Set(found.flatMap((id) => COVERED[id] ?? []));
  return found.filter((id) => !covered.has(id));
}

// ── Keys ──────────────────────────────────────────────────────────────────

const ROOT = String.raw`([A-G])(?: ?(#|b(?=m?\b)))?`;
const MODE_WORD =
  '([Mm]inor|MINOR|[Mm]ajor|MAJOR|[Dd]orian|[Pp]hrygian|[Ll]ydian|[Mm]ixolydian|[Aa]eolian|[Ll]ocrian)';
const MODE = String.raw`(?:(m)\b| ${MODE_WORD}\b)`;
/** Where a clause of a title ends. A bare letter is a key only right before
    one, so "in E-Town" and "in A Sentimental Mood" are not keys. */
const CLAUSE_END = String.raw`(?=\s*(?:$|[|(:)]|[-/]{1,2}\s))`;

/** The ways a title states its key, the most explicit first. Each captures
    root, accidental, `m` and the mode's word. */
const KEY_FORMS: readonly RegExp[] = [
  // "in F# Minor", "in Dm", "en E"; a bare letter is that major key.
  new RegExp(String.raw`\b(?:in|en) ${ROOT}${MODE}?${CLAUSE_END}`),
  // "(Am)", "(E)", "(bossa, E minor)".
  new RegExp(String.raw`\(${ROOT}${MODE}?\)`),
  new RegExp(String.raw`\([^()]*, ${ROOT}${MODE}\)`),
  // "E Dorian Jam", "… - A Minor", "E Harmonic Minor": a mode spelled out needs
  // nothing round it.
  new RegExp(String.raw`(?<![\w#])${ROOT}() (?:[Hh]armonic |[Mm]elodic )?${MODE_WORD}\b`),
  // "… | Gm", "… - E" to close the title.
  new RegExp(String.raw`[-|] ${ROOT}${MODE}?\s*$`),
  // "Fast F Blues", "Bb Jazz Blues". Not "A Blues", where A may be the article.
  /(?<![\w#])(?:([B-G])(#|b(?=m?\b))?|(A)(#|b(?=m?\b)))(?:(m)\b)?(?: (?:[Jj]azz|[Ss]low))? [Bb]lues\b/,
];

/** "3/4 Gm - Rock": a lone minor chord names the key. Several are a chord
    progression, which names none. */
const CHORD = /(?<![\w#])[A-G][#b]?(?:m|maj|min|dim|sus|M)?\d{0,2}(?:[#b]\d+)*(?![\w#'])/g;
const MINOR_CHORD = /^([A-G])([#b])?(m)$/;

const FRENCH_ROOTS: Record<string, string> = {
  Do: 'C',
  Ré: 'D',
  Mi: 'E',
  Fa: 'F',
  Sol: 'G',
  La: 'A',
  Si: 'B',
};
/** "Blues en Si", "Groove sur Do majeur". Capitals only: "en la" is no key. */
const FRENCH_KEYS: readonly RegExp[] = [
  /(?<!\p{L})(Do|Ré|Mi|Fa|Sol|La|Si)(#|b)?() ([Mm]ineur|[Mm]ajeur)/u,
  /\ben (Do|Ré|Mi|Fa|Sol|La|Si)(#|b)?(m)?(?![\p{L}'])/u,
];

function spell(letter: string, accidental = '', m?: string, word?: string): string {
  const mode = m ? 'minor' : (word?.toLowerCase() ?? 'major');
  const suffix = mode === 'major' ? '' : mode === 'minor' ? 'm' : ` ${mode}`;
  return `${letter}${accidental}${suffix}`;
}

/** The one mode a title spells out, wherever it stands. A "Phrygian Blues Jam
    (A)" is in A phrygian, not in A major. */
function modeInTitle(title: string): string | undefined {
  const words = title
    .replace(/\bmineure?\b/gi, 'minor')
    .match(new RegExp(String.raw`\b${MODE_WORD}\b`, 'g'));
  const modes = new Set(words?.map((word) => word.toLowerCase()));
  return modes.size === 1 ? [...modes][0] : undefined;
}

export function keyInTitle(title: string): string | undefined {
  const elsewhere = modeInTitle(title);
  for (const form of KEY_FORMS) {
    const match = form.exec(title);
    if (!match) continue;
    const parts = match.slice(1).filter(Boolean) as string[];
    const letter = parts.shift()!;
    const accidental = /^[#b]$/.test(parts[0] ?? '') ? parts.shift() : '';
    const [mode] = parts;
    return spell(letter, accidental, mode === 'm' ? 'm' : undefined, mode ?? elsewhere);
  }
  for (const form of FRENCH_KEYS) {
    const match = form.exec(title);
    if (!match) continue;
    const [, root, accidental, m, word] = match;
    const mode = word && (/^mineur/i.test(word) ? 'minor' : 'major');
    return spell(FRENCH_ROOTS[root!]!, accidental, m, mode || elsewhere);
  }
  const chords = (title.match(CHORD) ?? []).filter((chord) => chord.length > 1);
  const lone = chords.length === 1 ? MINOR_CHORD.exec(chords[0]!) : null;
  return lone ? spell(lone[1]!, lone[2], lone[3]) : undefined;
}

const LABELLED_KEY = new RegExp(
  String.raw`^\s*[Kk]ey ?[:=] ?${ROOT}${MODE}?(?=\s*(?:$|[(,]))`,
  'm',
);

/** A key on a labelled line of the description: "Key: E minor". */
export function keyInDescription(text: string): string | undefined {
  const match = LABELLED_KEY.exec(text);
  return match ? spell(match[1]!, match[2], match[3], match[4]) : undefined;
}

// ── Tempo ─────────────────────────────────────────────────────────────────

/** "(150bpm)", "180 bpm". A track that speeds up ("115 to 230 bpm") has no
    one tempo, so it states none. */
export function bpmInTitle(title: string): number | undefined {
  if (/\b\d{2,3} ?(?:to|à|-|>) ?\d+ ?bpm/i.test(title)) return undefined;
  const stated = new Set(
    [...title.matchAll(/(\d{2,3}) ?bpm\b/gi)].map((match) => Number(match[1])),
  );
  return stated.size === 1 ? [...stated][0] : undefined;
}

/** A tempo on a labelled line of the description: "Tempo = 92,5 BPM". */
export function bpmInDescription(text: string): number | undefined {
  const match = /^\s*tempo ?[:=] *(\d{2,3})(?:[.,](\d))? ?bpm\b(?! ?(?:to|-) ?\d)/im.exec(text);
  return match ? Math.round(Number(`${match[1]}.${match[2] ?? 0}`)) : undefined;
}

// ── What it is ────────────────────────────────────────────────────────────

/** Whether a title announces a track to play over, rather than somebody
    playing over one, a lesson, or a talk about making them. */
export function isBackingTrackTitle(title: string): boolean {
  // "All of Me + Free TAB + Backing Track" is a performance with a download.
  if (/\+ free\b/i.test(title)) return false;
  if (/\b(backing|jam) track\b|\bplay-along\b|\bplayback\b|\bbass ?\/ ?drums\b/i.test(title))
    return true;
  // Plural is a talk about them, unless it is an album of them.
  return /\b(backing|jam) tracks\b/i.test(title) && /\b(album|hour|vol)\b/i.test(title);
}

// ── Names ─────────────────────────────────────────────────────────────────

/** The words that say "this is a backing track", with the ones that only ever
    lead up to them. */
const BACKING =
  /(?:(?:\b(?:sexy|practice)|guitar)\s+)*\b(?:(?:backing (?:jam )?|jam )track\b(?! collection)(?:\s*\/\s*play-along)?|play-along\b(?:\s*\/\s*backing tracks?)?|backing tracks\s*\/\s*play-along|playback\b)/gi;

/** What a track leaves out matters to whoever plays that part, so it stays in
    the name, always written the same way. */
const WITHOUT = /\s*\b(no (?:bass|drums|piano)|bass ?[/ ] ?drums)\b/gi;
const lowered = (what: string) => what.toLowerCase().replace(/bass\W+drums/, 'bass/drums');

const TEMPO = /\s*[-,]?\s*\b\d{2,3} ?bpm\b/gi;
const IN_KEY = new RegExp(String.raw`(?:\b[Jj]am )?\b(?:in|en) ${ROOT}${MODE}?${CLAUSE_END}`, 'g');
const KEY_ONLY = new RegExp(String.raw`^${ROOT}${MODE}?$`);
/** Clauses that say nothing the row does not show elsewhere. */
const EMPTY_CLAUSE =
  /^(?:(?:guitar |bass )?jam|guitar|quist|(?:old )?jazz(?:\/(?:swing|ballad|bossa))?(?: feel)?|bossa(?:\/jazz)?(?: feel)?|gypsy jazz|(?:valse )?jazz manouche)$/i;

const saysNothing = (clause: string) =>
  !/[\p{L}\d]/u.test(clause) || KEY_ONLY.test(clause) || EMPTY_CLAUSE.test(clause);

/** An aside, less the parts of it that say nothing: "(no piano, E minor)". */
function asideOf(inside: string): string {
  const parts = inside.split(/\s*,\s*/).filter((part) => !saysNothing(part.trim()));
  return parts.length === 0
    ? ' '
    : ` (${parts
        .join(', ')
        .trim()
        .replace(WITHOUT, (all: string) => lowered(all))}) `;
}

/** A title without its emoji and with single spaces. */
function plain(title: string): string {
  return title
    .replace(/[\p{Extended_Pictographic}\uFE0F♫]/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

/** The part of the title that names the track: every clause but the ones that
    announce a backing track or state its key and tempo, which the row shows in
    places of their own. */
export function nameInTitle(title: string): string {
  const text = plain(title).replace(/_/g, ' ');
  const clauses = (bpmInTitle(title) === undefined ? text : text.replace(TEMPO, ''))
    .replace(BACKING, ' | ')
    .split(/(\([^()]*\))/)
    .map((part) =>
      part.startsWith('(') && part.endsWith(')')
        ? asideOf(part.slice(1, -1)).replace(/\s[-:/|]\s/g, ', ')
        : part.replace(WITHOUT, (_, what: string) => ` (${lowered(what)}) `),
    )
    .join('')
    .replace(IN_KEY, ' ')
    .split(/\||\s(?:-+|\/{1,2}|:|_|•)(?=\s|$)|:\s|^\s*[-/]+\s/)
    .map((clause) =>
      clause
        .replace(/\s+/g, ' ')
        .replace(/ ,/g, ',')
        .replace(/^[\s!,-]+|[\s,-]+$/g, ''),
    )
    .filter(Boolean);
  const telling = clauses.filter((clause) => !saysNothing(clause));
  // A clause that is only an aside belongs to the one before it. A title that
  // is nothing but its key ("C Lydian - Backing Track") is called by that.
  const name = (telling.length > 0 ? telling : clauses.slice(0, 1)).reduce(
    (all, clause) => (all === '' ? clause : `${all}${clause.startsWith('(') ? '' : ','} ${clause}`),
    '',
  );
  return name || title.trim();
}

export function factsOf(title: string, description = ''): TrackFacts {
  const clean = plain(title);
  const key = keyInTitle(clean) ?? keyInDescription(description);
  const bpm = bpmInTitle(clean) ?? bpmInDescription(description);
  return {
    name: nameInTitle(clean),
    styles: stylesInTitle(clean),
    ...(key && { key }),
    ...(bpm && { bpm }),
  };
}
