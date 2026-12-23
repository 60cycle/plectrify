import { describe, expect, it } from 'vitest';
import shippedList from '../../features/jamtracks/jam-tracks.json';
import {
  JAM_KEY_CHOICES,
  JAM_STYLES,
  NO_JAM_FILTER,
  allJamTracks,
  channelUrl,
  deleteOwnTrack,
  describeJamTrack,
  effectiveFilter,
  facetOptions,
  filterJamTracks,
  keyChoiceOf,
  keyId,
  keyTile,
  noteRecent,
  normalizeJamList,
  normalizeJamTracks,
  normalizeVideoIds,
  offeredFacets,
  parseBpm,
  parseKey,
  publishedLabel,
  saveOwnTrack,
  toggleId,
  tracksInView,
  videoIdFromLink,
  watchUrl,
  type JamFilter,
  type JamTrackState,
} from './jamTracks';
import type { JamTrack } from './types';

const id = (n: number) => `video${String(n).padStart(6, '0')}`;
const CHANNEL = 'UCqAZJmEC2-C9roOB4vgzROA';
const NO_STATE: JamTrackState = {
  jamTracks: [],
  favoriteJamTracks: [],
  recentJamTracks: [],
  hiddenJamTracks: [],
};
const filter = (part: Partial<JamFilter>): JamFilter => ({ ...NO_JAM_FILTER, ...part });
const ids = (tracks: JamTrack[]) => tracks.map((track) => track.id);

const TRACKS: JamTrack[] = [
  { id: id(1), name: 'Slow Burn', styles: ['blues-rock'], key: 'Am', bpm: 70, channel: 'One' },
  { id: id(2), name: 'Golden Hour', styles: [], key: 'G#', channel: 'One' },
  {
    id: id(3),
    name: 'Night Drive',
    styles: ['funk', 'groove'],
    key: 'Ab',
    bpm: 120,
    channel: 'Two',
  },
  { id: id(4), name: 'Letting Go', styles: ['ballad'], channel: 'Two' },
];

describe('links', () => {
  it('finds the video in every shape YouTube hands out', () => {
    for (const link of [
      'https://www.youtube.com/watch?v=btAvJJT9kys',
      'https://www.youtube.com/watch?list=PL123&v=btAvJJT9kys&t=42s',
      'https://youtu.be/btAvJJT9kys?si=abc',
      'youtu.be/btAvJJT9kys',
      'https://m.youtube.com/watch?v=btAvJJT9kys',
      'https://music.youtube.com/watch?v=btAvJJT9kys',
      'https://www.youtube.com/shorts/btAvJJT9kys',
      'https://www.youtube.com/live/btAvJJT9kys?feature=share',
      'https://www.youtube-nocookie.com/embed/btAvJJT9kys',
      '  www.youtube.com/watch?v=btAvJJT9kys  ',
    ])
      expect(videoIdFromLink(link), link).toBe('btAvJJT9kys');
  });

  it('refuses anything that is not one YouTube video', () => {
    for (const link of [
      '',
      'jam track',
      'https://example.com/watch?v=btAvJJT9kys',
      'https://youtube.com.example.com/watch?v=btAvJJT9kys',
      'https://notyoutube.com/watch?v=btAvJJT9kys',
      'https://www.youtube.com/@ElevatedJamTracks',
      'https://www.youtube.com/playlist?list=PL123',
      'https://www.youtube.com/watch?v=short',
      'javascript:alert(1)',
    ])
      expect(videoIdFromLink(link), link).toBeNull();
  });

  it('builds an address from an id and from nothing else', () => {
    expect(watchUrl('btAvJJT9kys')).toBe('https://www.youtube.com/watch?v=btAvJJT9kys');
    expect(watchUrl('../../evil')).toBeNull();
    expect(watchUrl('btAvJJT9kys&x=1')).toBeNull();
  });
});

describe('keys and tempo', () => {
  it('reads the short form and refuses the rest', () => {
    expect(parseKey('F#m')).toEqual({ root: 'F#', pitch: 6, mode: 'minor' });
    expect(parseKey('B dorian')).toEqual({ root: 'B', pitch: 11, mode: 'dorian' });
    expect(parseKey('Cb')?.pitch).toBe(11);
    for (const key of ['', 'H', 'a', 'Amaj7', 'C purple']) expect(parseKey(key), key).toBeNull();
  });

  it('treats two spellings of a key as one', () => {
    expect(keyId('G#')).toBe(keyId('Ab'));
    expect(keyId('G#')).not.toBe(keyId('G#m'));
    expect(keyChoiceOf('Ab')).toBe('G#');
    expect(keyChoiceOf(undefined)).toBe('');
    expect(new Set(JAM_KEY_CHOICES.map((choice) => keyId(choice.value))).size).toBe(24);
  });

  it('reads a typed tempo, or none', () => {
    expect(parseBpm(' 92 ')).toBe(92);
    expect(parseBpm('92,6')).toBe(93);
    for (const text of ['', '  ', 'fast', '5', '900']) expect(parseBpm(text), text).toBeUndefined();
  });
});

