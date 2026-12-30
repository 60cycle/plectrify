/**
 * Build and package the Plectrify Windows x64 release.
 *
 *   pnpm release                  build + upload to the pre-release
 *   pnpm release --promote        promote the pre-release to latest
 *
 * Both are release.ts dispatching here (with --upload and --promote), run by
 * the `windows` job of .github/workflows/release.yml and by promote.yml, and
 * refused outside GitHub Actions.
 *
 * Publishing is opt-in at this level: without a flag the script builds and
 * packages only; --upload additionally puts the installer, its checksum and the
 * manifest on the GitHub pre-release release.prepare.ts created, beside the
 * macOS and Linux files. It refuses to run with --skip-tests: an untested build
 * is never published. Uploading again overwrites while the version is still a
 * pre-release; once --promote has made it the latest production release it is
 * immutable. Correct it with a new version.
 *
 * --promote refuses a release that does not yet carry every platform's files,
 * so "latest" never means some of them. This replaced release-windows.ps1
 * one-for-one; PowerShell survives only as a utility for Authenticode
 * verification and elevation (windows.ts).
 */
import { spawnSync } from 'node:child_process';
import {
  copyFileSync, cpSync, existsSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync,
} from 'node:fs';
import { basename, join, resolve } from 'node:path';
import { parseArgs } from 'node:util';
import {
  JUCE_PATCHES, ROOT, TEST_TARGETS, bundledPluginsFor, capture, fail, fstCommitOf, pnpm,
  preparedSourceHash, run, sha256File, uploadToPreRelease, verifiedJuceCommit,
} from './shared.ts';
import { BSDTAR, assertWindows, findCMake, findCTest, powershell } from './windows.ts';
import { APT_REPOSITORY_FILES } from './aptRepository.ts';

assertWindows('release.windows.ts');

const { values } = parseArgs({
  options: {
    version: { type: 'string' },
    upload: { type: 'boolean', default: false },
    promote: { type: 'boolean', default: false },
    'skip-tests': { type: 'boolean', default: false },
    'webview2-installer': { type: 'string' },
    'vcredist-installer': { type: 'string' },
    'inno-compiler': { type: 'string' },
    'inno-setup-installer': { type: 'string' },
    // Download every catalogue asset and check it against its pinned SHA-256.
    // Off by default because it fetches a few hundred megabytes; run it before
    // publishing, where a rotted upstream URL or a re-cut release must fail
    // the build rather than reach users' Plugins panels.
    'verify-catalogue': { type: 'boolean', default: false },
    // Not "build\release": on a case-insensitive filesystem that is the same
    // directory as MSBuild's build\Release output inside the dev build tree,
    // and configuring CMake into it entangles the two.
    'build-directory': { type: 'string', default: 'build\\release-x64' },
  },
});

const configuration = 'Release';
const artifactRoot = join(ROOT, 'artifacts');
const stageRoot = join(artifactRoot, 'stage');
const cacheRoot = join(ROOT, '.release-cache');
const dependenciesManifest = join(ROOT, 'packaging', 'windows', 'dependencies.json');

// --- Version + flag gates (fail in a second, not after a full build) --------
const declaredVersion = readFileSync(join(ROOT, 'VERSION'), 'utf8').trim();
const version = values.version ?? declaredVersion;
if (!/^\d+\.\d+\.\d+$/.test(version)) {
  fail('version must be numeric semantic version MAJOR.MINOR.PATCH, for example 0.1.0.');
}
if (version !== declaredVersion) {
  fail(`VERSION contains '${declaredVersion}', but the command requested '${version}'.`);
}
if (values.upload && values.promote) {
  fail('--upload and --promote are separate steps; run them one at a time.');
}
if (values.upload && values['skip-tests']) {
  fail('--skip-tests cannot publish. It exists for iterating on packaging problems locally; run the full suite before --upload.');
}

// --promote only edits the published GitHub release, so it needs no clean tree.
const gitStatus = capture('git', ['-C', ROOT, 'status', '--porcelain']).trim();
if (gitStatus !== '' && !values.promote) {
  fail('the working tree is dirty. Commit the release sources before packaging.');
}
const gitCommit = capture('git', ['-C', ROOT, 'rev-parse', 'HEAD']).trim();
if (!/^[0-9a-f]{40}$/i.test(gitCommit)) fail('could not determine the release source commit.');
const gitShortCommit = gitCommit.slice(0, 12).toLowerCase();
const gitBranch =
  capture('git', ['-C', ROOT, 'symbolic-ref', '--quiet', '--short', 'HEAD']).trim() ||
  '(detached HEAD)';

