/**
 * Backing the user's work up to a file, and putting it back.
 *
 * The engine does all of it — the file dialog, the archive, the replacement —
 * and reports on one `backupState` stream. This module is the page's half:
 * the shape of that stream, the reducer over it, and the wording, which lives
 * here rather than in C++ for the same reason `describeInstallError` does.
 *
 * Deliberately not a request/response pair. A user can sit in a save dialog
 * for minutes, far past the bridge's 15 s deadline, so this copies the shape
 * `installPackages` uses: fire the intent, then read a stream of state.
 */

/** Where an operation has got to.
 *
 * `choosing` covers the file dialog being open, which is the long part and the
 * part nothing on screen can hurry. `cancelled` is a first-class outcome, not
 * a failure: closing a file dialog is an ordinary thing to do and must not
 * leave an error on the panel. */
export type BackupPhase = 'idle' | 'choosing' | 'working' | 'done' | 'failed' | 'cancelled';

/** Which operation a state belongs to. They share a stream because only one
    can ever be in flight: the first two are gated behind a modal file dialog,
    and a reset ends the process.

    A reset reports `working` and, when it was refused or could not be
    scheduled or restarted, `failed`. It never reports `done` — success is the
    app restarting, and this page goes with it. The launch after a reset that
    could not remove everything reports `failed` too, once the page asks
    (`incomplete`, with the leftovers in `detail`). */
export type BackupAction = 'backup' | 'restore' | 'reset';

const ACTIONS: BackupAction[] = ['backup', 'restore', 'reset'];

export interface BackupState {
  phase: BackupPhase;
  action: BackupAction;
  /** The archive written or read, as an absolute path. Shown back to the user
      so "Saved" says where; empty until the dialog returns. */
  path: string;
  /** How much the archive turned out to hold. */
  counts: { rigs: number; patches: number };
  /** The platform slug the archive records (`windows-x64`, `macos-arm64`).
      Only interesting on a restore, and only when it is not this machine's. */
  platform: string;
  /** A short token from the engine; run it through describeBackupError. */
  error?: string;
  /** More, when the engine has it — the names a reset could not remove, and
      where to find them. A sentence in its own right, shown after the error's. */
  detail: string;
}

/** Nothing has happened yet. Also what a panel resets to when it closes. */
export const IDLE_BACKUP: BackupState = {
  phase: 'idle',
  action: 'backup',
  path: '',
  counts: { rigs: 0, patches: 0 },
  platform: '',
  detail: '',
};

const str = (value: unknown): string => (typeof value === 'string' ? value : '');
const num = (value: unknown): number => (typeof value === 'number' && value >= 0 ? value : 0);

const PHASES: BackupPhase[] = ['idle', 'choosing', 'working', 'done', 'failed', 'cancelled'];

/** Folds one engine push into the panel's state.
 *
 * Total over whatever arrives: the stream crosses the bridge as loose JSON, and
 * a push with an unreadable phase must leave the panel as it was rather than
 * blanking it. */
export function reduceBackupState(previous: BackupState, event: unknown): BackupState {
  const raw = (event ?? {}) as Record<string, unknown>;
  const phase = str(raw.phase) as BackupPhase;
  if (!PHASES.includes(phase)) return previous;

  const counts = (raw.counts ?? {}) as Record<string, unknown>;
  return {
    phase,
    action: ACTIONS.includes(str(raw.action) as BackupAction)
      ? (str(raw.action) as BackupAction)
      : 'backup',
    path: str(raw.path),
    counts: { rigs: num(counts.rigs), patches: num(counts.patches) },
    platform: str(raw.platform),
    error: str(raw.error) || undefined,
    detail: str(raw.detail),
  };
}

/** Human-readable reason for a failed operation. The engine sends short tokens
 *  so the wording lives here, next to the rest of the panel's copy. */
