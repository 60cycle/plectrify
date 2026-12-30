/**
 * Step 1 of a release: everything the three platform builds have in common, so
 * that they can run at the same time instead of two waiting for the third.
 *
 *   - checks the version, the tree, the licence and the catalogue, so a release
 *     that cannot ship is refused in a minute rather than three times over;
 *   - builds the corresponding-source archive the AGPL asks for, from the
 *     committed tree and the exact patched JUCE and FST trees CMake configures
 *     (each platform later proves it compiled those same trees);
 *   - pushes the annotated tag vX.Y.Z and creates the GitHub release, always
 *     marked pre-release, holding that archive and the notes.
 *
 * It is the `prepare` job of .github/workflows/release.yml, reached through
 * `pnpm release --prepare`, which refuses to run outside GitHub Actions. It
 * compiles nothing of Plectrify's, but CMake has to configure for the dependency
 * trees to be fetched and patched, so it needs the native build dependencies.
 *
 * --no-publish builds the archive and stops.
 */
import { cpSync, existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join, relative } from 'node:path';
import { parseArgs } from 'node:util';
import { assertLinux, buildDir, configure } from './linux.ts';
import {
  JUCE_PATCHES, ROOT, capture, fail, fstCommitOf, pnpm, probe, remoteTagCommit, run, sha256File,
  verifiedJuceCommit,
} from './shared.ts';

assertLinux('release.prepare.ts');

const { values } = parseArgs({
  options: {
    version: { type: 'string' },
    'no-publish': { type: 'boolean', default: false },
  },
});

const CONFIG = 'Release';

// --- Version, tree, licence, catalogue --------------------------------------
const declaredVersion = readFileSync(join(ROOT, 'VERSION'), 'utf8').trim();
const version = values.version ?? declaredVersion;
if (!/^\d+\.\d+\.\d+$/.test(version)) {
  fail('version must be numeric semantic version MAJOR.MINOR.PATCH, for example 0.1.0.');
}
if (version !== declaredVersion) {
  fail(`VERSION contains '${declaredVersion}', but the command requested '${version}'.`);
}
if (capture('git', ['-C', ROOT, 'status', '--porcelain']).trim() !== '') {
  fail('the working tree is dirty. Commit the release sources before packaging.');
}
const commit = capture('git', ['-C', ROOT, 'rev-parse', 'HEAD']).trim().toLowerCase();
if (!/^[0-9a-f]{40}$/.test(commit)) fail('could not determine the release source commit.');

// Byte-exact canonical AGPLv3, same pin as the platform scripts.
if (sha256File(join(ROOT, 'LICENSE')) !== '0d96a4ff68ad6d4b6f1f30f713b18d5184912ba8dd389f86aa7710db079abcb0') {
  fail('LICENSE is not the complete canonical 34,523-byte GNU AGPLv3 document.');
}
if (!existsSync(join(ROOT, 'packaging/node_modules'))) {
  pnpm('Installing packaging tooling', ['--dir', join(ROOT, 'packaging'), 'install', '--frozen-lockfile']);
}
pnpm('Validating the plugin catalogue', ['--dir', join(ROOT, 'packaging'), 'validate']);

const tag = `v${version}`;
const slug = (() => {
  const origin = capture('git', ['-C', ROOT, 'remote', 'get-url', 'origin']).trim();
  const match = /github\.com[:/]([^/]+)\/([^/]+?)(\.git)?$/.exec(origin);
  if (!match) fail(`could not derive a GitHub owner/name from the origin remote '${origin}'.`);
  return `${match[1]}/${match[2]}`;
})();

const isPublished = () => probe('gh', ['release', 'view', tag, '--repo', slug]) === 0;
const refusePromoted = () => {
  const isPrerelease = capture('gh', [
    'release', 'view', tag, '--repo', slug, '--json', 'isPrerelease', '-q', '.isPrerelease',
  ]).trim();
  if (isPrerelease !== 'true') {
    fail(`${tag} is already promoted to a production release and cannot be replaced. Bump VERSION and release a new version instead.`);
  }
};
if (!values['no-publish'] && isPublished()) refusePromoted();

// --- Corresponding source ---------------------------------------------------
// The committed tree and the exact, already-patched dependency checkouts. No
// untracked file, build output or user data can enter this archive.
configure(CONFIG);
const juceSource = join(buildDir(CONFIG), '_deps/juce-src');
const juceCommit = verifiedJuceCommit(juceSource);
// Null when the older plugin format is switched off.
const fstCommit = fstCommitOf(buildDir(CONFIG));

const outputDir = join(ROOT, 'artifacts');
const work = join(outputDir, 'source-stage');
const bundleName = `Plectrify-${version}-source`;
const bundle = join(work, bundleName);
rmSync(work, { recursive: true, force: true });
mkdirSync(join(bundle, 'plectrify'), { recursive: true });

