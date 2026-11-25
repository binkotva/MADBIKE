import productionAssets from '../production-assets/manifest.json' with { type: 'json' };
import paintedSites from './scenery/road-living/sites.json' with { type: 'json' };
import { drawRig, bikeParts, riderParts, type Art, type RigArt, type EnvironmentOptions, tireRadius } from './art.ts';
import { drawPixelEnvironment, type PixelEnvironment } from './pixel-environment.ts';
import { createSkyMotion } from './sky-motion.ts';
import type { PixelEffects } from './pixel-effects.ts';
import { LOOKS, type LookId } from './records.ts';

export const locations = [
  ['Кедровая долина', 'Утренний туман', '#bbc6bc', '#263633'],
  ['Янтарный каньон', 'Тёплый день', '#e2bd83', '#634737'],
  ['Синий перевал', 'Холодный день', '#a1b1c2', '#344556'],
  ['Морской берег', 'Пасмурный день', '#aab6bb', '#41443f'],
  ['Каменный карьер', 'Ясный день', '#c6c6b8', '#625c50'],
  ['Пепельная кальдера', 'Вулканическое плато', '#aeb2b0', '#343939'],
  ['Осенняя долина', 'Золотая листва', '#c7c6ac', '#574d37'],
  ['Медный каньон', 'Сумерки', '#9ca8b6', '#664b40'],
  ['Ледяной разлом', 'Голубой ледник', '#b5c9d0', '#53646a'],
  ['Верхний хребет', 'Рассвет', '#e1d3bd', '#666259'],
].map(([name, climate, sky, earth]) => ({ name, climate, sky, earth }));

export type CampaignArt = { riders: ReadonlyMap<LookId, Art>; environments: readonly (PixelEnvironment | undefined)[]; effects: PixelEffects };
const names = ['forest', 'canyon', 'alpine', 'coast', 'quarry', 'volcanic', 'autumn', 'dusk', 'glacier', 'dawn'];

async function loadPaintedSite(theme: string): Promise<PixelEnvironment['paintedSite']> {
  type Site = { theme: string; left: number; top: number; width: number; height: number };
  const entries: [string, Site][] = Object.entries(paintedSites);
  const entry = entries.find(([, site]) => site.theme === theme);
  if (!entry) return;
  const [id, site] = entry;
  const image = await imageFrom(new URL(`./scenery/road-living/${theme}-site.png`, import.meta.url).href);
  return { ...site, trackId: Number(id), image };
}

export async function loadImage(name: string): Promise<HTMLImageElement> {
  const source = `art/${name}.png`;
  const assets: Readonly<Record<string, string>> = productionAssets;
  return imageFrom(`${import.meta.env.BASE_URL}${import.meta.env.PROD ? assets[source] ?? source : source}`);
}

async function imageFrom(url: string): Promise<HTMLImageElement> {
  const image = new Image();
  image.src = url;
  await image.decode();
  return image;
}

const skinNames: Record<LookId, string> = { 0: 'classic', 25: 'forest', 50: 'rally', 75: 'burgundy', 100: 'champion' };
let ambientLife: Promise<HTMLImageElement> | undefined;

function loadAmbientLife(): Promise<HTMLImageElement> {
  ambientLife ??= imageFrom(new URL('./scenery/environment-2026-11-25/ambient-life.png', import.meta.url).href);
  return ambientLife;
}

export async function loadRiderArt(id: LookId, shared?: RigArt): Promise<RigArt> {
  const load = (part: typeof bikeParts[number] | typeof riderParts[number]) =>
    loadImage(`pixel-v6/rig/${skinNames[id]}-${part}`);
  const [rear, front, shock, swingarm, chassis, fork, handlebar, thigh, shin, torso, upperArm, forearm, helmet] =
    await Promise.all([
      ...bikeParts.map(part => shared ? shared[part] : load(part)),
      ...riderParts.map(load),
    ]);
  return { 'rear-wheel': rear, 'front-wheel': front, shock, swingarm, chassis, fork, handlebar,
    thigh, shin, torso, 'upper-arm': upperArm, forearm, helmet };
}