/** Target the repository explicitly rather than relying on gh's inference, so
    a renamed remote fails loudly instead of publishing somewhere unexpected. */
function repoSlug(): string {
  const origin = capture('git', ['-C', ROOT, 'remote', 'get-url', 'origin']).trim();
  const match = /github\.com[:/]([^/]+)\/([^/]+?)(\.git)?$/.exec(origin);
  if (!match) fail(`could not derive a GitHub owner/name from the origin remote '${origin}'.`);
  return `${match[1]}/${match[2]}`;
}

const tag = `v${version}`;

// --- --promote: flip the verified pre-release to latest, nothing else -------
if (values.promote) {
  const slug = repoSlug();
  const assets = capture('gh', ['release', 'view', tag, '--repo', slug, '--json', 'assets']);
  if (assets.trim() === '') {
    fail(`no published GitHub release ${tag} exists to promote. Run the Release workflow first.`);
  }

  // Each platform uploads when its own job is done, so a release can be missing
  // any of them. The names are the platform scripts' own, so an artifact that
  // was never built and one whose upload was interrupted read the same way
  // here: not promotable yet.
  const releaseAssets = (() => {
    try {
      return (JSON.parse(assets) as { assets?: { name?: string }[] }).assets ?? [];
    } catch {
      return fail(`could not read the ${tag} release assets from GitHub: ${assets.trim()}`);
    }
  })();
  const published = new Set(releaseAssets.map((asset) => asset.name));
  const platformArtifacts = [
    {
      os: 'source',
      where: 'prepare',
      names: [`Plectrify-${version}-source.zip`, `Plectrify-${version}-source.zip.sha256`],
    },
    {
      os: 'Windows',
      where: 'Windows',
      names: [
        'Plectrify-win-x64-setup.exe',
        'Plectrify-win-x64-setup.exe.sha256',
        'release-manifest.json',
      ],
    },
    {
      os: 'macOS',
      where: 'macOS',
      names: [
        'Plectrify-macos-arm64.pkg',
        'Plectrify-macos-arm64.pkg.sha256',
        'release-manifest-macos.json',
      ],
    },
    {
      os: 'Linux',
      where: 'Linux',
      names: [
        'Plectrify-linux-x64.deb',
        'Plectrify-linux-x64.deb.sha256',
        'release-manifest-linux.json',
        // The update channel (aptRepository.ts): a latest release without
        // these drops every installed copy off it.
        ...APT_REPOSITORY_FILES,
      ],
    },
  ];
  for (const { os, where, names } of platformArtifacts) {
    const missing = names.filter((name) => !published.has(name));
    if (missing.length > 0) {
      fail(`the ${tag} release is missing its ${os} artifact (${missing.join(', ')}). Re-run the Release workflow's ${where} job before promoting.`);
    }
  }

  // Notes are not touched here: they were generated at publish time and may
  // have been hand-edited on GitHub since. Promotion only changes the flags.
  run(`Promoting GitHub release ${tag} to latest`, 'gh', [
    'release', 'edit', tag, '--repo', slug, '--prerelease=false', '--latest',
  ]);
  console.log(`Promoted release: https://github.com/${slug}/releases/tag/${tag}`);
  // Nothing else to move: plectrify.com and the README link to
  // `/releases/latest/download/<name>`, which follows the flag just set — the
  // reason the asset names carry no version.

  process.exit(0);
}

// --- Tooling ------------------------------------------------------------------
const cmakePath = findCMake();
const ctestPath = findCTest(cmakePath);
const innoPath = ensureInnoCompiler();
const webView2Path = getDependency(values['webview2-installer'], 'webView2');
const vcRedistPath = getDependency(values['vcredist-installer'], 'visualCppRedistributable');

/** ISCC.exe: an explicit path, PATH, the conventional installs — else bootstrap
    it (winget, or the signed official installer, Authenticode-verified and
    installed elevated). */
