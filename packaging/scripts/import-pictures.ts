/**
 * Copy this machine's captures of catalogue plugins into packaging/pictures/.
 *
 *   pnpm --dir packaging import-pictures
 *   pnpm --dir packaging import-pictures -- --force
 *   pnpm --dir packaging import-pictures -- --package box4 --plugin Box4
 *
 * The app takes a picture of a plugin the first time its editor is opened, and
 * Settings → Plugin pictures takes the missing ones in one run. Those land in
 * the data root's `plugin-thumbnails/`, keyed by the plugin's name. This finds
 * the ones that are of catalogue plugins and copies each to
 * `packaging/pictures/<packageId>/<plugin name>.jpg`, the source `host-pictures`
 * publishes from. It changes nothing in the data root and nothing in the
 * catalogue.
 *
 * Which package a plugin belongs to is read from what the app itself recorded:
 * the install markers name the files each package put in the managed plugin
 * folder, and the scan cache (`known_plugins.xml`) names the plugin each file
 * holds. So a plugin is matched only when this machine installed it from the
 * Packages panel. One installed some other way, or a package not installed
 * here, is named by hand with `--package` and `--plugin`.
 *
 * A picture already in packaging/pictures is kept unless `--force`: the repo is
 * the source, and a retake on one machine should not quietly replace the one
 * that was chosen.
 */
import { copyFileSync, existsSync, mkdirSync, readdirSync, readFileSync } from 'node:fs';
import { homedir, platform } from 'node:os';
import { dirname, join, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import { expandHome, scriptArgs } from './cli.ts';
import { fail } from './pack.ts';
import { pictureSource, pluginFileNameProblem } from './pictures.ts';

const SCRIPT = 'import-pictures';
const CATALOGUE = join(dirname(fileURLToPath(import.meta.url)), '..', 'catalogue.json');

const { values } = parseArgs({
  args: scriptArgs(),
  options: {
    /** The app's per-user data root. Defaults to this OS's. */
    'data-root': { type: 'string' },
    /** The managed plugin folder, holding `.plectrify-installed/`. Defaults to this OS's. */
    'plugins-dir': { type: 'string' },
    /** Import one plugin's picture into one package, by hand. Both or neither. */
    package: { type: 'string' },
    plugin: { type: 'string' },
    /** Replace a picture already in packaging/pictures that differs. */
    force: { type: 'boolean', default: false },
  },
});

/** The same roots the app resolves (`appDataDir`, `getManagedPluginDirectory`),
    and the same ones `pnpm purge` sweeps. */
function defaultDataRoot(): string {
  switch (platform()) {
    case 'win32':
      return join(process.env['APPDATA'] ?? join(homedir(), 'AppData', 'Roaming'), 'Plectrify');
    case 'darwin':
      return join(homedir(), 'Library', 'Application Support', 'Plectrify');
    default:
      return join(process.env['XDG_CONFIG_HOME'] || join(homedir(), '.config'), 'Plectrify');
  }
}

function defaultPluginsDir(): string {
  switch (platform()) {
    case 'win32':
      return join(process.env['PROGRAMDATA'] ?? 'C:\\ProgramData', 'Plectrify', 'plugins');
    case 'darwin':
      return join(homedir(), 'Library', 'Audio', 'Plug-Ins', 'VST3');
    default:
      return join(homedir(), '.vst3');
  }
}

const dataRoot = resolve(expandHome(values['data-root'] ?? defaultDataRoot()));
const pluginsDir = resolve(expandHome(values['plugins-dir'] ?? defaultPluginsDir()));
const thumbnailsDir = join(dataRoot, 'plugin-thumbnails');

if (!existsSync(thumbnailsDir)) {
  fail(SCRIPT, `no pictures at ${thumbnailsDir}. Open each plugin's editor in Plectrify, or use Settings → Plugin pictures, then run this again.`);
}
if ((values.package === undefined) !== (values.plugin === undefined)) {
  fail(SCRIPT, '--package and --plugin go together: which plugin, into which package.');
}

const catalogue = JSON.parse(readFileSync(CATALOGUE, 'utf8')) as {
  packages: { id: string; kind: string }[];
};
const pluginPackages = new Set(catalogue.packages.filter((p) => p.kind === 'plugin').map((p) => p.id));

// --- What this machine has pictures of ------------------------------------------------------

interface Thumbnail {
  name: string;
  image: string;
}

/** Every VST3 picture in the store, by plugin name. Read from the sidecars,
    which name the plugin; the file names are hashes of it. */
function thumbnails(): Map<string, Thumbnail> {
  const found = new Map<string, Thumbnail>();
  for (const file of readdirSync(thumbnailsDir).filter((f) => /^vst3-[0-9a-f]{16}\.json$/.test(f))) {
    try {
      const sidecar = JSON.parse(readFileSync(join(thumbnailsDir, file), 'utf8')) as { name?: unknown; format?: unknown };
      const image = join(thumbnailsDir, file.replace(/\.json$/, '.jpg'));
      if (typeof sidecar.name === 'string' && sidecar.format !== 'legacy' && existsSync(image)) {
        found.set(sidecar.name, { name: sidecar.name, image });
      }
    } catch {
      // A torn sidecar is a picture the app would not list either.
    }
  }
  return found;
}

// --- Which package each plugin came from ----------------------------------------------------

/** Plugin name -> package id, for every scanned plugin whose file an install
    marker accounts for. */
function installedPlugins(): Map<string, string> {
  const markerDir = join(pluginsDir, '.plectrify-installed');
  const owners: { path: string; packageId: string }[] = [];

  if (existsSync(markerDir)) {
    for (const marker of readdirSync(markerDir).filter((f) => f.endsWith('.json'))) {
      // Bundles record other packages; content never lands in the plugin folder.
      if (marker.startsWith('bundle-') || marker.startsWith('content-')) continue;
      try {
        const record = JSON.parse(readFileSync(join(markerDir, marker), 'utf8')) as {
          id?: unknown; dir?: unknown; files?: unknown;
        };
        if (typeof record.id !== 'string' || typeof record.dir !== 'string') continue;
        for (const file of Array.isArray(record.files) ? record.files : []) {
          if (typeof file === 'string') owners.push({ path: join(record.dir, file), packageId: record.id });
        }
      } catch {
        // Unreadable markers own nothing, as in the app.
      }
    }
  }

  const byName = new Map<string, string>();
  const cache = join(dataRoot, 'known_plugins.xml');
  if (!existsSync(cache)) return byName;

  for (const element of readFileSync(cache, 'utf8').match(/<PLUGIN\b[^>]*>/g) ?? []) {
    const attributes = attributesOf(element);
    if (attributes.get('format') !== 'VST3') continue;
    const file = attributes.get('file') ?? '';
    const name = attributes.get('name') ?? '';
    const owner = owners.find((o) => file === o.path || file.startsWith(o.path + sep));
    if (owner && name) byName.set(name, owner.packageId);
  }
  return byName;
}

function attributesOf(element: string): Map<string, string> {
  const attributes = new Map<string, string>();
  for (const [, key, value] of element.matchAll(/(\w+)="([^"]*)"/g)) {
    attributes.set(
      key!,
      value!
        .replace(/&quot;/g, '"')
        .replace(/&apos;/g, "'")
        .replace(/&lt;/g, '<')
        .replace(/&gt;/g, '>')
        .replace(/&amp;/g, '&'),
    );
  }
  return attributes;
}