describe('normalizing', () => {
  it('rebuilds a track and drops only the fields that do not read', () => {
    expect(
      normalizeJamTracks([
        {
          id: id(1),
          name: '  Slow Burn ',
          styles: ['blues', 'nonsense', 'blues', 4],
          key: 'H',
          bpm: 9999,
          channel: ' ',
          minutes: -1,
          published: '2020-13',
          url: 'https://example.com',
        },
      ]),
    ).toEqual([{ id: id(1), name: 'Slow Burn', styles: ['blues'] }]);
  });

  it('drops tracks with no usable id or name, and repeats', () => {
    const good = { id: id(1), name: 'A', styles: [] };
    expect(
      normalizeJamTracks([null, 4, { id: 'nope', name: 'x' }, { id: id(2) }, good, good]),
    ).toEqual([good]);
    expect(normalizeJamTracks('junk')).toEqual([]);
  });

  it('gives every shipped track its channel, and skips a malformed channel', () => {
    const list = normalizeJamList({
      channels: [
        { id: 'https://example.com', name: 'Two' },
        { id: CHANNEL, name: 'One' },
      ],
      tracks: [
        { id: id(1), name: 'A', channel: 1 },
        { id: id(2), name: 'B', channel: 0 },
        { id: id(3), name: 'C', channel: 7 },
        { id: id(4), name: 'D' },
        null,
      ],
    });
    expect(list.channels).toEqual([{ id: CHANNEL, name: 'One' }]);
    expect(list.tracks).toEqual([{ id: id(1), name: 'A', styles: [], channel: 'One' }]);
    expect(channelUrl(list.channels[0])).toBe(`https://www.youtube.com/channel/${CHANNEL}`);
    expect(normalizeJamList(null).tracks).toEqual([]);
  });

  it('keeps well-formed ids once, up to the cap', () => {
    expect(normalizeVideoIds([id(1), id(1), 'x', 4, id(2)])).toEqual([id(1), id(2)]);
    expect(normalizeVideoIds([id(1), id(2)], 1)).toEqual([id(1)]);
  });
});

describe('the shipped list', () => {
  const raw = shippedList.tracks;
  const list = normalizeJamList(shippedList);

  it('reads back whole: nothing in it is malformed or named twice', () => {
    expect(list.tracks.length).toBeGreaterThan(3000);
    expect(list.channels).toEqual(shippedList.channels);
    expect(list.tracks).toEqual(
      raw.map((track) => ({ ...track, channel: shippedList.channels[track.channel].name })),
    );
  });

  it('names only styles the filter offers', () => {
    const known = new Set<string>(JAM_STYLES.map((style) => style.id));
    expect(raw.flatMap((track) => track.styles).filter((style) => !known.has(style))).toEqual([]);
  });
});

describe('views', () => {
  const state: JamTrackState = {
    ...NO_STATE,
    favoriteJamTracks: [id(1), id(4), id(9)],
    recentJamTracks: [id(3), id(2), id(1)],
    hiddenJamTracks: [id(2)],
  };

  it('lists favourites and recents latest first, and hides what is hidden', () => {
    expect(ids(tracksInView(TRACKS, state, 'all'))).toEqual([id(1), id(3), id(4)]);
    expect(ids(tracksInView(TRACKS, state, 'favorites'))).toEqual([id(4), id(1)]);
    expect(ids(tracksInView(TRACKS, state, 'recent'))).toEqual([id(3), id(1)]);
    expect(ids(tracksInView(TRACKS, state, 'hidden'))).toEqual([id(2)]);
  });

  it('puts the user’s own tracks first, over a shipped one for the same video', () => {
    const own: JamTrack = { id: id(3), name: 'Mine', styles: [] };
    const all = allJamTracks({ channels: [], tracks: TRACKS }, { ...NO_STATE, jamTracks: [own] });
    expect(ids(all)).toEqual([id(3), id(1), id(2), id(4)]);
    expect(all[0].name).toBe('Mine');
  });
});

