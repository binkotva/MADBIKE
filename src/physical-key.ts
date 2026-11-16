import { keyAlias, type ArrowKey } from './control-layout.ts';
import { t } from './i18n.ts';

// Source-preserving cells in the shared 36×28 frame, not tight-box-centered icons.
// Regular and compact caps use the same unscaled silhouettes and offsets.
const cells: Readonly<Record<ArrowKey, readonly (readonly [number, number])[]>> = {
  ArrowUp: [
    [16, 5], [13, 8], [16, 8], [19, 8], [10, 11], [13, 11],
    [16, 11], [19, 11], [22, 11], [16, 14], [16, 17], [16, 20],
  ],
  ArrowDown: [
    [16, 20], [19, 17], [16, 17], [13, 17], [22, 14], [19, 14],
    [16, 14], [13, 14], [10, 14], [16, 11], [16, 8], [16, 5],
  ],
  ArrowLeft: [
    [10, 11], [13, 14], [13, 11], [13, 8], [16, 17], [16, 14],
    [16, 11], [16, 8], [16, 5], [19, 11], [22, 11], [25, 11],
  ],
  ArrowRight: [
    [25, 11], [22, 8], [22, 11], [22, 14], [19, 5], [19, 8],
    [19, 11], [19, 14], [19, 17], [16, 11], [13, 11], [10, 11],
  ],
};

/** Physical key only: navigation and mechanical touch controls keep their own art. */
export function physicalKeyGlyph(key: ArrowKey): string {
  const rectangles = cells[key].map(([x, y]) => `<rect x="${x}" y="${y}" width="3" height="3"/>`).join('');
  return `<svg class="physical-key-glyph" width="36" height="28" viewBox="0 0 36 28" fill="#09151F" stroke="none" shape-rendering="crispEdges" aria-hidden="true" focusable="false">${rectangles}</svg>`;
}

/** A baseline-positioned Tiny5 glyph avoids inheriting the surrounding line box.
 * C03 uses the actual font advance/ink, not a centered CSS text box. Regular
 * controls add 1px over the compact 24px face; the compact CSS removes it.
 */
function physicalLetterGlyph(letter: ReturnType<typeof keyAlias>, context: 'controls' | 'tutorial'): string {
  const tutorial = context === 'tutorial';
  const x = tutorial ? (letter === 'W' ? 14.5 : letter === 'D' ? 17.5 : 16.5) : (letter === 'W' ? 11 : 12.5);
  const width = tutorial ? 48 : 36;
  const height = tutorial ? 48 : 28;
  return `<svg class="physical-key-letter" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}" fill="#09151F" aria-hidden="true" focusable="false"><text x="${x}" y="${tutorial ? 31.5 : 20}" font-family="Tiny5" font-size="${tutorial ? 28 : 24}" font-weight="400">${letter}</text></svg>`;
}

/** Equivalent inputs share a cap family; the action owner supplies their context. */
export function physicalKeyHint(key: ArrowKey, context: 'controls' | 'tutorial' = 'controls'): string {
  const letter = keyAlias(key);
  const label = t('key.pair', { arrow: t(`key.${key}`), letter });
  return `<span class="physical-key-pair" role="img" aria-label="${label}"><kbd class="arrow-key" aria-hidden="true">${physicalKeyGlyph(key)}</kbd><span class="key-alternative" aria-hidden="true">${t('key.or')}</span><kbd class="letter-key" aria-hidden="true">${physicalLetterGlyph(letter, context)}</kbd></span>`;
}