function findInnoCompiler(): string | null {
  if (values['inno-compiler']) {
    if (!existsSync(values['inno-compiler'])) {
      fail(`Inno compiler was not found at ${values['inno-compiler']}.`);
    }
    return resolve(values['inno-compiler']);
  }
  const onPath = capture('where', ['ISCC.exe']).split(/\r?\n/)[0]?.trim();
  if (onPath && existsSync(onPath)) return onPath;

  const candidates = [
    'C:\\Program Files (x86)\\Inno Setup 6\\ISCC.exe',
    'C:\\Program Files\\Inno Setup 6\\ISCC.exe',
    'C:\\Program Files (x86)\\Inno Setup 7\\ISCC.exe',
    'C:\\Program Files\\Inno Setup 7\\ISCC.exe',
    join(process.env.LOCALAPPDATA ?? '', 'Programs\\Inno Setup 6\\ISCC.exe'),
    join(process.env.LOCALAPPDATA ?? '', 'Programs\\Inno Setup 7\\ISCC.exe'),
  ];
  return candidates.find(existsSync) ?? null;
}

function ensureInnoCompiler(): string {
  const existing = findInnoCompiler();
  if (existing) return existing;

  mkdirSync(cacheRoot, { recursive: true });
  let installerPath = values['inno-setup-installer'];

  if (installerPath) {
    if (!existsSync(installerPath)) fail(`Inno Setup installer was not found at ${installerPath}.`);
    installerPath = resolve(installerPath);
  } else {
    if (capture('where', ['winget']).trim() !== '') {
      const winget = spawnSync('winget', [
        'install', '--id', 'JRSoftware.InnoSetup', '--exact',
        '--source', 'winget', '--silent',
        '--accept-source-agreements', '--accept-package-agreements',
      ], { stdio: 'inherit' });
      if (winget.status === 0) {
        const found = findInnoCompiler();
        if (found) return found;
      } else {
        console.warn('warning: winget could not install Inno Setup; falling back to the official installer.');
      }
    }

    installerPath = join(cacheRoot, 'innosetup-6.7.3.exe');
    if (!existsSync(installerPath)) {
      download(
        'https://github.com/jrsoftware/issrc/releases/download/is-6_7_3/innosetup-6.7.3.exe',
        installerPath,
      );
    }
  }

  // The one signature verification in this pipeline: the installer runs
  // elevated, so an unsigned or tampered download must never get that far.
  const signature = powershell(
    `(Get-AuthenticodeSignature -LiteralPath '${installerPath}').Status`,
  ).output.trim();
  if (signature !== 'Valid') {
    fail(`the Inno Setup installer signature is not valid: ${signature || 'unreadable'}.`);
  }

  const install = powershell(
    `$p = Start-Process -FilePath '${installerPath}' -ArgumentList @('/VERYSILENT','/SUPPRESSMSGBOXES','/NORESTART','/SP-') -Verb RunAs -Wait -PassThru; exit $p.ExitCode`,
  );
  if (!install.ok) fail(`Inno Setup installation failed.\n${install.output}`);

  const found = findInnoCompiler();
  if (!found) fail('Inno Setup was installed, but ISCC.exe was not found. Pass --inno-compiler with its path.');
  return found;
}

function download(url: string, dest: string): void {
  console.log(`==> Downloading ${basename(dest)}`);
  const result = spawnSync('curl.exe', ['-fsSL', '-o', dest, url], { stdio: 'inherit' });
  if (result.status !== 0) fail(`downloading ${url} failed.`);
}

/** A pinned dependency installer (WebView2 runtime, VC++ redistributable):
    an explicit local file, or the cached download — either way verified
    against the SHA-256 in packaging/windows/dependencies.json. */
function getDependency(overridePath: string | undefined, propertyName: string): string {
  const manifest = JSON.parse(readFileSync(dependenciesManifest, 'utf8')) as Record<
    string,
    { fileName: string; url: string; sha256?: string } | undefined
  >;
  const definition = manifest[propertyName];
  if (!definition) fail(`dependency '${propertyName}' is missing from ${dependenciesManifest}.`);

  let resolved: string;
  if (overridePath) {
    if (!existsSync(overridePath)) fail(`dependency override was not found: ${overridePath}`);
    resolved = resolve(overridePath);
  } else {
    mkdirSync(cacheRoot, { recursive: true });
    resolved = join(cacheRoot, definition.fileName);
    if (!existsSync(resolved)) download(definition.url, resolved);
  }

  const actualHash = sha256File(resolved);
  if (definition.sha256) {
    if (actualHash !== definition.sha256.toLowerCase()) {
      fail(
        `SHA-256 mismatch for ${definition.fileName}. Expected ${definition.sha256}, got ${actualHash}. ` +
          "Microsoft refreshes these 'evergreen' download URLs periodically; if the upstream installer " +
          'legitimately changed, verify it and update url/sha256 in packaging/windows/dependencies.json, ' +
          'or pass a known-good local file via --webview2-installer / --vcredist-installer.',
      );
    }
  } else {
    console.warn(`warning: no pinned SHA-256 is recorded for ${definition.fileName}; obtained ${actualHash}.`);
  }
  return resolved;
}

