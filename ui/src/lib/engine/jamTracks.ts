import type { AppSettings, JamTrack } from './types';

/**
 * Pure jam-track logic: the list's format, keys, styles, tempo, links and
 * filtering. No engine or UI imports, so every rule here is unit-testable.
 *
 * A jam track is a link. Plectrify never plays, embeds or downloads one: a
 * click opens the video in the user's own browser. What the list adds is a way
 * to find the right one — by style, tempo, key and channel.
 *
 * Two rules hold everywhere below:
 *
 * - **An address is built, never stored.** The list and the settings carry a
 *   video id, checked by shape, and `watchUrl` is the only thing that turns it
 *   into a URL. A damaged or tampered file can name a video that does not
 *   exist; it can never open another site.
 * - **Not stated means not stated.** A track whose key or tempo nobody wrote
 *   down has none, and a filter on that fact leaves the track out.
 */

/** Cap on the user's own tracks: every change rewrites settings.json whole. */
export const MAX_OWN_JAM_TRACKS = 500;
export const MAX_RECENT_JAM_TRACKS = 30;
export const MAX_JAM_NAME_LENGTH = 120;
export const MIN_JAM_BPM = 20;
export const MAX_JAM_BPM = 400;

// ── Styles ────────────────────────────────────────────────────────────────

/** Every style a track can carry, in the order the filter lists them. The ids
    are stored (in the list and in settings.json), so they never change. */
export const JAM_STYLES = [
  { id: 'blues', label: 'Blues' },
  { id: 'rock', label: 'Rock' },
  { id: 'blues-rock', label: 'Blues rock' },
  { id: 'hard-rock', label: 'Hard rock' },
  { id: 'classic-rock', label: 'Classic rock' },
  { id: 'southern', label: 'Southern' },
  { id: 'metal', label: 'Metal' },
  { id: 'funk', label: 'Funk' },
  { id: 'soul', label: 'Soul' },
  { id: 'jazz', label: 'Jazz' },
  { id: 'gypsy-jazz', label: 'Gypsy jazz' },
  { id: 'bossa', label: 'Bossa nova' },
  { id: 'pop', label: 'Pop' },
  { id: 'indie', label: 'Indie' },
  { id: 'country', label: 'Country' },
  { id: 'latin', label: 'Latin' },
  { id: 'reggae', label: 'Reggae' },
  { id: 'acoustic', label: 'Acoustic' },
  { id: 'synthwave', label: 'Synthwave' },
  { id: 'psychedelic', label: 'Psychedelic' },
  { id: 'cinematic', label: 'Cinematic' },
  { id: 'atmospheric', label: 'Atmospheric' },
  { id: 'ballad', label: 'Ballad' },
  { id: 'groove', label: 'Groove' },
  { id: 'chill', label: 'Chill' },
] as const;

export type JamStyle = (typeof JAM_STYLES)[number]['id'];

const STYLE_LABELS = new Map<string, string>(JAM_STYLES.map(({ id, label }) => [id, label]));

/** Styles that are a kind of another: a blues rock track is found under Blues
    and under Rock as well, without the list having to say so three times. */
const STYLE_PARENTS: Partial<Record<JamStyle, readonly JamStyle[]>> = {
  'blues-rock': ['blues', 'rock'],
  'hard-rock': ['rock'],
  'classic-rock': ['rock'],
  'gypsy-jazz': ['jazz'],
  bossa: ['jazz', 'latin'],
};

export function styleLabel(style: string): string {
  return STYLE_LABELS.get(style) ?? style;
}

/** Every style a track is found under, the implied ones included. */
function stylesOf(track: JamTrack): string[] {
  const parents = track.styles.flatMap((style) => STYLE_PARENTS[style as JamStyle] ?? []);
  return [...new Set([...track.styles, ...parents])];
}

// ── Keys ──────────────────────────────────────────────────────────────────

