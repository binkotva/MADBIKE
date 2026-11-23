// Add the verified leaderboard function to the existing stage's prebuilt output.
import { mkdir, copyFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { build } from 'vite';
const destination = path.resolve(process.argv[2] ?? '.vercel/output', 'functions/api/campaign.func');
await mkdir(destination, { recursive: true });
await build({ configFile: false, publicDir: false, build: { ssr: 'api/campaign.mjs', outDir: destination,
  emptyOutDir: false, rollupOptions: { output: { format: 'es', entryFileNames: 'index.mjs' } } } });
const assets = path.join(destination, 'src/vendor/assets');
await mkdir(assets, { recursive: true });
for (const name of ['gd-pro-100.mrg', 'levels.mrg']) await copyFile('src/vendor/assets/' + name, path.join(assets, name));
await writeFile(path.join(destination, '.vc-config.json'), JSON.stringify({
  runtime: 'nodejs22.x', handler: 'index.mjs', launcherType: 'Nodejs', shouldAddHelpers: true,
}));