/** Stage the plugins Plectrify ships (packaging/bundled-plugins.json) into the
    installer's `plugins` folder, which lands beside the executable and is on
    the app's scan path.

    Downloaded rather than rebuilt, and pinned by hash: these are the very
    archives the catalogue used to hand out, produced by
    `pnpm --dir packaging build-plugin` and carrying a PROVENANCE record of the
    tag, submodules, SDK and toolchain they were built from. Re-compiling here
    would put a 20-minute build and a toolchain dependency in the release path
    for a binary that already exists and is already accounted for. The hash
    check is what makes downloading it equivalent to having built it. */
function stageBundledPlugins(destination: string): void {
  const plugins = bundledPluginsFor('windows-x64');
  if (plugins.length === 0) return;

  mkdirSync(destination, { recursive: true });
  mkdirSync(cacheRoot, { recursive: true });

  for (const plugin of plugins) {
    console.log(`==> Staging ${plugin.name} ${plugin.version}`);
    const archive = join(cacheRoot, `${plugin.id}-${plugin.version}-win-x64.zip`);
    if (!existsSync(archive)) download(plugin.asset.url, archive);

    const actual = sha256File(archive);
    if (actual !== plugin.asset.sha256.toLowerCase()) {
      // Never "re-download and hope": a mismatch here would put an
      // unaccounted-for binary inside the installer, which is exactly what the
      // pin exists to prevent.
      fail(
        `SHA-256 mismatch for ${plugin.name}. Expected ${plugin.asset.sha256}, got ${actual}. ` +
          'If the build legitimately changed, update packaging/bundled-plugins.json.',
      );
    }

    // tar.exe (bsdtar) reads zip, and is the same extractor the source archive
    // step uses — no PowerShell in the release path.
    run('stage plugin', BSDTAR, ['-xf', archive, '-C', destination]);

    // The archive is a package payload, so what it contains is a claim rather
    // than a certainty. The app looks for this bundle by name.
    if (!existsSync(join(destination, plugin.bundleName)))
      fail(`${plugin.name}'s archive did not contain ${plugin.bundleName}.`);
  }
}

// --- Licence + catalogue gates --------------------------------------------------
// Byte-exact canonical AGPLv3: refuse to package a stub or accidentally
// replaced licence. Same pin as release.macos.ts.
const licenseBytes = readFileSync(join(ROOT, 'LICENSE'));
if (
  licenseBytes.length !== 34523 ||
  sha256File(join(ROOT, 'LICENSE')) !== '0d96a4ff68ad6d4b6f1f30f713b18d5184912ba8dd389f86aa7710db079abcb0'
) {
  fail('LICENSE is not the complete canonical 34,523-byte GNU AGPLv3 document.');
}

// Delegates to packaging/scripts/validate.ts rather than re-implementing the
// rules: the catalogue decides which binaries users are offered and which hash
// authorises each to be loaded into the Plectrify process, so two copies of
// those rules drifting apart is exactly the failure worth designing out.
if (!existsSync(join(ROOT, 'packaging', 'node_modules'))) {
  pnpm('Installing packaging tooling', ['--dir', join(ROOT, 'packaging'), 'install', '--frozen-lockfile']);
}
pnpm('Validating the plugin catalogue', [
  '--dir', join(ROOT, 'packaging'), 'validate',
  ...(values['verify-catalogue'] ? ['--', '--verify-assets'] : []),
]);

