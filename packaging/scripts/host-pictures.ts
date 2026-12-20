/**
 * Publish packaging/pictures/ and pin it in the catalogue.
 *
 *   pnpm --dir packaging host-pictures
 *   pnpm --dir packaging host-pictures -- --no-upload   # pin only (Debug reads the repo)
 *   pnpm --dir packaging host-pictures -- --dry-run     # report, change nothing
 *
 * Each `packaging/pictures/<packageId>/<plugin name>.jpg` becomes one entry of
 * that package's `pictures` in catalogue.json — its plugin, size and SHA-256 —
 * and is uploaded to `plugins/v1/pictures/<packageId>/<sha256>.jpg`. Named by
 * hash, so an object is never overwritten: a retaken picture is a new object,
 * the old one stays valid for every catalogue still naming it, and the app
 * caches each forever under the same name. A picture is uploaded when the
 * bucket does not serve it yet — asked of the public url, not of the catalogue,
 * so a picture pinned earlier with `--no-upload` is uploaded by the next run.
 *
 * The folder is the whole truth: a picture deleted from it is dropped from the
 * catalogue, a package whose folder is gone loses its `pictures`. The order a
 * package already has is kept (its first picture is the one its row shows);
 * new pictures follow in name order. Reorder by editing the catalogue.
 *
 * Nothing is live until `publish-catalogue`. Without `--no-upload` the bucket
 * holds the pictures before any catalogue names them, which is the safe order.
 */