export function describeBackupError(error: string | undefined): string {
  switch (error) {
    case 'empty':
      return 'There is nothing to back up yet — save a rig or a patch first.';
    case 'write':
      return "Couldn't write the backup. Check there is room on the disk.";
    case 'save':
      return "Couldn't save the backup to that location. Try another folder.";
    case 'notBackup':
      return 'That file is not a Plectrify backup.';
    case 'newerFormat':
      return 'That backup was written by a newer version of Plectrify. Update, then try again.';
    case 'dataRoot':
      return "Couldn't open the Plectrify data folder, so nothing was changed.";
    case 'damaged':
      return 'The backup could not be unpacked; it may be damaged.';
    case 'reset':
      return "Couldn't prepare the reset, so nothing was changed. Check the Plectrify data folder can be written to.";
    case 'relaunch':
      return "Couldn't restart Plectrify, so nothing was reset. Quit and reopen it, then try again.";
    case 'inUse':
      return 'A Plectrify plugin is open in another app, so nothing was reset. Close that app, then try again.';
    case 'snapshot':
      return "Couldn't save the backup a reset takes first, so nothing was reset. Check there is room on the disk.";
    case 'incomplete':
      return 'The reset could not remove everything.';
    case 'undoSnapshot':
      return "Couldn't save a copy of what is here now, so nothing was restored. Check there is room on the disk.";
    case 'missingCopy':
      return 'That backup is no longer there, so nothing was restored.';
    default:
      return error || 'Something went wrong.';
  }
}

/** What the Backup card's status line says a restore did.
 *
 * `thisPlatform` is the running build's slug (AppInfo.platform maps onto it),
 * and a mismatch earns a sentence: rigs and patches restore fine across
 * operating systems, but a patch's plugin state names its capture by absolute
 * path, and those paths are per-OS. Better to say so than to let someone find
 * a silent amp. */
export function describeRestoreOutcome(state: BackupState, thisPlatform: string): string {
  const { rigs, patches } = state.counts;
  const count = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;
  const restored = `Restored ${count(rigs, 'rig', 'rigs')} and ${count(patches, 'patch', 'patches')}.`;

  const crossPlatform =
    state.platform && thisPlatform && state.platform !== thisPlatform
      ? ' It was made on another operating system, so any patch that loads a capture or impulse response will need pointing at this machine’s copy.'
      : '';

  return restored + crossPlatform;
}

/** The slug the engine stamps into an archive, for the platform comparison
    above. AppInfo.platform is the page's only view of which OS this is. */
export function platformSlug(platform: 'windows' | 'macos' | 'linux' | undefined): string {
  if (platform === 'macos') return 'macos-arm64';
  if (platform === 'linux') return 'linux-x64';
  if (platform === 'windows') return 'windows-x64';
  return '';
}

/** The backups folder under the data root — `safety::folderName` in
    Source/backup/SafetyCopies.h; keep the two in step. */
export const BACKUPS_DIR = 'backups';

/** What wrote an archive into the backups folder: the user (Back up now), or
    a restore or reset taking a safety copy of what it replaced. */
export type SafetyCopyKind = 'backup' | 'restore' | 'reset';

const KINDS: SafetyCopyKind[] = ['backup', 'restore', 'reset'];

/** One archive in the backups folder (Source/backup/SafetyCopies.h): one of
 *  the user's own backups, which are never removed, or one of the safety
 *  copies a restore or reset takes, of which the engine keeps the newest fifty.
 *  The type keeps the older name: both kinds are listed, and put back, alike. */
export interface SafetyCopy {
  /** The engine's name for it — the page sends it back to restore it, and
      never sees a path. */
  id: string;
  kind: SafetyCopyKind;
  /** ISO-8601, when it was taken. */
  createdAt: string;
  /** What it holds, from its manifest. */
  counts: { rigs: number; patches: number };
}

/** Reads one `safetyCopies` push: every archive in the folder, newest first.
 *
 * Total over whatever arrives, like reduceBackupState: an entry without an id
 * or with a kind this build does not know is dropped rather than shown as a
 * row that cannot work. Sorted here too, newest first, so the page's summary
 * never depends on the order the bridge kept. */
