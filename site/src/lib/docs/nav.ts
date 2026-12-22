/**
 * The docs table of contents, in reading order.
 *
 * Hand-maintained rather than globbed from the filesystem: order and grouping
 * are editorial decisions that a directory listing cannot express, and there
 * are few enough pages that a missing entry is obvious. The build catches a
 * stale `href` regardless, since prerendering fails on a broken internal link.
 */
export interface DocLink {
  href: string;
  label: string;
  /** One line, shown on the docs index. */
  blurb: string;
}

export interface DocSection {
  heading: string;
  links: DocLink[];
}

export const DOC_NAV: DocSection[] = [
  {
    heading: 'Start here',
    links: [
      {
        href: '/docs/getting-started',
        label: 'Getting started',
        blurb: 'Install, pick an audio device, scan your plugins, make a sound.',
      },
      {
        href: '/docs/opening-on-windows',
        label: 'Running it on Windows',
        blurb:
          'SmartScreen warns and Smart App Control blocks the unsigned build. Here is why, and the way past.',
      },
      {
        href: '/docs/opening-on-macos',
        label: 'Opening it on macOS',
        blurb: 'Gatekeeper calls the build damaged. It is not; here is the way past it.',
      },
      {
        href: '/docs/audio-setup',
        label: 'Audio setup and latency',
        blurb: 'Device types, buffer sizes, and what to do when it crackles.',
      },
    ],
  },
  {
    heading: 'Building',
    links: [
      {
        href: '/docs/rigs',
        label: 'Modules, chains and rigs',
        blurb: 'Add, reorder and bypass modules; split into parallel lanes; save the lot.',
      },
      {
        href: '/docs/patches',
        label: 'Knobs and patches',
        blurb: 'Map the parameters you play with and save them as a reusable patch.',
      },
      {
        href: '/docs/packages',
        label: 'Plugin packages',
        blurb: 'Install curated amps, cabs and effects from inside the app.',
      },
      {
        href: '/docs/tone3000',
        label: 'Tones from TONE3000',
        blurb: 'Browse the community capture library and load a tone as a patch.',
      },
      {
        href: '/docs/appearance',
        label: 'Appearance and backgrounds',
        blurb:
          "Theme and zoom, a module's name, colour and picture, and what sits behind the rack.",
      },
    ],
  },
  {
    heading: 'Playing',
    links: [
      {
        href: '/docs/levels',
        label: 'Levels, tuner and mute',
        blurb:
          'Input and output gain, the meters, MUTE, the tuner, module trims, auto level and the output limiter.',
      },
      {
        href: '/docs/scenes-and-songs',
        label: 'Scenes, songs and setlists',
        blurb:
          'Switch sounds inside a rig without a gap, give each song its rig and scene, and step through a set one press at a time.',
      },
      {
        href: '/docs/midi',
        label: 'MIDI control',
        blurb:
          'Put rigs, scenes, the tuner, the looper and any knob under a footswitch, and feed your pedal to MIDI-aware plugins.',
      },
      {
        href: '/docs/looper-and-metronome',
        label: 'Looper and metronome',
        blurb:
          'Record a phrase and play over it, keep the good takes, and practise against a click with its own tempo and accents.',
      },
      {
        href: '/docs/jam-tracks',
        label: 'Jam tracks',
        blurb:
          'Find a backing track by style and key, open it in your browser, and play over it with your rig.',
      },
      {
        href: '/docs/in-your-daw',
        label: 'In your DAW',
        blurb:
          'Run the same rig as a VST3 or Audio Unit on a track: what it shares with the app, what the DAW does instead, and scanning safely.',
      },
    ],
  },
  {
    heading: 'Reference',
    links: [
      {
        href: '/docs/backup',
        label: 'Backing up your work',
        blurb:
          'Save every rig, patch and setting to one file, put it back on any machine, or start afresh.',
      },
      {
        href: '/docs/troubleshooting',
        label: 'Troubleshooting',
        blurb: 'No sound, a plugin that will not scan, and other common walls.',
      },
    ],
  },
];

export const ALL_DOCS: DocLink[] = DOC_NAV.flatMap((section) => section.links);
