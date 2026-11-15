import test from 'node:test';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';
import { build } from 'vite';
import { productionPublic } from '../scripts/production-public.mjs';

const root = fileURLToPath(new URL('..', import.meta.url));

test('production assets exclude local provenance reports while retaining game assets and licenses', async () => {
  const result = await build({
    root, configFile: false, envDir: false, publicDir: false, logLevel: 'silent',
    plugins: [productionPublic()],
    build: { write: false, emptyOutDir: false },
  });
  if (Array.isArray(result) || !('output' in result)) throw new Error('Expected one completed build');
  const names: string[] = [];
  for (const asset of result.output) {
    if (asset.type !== 'asset') continue;
    names.push(asset.fileName);
    if (/\.(json|html|md|txt|svg)$/.test(asset.fileName)) {
      const text = typeof asset.source === 'string' ? asset.source : new TextDecoder().decode(asset.source);
      assert.ok(!/\/Users\/|web-game-studio|figma\.com\/design\//.test(text), asset.fileName);
    }
  }
  assert.ok(names.includes('art/pixel-v6/fonts/OFL.txt'));
  assert.ok(names.includes('music-credits.html'));
  assert.ok(names.includes('art/city-v2/night-backdrop.png'));
  assert.ok(names.includes('art/production-provenance.json'));
  assert.ok(!names.includes('art/pixel-v6/rig/articulation-study.png'));
});