// --- Paths -----------------------------------------------------------------------
let buildPath = join(ROOT, values['build-directory']!);
const existingCache = join(buildPath, 'CMakeCache.txt');
if (existsSync(existingCache)) {
  const platformLine = readFileSync(existingCache, 'utf8')
    .split(/\r?\n/)
    .find((line) => line.startsWith('CMAKE_GENERATOR_PLATFORM:INTERNAL='));
  const cachedPlatform = platformLine?.split('=', 2)[1]?.trim();
  if (cachedPlatform !== 'x64') {
    buildPath = `${buildPath}-x64`;
    console.warn(
      `warning: existing build cache uses platform '${cachedPlatform ?? '(none)'}'; using fresh x64 build directory: ${buildPath}`,
    );
  }
}

const stagePath = join(stageRoot, version);
const outputPath = join(artifactRoot, `${version}-${gitShortCommit}`);
const executablePath = join(buildPath, 'Plectrify_artefacts', configuration, 'Plectrify.exe');
const installerScript = join(ROOT, 'packaging', 'windows', 'Plectrify.iss');
const juceSourcePath = join(buildPath, '_deps', 'juce-src');

// --- The release must exist and name this commit ------------------------------------
const sourceHash = values.upload ? preparedSourceHash(repoSlug(), tag, version, gitCommit) : '';

rmSync(stagePath, { recursive: true, force: true });
mkdirSync(stagePath, { recursive: true });
mkdirSync(outputPath, { recursive: true });

// --- UI gate + build ----------------------------------------------------------------
const uiDir = join(ROOT, 'ui');
pnpm('Installing locked UI dependencies', ['install', '--frozen-lockfile'], { cwd: uiDir });
if (!values['skip-tests']) {
  pnpm('Checking UI formatting', ['format:check'], { cwd: uiDir });
  pnpm('Checking Svelte UI', ['check'], { cwd: uiDir });
  pnpm('Running UI tests', ['test'], { cwd: uiDir });
}
pnpm('Building Svelte UI', ['build'], { cwd: uiDir });

// --- Native build + tests --------------------------------------------------------------
// A release must never link objects compiled against two versions of a header.
// MSBuild's dependency scan can miss a header change (its .tlog record survives
// interrupted builds, and header edits are exactly what it gets wrong), and a
// stale object then links cleanly into an exe with two layouts of one class —
// this shipped once: CatalogueInstaller.obj predating CataloguePackage::tags
// walked the packages vector with the old element stride and crashed every
// installed launch. The CMake cache and the fetched JUCE tree stay; only the
// object directories go, so every translation unit recompiles against the
// headers as they are now. Costs a full compile, which a release owes anyway.
if (existsSync(buildPath)) {
  for (const entry of readdirSync(buildPath)) {
    if (entry.endsWith('.dir')) {
      rmSync(join(buildPath, entry), { recursive: true, force: true });
    }
  }
}
run('Configuring Release build', cmakePath, ['-S', ROOT, '-B', buildPath, '-A', 'x64']);
run('Building Plectrify Release', cmakePath, ['--build', buildPath, '--config', configuration, '--target', 'Plectrify']);
run('Building Plectrify VST3 Release', cmakePath, ['--build', buildPath, '--config', configuration, '--target', 'PlectrifyPlugin_VST3']);
if (!values['skip-tests']) {
  // Every test exe, or ctest silently re-runs a stale binary — and a target
  // missing from TEST_TARGETS is worse than stale: ctest reports "Not Run" for a
  // binary that was never built, which is a failure the release must not be able
  // to skip. That list carries one entry per add_test() in CMakeLists.txt.
  for (const target of TEST_TARGETS) {
    run(`Building ${target}`, cmakePath, ['--build', buildPath, '--config', configuration, '--target', target]);
  }
  run('Running native tests', ctestPath, ['--test-dir', buildPath, '-C', configuration, '--output-on-failure']);
}

if (!existsSync(executablePath)) fail(`release executable was not produced at ${executablePath}.`);

// The PDB matching this exact binary. It never ships in the installer, but it
// is archived beside it (below): a field crash reports a raw offset in the
// Event Log or a minidump, and only the PDB from the same link can map that
// back to a function. CMakeLists.txt enables /Zi + /DEBUG for Release.
const pdbPath = join(buildPath, 'Plectrify_artefacts', configuration, 'Plectrify.pdb');
if (!existsSync(pdbPath)) fail(`release PDB was not produced at ${pdbPath}.`);

