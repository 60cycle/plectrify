import { describe, expect, it } from 'vitest';
import {
  describeBackupError,
  describePutBack,
  describeRestoreOutcome,
  describeSafetyCopy,
  describeSafetyCopyKind,
  formatSafetyCopyAge,
  formatSafetyCopyTime,
  IDLE_BACKUP,
  parseSafetyCopies,
  platformSlug,
  reduceBackupState,
  type BackupState,
  type SafetyCopy,
} from './backup';

const state = (over: Partial<BackupState> = {}): BackupState => ({ ...IDLE_BACKUP, ...over });

describe('reduceBackupState', () => {
  it('reads a whole engine push', () => {
    const next = reduceBackupState(IDLE_BACKUP, {
      action: 'restore',
      phase: 'done',
      path: 'C:\\Users\\p\\Documents\\Plectrify backup 2026-08-19.plectrifybackup',
      platform: 'windows-x64',
      counts: { rigs: 3, patches: 7 },
      error: '',
    });

    expect(next.action).toBe('restore');
    expect(next.phase).toBe('done');
    expect(next.counts).toEqual({ rigs: 3, patches: 7 });
    expect(next.platform).toBe('windows-x64');
    // An empty error is no error — the engine always sends the key.
    expect(next.error).toBeUndefined();
  });

  it('keeps the previous state when the phase is unreadable', () => {
    const previous = state({ phase: 'working', action: 'restore' });

    // A push the bridge mangled, or one from an engine that grew a phase this
    // build has never heard of. Blanking the panel would be worse than
    // ignoring it: a restore in flight would look finished.
    expect(reduceBackupState(previous, { phase: 'reticulating' })).toBe(previous);
    expect(reduceBackupState(previous, {})).toBe(previous);
    expect(reduceBackupState(previous, null)).toBe(previous);
    expect(reduceBackupState(previous, 'nonsense')).toBe(previous);
  });

  it('defaults an unknown action to backup and coerces bad counts', () => {
    const next = reduceBackupState(IDLE_BACKUP, {
      phase: 'failed',
      action: 'something-else',
      counts: { rigs: -1, patches: 'many' },
      error: 'damaged',
    });

    expect(next.action).toBe('backup');
    expect(next.counts).toEqual({ rigs: 0, patches: 0 });
    expect(next.error).toBe('damaged');
  });

  it('reads a reset push as its own action', () => {
    const next = reduceBackupState(IDLE_BACKUP, {
      phase: 'failed',
      action: 'reset',
      error: 'relaunch',
    });

    expect(next.action).toBe('reset');
    expect(next.error).toBe('relaunch');
  });

  it('carries the detail of an incomplete reset, and none otherwise', () => {
    const incomplete = reduceBackupState(IDLE_BACKUP, {
      phase: 'failed',
      action: 'reset',
      error: 'incomplete',
      detail: 'Still there: WebView2-Tone3000.',
    });
    expect(incomplete.detail).toBe('Still there: WebView2-Tone3000.');

    expect(reduceBackupState(IDLE_BACKUP, { phase: 'done', action: 'backup' }).detail).toBe('');
  });

  it('carries no counts when the engine sends none', () => {
    expect(reduceBackupState(IDLE_BACKUP, { phase: 'cancelled' }).counts).toEqual({
      rigs: 0,
      patches: 0,
    });
  });
});

describe('describeBackupError', () => {
  it('words every token the engine sends', () => {
    for (const token of [
      'empty',
      'write',
      'save',
      'notBackup',
      'newerFormat',
      'dataRoot',
      'damaged',
      'reset',
      'relaunch',
      'inUse',
      'snapshot',
      'incomplete',
      'undoSnapshot',
      'missingCopy',
    ]) {
      const text = describeBackupError(token);
      expect(text).not.toBe(token);
      expect(text.length).toBeGreaterThan(10);
    }
  });

  it('falls back to the raw token, then to something', () => {
    expect(describeBackupError('a brand new failure')).toBe('a brand new failure');
    expect(describeBackupError(undefined)).toBe('Something went wrong.');
  });
});

describe('describeRestoreOutcome', () => {
  const restored = (over: Partial<BackupState>) => state({ action: 'restore', ...over });

  it('counts what arrived, with singular and plural', () => {
    expect(
      describeRestoreOutcome(restored({ counts: { rigs: 3, patches: 7 } }), 'windows-x64'),
    ).toBe('Restored 3 rigs and 7 patches.');
    expect(
      describeRestoreOutcome(restored({ counts: { rigs: 1, patches: 1 } }), 'windows-x64'),
    ).toBe('Restored 1 rig and 1 patch.');
    expect(
      describeRestoreOutcome(restored({ counts: { rigs: 0, patches: 0 } }), 'windows-x64'),
    ).toBe('Restored 0 rigs and 0 patches.');
  });

  it('warns when the archive came from the other operating system', () => {
    const text = describeRestoreOutcome(
      restored({ counts: { rigs: 1, patches: 2 }, platform: 'macos-arm64' }),
      'windows-x64',
    );
    expect(text).toContain('another operating system');
  });

  it('stays quiet when the platforms match, or when either is unknown', () => {
    const same = describeRestoreOutcome(restored({ platform: 'windows-x64' }), 'windows-x64');
    expect(same).not.toContain('another operating system');

    // An engine that recorded no platform, or a page that does not know its
    // own: a guess either way would be a warning the user cannot act on.
    expect(describeRestoreOutcome(restored({ platform: '' }), 'windows-x64')).not.toContain(
      'another operating system',
    );
    expect(describeRestoreOutcome(restored({ platform: 'macos-arm64' }), '')).not.toContain(
      'another operating system',
    );
  });
});