import { createHash } from 'node:crypto';
import { existsSync, readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import { scriptArgs } from './cli.ts';
import {
  ManifestError,
  PICTURE_MAX_BYTES,
  PICTURE_MAX_SIDE,
  pictureKey,
  pictureUrl,
  validateManifest,
  type CatalogueManifest,
  type CataloguePicture,
} from './manifest.ts';
import { fail, upload } from './pack.ts';
import { PICTURES_DIR, jpegSize, pluginFileNameProblem } from './pictures.ts';

const SCRIPT = 'host-pictures';
const CATALOGUE = join(dirname(fileURLToPath(import.meta.url)), '..', 'catalogue.json');

const { values } = parseArgs({
  args: scriptArgs(),
  options: {
    /** Pin in the catalogue, upload nothing. A Debug build reads the pictures
     *  from this repo by hash, so this is enough to see them in the app. */
    'no-upload': { type: 'boolean', default: false },
    /** Report, changing nothing anywhere. */
    'dry-run': { type: 'boolean', default: false },
    bucket: { type: 'string', default: 'plectrify' },
  },
});

const catalogue = JSON.parse(readFileSync(CATALOGUE, 'utf8')) as CatalogueManifest;
const byId = new Map(catalogue.packages.map((p) => [p.id, p]));

interface Source {
  plugin: string;
  path: string;
  sha256: string;
  width: number;
  height: number;
}

/** Every source picture of one package, checked as the app will check it. */
function sourcesOf(packageId: string): Source[] {
  const dir = join(PICTURES_DIR, packageId);
  const sources: Source[] = [];

  for (const file of readdirSync(dir).sort()) {
    const path = join(dir, file);
    if (file.startsWith('.') || !statSync(path).isFile()) continue;
    if (!file.endsWith('.jpg')) fail(SCRIPT, `${path} is not a .jpg. Pictures are JPEGs, named <plugin name>.jpg.`);

    const plugin = file.slice(0, -'.jpg'.length);
    const problem = pluginFileNameProblem(plugin);
    if (problem) fail(SCRIPT, `${path}: the plugin name cannot be a file name — ${problem}.`);

    const bytes = readFileSync(path);
    if (bytes.length > PICTURE_MAX_BYTES) {
      fail(SCRIPT, `${path} is ${bytes.length} bytes; the app refuses a picture over ${PICTURE_MAX_BYTES}.`);
    }
    const size = jpegSize(bytes);
    if (!size) fail(SCRIPT, `${path} is not a JPEG the app can read.`);
    if (size.width > PICTURE_MAX_SIDE || size.height > PICTURE_MAX_SIDE) {
      fail(SCRIPT, `${path} is ${size.width}×${size.height}; the app refuses a side over ${PICTURE_MAX_SIDE}.`);
    }

    sources.push({ plugin, path, sha256: createHash('sha256').update(bytes).digest('hex'), ...size });
  }
  return sources;
}

const folders = existsSync(PICTURES_DIR)
  ? readdirSync(PICTURES_DIR).filter((name) => statSync(join(PICTURES_DIR, name)).isDirectory()).sort()
  : [];

let changed = 0;
const all: { packageId: string; source: Source }[] = [];

for (const packageId of folders) {
  const entry = byId.get(packageId);
  if (!entry) fail(SCRIPT, `packaging/pictures/${packageId} names no package in catalogue.json.`);
  if (entry.kind !== 'plugin') fail(SCRIPT, `'${packageId}' is not a plugin, so it has no plugin to picture.`);

  const sources = sourcesOf(packageId);
  for (const source of sources) all.push({ packageId, source });
  const before = entry.pictures ?? [];

  // The order the catalogue already has, then anything new by name.
  const rank = (plugin: string) => {
    const at = before.findIndex((p) => p.plugin === plugin);
    return at === -1 ? Number.MAX_SAFE_INTEGER : at;
  };
  sources.sort((a, b) => rank(a.plugin) - rank(b.plugin) || a.plugin.localeCompare(b.plugin));

  const pictures: CataloguePicture[] = sources.map((s) => ({
    plugin: s.plugin,
    url: pictureUrl(packageId, s.sha256),
    sha256: s.sha256,
    width: s.width,
    height: s.height,
  }));

  if (JSON.stringify(pictures) === JSON.stringify(before)) {
    console.log(`  ${packageId}: unchanged (${pictures.length})`);
    continue;
  }

  if (pictures.length > 0) entry.pictures = pictures;
  else delete entry.pictures;
  changed++;
  console.log(`  ${packageId}: ${pictures.map((p) => p.plugin).join(', ') || 'no pictures'}`);
}

// A package whose folder is gone has no pictures any more.
for (const entry of catalogue.packages) {
  if (entry.pictures && !folders.includes(entry.id)) {
    delete entry.pictures;
    changed++;
    console.log(`  ${entry.id}: pictures removed (no packaging/pictures/${entry.id})`);
  }
}

try {
  validateManifest(catalogue);
} catch (error) {
  if (error instanceof ManifestError) fail(SCRIPT, `the result would not validate: ${error.message}`);
  throw error;
}

/** Whether the bucket serves this picture already. Anything but a 200 counts
    as missing: re-uploading an immutable object is harmless, a missing one is
    an empty well on every machine. */
async function served(url: string): Promise<boolean> {
  try {
    return (await fetch(url, { method: 'HEAD' })).ok;
  } catch {
    return false;
  }
}

const uploads: { path: string; key: string }[] = [];
if (!values['no-upload']) {
  for (const { packageId, source } of all) {
    if (!(await served(pictureUrl(packageId, source.sha256)))) {
      uploads.push({ path: source.path, key: pictureKey(packageId, source.sha256) });
    }
  }
}

if (values['dry-run']) {
  console.log(
    `\nDry run: ${changed} package${changed === 1 ? '' : 's'} would change` +
      (values['no-upload'] ? '.' : `, ${uploads.length} picture${uploads.length === 1 ? '' : 's'} would be uploaded.`),
  );
  process.exit(0);
}

// Uploaded before the catalogue names them: a catalogue published between the
// two would otherwise point at objects that are not there yet.
for (const { path, key } of uploads) upload(SCRIPT, values.bucket!, path, key, 'image/jpeg');

if (changed > 0) writeFileSync(CATALOGUE, `${JSON.stringify(catalogue, null, 2)}\n`, 'utf8');

const uploaded = values['no-upload'] ? 'nothing uploaded' : `${uploads.length} picture${uploads.length === 1 ? '' : 's'} uploaded`;
console.log(
  changed === 0
    ? `\nThe catalogue already pins every picture; ${uploaded}.`
    : `\nPinned ${changed} package${changed === 1 ? '' : 's'}, ${uploaded}. Then: pnpm --dir packaging publish-catalogue`,
);
