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

/** The alias is adjacent text; neither glyph geometry nor its keycap is changed. */
export function physicalKeyHint(key: ArrowKey): string {
  const letter = keyAlias(key);
  const label = t('key.pair', { arrow: t(`key.${key}`), letter });
  return `<span class="physical-key-pair" role="img" aria-label="${label}"><kbd aria-hidden="true">${physicalKeyGlyph(key)}</kbd><span class="key-alias" aria-hidden="true">/ ${letter}</span></span>`;
}
