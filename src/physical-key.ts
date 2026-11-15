import type { DrivingKey } from './control-layout.ts';

// Source-preserving cells in the shared 36×28 frame, not tight-box-centered icons.
// Regular and compact caps use the same unscaled silhouettes and offsets.
const cells: Readonly<Record<DrivingKey, readonly (readonly [number, number])[]>> = {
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
export function physicalKeyGlyph(key: DrivingKey): string {
  const rectangles = cells[key].map(([x, y]) => `<rect x="${x}" y="${y}" width="3" height="3"/>`).join('');
  return `<svg class="physical-key-glyph" width="36" height="28" viewBox="0 0 36 28" fill="#09151F" stroke="none" shape-rendering="crispEdges" aria-hidden="true" focusable="false">${rectangles}</svg>`;
}
