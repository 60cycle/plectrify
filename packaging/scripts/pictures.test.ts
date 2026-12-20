/**
 * The picture tooling's two pure rules: reading a JPEG's size from its frame
 * header (what `host-pictures` pins, and refuses a non-JPEG with), and which
 * plugin names can be a file name unchanged.
 */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { jpegSize, pluginFileNameProblem } from './pictures.ts';

/** A minimal JPEG prefix: SOI, an APP0 segment, a DQT-shaped segment, then a
 *  frame header of the given marker and size. Enough for a header reader,
 *  which never looks at the scan. */
function jpegWith(frameMarker: number, width: number, height: number): Uint8Array {
  return Uint8Array.from([
    0xff, 0xd8,
    0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46, 0x49, 0x46, 0x00, 0x01, 0x01, 0x00, 0x00, 0x01, 0x00, 0x01, 0x00, 0x00,
    0xff, 0xdb, 0x00, 0x04, 0x00, 0x00,
    0xff, 0xff, // fill byte before the next marker
    0xff, frameMarker, 0x00, 0x11, 0x08, height >> 8, height & 0xff, width >> 8, width & 0xff, 0x03,
    0x01, 0x22, 0x00, 0x02, 0x11, 0x01, 0x03, 0x11, 0x01,
    0xff, 0xda,
  ]);
}

test('reads the size from a baseline or progressive frame header', () => {
  assert.deepEqual(jpegSize(jpegWith(0xc0, 600, 400)), { width: 600, height: 400 });
  assert.deepEqual(jpegSize(jpegWith(0xc2, 221, 400)), { width: 221, height: 400 });
});

test('a Huffman table in the frame range is not mistaken for a frame', () => {
  // DHT (C4) sits in the SOF range; reading it as a frame would report its
  // table bytes as a size.
  const bytes = jpegWith(0xc0, 600, 400);
  const withTable = Uint8Array.from([...bytes.slice(0, 2), 0xff, 0xc4, 0x00, 0x06, 0x01, 0x02, 0x03, 0x04, ...bytes.slice(2)]);
  assert.deepEqual(jpegSize(withTable), { width: 600, height: 400 });
});

test('anything that is not a JPEG with a frame has no size', () => {
  assert.equal(jpegSize(Uint8Array.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])), null, 'a PNG');
  assert.equal(jpegSize(Uint8Array.from([0xff, 0xd8, 0xff, 0xda, 0x00, 0x02])), null, 'a scan before any frame');
  assert.equal(jpegSize(Uint8Array.from([0xff, 0xd8])), null, 'a bare start of image');
  assert.equal(jpegSize(jpegWith(0xc0, 0, 400)), null, 'a frame of no width');
});

test('a plugin name is a file name only when it needs no escaping anywhere', () => {
  for (const ok of ['peakeater', 'Lupex Chorus', 'Dragonfly Hall Reverb', 'Surge XT Effects', 'TAL-Chorus-LX']) {
    assert.equal(pluginFileNameProblem(ok), null, ok);
  }
  for (const bad of ['', ' Padded', 'Padded ', 'A/B', 'A:B', 'What?', 'Ends.', 'CON', 'lpt1']) {
    assert.notEqual(pluginFileNameProblem(bad), null, JSON.stringify(bad));
  }
});