describe('filters', () => {
  it('finds a compound style under the styles it is made of', () => {
    for (const style of ['blues-rock', 'blues', 'rock'])
      expect(ids(filterJamTracks(TRACKS, filter({ style }))), style).toEqual([id(1)]);
  });

  it('narrows by key across spellings, by tempo band and by channel, together', () => {
    const key = keyId('Ab')!;
    expect(ids(filterJamTracks(TRACKS, filter({ key })))).toEqual([id(2), id(3)]);
    expect(ids(filterJamTracks(TRACKS, filter({ key, tempo: 'fast' })))).toEqual([id(3)]);
    expect(ids(filterJamTracks(TRACKS, filter({ key, channel: 'One' })))).toEqual([id(2)]);
    expect(ids(filterJamTracks(TRACKS, filter({ tempo: 'slow' })))).toEqual([id(1)]);
  });

  it('searches name, style, key and channel, every word in any order', () => {
    expect(ids(filterJamTracks(TRACKS, filter({ search: 'rock slow' })))).toEqual([id(1)]);
    expect(ids(filterJamTracks(TRACKS, filter({ search: 'two' })))).toEqual([id(3), id(4)]);
    expect(filterJamTracks(TRACKS, filter({ search: 'slow funk' }))).toEqual([]);
  });

  it('offers only the filters that can narrow the list', () => {
    expect(offeredFacets(TRACKS)).toEqual(['style', 'key', 'tempo', 'channel']);
    const plain = TRACKS.map(({ bpm: _, ...track }) => ({ ...track, channel: 'One' }));
    expect(offeredFacets(plain)).toEqual(['style', 'key']);
    expect(offeredFacets([])).toEqual([]);
  });

  it('ignores a filter whose control is gone', () => {
    const stale = filter({ tempo: 'slow', style: 'funk', search: 'x' });
    expect(effectiveFilter(stale, ['style'])).toEqual(filter({ style: 'funk', search: 'x' }));
  });

  it('counts each choice under the other filters, keeping the one that is on', () => {
    expect(facetOptions(TRACKS, filter({ channel: 'One' }), 'key')).toEqual([
      { value: '8-major', label: 'G#/Ab major', hue: keyTile('Ab')?.hue, count: 1 },
      { value: '9-minor', label: 'A minor', hue: keyTile('Am')?.hue, count: 1 },
    ]);
    expect(facetOptions(TRACKS, filter({ channel: 'One' }), 'channel')).toEqual([
      { value: 'One', label: 'One', count: 2 },
      { value: 'Two', label: 'Two', count: 2 },
    ]);
    expect(facetOptions(TRACKS, filter({ search: 'letting', tempo: 'fast' }), 'tempo')).toEqual([
      { value: 'fast', label: 'Fast (120 and up)', count: 0 },
    ]);
  });

  it('nests a kind of a style only under a style that is there', () => {
    const nested = (narrowed: Partial<JamFilter>) =>
      facetOptions(TRACKS, filter(narrowed), 'style')
        .filter((option) => option.nested)
        .map((option) => option.value);
    expect(nested({})).toEqual(['blues-rock']);
    // The choice that is on stays listed when nothing matches, parentless.
    expect(nested({ search: 'nothing', style: 'blues-rock' })).toEqual([]);
  });
});

describe('rows and edits', () => {
  it('says what is stated and nothing else', () => {
    expect(describeJamTrack(TRACKS[0])).toBe('Blues rock · One');
    expect(describeJamTrack(TRACKS[0], 'One')).toBe('Blues rock');
    // The name says it already.
    const named = { ...TRACKS[0], name: 'Dirty Blues Rock', styles: ['blues-rock', 'chill'] };
    expect(describeJamTrack(named)).toBe('Chill · One');
    expect(describeJamTrack(TRACKS[3], 'Two')).toBe('Ballad');
    expect(publishedLabel({ ...TRACKS[3], published: '2019-03' })).toBe('Mar 2019');
    expect(publishedLabel(TRACKS[3])).toBeUndefined();
    expect(describeJamTrack({ id: id(1), name: 'A', styles: [] }, 'One')).toBe('');
  });

  it('names a tile’s key and gives keys with the same notes one colour', () => {
    expect(keyTile('F#m')?.label).toBe('F#m');
    expect(keyTile('Bb')?.label).toBe('Bb');
    expect(keyTile('B dorian')?.label).toBe('Bdor');
    expect(keyTile('H')).toBeNull();
    for (const [key, relative] of [
      ['Am', 'C'],
      ['Em', 'G'],
      ['B dorian', 'A'],
      ['E mixolydian', 'A'],
      ['G#', 'Ab'],
    ])
      expect(keyTile(key)?.hue, key).toBe(keyTile(relative)?.hue);
    // A fifth up is the next colour round.
    expect(keyTile('G')!.hue - keyTile('C')!.hue).toBe(30);
  });

  it('toggles a star and moves a reopened track to the head of Recent', () => {
    expect(toggleId([id(1)], id(2))).toEqual([id(1), id(2)]);
    expect(toggleId([id(1), id(2)], id(1))).toEqual([id(2)]);
    expect(noteRecent([id(1), id(2)], id(2))).toEqual([id(2), id(1)]);
    const many = Array.from({ length: 30 }, (_, n) => id(n));
    expect(noteRecent(many, id(99))).toHaveLength(30);
  });

  it('saves in place or at the head, and deletes every trace', () => {
    const own = saveOwnTrack(saveOwnTrack([], TRACKS[0]), TRACKS[1]);
    expect(ids(own)).toEqual([id(2), id(1)]);
    const renamed = saveOwnTrack(own, { ...TRACKS[0], name: 'New' });
    expect(renamed.map((track) => track.name)).toEqual(['Golden Hour', 'New']);
    expect(
      deleteOwnTrack(
        {
          jamTracks: own,
          favoriteJamTracks: [id(1), id(2)],
          recentJamTracks: [id(1)],
          hiddenJamTracks: [],
        },
        id(1),
      ),
    ).toEqual({ ...NO_STATE, jamTracks: [TRACKS[1]], favoriteJamTracks: [id(2)] });
  });
});