// The VST3's bundle and its PDB. The linker drops the .pdb (with .lib/.exp)
// beside the bundle in the VST3/ artefact folder, not inside it, so staging
// the bundle folder alone keeps them out of the installer while this copy
// keeps a DAW-side crash symbolisable exactly as the app's is.
const vst3BundlePath = join(buildPath, 'PlectrifyPlugin_artefacts', configuration, 'VST3', 'Plectrify.vst3');
const vst3BinaryPath = join(vst3BundlePath, 'Contents', 'x86_64-win', 'Plectrify.vst3');
if (!existsSync(vst3BinaryPath)) fail(`release VST3 was not produced at ${vst3BinaryPath}.`);
const vst3PdbPath = join(buildPath, 'PlectrifyPlugin_artefacts', configuration, 'VST3', 'Plectrify.pdb');
if (!existsSync(vst3PdbPath)) fail(`release VST3 PDB was not produced at ${vst3PdbPath}.`);

// --- JUCE provenance gate ---------------------------------------------------------------
// The published source must be the exact patched tree the binary was built
// from. The gate is identical on every platform because the patched tree is
// (see shared.ts).
const juceCommit = verifiedJuceCommit(juceSourcePath);
// The other pinned tree compiled into the binary (null when the older plugin
// format is switched off), checked the same way.
const fstCommit = fstCommitOf(buildPath);

// --- Stage ---------------------------------------------------------------------------------
copyFileSync(executablePath, join(stagePath, 'Plectrify.exe'));
cpSync(join(ROOT, 'ui', 'dist'), join(stagePath, 'ui'), { recursive: true });
copyFileSync(join(ROOT, 'LICENSE'), join(stagePath, 'LICENSE'));
copyFileSync(join(juceSourcePath, 'LICENSE.md'), join(stagePath, 'JUCE_LICENSE.md'));
copyFileSync(join(ROOT, 'THIRD_PARTY_NOTICES.md'), join(stagePath, 'THIRD_PARTY_NOTICES.md'));
stageBundledPlugins(join(stagePath, 'plugins'));

// The VST3, made self-contained: a Release binary has no source-tree fallback
// (the PLECTRIFY_UI_DIST_DIR / PLECTRIFY_BUNDLED_PLUGIN_DIR compile symbols
// are Debug-only), so the bundle carries its own copies of ui/ and the
// shipped plugins under Contents/Resources — the layout moduleResourceDir()
// resolves. Duplicating them rather than pointing at {app} is deliberate: a
// plugin loaded by a DAW must not depend on where, or whether, the standalone
// is installed.
const vst3StagePath = join(stagePath, 'vst3', 'Plectrify.vst3');
cpSync(vst3BundlePath, vst3StagePath, { recursive: true });
cpSync(join(ROOT, 'ui', 'dist'), join(vst3StagePath, 'Contents', 'Resources', 'ui'), { recursive: true });
stageBundledPlugins(join(vst3StagePath, 'Contents', 'Resources', 'plugins'));

// --- Corresponding source ---------------------------------------------------------------
// The archive itself is release.prepare.ts's: one for all three platforms.
const sourceArchiveName = `Plectrify-${version}-source.zip`;
const sourceReleaseUrl = `https://github.com/60cycle/plectrify/releases/download/${tag}/${sourceArchiveName}`;
writeFileSync(
  join(stagePath, 'SOURCE_OFFER.txt'),
  `CORRESPONDING SOURCE FOR PLECTRIFY ${version}

Plectrify is distributed under the GNU Affero General Public License, version 3
only. The complete corresponding source used to build this binary,
including the exact patched JUCE source tree, is published beside the installer:

${sourceReleaseUrl}
${sourceHash ? `\nSHA-256: ${sourceHash}\n` : ''}
If this package was built without publishing, the Release workflow run
for this commit creates ${sourceArchiveName} beside the installer.

THIRD-PARTY PLUGINS

This offer covers Plectrify itself — the standalone application and the
Plectrify VST3 plug-in the installer offers, which are two builds of the same
AGPLv3 source in the archive above. (Both are built against Steinberg's VST3
SDK as bundled with JUCE, which Plectrify uses under the SDK's GPLv3 option,
and against FST — Free Studio Technology, IEM Graz, GPLv3-or-later — the
header-only interface through which older single-file plugins are hosted; its
source is in the archive above under fst/. See
THIRD_PARTY_NOTICES.md.) Plectrify's installer also contains one
third-party VST3 plugin, Neural Amp Modeler, under the MIT licence; its
source, the exact version, and where that binary came from are recorded in
THIRD_PARTY_NOTICES.md. At your request Plectrify can also download further
open-source plugins directly from each project's own release page; those
transfers are from the project to you, so each project supplies its own
binaries and its own corresponding source, at the repository the Packages
panel links to for that plugin.

Where Plectrify does host a plugin binary -- because the project publishes
nothing that system can install directly -- it does so only where that
plugin's licence permits it, and its notice travels with it. For any such
plugin under a copyleft licence, Plectrify is the one conveying that binary to
you, and the complete corresponding source for it is published and kept
available: it is the source archive on the same release of the project that
the Plugins panel links to for that plugin, and if that ever stops being
available it will be published beside the plugin download itself.

Per-plugin licences and links are shown in the app (Plugins panel) rather than
listed here, because the set of offered plugins can change without a new
Plectrify release -- a list baked into this file would go stale against it. That
is why the paragraph above names no plugin: which ones Plectrify hosts, and
under what licence, is a property of the catalogue and not of this installer.
`,
);

