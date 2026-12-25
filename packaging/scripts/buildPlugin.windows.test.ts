/**
 * Which compiler the Windows half of `build-plugin` picks when none is named:
 * the one pure rule in it, and the one that decides what the published binary
 * was built with.
 */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { newestMsvcToolset } from './buildPlugin.windows.ts';

test('picks the highest vNNN toolset, whatever order the folder lists them in', () => {
  assert.equal(newestMsvcToolset(['v142', 'v145', 'v143']), 'v145');
  assert.equal(newestMsvcToolset(['v143']), 'v143');
  // Numerically, not as text: v90 is older than v143.
  assert.equal(newestMsvcToolset(['v90', 'v143']), 'v143');
});

test('ClangCL and the XP variants are never taken for a newer toolset', () => {
  // The listing of a GitHub windows-2022 runner, which built with ClangCL.
  assert.equal(newestMsvcToolset(['ClangCL', 'v143']), 'v143');
  assert.equal(newestMsvcToolset(['v143', 'ClangCL', 'v141_xp', 'v142']), 'v143');
});

test('a machine with no MSVC toolset has nothing to offer', () => {
  assert.equal(newestMsvcToolset([]), undefined);
  assert.equal(newestMsvcToolset(['ClangCL']), undefined);
});