async function loadEnvironment(name: string): Promise<PixelEnvironment> {
  const city = name === 'dusk';
  const forest = name === 'forest';
  const [background, near, road, rock, ledge, clouds, whitewater, cedar, opening, atmosphere, skyMask, supports, canyonShelf, life, paintedSite] = await Promise.all([
    forest ? imageFrom(new URL('./scenery/forest-sky.webp', import.meta.url).href)
      : city ? loadImage('city-v2/night-backdrop') : imageFrom(new URL(`./scenery/redesign/${name}-background.webp`, import.meta.url).href),
    forest ? imageFrom(new URL('./scenery/cedar-grove.png', import.meta.url).href)
      : city ? undefined : imageFrom(new URL(`./scenery/redesign/${name}-near.webp`, import.meta.url).href),
    city ? loadImage('city-v2/night-road') : undefined,
    city ? undefined : imageFrom(new URL(`./scenery/road-living/${name}-body.png`, import.meta.url).href),
    imageFrom(new URL(`./scenery/road-living/${city ? 'city' : name}-ledge.png`, import.meta.url).href),
    forest ? imageFrom(new URL('./scenery/forest-clouds.webp', import.meta.url).href) : undefined,
    forest ? imageFrom(new URL('./scenery/whitewater.png', import.meta.url).href) : undefined,
    forest ? imageFrom(new URL('./scenery/cedar-trail.png', import.meta.url).href) : undefined,
    forest ? imageFrom(new URL('./scenery/redesign/forest-opening.png', import.meta.url).href) : undefined,
    name === 'coast' ? imageFrom(new URL('./scenery/redesign/coast-motion.png', import.meta.url).href) : undefined,
    imageFrom(new URL(`./scenery/redesign/sky/${name}.png`, import.meta.url).href),
    city ? imageFrom(new URL('./scenery/redesign/city-steel.png', import.meta.url).href) : undefined,
    name === 'canyon' ? imageFrom(new URL('./scenery/redesign/terrain/canyon-14-pixel.png', import.meta.url).href) : undefined,
    city ? undefined : loadAmbientLife(),
    loadPaintedSite(city ? 'city' : name),
  ]);
  return { sky: createSkyMotion(background, skyMask), background, near, clouds, whitewater, cedar, opening, paintedSite, roadArt: { body: rock, ledge },
    courseMaterial: canyonShelf ? { trackId: 14, image: canyonShelf } : undefined,
    atmosphere: atmosphere ? { image: atmosphere, theme: name } : undefined,
    life: life ? { image: life, theme: name } : undefined,
    groundCover: name === 'alpine' || name === 'glacier' ? 'snow' : undefined,
    earth: rock ? locations[names.indexOf(name)].earth : undefined,
    ...(city ? { city: { opaqueHeight: 400, baseColor: '#111c32', road, supports } } : {}) };
}

export async function loadCampaignArt(base: Art, selected: LookId = 0, firstChapter?: number) {
  const environments: (PixelEnvironment | undefined)[] = [];
  async function loadChapter(index: number) {
    if (environments[index]) return;
    const art = await loadEnvironment(names[index]);
    if (firstChapter !== undefined) environments.fill(undefined);
    environments[index] = art;
  }
  const [riders, , contact, verge, finish] = await Promise.all([
    Promise.all(LOOKS.map(async ({ id }): Promise<[LookId, Art]> =>
      [id, id === selected ? base : await loadRiderArt(id, base)])),
    firstChapter === undefined ? Promise.all(names.map((_, index) => loadChapter(index))) : loadChapter(firstChapter),
    imageFrom(new URL('./scenery/redesign/wheel-contact.png', import.meta.url).href),
    imageFrom(new URL('./scenery/road-motion/verge.png', import.meta.url).href),
    Promise.all(['forest', 'canyon', 'alpine'].map(name =>
      imageFrom(new URL(`./scenery/redesign/finish-${name}.png`, import.meta.url).href))),
  ]);
  return { riders: new Map(riders), environments, loadChapter, effects: { contact, verge, finish } };
}