const NATURAL_PITCH: Record<string, number> = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };
const MODES = [
  'major',
  'minor',
  'dorian',
  'phrygian',
  'lydian',
  'mixolydian',
  'aeolian',
  'locrian',
] as const;
type Mode = (typeof MODES)[number];

/** Root names by pitch, both spellings where there are two: a title that says
    G# and one that says Ab are the same key under the fingers. */
const PITCH_NAMES = [
  'C',
  'C#/Db',
  'D',
  'D#/Eb',
  'E',
  'F',
  'F#/Gb',
  'G',
  'G#/Ab',
  'A',
  'A#/Bb',
  'B',
] as const;

interface ParsedKey {
  /** The root as written, `F#`. */
  root: string;
  pitch: number;
  mode: Mode;
}

/** Read a key's short form: `Am`, `F#`, `B dorian`. Null for anything else. */
export function parseKey(key: string): ParsedKey | null {
  const match = /^([A-G])([#b]?)(m| [a-z]+)?$/.exec(key);
  if (!match) return null;
  const [, letter, accidental, suffix] = match;
  const mode = suffix === undefined ? 'major' : suffix === 'm' ? 'minor' : (suffix.trim() as Mode);
  if (!MODES.includes(mode)) return null;
  const shift = accidental === '#' ? 1 : accidental === 'b' ? 11 : 0;
  return { root: letter + accidental, pitch: (NATURAL_PITCH[letter] + shift) % 12, mode };
}

/** What two spellings of one key share: `8-major` for both G# and Ab. */
export function keyId(key: string): string | null {
  const parsed = parseKey(key);
  return parsed && `${parsed.pitch}-${parsed.mode}`;
}

function keyIdOf(track: JamTrack): string | null {
  return track.key === undefined ? null : keyId(track.key);
}

/** Sorts keys the way the filter lists them: up the neck from C, major before
    minor before the modes. */
function keyOrder(id: string): number {
  const [pitch, mode] = id.split('-');
  return Number(pitch) * MODES.length + MODES.indexOf(mode as Mode);
}

function keyIdLabel(id: string): string {
  const [pitch, mode] = id.split('-');
  return `${PITCH_NAMES[Number(pitch)]} ${mode}`;
}

function keyIdHue(id: string): number {
  const [pitch, mode] = id.split('-');
  return keyHue(Number(pitch), mode as Mode);
}

/** The keys offered when the user tags a track of their own. */
export const JAM_KEY_CHOICES: readonly { value: string; label: string }[] = PITCH_NAMES.flatMap(
  (names) => {
    const root = names.split('/')[0];
    return [
      { value: root, label: `${names} major` },
      { value: `${root}m`, label: `${names} minor` },
    ];
  },
);

/** The choice that stands for a stored key, so an entry spelled `Ab` still
    shows as chosen in a list that offers `G#/Ab`. */
export function keyChoiceOf(key: string | undefined): string {
  if (key === undefined) return '';
  const id = keyId(key);
  return JAM_KEY_CHOICES.find((choice) => keyId(choice.value) === id)?.value ?? '';
}

// ── Tempo ─────────────────────────────────────────────────────────────────

export const TEMPO_BANDS = [
  { id: 'slow', label: 'Slow (under 80)', holds: (bpm: number) => bpm < 80 },
  { id: 'medium', label: 'Medium (80–119)', holds: (bpm: number) => bpm >= 80 && bpm < 120 },
  { id: 'fast', label: 'Fast (120 and up)', holds: (bpm: number) => bpm >= 120 },
] as const;

function tempoBandOf(track: JamTrack): string | undefined {
  const { bpm } = track;
  return bpm === undefined ? undefined : TEMPO_BANDS.find((band) => band.holds(bpm))?.id;
}

/** Read a typed tempo: a whole number of BPM in range, or undefined. */
export function parseBpm(text: string): number | undefined {
  const bpm = Math.round(Number(text.trim().replace(',', '.')));
  return text.trim() !== '' && bpm >= MIN_JAM_BPM && bpm <= MAX_JAM_BPM ? bpm : undefined;
}

// ── Links ─────────────────────────────────────────────────────────────────

const VIDEO_ID = /^[\w-]{11}$/;
const CHANNEL_ID = /^UC[\w-]{22}$/;

export function isVideoId(value: unknown): value is string {
  return typeof value === 'string' && VIDEO_ID.test(value);
}

/** The only place a track becomes an address. */
export function watchUrl(id: string): string | null {
  return isVideoId(id) ? `https://www.youtube.com/watch?v=${id}` : null;
}

export function channelUrl(channel: JamChannel): string {
  return `https://www.youtube.com/channel/${channel.id}`;
}

/** The video a pasted YouTube link names, or null when it names none. Takes the
    shapes YouTube itself hands out: the address bar, the Share button's
    youtu.be, Shorts, live streams, embeds and YouTube Music. */
export function videoIdFromLink(text: string): string | null {
  const trimmed = text.trim();
  if (trimmed === '') return null;
  let url: URL;
  try {
    url = new URL(/^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`);
  } catch {
    return null;
  }
  const host = url.hostname.toLowerCase().replace(/^(www|m|music)\./, '');
  const [first, second] = url.pathname.split('/').filter(Boolean);
  let id: string | null | undefined;
  if (host === 'youtu.be') id = first;
  else if (host === 'youtube.com' || host === 'youtube-nocookie.com')
    id = ['shorts', 'live', 'embed', 'v'].includes(first) ? second : url.searchParams.get('v');
  return isVideoId(id) ? id : null;
}

// ── The list ──────────────────────────────────────────────────────────────

export interface JamChannel {
  /** YouTube's channel id. */
  id: string;
  name: string;
}

/** The shipped list, flattened: every track carries its channel's name. */
export interface JamList {
  channels: JamChannel[];
  tracks: JamTrack[];
}

export const EMPTY_JAM_LIST: JamList = { channels: [], tracks: [] };

/** One track rebuilt field by field, or null when it has no usable id or name.
    A field that does not read is dropped on its own: a track with a garbled key
    is still a track. */
function normalizeTrack(raw: unknown): JamTrack | null {
  if (typeof raw !== 'object' || raw === null) return null;
  const { id, name, styles, key, bpm, channel, minutes, published } = raw as Record<
    string,
    unknown
  >;
  if (!isVideoId(id) || typeof name !== 'string' || name.trim() === '') return null;
  const track: JamTrack = {
    id,
    name: name.trim().slice(0, MAX_JAM_NAME_LENGTH),
    styles: Array.isArray(styles)
      ? [...new Set(styles.filter((s): s is string => STYLE_LABELS.has(s as string)))]
      : [],
  };
  if (typeof key === 'string' && parseKey(key)) track.key = key;
  if (typeof bpm === 'number') {
    const tempo = parseBpm(String(bpm));
    if (tempo !== undefined) track.bpm = tempo;
  }
  if (typeof channel === 'string' && channel.trim() !== '')
    track.channel = channel.trim().slice(0, MAX_JAM_NAME_LENGTH);
  if (typeof minutes === 'number' && Number.isFinite(minutes) && minutes > 0)
    track.minutes = Math.round(minutes);
  if (typeof published === 'string' && /^\d{4}-(0[1-9]|1[0-2])$/.test(published))
    track.published = published;
  return track;
}

/** Parse the shipped list, dropping what does not read rather than failing
    whole. A track names its channel by its place in `channels`, and one whose
    channel does not read is dropped with it: a track is never shown without
    saying whose it is. A video named twice keeps its first entry. */
export function normalizeJamList(parsed: unknown): JamList {
  const raw = parsed as { channels?: unknown; tracks?: unknown } | null;
  if (!Array.isArray(raw?.channels) || !Array.isArray(raw.tracks)) return EMPTY_JAM_LIST;
  const channels = raw.channels.map((entry: Partial<JamChannel> | null): JamChannel | null =>
    typeof entry?.id === 'string' && CHANNEL_ID.test(entry.id) && typeof entry.name === 'string'
      ? { id: entry.id, name: entry.name }
      : null,
  );
  const tracks = new Map<string, JamTrack>();
  for (const item of raw.tracks as ({ channel?: unknown } | null)[]) {
    const track = normalizeTrack(item);
    const channel = channels[item?.channel as number];
    if (track && channel && !tracks.has(track.id))
      tracks.set(track.id, { ...track, channel: channel.name });
  }
  return { channels: channels.filter((channel) => channel !== null), tracks: [...tracks.values()] };
}

/** Parse the user's own tracks from settings.json. */
export function normalizeJamTracks(parsed: unknown): JamTrack[] {
  if (!Array.isArray(parsed)) return [];
  const tracks = new Map<string, JamTrack>();
  for (const raw of parsed) {
    const track = normalizeTrack(raw);
    if (track && !tracks.has(track.id)) tracks.set(track.id, track);
    if (tracks.size >= MAX_OWN_JAM_TRACKS) break;
  }
  return [...tracks.values()];
}

/** Parse a stored list of video ids: favourites, recents, hidden tracks. */
export function normalizeVideoIds(parsed: unknown, max = Infinity): string[] {
  return Array.isArray(parsed) ? [...new Set(parsed.filter(isVideoId))].slice(0, max) : [];
}

// ── Views and filters ─────────────────────────────────────────────────────

/** Which tracks the panel lists, before any filter. `hidden` is how a hidden
    track is found again. */
export type JamView = 'all' | 'favorites' | 'recent' | 'hidden';

/** The user's half of the jam tracks: what `AppSettings` carries. */
export type JamTrackState = Pick<
  AppSettings,
  'jamTracks' | 'favoriteJamTracks' | 'recentJamTracks' | 'hiddenJamTracks'
>;

/** Every track there is: the user's own first, then the shipped list. An own
    entry wins over a shipped one for the same video, since it is the one the
    user wrote. */
export function allJamTracks(list: JamList, state: JamTrackState): JamTrack[] {
  if (state.jamTracks.length === 0) return list.tracks;
  const own = new Set(state.jamTracks.map((track) => track.id));
  return [...state.jamTracks, ...list.tracks.filter((track) => !own.has(track.id))];
}

/** The tracks a view lists. Favourites and Recent are in the order the user
    made them, latest first; the other two keep the list's order. A hidden track
    is out of every view but its own. */
export function tracksInView(tracks: JamTrack[], state: JamTrackState, view: JamView): JamTrack[] {
  const hidden = new Set(state.hiddenJamTracks);
  if (view === 'hidden') return tracks.filter((track) => hidden.has(track.id));
  const shown = tracks.filter((track) => !hidden.has(track.id));
  if (view === 'all') return shown;
  const byId = new Map(shown.map((track) => [track.id, track]));
  const ids = view === 'recent' ? state.recentJamTracks : [...state.favoriteJamTracks].reverse();
  return ids.map((id) => byId.get(id)).filter((track) => track !== undefined);
}

export type JamFacet = 'style' | 'tempo' | 'key' | 'channel';

/** What the panel is narrowed to; an empty string is "any". */
export type JamFilter = Record<JamFacet, string> & { search: string };

export const NO_JAM_FILTER: JamFilter = { search: '', style: '', tempo: '', key: '', channel: '' };

/** The values a track answers to on one facet. Empty when it states none. */
function facetValues(track: JamTrack, facet: JamFacet): string[] {
  if (facet === 'style') return stylesOf(track);
  const value =
    facet === 'tempo' ? tempoBandOf(track) : facet === 'key' ? keyIdOf(track) : track.channel;
  return value ? [value] : [];
}

function matchesFacet(track: JamTrack, facet: JamFacet, value: string): boolean {
  return value === '' || facetValues(track, facet).includes(value);
}

/** Every typed word has to appear somewhere in what the row says, in any
    order: "slow blues am" finds a slow blues in A minor. */
function matchesSearch(track: JamTrack, words: string[]): boolean {
  if (words.length === 0) return true;
  const text = [track.name, ...track.styles.map(styleLabel), track.key ?? '', track.channel ?? '']
    .join(' ')
    .toLowerCase();
  return words.every((word) => text.includes(word));
}

const JAM_FACETS: readonly JamFacet[] = ['style', 'key', 'tempo', 'channel'];

/** The tracks that pass every filter, leaving out one facet when asked — which
    is how that facet's own choices are counted. */
export function filterJamTracks(
  tracks: JamTrack[],
  filter: JamFilter,
  except?: JamFacet,
): JamTrack[] {
  const words = filter.search.toLowerCase().split(/\s+/).filter(Boolean);
  const facets = JAM_FACETS.filter((facet) => facet !== except && filter[facet] !== '');
  return tracks.filter(
    (track) =>
      facets.every((facet) => matchesFacet(track, facet, filter[facet])) &&
      matchesSearch(track, words),
  );
}

export interface JamOption {
  value: string;
  label: string;
  /** Tracks this choice would leave. Absent on the row that switches a filter
      off, which the panel adds itself. */
  count?: number;
  /** A kind of the style above it, whose count already includes this one. */
  nested?: boolean;
  /** A key's colour, the one its tile has in the list. See {@link keyTile}. */
  hue?: number;
}

/** The facets worth offering for these tracks: one that every track answers in
    the same way — a single channel, or a tempo nobody stated — narrows nothing,
    so its control is left out until it does. */
export function offeredFacets(tracks: JamTrack[]): JamFacet[] {
  return JAM_FACETS.filter((facet) => {
    const counts = new Map<string, number>();
    for (const track of tracks)
      for (const value of facetValues(track, facet))
        counts.set(value, (counts.get(value) ?? 0) + 1);
    return [...counts.values()].some((count) => count < tracks.length);
  });
}

/** Drop the parts of a filter whose control is not on screen, so a filter
    nobody can see never empties the list. */
export function effectiveFilter(filter: JamFilter, offered: readonly JamFacet[]): JamFilter {
  const next = { ...filter };
  for (const facet of JAM_FACETS) if (!offered.includes(facet)) next[facet] = '';
  return next;
}

/** One facet's choices with how many tracks each would leave, given the other
    filters. A choice that would leave none is not offered, except the one that
    is on. */
export function facetOptions(tracks: JamTrack[], filter: JamFilter, facet: JamFacet): JamOption[] {
  const counts = new Map<string, number>();
  for (const track of filterJamTracks(tracks, filter, facet))
    for (const value of facetValues(track, facet)) counts.set(value, (counts.get(value) ?? 0) + 1);
  const selected = filter[facet];
  if (selected !== '' && !counts.has(selected)) counts.set(selected, 0);

  const named = (order: readonly { id: string; label: string }[]) =>
    order.filter(({ id }) => counts.has(id)).map(({ id, label }) => ({ value: id, label }));
  // Only below a parent that is there to be nested under.
  const isNested = (id: string) =>
    STYLE_PARENTS[id as JamStyle]?.some((parent) => counts.has(parent)) ?? false;
  let options: JamOption[];
  if (facet === 'style')
    options = named(JAM_STYLES).map((option) =>
      isNested(option.value) ? { ...option, nested: true } : option,
    );
  else if (facet === 'tempo') options = named(TEMPO_BANDS);
  else if (facet === 'key')
    options = [...counts.keys()]
      .sort((a, b) => keyOrder(a) - keyOrder(b))
      .map((id) => ({ value: id, label: keyIdLabel(id), hue: keyIdHue(id) }));
  else
    options = [...counts.keys()]
      .sort((a, b) => a.localeCompare(b))
      .map((name) => ({ value: name, label: name }));
  return options.map((option) => ({ ...option, count: counts.get(option.value) }));
}

// ── What a row says ───────────────────────────────────────────────────────

const MONTHS = 'Jan Feb Mar Apr May Jun Jul Aug Sep Oct Nov Dec'.split(' ');

/** `Mar 2019`, or undefined when the month is not known. A row never cuts this
    off: it is what tells two tracks of the same name apart. */
export function publishedLabel(track: JamTrack): string | undefined {
  if (track.published === undefined) return undefined;
  const [year, month] = track.published.split('-');
  return `${MONTHS[Number(month) - 1]} ${year}`;
}

/** The line under a track's name: the styles its name does not already say, and
    its channel. `credited` is a channel named elsewhere on screen, which the
    line then leaves out. */
export function describeJamTrack(track: JamTrack, credited?: string): string {
  const name = track.name.toLowerCase();
  const styles = track.styles.map(styleLabel);
  return [
    styles.filter((label) => !name.includes(label.toLowerCase())).join(', '),
    track.channel !== credited && track.channel,
  ]
    .filter(Boolean)
    .join(' · ');
}

/** What a row's tile draws for a key: the key in at most five characters, and
    a hue that says which keys belong together. */
export interface KeyTile {
  label: string;
  /** Degrees, for `oklch`. */
  hue: number;
}

/** Semitones from a mode's root down to the major key with the same notes. */
const PARENT_OFFSET: Record<Mode, number> = {
  major: 0,
  dorian: 2,
  phrygian: 4,
  lydian: 5,
  mixolydian: 7,
  minor: 9,
  aeolian: 9,
  locrian: 11,
};
/** Where C major and A minor sit. Chosen so the guitar's everyday keys, a few
    fifths either side of them, land on the cool half of the wheel. */
const HUE_OF_C = 200;

/** Keys with the same notes share a hue (A minor and C major), and each fifth
    away turns it by a twelfth: neighbouring colours are neighbouring keys. */
function keyHue(pitch: number, mode: Mode): number {
  const parent = (pitch - PARENT_OFFSET[mode] + 12) % 12;
  return (HUE_OF_C + ((parent * 7) % 12) * 30) % 360;
}

export function keyTile(key: string): KeyTile | null {
  const parsed = parseKey(key);
  if (!parsed) return null;
  const { root, pitch, mode } = parsed;
  const suffix = mode === 'major' ? '' : mode === 'minor' ? 'm' : mode.slice(0, 3);
  return { label: root + suffix, hue: keyHue(pitch, mode) };
}

// ── The user's edits ──────────────────────────────────────────────────────

/** Add an id to a list, or take it out when it is there. */
export function toggleId(ids: string[], id: string): string[] {
  return ids.includes(id) ? ids.filter((other) => other !== id) : [...ids, id];
}

/** Put a track at the head of the recent list. */
export function noteRecent(recent: string[], id: string): string[] {
  return [id, ...recent.filter((other) => other !== id)].slice(0, MAX_RECENT_JAM_TRACKS);
}

/** Write one of the user's own tracks: in place when it is known, at the head
    of the list when it is new. */
export function saveOwnTrack(own: JamTrack[], track: JamTrack): JamTrack[] {
  return own.some((other) => other.id === track.id)
    ? own.map((other) => (other.id === track.id ? track : other))
    : [track, ...own].slice(0, MAX_OWN_JAM_TRACKS);
}

/** Delete one of the user's own tracks, and its star and place in Recent with
    it: nothing else would ever clear those out. */
export function deleteOwnTrack(state: JamTrackState, id: string): JamTrackState {
  const without = (ids: string[]) => ids.filter((other) => other !== id);
  return {
    jamTracks: state.jamTracks.filter((track) => track.id !== id),
    favoriteJamTracks: without(state.favoriteJamTracks),
    recentJamTracks: without(state.recentJamTracks),
    hiddenJamTracks: without(state.hiddenJamTracks),
  };
}