describe('platformSlug', () => {
  it('maps the page view of the OS onto the archive slug', () => {
    expect(platformSlug('windows')).toBe('windows-x64');
    expect(platformSlug('macos')).toBe('macos-arm64');
    // An engine older than AppInfo.platform: no slug, so no comparison.
    expect(platformSlug(undefined)).toBe('');
  });
});

describe('parseSafetyCopies', () => {
  it('reads every copy, newest first, whatever order arrives', () => {
    const copies = parseSafetyCopies({
      copies: [
        {
          id: 'a',
          kind: 'restore',
          createdAt: '2026-12-18T10:00:00.000Z',
          counts: { rigs: 2, patches: 5 },
        },
        { id: 'b', kind: 'reset', createdAt: '2026-12-19T10:00:00.000Z', counts: {} },
        { id: 'own', kind: 'backup', createdAt: '2026-12-17T10:00:00.000Z', counts: {} },
      ],
    });

    expect(copies.map((c) => c.id)).toEqual(['b', 'a', 'own']);
    expect(copies[1].counts).toEqual({ rigs: 2, patches: 5 });
    expect(copies[0].counts).toEqual({ rigs: 0, patches: 0 });
  });

  it('drops entries it cannot act on, and survives a mangled push', () => {
    const copies = parseSafetyCopies({
      copies: [
        { kind: 'restore', createdAt: '2026-12-19T10:00:00.000Z' },
        { id: 'x', kind: 'snapshot' },
        null,
        { id: 'ok', kind: 'reset' },
      ],
    });

    expect(copies.map((c) => c.id)).toEqual(['ok']);
    expect(parseSafetyCopies(undefined)).toEqual([]);
    expect(parseSafetyCopies({ copies: 'nope' })).toEqual([]);
  });
});

describe('describing a backup', () => {
  // Built from local dates, so "today" and the clock hold in any time zone.
  const at = (month: number, day: number, hour: number, minute: number) =>
    new Date(2026, month, day, hour, minute).getTime();
  const now = at(11, 19, 20, 52);
  const copy = (over: Partial<SafetyCopy> = {}): SafetyCopy => ({
    id: 'c',
    kind: 'restore',
    createdAt: new Date(at(11, 19, 20, 50)).toISOString(),
    counts: { rigs: 1, patches: 3 },
    ...over,
  });
  const takenAt = (time: number) => ({ createdAt: new Date(time).toISOString() });

  it('names what wrote it', () => {
    expect(describeSafetyCopyKind(copy({ kind: 'backup' }))).toBe('Backup');
    expect(describeSafetyCopyKind(copy())).toBe('Before restore');
    expect(describeSafetyCopyKind(copy({ kind: 'reset' }))).toBe('Before reset');
  });

  it('says what it holds after what wrote it', () => {
    expect(describeSafetyCopy(copy())).toBe('Before restore · 1 rig, 3 patches');
    expect(describeSafetyCopy(copy({ kind: 'backup', counts: { rigs: 4, patches: 1 } }))).toBe(
      'Backup · 4 rigs, 1 patch',
    );
  });

  it('dates a row by today, yesterday, then the day', () => {
    expect(formatSafetyCopyTime(copy(), now, 'en-US')).toBe('Today, 8:50 PM');
    expect(formatSafetyCopyTime(copy(takenAt(at(11, 18, 23, 59))), now, 'en-US')).toBe(
      'Yesterday, 11:59 PM',
    );
    expect(formatSafetyCopyTime(copy(takenAt(at(10, 1, 20, 4))), now, 'en-US')).toBe(
      'Nov 1, 8:04 PM',
    );
    expect(formatSafetyCopyTime(copy(takenAt(at(-1, 3, 9, 0))), now, 'en-US')).toMatch(/2025/);
  });

  it('gives the summary an age', () => {
    expect(formatSafetyCopyAge(copy(takenAt(now - 20_000)), now)).toBe('just now');
    expect(formatSafetyCopyAge(copy(), now)).toBe('2 min ago');
    expect(formatSafetyCopyAge(copy(takenAt(now - 60 * 60_000)), now)).toBe('1 hour ago');
    expect(formatSafetyCopyAge(copy(takenAt(now - 5 * 60 * 60_000)), now)).toBe('5 hours ago');
    expect(formatSafetyCopyAge(copy(takenAt(at(10, 1, 20, 4))), now, 'en-US')).toBe('Nov 1');
  });

  it('asks a whole question before putting one back', () => {
    expect(describePutBack(copy({ kind: 'reset' }), now, 'en-US')).toBe(
      'Put back what was here before the reset today at 8:50 PM? What is here now is saved as a safety copy first.',
    );
    expect(
      describePutBack(copy({ kind: 'backup', ...takenAt(at(10, 1, 20, 4)) }), now, 'en-US'),
    ).toMatch(/^Put back the backup you made on Nov 1 at 8:04 PM\?/);
  });

  it('copes with a time it cannot read', () => {
    expect(formatSafetyCopyTime(copy({ createdAt: '' }))).toBe('An unknown time');
    expect(formatSafetyCopyAge(copy({ createdAt: '' }))).toBe('at an unknown time');
  });
});
