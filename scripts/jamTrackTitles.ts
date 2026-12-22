/**
 * Reading a YouTube video's title as a jam track: what it is called, which key
 * it is in and which styles it names. Pure, so `ui/` tests it
 * (`jamTrackTitles.test.ts`); `jam-tracks.ts` is what feeds it.
 *
 * It reads words, it does not listen. A title that names no key gives none, and
 * nothing here ever fills a gap with a guess.
 */

/** What a title says about a track. */
export interface TitleFacts {
  name: string;
  styles: string[];
  key?: string;
}

/** Style words, most specific first; every one that matches is kept, less the
    ones a compound already covers (see COVERED). Ids are `JAM_STYLES`'s. */
const STYLE_WORDS: readonly [id: string, words: RegExp][] = [
  ['blues-rock', /\bblues(y)?( hard| acid)? rock\b/],
  ['hard-rock', /\bhard rock\b/],
  ['classic-rock', /\bclassic (\w+ )?rock\b/],
  ['blues', /\bblues(y)?\b/],
  ['rock', /\brock\b/],
  ['southern', /\bsouthern\b/],
  ['metal', /\bmetal\b/],
  ['funk', /\bfunk(y)?\b/],
  ['soul', /\bsoul(ful)?\b/],
  ['jazz', /\bjazz(y)?\b/],
  ['pop', /\bpop\b/],
  ['indie', /\bindie\b/],
  ['country', /\bcountry\b/],
  ['latin', /\blatin\b/],
  ['reggae', /\breggae\b/],
  ['acoustic', /\bacoustic\b/],
  ['synthwave', /\bsynthwave\b/],
  ['psychedelic', /\bpsychedelic\b/],
  ['cinematic', /\bcinematic\b/],
  ['atmospheric', /\b(atmospheric|ambient|ethereal)\b/],
  ['ballad', /\bballad\b/],
  ['groove', /\bgroov(e|y)\b/],
  ['chill', /\b(chill|mellow|laid back)\b/],
];

/** A compound says the plain words too, and the app knows that on its own. */
const COVERED: Record<string, readonly string[]> = {
  'blues-rock': ['blues', 'rock'],
  'hard-rock': ['rock'],
  'classic-rock': ['rock'],
};

export function stylesInTitle(title: string): string[] {
  const text = title.toLowerCase();
  const found = STYLE_WORDS.filter(([, words]) => words.test(text)).map(([id]) => id);
  const covered = new Set(found.flatMap((id) => COVERED[id] ?? []));
  return found.filter((id) => !covered.has(id));
}

/** "… in F# Minor", "… in Dm", "… in Bb", "… in B Dorian". The key has to end
    the title or a clause of it, so "in Standard Tuning" and "Lost in E-Town"
    are not keys. A bare letter is that major key, as the channels write it. */
const KEY =
  /\bin ([A-G])(?: ?(#|b(?=m?\b)))?(?:(m)\b| ([Mm]inor|[Mm]ajor|[Dd]orian|[Pp]hrygian|[Ll]ydian|[Mm]ixolydian|[Aa]eolian|[Ll]ocrian)\b)?(?=\s*(?:$|[|(]))/;

export function keyInTitle(title: string): string | undefined {
  const match = KEY.exec(title);
  if (!match) return undefined;
  const [, letter, accidental = '', m, word] = match;
  const mode = m ? 'minor' : (word?.toLowerCase() ?? 'major');
  const suffix = mode === 'major' ? '' : mode === 'minor' ? 'm' : ` ${mode}`;
  return `${letter}${accidental}${suffix}`;
}

/** Whether a title announces a track to play over, rather than somebody
    playing over one. */
export function isBackingTrackTitle(title: string): boolean {
  return /\b(backing|jam) track\b/i.test(title) && !/\bsolo\b/i.test(title);
}

/** The part of the title that names the track: what comes before "Guitar
    Backing Track", plus a closing "(…)", which is where a guest or a reprise is
    credited. A collection is not one track, so it keeps its whole title. */
export function nameInTitle(title: string): string {
  const [head] = title.split(/\s*(?:\||\/\/|-)?\s*(?:guitar\s+)?(?:backing|jam) track\b(?! collection)/i);
  const aside = /\(([^)]+)\)\s*$/.exec(title)?.[0].trim();
  const name = (head ?? '').trim();
  if (name === '') return title.trim();
  return aside && !name.endsWith(aside) ? `${name} ${aside}` : name;
}

export function factsInTitle(title: string): TitleFacts {
  const clean = title.replace(/\s+/g, ' ').trim();
  const key = keyInTitle(clean);
  return { name: nameInTitle(clean), styles: stylesInTitle(clean), ...(key && { key }) };
}
