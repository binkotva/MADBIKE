import { readFile, readdir } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import path from 'node:path';

/** @param {string} mode */
export function publicPlatformTarget(mode) {
  const publishers = ['yandex', 'playgama', 'crazygames'];
  const target = mode === 'stage' ? 'local'
    : publishers.includes(mode) ? mode : process.env.VITE_PLATFORM ?? 'local';
  if (!['local', ...publishers].includes(target)) throw new Error('Invalid VITE_PLATFORM');
  return target;
}

/** Public source identity only; never read environment or deployment credentials.
 * @returns {import('vite').Plugin}
 */
export function buildIdentity() {
  let root;
  let mode;
  return {
    name: 'game-build-identity',
    apply: 'build',
    configResolved(config) { root = config.root; mode = config.mode; },
    async generateBundle() {
      const files = ['index.html', 'package.json', 'pnpm-lock.yaml', 'vite.config.ts', 'tsconfig.json'];
      const publicFiles = JSON.parse(await readFile(path.join(root, 'scripts/public-files.json'), 'utf8'));
      files.push(...publicFiles.map(file => `public/${file}`));
      for (const folder of ['src', 'production-assets', 'scripts', 'api']) {
        const entries = await readdir(path.join(root, folder), { recursive: true, withFileTypes: true });
        for (const entry of entries) {
          if (entry.isFile() && !entry.name.startsWith('.')) {
            files.push(path.relative(root, path.join(entry.parentPath, entry.name)).split(path.sep).join('/'));
          }
        }
      }
      const digest = createHash('sha256');
      for (const file of files.sort()) {
        const content = await readFile(path.join(root, file));
        digest.update(file).update('\0').update(createHash('sha256').update(content).digest());
      }
      const sourceDigest = digest.digest('hex');
      const revision = execFileSync('git', ['rev-parse', 'HEAD'], { cwd: root, encoding: 'utf8' }).trim();
      const trackedDirty = !!execFileSync('git', ['diff', '--name-only', 'HEAD', '--', ...files], { cwd: root, encoding: 'utf8' }).trim();
      this.emitFile({ type: 'asset', fileName: 'build-info.json', source: JSON.stringify({
        feature: 'RIDE-REDESIGN', candidate: `madbike-${sourceDigest.slice(0, 16)}`,
        revision, sourceDigest, trackedDirty, mode, stageFixtures: mode === 'stage',
      }, null, 2) });
    },
  };
}
