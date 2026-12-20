import type { ModuleLevels } from './types';

/** The status tick's `moduleLevels` ("id,peak,clip;id,peak,clip") back into
    levels by module id. Each reading names its module, so it is good whatever
    the page's idea of the rack revision — a dragged trim bumps that revision
    faster than its echoes arrive, and readings keyed by slot order had to be
    dropped while it did, which stuttered the meter. Null when there is no
    reading at all. */
export function decodeModuleLevels(encoded: unknown): ModuleLevels | null {
  if (typeof encoded !== 'string') return null;
  const levels: Record<string, { peak: number; clipped: boolean }> = {};
  for (const entry of encoded === '' ? [] : encoded.split(';')) {
    // The id is everything before the last two fields.
    const parts = entry.split(',');
    if (parts.length < 3) continue;
    const clipped = parts.pop();
    const value = Number(parts.pop());
    const id = parts.join(',');
    if (!id) continue;
    levels[id] = {
      peak: Number.isFinite(value) && value > 0 ? value : 0,
      clipped: clipped === '1',
    };
  }
  return levels;
}