const buildInfoPath = join(stagePath, 'BUILD_INFO.txt');
writeFileSync(
  buildInfoPath,
  `Plectrify release
Version: ${version}
Git commit: ${gitCommit}
Git branch: ${gitBranch}
JUCE commit: ${juceCommit} (JUCE 8.0.14)
FST commit: ${fstCommit ?? 'not built in'}
Plectrify licence: GNU AGPL version 3 only
Corresponding source: ${sourceArchiveName}
`,
);

// --- Installer -----------------------------------------------------------------------------
run('Compiling Inno Setup installer', innoPath, [
  `/DAppVersion=${version}`,
  `/DStageDir=${stagePath}`,
  `/DOutputDir=${outputPath}`,
  `/DWebView2Installer=${webView2Path}`,
  `/DVCRedistInstaller=${vcRedistPath}`,
  installerScript,
]);

// No version in the name (Plectrify.iss's OutputBaseFilename, likewise the mac
// and Linux scripts'): `/releases/latest/download/<name>` resolves only a name
// every release shares, and that path is how the site and the README link a
// download without being edited per release. The version is in the tag, the
// manifest and the installer itself.
const installerPath = join(outputPath, 'Plectrify-win-x64-setup.exe');
if (!existsSync(installerPath)) fail(`Inno Setup did not produce ${installerPath}.`);
const installerHash = sha256File(installerPath);
const checksumPath = join(outputPath, 'Plectrify-win-x64-setup.exe.sha256');
writeFileSync(checksumPath, `${installerHash}  ${basename(installerPath)}`, 'ascii');
copyFileSync(pdbPath, join(outputPath, `Plectrify-${version}-win-x64.pdb`));
// The VST3's PDB under a name of its own, archived beside the installer like
// the app's (never inside it, never uploaded): the exe and the plugin are
// separate links, and a DAW-side crash offset only maps through the plugin's.
copyFileSync(vst3PdbPath, join(outputPath, `Plectrify-${version}-win-x64-vst3.pdb`));
copyFileSync(buildInfoPath, join(outputPath, 'BUILD_INFO.txt'));
writeFileSync(
  join(outputPath, 'release-manifest.json'),
  `${JSON.stringify(
    {
      product: 'Plectrify',
      version,
      sourceCommit: gitCommit,
      sourceBranch: gitBranch,
      juceCommit,
      jucePatches: JUCE_PATCHES.map(({ patch }) => patch),
      fstCommit,
      binaryLicense: 'AGPL-3.0-only',
      platform: 'windows-x64',
      installer: basename(installerPath),
      sha256: installerHash,
      sourceArchive: sourceArchiveName,
      sourceSha256: sourceHash,
      signed: false,
    },
    null,
    2,
  )}\n`,
);

// --- --upload: add this platform's files to the pre-release -----------------------------
if (values.upload) {
  uploadToPreRelease(repoSlug(), tag, [
    installerPath,
    checksumPath,
    join(outputPath, 'BUILD_INFO.txt'),
    join(outputPath, 'release-manifest.json'),
  ]);
  console.log('Once every platform is verified, run the Promote workflow.');
}

console.log(`Release ready: ${installerPath}`);
