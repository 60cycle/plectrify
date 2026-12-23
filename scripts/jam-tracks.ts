/**
 * `pnpm jam-tracks` — rebuild the Jam tracks panel's list from YouTube.
 *
 * Reads every upload of the channels below through the official YouTube Data
 * API, keeps the ones that are backing tracks, reads key, tempo and style off
 * each one (`jamTrackTitles.ts`) and writes the list the app ships.
 *
 *   pnpm jam-tracks                 Uses the key in ~/.config/youtube-api-key
 *   pnpm jam-tracks --key-file <f>  Uses the key in <f>
 *
 * The key stays in that file: it is sent as a header, so it is in no address
 * and no log, and it never enters the repo.
 *
 * ⚠ YouTube's API terms apply to what this writes: data from the API may be
 * kept 30 days, then has to be refreshed or deleted, and building new data out
 * of it is restricted. Settle that before a list made here is published — see
 * ui/src/features/jamtracks/AGENTS.md.
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { parseArgs } from 'node:util';
import { factsOf, isBackingTrackTitle } from './jamTrackTitles.ts';
import { fail } from './shared.ts';

interface Channel {
  id: string;
  name: string;
  /** A style every video of the channel states outside its title. */
  style?: string;
}

const CHANNELS: Channel[] = [
  { id: 'UCqAZJmEC2-C9roOB4vgzROA', name: 'Elevated Jam Tracks' },
  { id: 'UC1-BjQoTDrJA4UI1tgGEsIQ', name: 'Guitare Improvisation' },
  { id: 'UCEXDaXzYhqYdLCQ3Ce7U2Og', name: 'Quist' },
  // "Learn how to play jazz …" opens all 102 descriptions; few titles say it.
  { id: 'UCJNbZGFkHFqkWds_IYLwOtg', name: 'QGVideos', style: 'jazz' },
];

/** Videos left out by hand, each with its reason. */
const EXCLUDED = new Map([
  ['FlceO2EVHXo', "a Jimi Hendrix song, not the channel's own"],
  ['iqiQ8KHFR94', "a Linkin Park song, not the channel's own"],
]);

/** Shorter than this is a clip, not something to jam over. Low enough for one
    pass through a jazz standard. */
const MIN_SECONDS = 90;

const OUTPUT = join(import.meta.dirname, '../ui/src/features/jamtracks/jam-tracks.json');

const { values } = parseArgs({
  options: {
    'key-file': { type: 'string', default: join(homedir(), '.config/youtube-api-key') },
  },
});

function readKey(): string {
  try {
    return readFileSync(values['key-file'], 'utf8').trim();
  } catch {
    return fail(`No YouTube API key in ${values['key-file']}.`);
  }
}

const apiKey = readKey();

interface Page<T> {
  items?: T[];
  nextPageToken?: string;
}

async function get<T>(resource: string, params: Record<string, string>): Promise<Page<T>> {
  const url = `https://www.googleapis.com/youtube/v3/${resource}?${new URLSearchParams(params)}`;
  const response = await fetch(url, { headers: { 'X-Goog-Api-Key': apiKey } });
  if (!response.ok) {
    const body = (await response.json().catch(() => null)) as {
      error?: { message?: string };
    } | null;
    fail(`YouTube refused ${resource}: ${response.status} ${body?.error?.message ?? ''}`);
  }
  return (await response.json()) as Page<T>;
}

