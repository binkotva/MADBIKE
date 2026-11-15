import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { createHash } from 'node:crypto';


/** @returns {import('vite').Plugin} */
export function productionPublic() {
  let root;
  return {
    name: 'verified-production-public',
    apply: 'build',
    configResolved(config) { root = config.root; },
    async generateBundle() {
      const prepared = path.join(root, 'production-assets');
      const manifest = JSON.parse(await readFile(path.join(prepared, 'manifest.json'), 'utf8'));
      const provenance = JSON.parse(await readFile(path.join(prepared, 'provenance.json'), 'utf8'));
      const hash = bytes => createHash('sha256').update(bytes).digest('hex');
      for (const image of provenance.images) {
        const original = await readFile(path.join(root, 'public', image.source));
        const exported = await readFile(path.join(prepared, image.output));
        if (manifest[image.source] !== image.output || hash(original) !== image.originalSha256
          || hash(exported) !== image.outputSha256) {
          throw new Error(`Stale production image export: ${image.source}; rerun prepare-production-art.mjs`);
        }
      }
      const files = JSON.parse(await readFile(path.join(root, 'scripts/public-files.json'), 'utf8'));
      if (!Array.isArray(files) || new Set(files).size !== files.length
        || files.some(file => typeof file !== 'string' || file.startsWith('/')
          || file.includes('..') || file.includes('\\'))) {
        throw new Error('Invalid public asset allowlist');
      }
      for (const relative of files) {
        const absolute = path.join(root, 'public', relative);
        const replacement = manifest[relative];
        const source = await readFile(replacement ? path.join(prepared, replacement) : absolute);
        this.emitFile({ type: 'asset', fileName: replacement ?? relative, source });
      }
      this.emitFile({ type: 'asset', fileName: 'art/production-provenance.json', source: JSON.stringify(provenance, null, 2) });
    },
  };
}
