import { describe, expect, it } from 'vitest';
import {
  notePendingTrim,
  reconcileTrimEcho,
  TRIM_ECHO_CONFIRM_MS,
  type PendingTrims,
} from './trimEcho';

describe('reconcileTrimEcho', () => {
  it('keeps the dragged value over echoes of values the drag has left', () => {
    const pending: PendingTrims = new Map();
    notePendingTrim(pending, 'amp', -6, 0);
    const echo = [
      { id: 'amp', trimDb: -2 },
      { id: 'ir', trimDb: 1 },
    ];
    const result = reconcileTrimEcho(pending, echo, 100);
    expect(result).toEqual([
      { id: 'amp', trimDb: -6 },
      { id: 'ir', trimDb: 1 },
    ]);
    expect(pending.has('amp')).toBe(true);
  });

  it('lets go once the echo carries the value, at float precision', () => {
    const pending: PendingTrims = new Map();
    notePendingTrim(pending, 'amp', -6.5, 0);
    const echo = [{ id: 'amp', trimDb: Math.fround(-6.5) }];
    expect(reconcileTrimEcho(pending, echo, 100)).toBe(echo);
    expect(pending.size).toBe(0);
  });

  it('gives up at the deadline, so a refused write cannot pin the page', () => {
    const pending: PendingTrims = new Map();
    notePendingTrim(pending, 'amp', 20, 0);
    const echo = [{ id: 'amp', trimDb: 12 }];
    expect(reconcileTrimEcho(pending, echo, TRIM_ECHO_CONFIRM_MS)).toBe(echo);
    expect(pending.size).toBe(0);
  });

  it('reads an absent trim as 0 dB and forgets modules that are gone', () => {
    const pending: PendingTrims = new Map();
    notePendingTrim(pending, 'amp', 0, 0);
    notePendingTrim(pending, 'removed', -3, 0);
    const echo = [{ id: 'amp' }];
    expect(reconcileTrimEcho(pending, echo, 10)).toBe(echo);
    expect(pending.size).toBe(0);
  });
});