const silhouettes = new WeakMap<Art, Art>();
export function lockedArt(art: Art): Art {
  const cached = silhouettes.get(art);
  if (cached) return cached;
  const hidden = { ...art };
  for (const key of riderParts) {
    const source = art[key];
    const mask = document.createElement('canvas');
    mask.width = source.width;
    mask.height = source.height;
    const context = mask.getContext('2d');
    if (!context) throw new Error('Canvas 2D is unavailable');
    context.drawImage(source, 0, 0);
    context.globalCompositeOperation = 'source-in';
    context.fillStyle = '#000';
    context.fillRect(0, 0, mask.width, mask.height);
    hidden[key] = mask;
  }
  silhouettes.set(art, hidden);
  return hidden;
}

export type DecorativeCity = { background: HTMLImageElement; road: HTMLImageElement };
let decorativeCity: Promise<DecorativeCity | undefined> | undefined;

export function loadDecorativeCity(): Promise<DecorativeCity | undefined> {
  decorativeCity ??= Promise.all([loadImage('city-v2/day-backdrop'), loadImage('city-v2/day-road')])
    .then(([background, road]) => ({ background, road }))
    .catch(() => undefined);
  return decorativeCity;
}

function drawDecorativeCity(context: CanvasRenderingContext2D, city: DecorativeCity,
  width: number, height: number, ground: number, elapsedMs: number): void {
  const scale = ground / 400;
  // Both exports already contain the mirrored repeat. Crop transparent rows so
  // the independently drawn rider stands on the authored road's top edge.
  const tile = (image: HTMLImageElement, sourceY: number, sourceHeight: number,
    y: number, speed: number): void => {
    const tileWidth = image.width * scale;
    const offset = (elapsedMs / 1000 * speed * scale) % tileWidth;
    for (let x = -offset; x < width; x += tileWidth) {
      context.drawImage(image, 0, sourceY, image.width, sourceHeight,
        x, y, tileWidth + 1, sourceHeight * scale + 1);
    }
  };
  tile(city.background, 0, 400, 0, 8);
  tile(city.road, 400, 70, ground, 156.098438);
  for (let y = ground + 70 * scale; y < height; y += 52 * scale) {
    tile(city.road, 418, 52, y, 156.098438);
  }
}

export type RiderPlacement = { x: number; y: number; width: number; height: number };

export function drawRiderPreview(canvas: HTMLCanvasElement, art: RigArt, elapsedMs = 0,
  city?: DecorativeCity, fullScene = false, placement?: RiderPlacement): void {
  const context = canvas.getContext('2d');
  if (!context) return;
  const w = canvas.width;
  const h = canvas.height;
  if (w <= 0 || h <= 0) return;
  const visibleRider = !placement || (placement.width > 0 && placement.height > 0);
  const ground = placement && visibleRider ? placement.y + placement.height * .85
    : h * (fullScene ? .65 : .85);
  const scale = placement ? Math.min(placement.width / 15, placement.height / 11)
    : Math.min(w / 15, h / (fullScene ? 28 : 11));
  context.clearRect(0, 0, w, h);
  context.imageSmoothingEnabled = false;
  if (city) drawDecorativeCity(context, city, w, h, ground, elapsedMs);
  if (placement) {
    context.fillStyle = '#09151fa8';
    context.fillRect(0, 0, w, h);
  }
  if (!visibleRider) return;
  drawRig(context, art, { x: placement ? placement.x + placement.width * .5 : w * .5,
    y: ground - tireRadius * scale,
    scale, angle: 0, compression: Math.sin(elapsedMs / 110) * .06,
    wheels: { rear: { x: -3.5, y: 0, angle: elapsedMs / 130 },
      front: { x: 3.5, y: 0, angle: elapsedMs / 130 } },
    rider: { pose: Math.sin(elapsedMs / 240) * .08 } });
}

export function drawLocation(context: CanvasRenderingContext2D, _art: Art, loaded: PixelEnvironment,
  options: EnvironmentOptions, elapsedMs = 0): void {
  drawPixelEnvironment(context, loaded, options, elapsedMs);
}
