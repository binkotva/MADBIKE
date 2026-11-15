import { createRequire } from 'node:module';
import { mkdir, readFile, readdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { createHash } from 'node:crypto';

// Offline export only. Pass an installed Sharp 0.35.5 package directory explicitly.
const modulePath = process.argv[2];
if (!modulePath) throw new Error('Usage: node scripts/prepare-production-art.mjs /absolute/path/to/sharp');
const sharp = createRequire(import.meta.url)(modulePath);
if (sharp.versions.sharp !== '0.35.5') throw new Error('Use the verified Sharp 0.35.5 exporter');
const root = path.resolve(import.meta.dirname, '..');
const hash = bytes => createHash('sha256').update(bytes).digest('hex');
const manifest = {};
const evidence = [];
for (const entry of (await readdir(path.join(root, 'public/art'), { recursive: true })).sort()) {
  if (!entry.endsWith('.png') || ['bike.png', 'rider-profile.png'].includes(entry)) continue;
  const sourcePath = `art/${entry}`;
  const source = await readFile(path.join(root, 'public', sourcePath));
  const pixels = await sharp(source).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  let outputPath = sourcePath;
  let output = source;
  const png = await sharp(source).png({ compressionLevel: 9, adaptiveFiltering: true }).toBuffer();
  if (png.length < output.length) output = png;
  // UI illustration has an authored direct PNG URL; keep that format.
  if (!entry.startsWith('ui-r22/')) {
    const webp = await sharp(source).webp({ lossless: true, effort: 6 }).toBuffer();
    const decoded = await sharp(webp).ensureAlpha().raw().toBuffer();
    if (webp.length < output.length && pixels.data.equals(decoded)) {
      output = webp;
      outputPath = sourcePath.replace(/\.png$/, '.webp');
    }
  }
  const decoded = await sharp(output).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  if (decoded.info.width !== pixels.info.width || decoded.info.height !== pixels.info.height
    || !pixels.data.equals(decoded.data)) throw new Error(`Pixel mismatch: ${sourcePath}`);
  const target = path.join(root, 'production-assets', outputPath);
  await mkdir(path.dirname(target), { recursive: true });
  await writeFile(target, output);
  manifest[sourcePath] = outputPath;
  evidence.push({ source: sourcePath, output: outputPath, originalBytes: source.length,
    outputBytes: output.length, originalSha256: hash(source), outputSha256: hash(output),
    rgbaSha256: hash(pixels.data), width: pixels.info.width, height: pixels.info.height });
}
await writeFile(path.join(root, 'production-assets/manifest.json'), JSON.stringify(manifest, null, 2) + '\n');
await writeFile(path.join(root, 'production-assets/provenance.json'), JSON.stringify({
  exporter: 'Sharp 0.35.5', invariant: 'Identical dimensions and every decoded RGBA byte', images: evidence,
}, null, 2) + '\n');
console.log({ images: evidence.length, originalBytes: evidence.reduce((sum, item) => sum + item.originalBytes, 0),
  outputBytes: evidence.reduce((sum, item) => sum + item.outputBytes, 0) });