// --- Copy -----------------------------------------------------------------------------------

const pictures = thumbnails();
const wanted = new Map<string, string>(); // plugin -> package

if (values.package !== undefined) {
  wanted.set(values.plugin!, values.package);
} else {
  for (const [plugin, packageId] of installedPlugins()) wanted.set(plugin, packageId);
  if (wanted.size === 0) {
    console.log(`No plugin here was installed from the Packages panel (markers in ${pluginsDir}).`);
    console.log('Name one by hand: --package <id> --plugin "<name as the drawer shows it>".');
  }
}

let copied = 0;
for (const [plugin, packageId] of [...wanted].sort(([a], [b]) => a.localeCompare(b))) {
  if (!pluginPackages.has(packageId)) {
    if (values.package !== undefined) fail(SCRIPT, `'${packageId}' is not a plugin package in catalogue.json.`);
    continue; // installed under an id the catalogue no longer offers
  }

  const picture = pictures.get(plugin);
  if (!picture) {
    console.log(`  ${packageId}: no picture of ${plugin} yet — open its editor in Plectrify first.`);
    if (values.package !== undefined) process.exitCode = 1;
    continue;
  }

  const problem = pluginFileNameProblem(plugin);
  if (problem) {
    console.log(`  ${packageId}: skipped ${plugin}: ${problem}.`);
    continue;
  }

  const target = pictureSource(packageId, plugin);
  const bytes = readFileSync(picture.image);
  if (existsSync(target)) {
    if (readFileSync(target).equals(bytes)) {
      console.log(`  ${packageId}: ${plugin} unchanged`);
      continue;
    }
    if (!values.force) {
      console.log(`  ${packageId}: ${plugin} kept — this machine's capture differs (--force to replace it)`);
      continue;
    }
  }

  mkdirSync(dirname(target), { recursive: true });
  copyFileSync(picture.image, target);
  copied++;
  console.log(`  ${packageId}: ${plugin} -> ${target}`);
}

console.log(
  copied === 0
    ? 'Nothing copied.'
    : `${copied} picture${copied === 1 ? '' : 's'} copied. Look at them, then: pnpm --dir packaging host-pictures`,
);
