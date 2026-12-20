/**
 * What the two picture scripts share: where the sources live, what makes a
 * plugin name usable as a file name, and reading a JPEG's size without a
 * decoder.
 *
 * Pictures are the one thing in the catalogue Plectrify makes itself from a
 * running app rather than from a release: a capture of a plugin's editor, the
 * same one the drawer takes the first time an editor is opened. So, like the
 * patch packs, their sources are checked into the repo
 * (`packaging/pictures/<packageId>/<plugin name>.jpg`) and published from
 * there — never straight out of a data root — and `import-pictures` is only
 * the step that copies a capture into that folder.
 */
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

export const PICTURES_DIR = join(dirname(fileURLToPath(import.meta.url)), '..', 'pictures');

/** A source picture's file, from its package and plugin. */
export function pictureSource(packageId: string, plugin: string): string {
  return join(PICTURES_DIR, packageId, `${plugin}.jpg`);
}

/**
 * Whether a plugin's name can be a file name on every OS this repo is checked
 * out on, unchanged — the file name *is* the plugin's name in the catalogue,
 * and the drawer matches it exactly, so nothing may be escaped or replaced.
 * A name that fails this is refused with the reason rather than mangled into
 * a picture nobody's drawer would ever match.
 */
export function pluginFileNameProblem(plugin: string): string | null {
  if (!plugin.trim()) return 'it is empty';
  if (plugin !== plugin.trim()) return 'it starts or ends with a space';
  if (/[/\\:*?"<>|]/.test(plugin)) return 'it contains a character Windows cannot put in a file name';
  if (/[\u0000-\u001f]/.test(plugin)) return 'it contains a control character';
  if (plugin.endsWith('.')) return 'it ends with a dot, which Windows drops';
  if (/^(con|prn|aux|nul|com\d|lpt\d)$/i.test(plugin)) return 'it is a name Windows reserves';
  return null;
}

/**
 * A JPEG's pixel size, read from its frame header. Null for anything that is
 * not a JPEG or has no frame — the app decodes these with JUCE's JPEG reader
 * alone, so a PNG renamed .jpg must fail here rather than on a user's machine.
 */
export function jpegSize(bytes: Uint8Array): { width: number; height: number } | null {
  if (bytes.length < 4 || bytes[0] !== 0xff || bytes[1] !== 0xd8) return null;

  let i = 2;
  while (i + 3 < bytes.length) {
    if (bytes[i] !== 0xff) return null;
    const marker = bytes[i + 1]!;

    // Fill bytes before a marker.
    if (marker === 0xff) {
      i += 1;
      continue;
    }
    // Markers with no length: restart markers, and TEM.
    if ((marker >= 0xd0 && marker <= 0xd7) || marker === 0x01) {
      i += 2;
      continue;
    }
    if (marker === 0xd9 || marker === 0xda) return null; // end of image, or scan data before a frame

    const length = (bytes[i + 2]! << 8) | bytes[i + 3]!;
    if (length < 2) return null;

    // SOF0..SOF15, except DHT (C4), JPG (C8) and DAC (CC), which share the range.
    const isFrame = marker >= 0xc0 && marker <= 0xcf && marker !== 0xc4 && marker !== 0xc8 && marker !== 0xcc;
    if (isFrame) {
      if (i + 8 >= bytes.length) return null;
      const height = (bytes[i + 5]! << 8) | bytes[i + 6]!;
      const width = (bytes[i + 7]! << 8) | bytes[i + 8]!;
      return width > 0 && height > 0 ? { width, height } : null;
    }

    i += 2 + length;
  }
  return null;
}