/** `PT1H2M3S` in seconds. */
function secondsOf(duration: string): number {
  const match = /^P(?:(\d+)D)?(?:T(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?)?$/.exec(duration);
  if (!match) return 0;
  const [days, hours, minutes, seconds] = match.slice(1).map((part) => Number(part ?? 0));
  return ((days! * 24 + hours!) * 60 + minutes!) * 60 + seconds!;
}

/** Ids of everything a channel has published, newest first. */
async function uploadsOf(channelId: string): Promise<string[]> {
  const channel = await get<{ contentDetails: { relatedPlaylists: { uploads: string } } }>(
    'channels',
    { part: 'contentDetails', id: channelId },
  );
  const playlistId = channel.items?.[0]?.contentDetails.relatedPlaylists.uploads;
  if (!playlistId) return fail(`YouTube knows no channel ${channelId}.`);
  const ids: string[] = [];
  let pageToken = '';
  do {
    const page = await get<{ contentDetails: { videoId: string } }>('playlistItems', {
      part: 'contentDetails',
      playlistId,
      maxResults: '50',
      ...(pageToken && { pageToken }),
    });
    ids.push(...(page.items ?? []).map((item) => item.contentDetails.videoId));
    pageToken = page.nextPageToken ?? '';
  } while (pageToken);
  return ids;
}

interface Video {
  id: string;
  snippet: { title: string; description: string; publishedAt: string };
  contentDetails: { duration: string };
  statistics?: { viewCount?: string };
}

/** Up to this many requests at once: a channel's videos come in dozens of pages
    that do not depend on each other. */
const PARALLEL = 8;

async function videosOf(ids: string[]): Promise<Video[]> {
  const pages: string[][] = [];
  for (let start = 0; start < ids.length; start += 50) pages.push(ids.slice(start, start + 50));
  const videos: Video[] = [];
  for (let start = 0; start < pages.length; start += PARALLEL) {
    const answers = await Promise.all(
      pages.slice(start, start + PARALLEL).map((page) =>
        get<Video>('videos', {
          part: 'snippet,contentDetails,statistics',
          id: page.join(','),
        }),
      ),
    );
    videos.push(...answers.flatMap((answer) => answer.items ?? []));
  }
  return videos;
}

/** Most played first over all channels together: with hundreds of tracks to a
    style, the order is what puts the ones people come back to on top. The
    counts are not kept. */
const kept: { views: number; track: object }[] = [];
const uploads = await Promise.all(CHANNELS.map(async ({ id }) => videosOf(await uploadsOf(id))));
for (const [index, channel] of CHANNELS.entries()) {
  const videos = uploads[index]!;
  const tracks = videos
    .filter(
      (video) =>
        isBackingTrackTitle(video.snippet.title) &&
        secondsOf(video.contentDetails.duration) >= MIN_SECONDS &&
        !EXCLUDED.has(video.id),
    )
    .map((video) => {
      const facts = factsOf(video.snippet.title, video.snippet.description);
      const styles = new Set([...(channel.style ? [channel.style] : []), ...facts.styles]);
      return {
        views: Number(video.statistics?.viewCount ?? 0),
        track: {
          id: video.id,
          ...facts,
          styles: [...styles],
          // The channel's place in the list above it, not its name 1,700 times.
          channel: index,
          minutes: Math.max(1, Math.round(secondsOf(video.contentDetails.duration) / 60)),
          published: video.snippet.publishedAt.slice(0, 7),
        },
      };
    });
  if (tracks.length === 0) fail(`No backing tracks found on ${channel.name}.`);
  kept.push(...tracks);
  const without = (what: 'key' | 'bpm' | 'styles') =>
    tracks.filter(({ track }) => (what === 'styles' ? !track.styles.length : !track[what])).length;
  console.log(
    `${channel.name}: ${tracks.length} of ${videos.length} uploads kept, ${without('key')} ` +
      `without a key, ${without('bpm')} without a tempo, ${without('styles')} without a style`,
  );
}
kept.sort((a, b) => b.views - a.views);

// One track per line, so a refresh reads as the tracks that changed.
const lines = (rows: object[]) => rows.map((row) => `    ${JSON.stringify(row)}`).join(',\n');
const fetched = new Date().toISOString().slice(0, 10);
writeFileSync(
  OUTPUT,
  `{\n  "fetched": "${fetched}",\n` +
    `  "channels": [\n${lines(CHANNELS.map(({ id, name }) => ({ id, name })))}\n  ],\n` +
    `  "tracks": [\n${lines(kept.map(({ track }) => track))}\n  ]\n}\n`,
);
console.log(`Wrote ${kept.length} tracks to ${OUTPUT}`);