export function parseSafetyCopies(event: unknown): SafetyCopy[] {
  const raw = (event ?? {}) as Record<string, unknown>;
  const entries = Array.isArray(raw.copies) ? raw.copies : [];
  const copies: SafetyCopy[] = [];

  for (const entry of entries) {
    const item = (entry ?? {}) as Record<string, unknown>;
    const id = str(item.id);
    const kind = str(item.kind) as SafetyCopyKind;
    if (!id || !KINDS.includes(kind)) continue;
    const counts = (item.counts ?? {}) as Record<string, unknown>;
    copies.push({
      id,
      kind,
      createdAt: str(item.createdAt),
      counts: { rigs: num(counts.rigs), patches: num(counts.patches) },
    });
  }

  return copies.sort((a, b) => timeOf(b) - timeOf(a));
}

const timeOf = (copy: SafetyCopy): number => {
  const time = Date.parse(copy.createdAt);
  return Number.isNaN(time) ? 0 : time;
};

const DAY_MS = 24 * 60 * 60 * 1000;

const startOfDay = (time: number): number => {
  const day = new Date(time);
  day.setHours(0, 0, 0, 0);
  return day.getTime();
};

const shortDate = (time: number, now: number, locale?: string): string =>
  new Date(time).toLocaleDateString(locale, {
    day: 'numeric',
    month: 'short',
    ...(new Date(time).getFullYear() === new Date(now).getFullYear() ? {} : { year: 'numeric' }),
  });

/** When it was taken, for a row: "Today, 8:50 PM", "Yesterday, 6:12 PM",
 *  "Nov 1, 8:04 PM" (with the year once it is not this year's). `now` and
 *  `locale` are for tests; the page passes neither and gets the user's. */
export function formatSafetyCopyTime(copy: SafetyCopy, now = Date.now(), locale?: string): string {
  const parts = timeParts(copy, now, locale);
  return parts ? `${parts.day}, ${parts.clock}` : 'An unknown time';
}

function timeParts(copy: SafetyCopy, now: number, locale?: string) {
  const time = Date.parse(copy.createdAt);
  if (Number.isNaN(time)) return null;
  const clock = new Date(time).toLocaleTimeString(locale, { hour: 'numeric', minute: '2-digit' });
  const days = Math.round((startOfDay(now) - startOfDay(time)) / DAY_MS);
  const day = days === 0 ? 'Today' : days === 1 ? 'Yesterday' : shortDate(time, now, locale);
  return { day, clock, relative: days <= 1 };
}

/** How long ago, for the collapsed summary: "just now", "2 min ago",
 *  "3 hours ago", then the date. */
export function formatSafetyCopyAge(copy: SafetyCopy, now = Date.now(), locale?: string): string {
  const time = Date.parse(copy.createdAt);
  if (Number.isNaN(time)) return 'at an unknown time';
  const minutes = Math.floor((now - time) / 60000);
  if (minutes < 1) return 'just now';
  if (minutes < 60) return `${minutes} min ago`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours} hour${hours === 1 ? '' : 's'} ago`;
  return shortDate(time, now, locale);
}

/** What wrote it: "Backup", "Before restore", "Before reset". */
export function describeSafetyCopyKind(copy: SafetyCopy): string {
  return copy.kind === 'backup'
    ? 'Backup'
    : copy.kind === 'reset'
      ? 'Before reset'
      : 'Before restore';
}

/** The second line of a row: what wrote it and what putting it back brings,
 *  "Before reset · 2 rigs, 6 patches". */
export function describeSafetyCopy(copy: SafetyCopy): string {
  const { rigs, patches } = copy.counts;
  const count = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;
  return `${describeSafetyCopyKind(copy)} · ${count(rigs, 'rig', 'rigs')}, ${count(patches, 'patch', 'patches')}`;
}

/** The question a row asks before putting it back. */
export function describePutBack(copy: SafetyCopy, now = Date.now(), locale?: string): string {
  const parts = timeParts(copy, now, locale);
  // "today at 8:50 PM", "Nov 1 at 8:04 PM": mid-sentence, so lower case.
  const when = parts
    ? `${parts.relative ? parts.day.toLowerCase() : `on ${parts.day}`} at ${parts.clock}`
    : 'at an unknown time';
  const what =
    copy.kind === 'backup'
      ? `Put back the backup you made ${when}?`
      : `Put back what was here before the ${copy.kind} ${when}?`;
  return `${what} What is here now is saved as a safety copy first.`;
}
