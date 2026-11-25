import assert from 'node:assert/strict';
import test from 'node:test';
import { drawChapterPanorama, chapterPanoramaFrame } from '../src/chapter-panorama.ts';
import type { EnvironmentOptions } from '../src/art.ts';

const image = { width: 836, height: 470 } as HTMLImageElement;
const sky = { width: 836, height: 133 } as HTMLCanvasElement;
const options: EnvironmentOptions = {
  w: 1280, h: 720, scene: 1, camera: 0, scale: 5, ground: () => 0,
  contour: [], contourDistance: 0, terrainOriginX: 0, terrainOriginY: 0,
};

test('a camera reversal or long course keeps a single unbroken panorama covering the view', () => {
  for (const [w, h] of [[390, 844], [844, 390], [1280, 720], [2560, 800]]) {
    let previousX = 0;
    for (const camera of [-1e8, -1000, 0, 1000, 1e8]) {
      const viewport = { ...options, w, h, camera };
      const draws: unknown[][] = [];
      const ctx = { drawImage: (...args: unknown[]) => draws.push(args) } as unknown as CanvasRenderingContext2D;
      drawChapterPanorama(ctx, image, viewport, 'background', sky);
      const frame = chapterPanoramaFrame(image, viewport, 'background');
      assert.deepEqual(draws, [
        [image, frame.x, frame.y, frame.width, frame.height],
        [sky, frame.x, frame.y, frame.width, sky.height * (frame.height / image.height)],
      ]);
      assert.ok(frame.x <= previousX && frame.x <= 0 && frame.x + frame.width >= w);
      assert.ok(frame.y <= 0 && frame.y + frame.height >= h);
      previousX = frame.x;
      const near = chapterPanoramaFrame(image, viewport, 'near');
      assert.ok(near.x <= 0 && near.x + near.width >= w && near.y + near.height >= h);
    }
    const nearTravel = chapterPanoramaFrame(image, { ...options, w, h }, 'near').x
      - chapterPanoramaFrame(image, { ...options, w, h, camera: 20 }, 'near').x;
    const farTravel = chapterPanoramaFrame(image, { ...options, w, h }, 'background').x
      - chapterPanoramaFrame(image, { ...options, w, h, camera: 20 }, 'background').x;
    assert.ok(nearTravel > farTravel && farTravel > 0);
  }
});
