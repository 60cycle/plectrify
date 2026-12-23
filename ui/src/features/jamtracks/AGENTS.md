# AGENTS.md — `ui/src/features/jamtracks/`

Guidance for AI coding agents working in this folder. It continues the root
[AGENTS.md](../../../../AGENTS.md), which keeps a short summary of this slice and the
rules that hold everywhere; the reasoning lives here.

## What it is

A panel that finds a backing track and opens it on YouTube in the user's own
browser, with the rig playing on beside it. It is a list of links and nothing
more. An embedded player was turned down: YouTube's terms forbid blocking its
ads, and a plain link leaves the video, its ads and its view count with the
channel.

It needs nothing from the engine but `openExternalUrl`, so there is no
`HostCapabilities` gate and it works in the DAW build too.

- `JamTracksTool.svelte` — the panel; `JamTrackEditor.svelte` — adding and
  editing the user's own links; `jamList.ts` — the only place that knows where
  the shipped list comes from.
- `lib/engine/jamTracks.ts` — every rule, pure and tested: the list's format,
  keys, styles, links, filters, the user's edits.
- `jam-tracks.json` — the shipped list, generated; never edit it by hand.
- `scripts/jam-tracks.ts` (`pnpm jam-tracks`) writes it, reading titles and
  descriptions with `scripts/jamTrackTitles.ts`, which is tested from `ui/`.

The user's half is in `settings.json`: `jamTracks` (their own links),
`favoriteJamTracks`, `recentJamTracks`, `hiddenJamTracks`. A star is kept even
when the shipped list no longer holds the track.

## Rules

- **An address is built, never stored.** The list and the settings hold a video
  id, checked by shape, and `watchUrl` is the only thing that makes a URL of it.
  A tampered file can name a video that does not exist, not another site.
- **Not stated means not stated.** Style, key and tempo are read from the
  title's own words, and key and tempo also from a labelled line of the
  description ("Key: Eb"). A track that names no key has none, and a filter on
  key leaves it out. Nothing listens to the audio, and nothing guesses: a chord
  progression ("Am B7 E7 Am") is not a key, and "115 to 230 bpm" is not a tempo.
- **A filter that cannot narrow the list is not shown** (`offeredFacets`).
- **Two spellings are one key.** G# and Ab filter together; the row shows the
  spelling the title used. A bare letter ("Jam in E") is listed as major.
- **Always name the channel**: on every row, or in the list's header while all
  of the list is one channel's (the Channel filter is on). A row whose channel is
  not the header's names it.
- A channel reuses its titles (one name and key covers 22 videos, one standard
  comes at six tempos), so a row also shows its length, tempo and month, and
  never cuts the month off. It leaves out a style its name already says.

## The tile, and why it is not a thumbnail

Each row leads with its key on a tile of our own. Keys with the same notes share
a hue (A minor and C major) and each fifth turns it by a twelfth (`keyTile`), so
tracks that fit together look alike. Pointed at, the tile turns into a play
triangle; that replaced a tooltip that covered the row above on every hover.

The key filter shows the same colour as a dot beside each key. In the filter
menus a count has a column of its own (`Select`'s `item` snippet), and a kind of
rock is indented under Rock, or of jazz under Jazz, because the parent's count
already includes it (`STYLE_PARENTS`), so the numbers are not meant to add up.

YouTube's thumbnails are not used. Its terms of service allow showing content
only as the service authorises, and the API's terms attach conditions a list
like this does not meet: the picture unaltered and at least 120 × 70 px, YouTube
branding on the page, and the 30-day refresh. The artwork is also the channel's
own. Loading one from YouTube's servers would tell Google which tracks each user
is looking at, before a click. If a channel gives permission, bundle its
pictures rather than linking to them.

## Where the list comes from, and what limits it

The channels are in `scripts/jam-tracks.ts`, at most five of them. A channel is
picked by looking at it (a named musician, a catalogue from before AI music
tools, no mention of AI in its texts), because the API does not report YouTube's
"altered content" label. Every backing track of a channel is listed, most played
first over all of them. Left out are clips under 90 seconds, talks and lessons,
and Guitare Improvisation's "+ Free Backing Track" videos, which are performances
with a download. Two of the channels play jazz standards and well-known songs, so
the list is not only the channels' own compositions.

After changing `jamTrackTitles.ts`, compare its key with the description's where
a video states both: 62 of 65 agreed when the reader was written, and the other
three named the same root with a mode added.

⚠ **The list is made from YouTube Data API data, and the API's terms restrict
publishing it.** Settle these before it ships in a release or goes on the site:

- Data from the API may be kept 30 days, then has to be refreshed or deleted
  (III.E.4.d). `fetched` in the file is the date it was read. A copy inside an
  installed app cannot be refreshed, so a shipped list would have to be fetched
  at runtime instead; `loadJamList` is the one function that would change.
- Making new data out of API data (III.E.4.h) and combining several owners'
  channels (III.E.2) are restricted. The style tags are the first, and one list
  of four channels in order of views is the second.

The ways round are a list each channel's owner supplies, or titles and links
copied by hand: neither is API data.

The API key is the maintainer's, read from a file outside the repo and sent as a
header. It never enters the repo, a log or an address.