const trackedTar = join(work, 'plectrify-tracked.tar');
run('Archiving tracked Plectrify source', 'git', [
  '-C', ROOT, 'archive', '--format=tar', `--output=${trackedTar}`, 'HEAD',
]);
run('Unpacking the tracked source', 'tar', ['-xf', trackedTar, '-C', join(bundle, 'plectrify')]);

const copyWithoutGit = (from: string, to: string) =>
  cpSync(from, to, {
    recursive: true,
    verbatimSymlinks: true,
    filter: (src) => !/(^|\/)\.git(\/|$)/.test(relative(from, src)),
  });
copyWithoutGit(juceSource, join(bundle, 'juce'));
if (fstCommit !== null) copyWithoutGit(join(buildDir(CONFIG), '_deps/fst-src'), join(bundle, 'fst'));

writeFileSync(
  join(bundle, 'SOURCE_BUILD_INFO.txt'),
  `Plectrify corresponding source
Version: ${version}
Plectrify commit: ${commit}
JUCE commit: ${juceCommit} (JUCE 8.0.14)
JUCE patches (already applied to juce/): ${JUCE_PATCHES.map(({ patch }) => `plectrify/${patch}`).join(', ')}
FST commit: ${fstCommit ?? 'not built in'}${fstCommit ? ' (FST 0.177.0, unpatched, in fst/)' : ''}
Plectrify licence: GNU AGPL version 3 only
`,
);

const archive = join(outputDir, `${bundleName}.zip`);
rmSync(archive, { force: true });
run('Building the corresponding-source archive', 'zip', ['-q', '-r', '-X', '-y', archive, bundleName], {
  cwd: work,
});
rmSync(work, { recursive: true, force: true });
const checksum = `${archive}.sha256`;
writeFileSync(checksum, `${sha256File(archive)}  ${bundleName}.zip`);

if (values['no-publish']) {
  console.log(`\nSource archive ready: ${archive}`);
  console.log('Nothing was tagged or published (--no-publish).');
  process.exit(0);
}

// --- Tag and pre-release ----------------------------------------------------
// The commit subjects since the previous tag. They are rewritten into real
// notes before promotion (packaging/release-notes-prompt.md).
const lastTag = capture('git', ['-C', ROOT, 'describe', '--tags', '--abbrev=0', '--exclude', tag]).trim();
const subjects = capture('git', [
  '-C', ROOT, 'log', '--no-merges', '--pretty=format:%s', lastTag ? `${lastTag}..HEAD` : 'HEAD',
]).split('\n').filter(Boolean);
const notes = join(outputDir, 'release-notes.md');
writeFileSync(notes, subjects.map((subject) => `- ${subject}`).join('\n') || '- (describe this release)');

// Republishing a pre-release is the normal iterate-and-verify loop. Asked again
// here because the archive took a while. The release goes before its tag: a
// release whose tag has vanished is left dangling as a draft.
if (isPublished()) {
  refusePromoted();
  console.warn(`warning: replacing pre-release ${tag}; any hand-edited release notes on GitHub will be lost.`);
  run(`Deleting existing GitHub release ${tag}`, 'gh', ['release', 'delete', tag, '--repo', slug, '--yes']);
}
if (remoteTagCommit(tag) !== '') {
  run(`Deleting remote Git tag ${tag}`, 'git', ['-C', ROOT, 'push', 'origin', '--delete', tag]);
}
if (capture('git', ['-C', ROOT, 'tag', '--list', tag]).trim() !== '') {
  run(`Deleting local Git tag ${tag}`, 'git', ['-C', ROOT, 'tag', '-d', tag]);
}

run(`Creating Git tag ${tag}`, 'git', ['-C', ROOT, 'tag', '-a', tag, '-m', `Plectrify ${version}`]);
// Push the tag before creating the release: otherwise gh mints a remote tag of
// the same name at whatever commit the default branch is on. Then confirm it
// landed rather than inferring it from an exit code: every platform checks this
// same ref before it builds.
run(`Pushing Git tag ${tag}`, 'git', ['-C', ROOT, 'push', 'origin', tag]);
const pushed = remoteTagCommit(tag);
if (pushed !== commit) {
  fail(`origin's ${tag} names ${pushed || 'nothing'}, but this release is of ${commit}.`);
}

run(`Publishing GitHub pre-release ${tag}`, 'gh', [
  'release', 'create', tag, archive, checksum,
  '--repo', slug,
  '--verify-tag',
  // Only ever a pre-release: promoting one is a manual, deliberate step.
  '--prerelease',
  '--title', `Plectrify ${version}`,
  '--notes-file', notes,
]);
console.log(`Published pre-release: https://github.com/${slug}/releases/tag/${tag}`);
