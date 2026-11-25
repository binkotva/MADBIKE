import { Physics, NEUTRAL } from '../../src/physics.ts';
import { courseIdentity } from '../../src/campaign.ts';
import { loadTracks } from '../../src/tracks.ts';
import { Renderer } from '../../src/renderer.ts';
import { Scheduler } from '../../src/scheduler.ts';
import { RenderMotion } from '../../src/render-motion.ts';
import { InputState } from '../../src/input-state.ts';
import { loadRiderArt, loadCampaignArt } from '../../src/campaign-art.ts';
import recipes from '../fixtures/campaign-replays.json';

const archive = await (await fetch('/src/vendor/assets/gd-pro-100.mrg')).arrayBuffer();
const original = await (await fetch('/src/vendor/assets/levels.mrg')).arrayBuffer();
const tracks = loadTracks(archive, original);
const identities = new Map(await Promise.all(tracks.map(async track => [track.id, await courseIdentity(track)] as const)));
const replayById = new Map(tracks.map(track =>
  [track.id, recipes.find(recipe => recipe.hash === identities.get(track.id))] as const));
const art = await loadRiderArt(0);
const canvas = document.querySelector<HTMLCanvasElement>('#scene')!;
const renderer = new Renderer(canvas, art, await loadCampaignArt(art));
const selector = document.querySelector<HTMLSelectElement>('#track')!;
const status = document.querySelector<HTMLOutputElement>('#status')!;
const input = new InputState();
const scheduler = new Scheduler();
for (const track of tracks) selector.add(new Option(`${track.id}: ${track.name}`, String(track.id)));
let track = tracks[0];
let physics = new Physics(archive, track);
let motion = new RenderMotion(physics.bodies, physics.core.riderPose);
let ticks = 0;
let contact = -1;
let terminal = 0;
let automatic = false;
let previous = performance.now();
function reset(): void {
  track = tracks[Number(selector.value) - 1];
  physics = new Physics(archive, track);
  motion = new RenderMotion(physics.bodies, physics.core.riderPose);
  ticks = 0; contact = -1; terminal = 0; previous = performance.now();
  scheduler.reset(); renderer.reset(); input.clear();
  replay.disabled = !replayById.get(track.id);
  if (replay.disabled) automatic = false;
}
selector.onchange = reset;
document.querySelector<HTMLButtonElement>('#restart')!.onclick = reset;
const replay = document.querySelector<HTMLButtonElement>('#replay')!;
replay.onclick = () => { automatic = true; reset(); };
window.addEventListener('keydown', event => {
  if (!event.code.startsWith('Arrow')) return;
  event.preventDefault(); automatic = false; input.keyDown(event.code, event.repeat, event.timeStamp);
});
window.addEventListener('keyup', event => input.keyUp(event.code, event.timeStamp));
window.addEventListener('blur', () => input.clear());
document.addEventListener('visibilitychange', () => {
  input.clear();
  scheduler.reset();
  previous = performance.now();
});
function frame(now: number): void {
  const delta = Math.max(0, now - previous);
  previous = Math.max(previous, now);
  renderer.advance(delta, !terminal);
  if (!terminal && !document.hidden) scheduler.advance(delta, msBeforeFrame => {
    if (terminal) return;
    const recipe = replayById.get(track.id);
    const elapsed = ticks - contact - (recipe?.wait ?? 0);
    const gas = recipe ? elapsed % (recipe.on + recipe.off) < recipe.on : false;
    const controls = contact < 0 || elapsed < 0 ? NEUTRAL
      : { throttle: gas ? 1 : 0, lean: gas ? (recipe?.lean ?? 0) : (recipe?.lo ?? 0) };
    const observation = physics.step(automatic ? controls : input.sampleAt(now - msBeforeFrame));
    if (observation.wheelContact && contact < 0) contact = ticks;
    if ([1, 2, 3, 5].includes(observation.status)) terminal = observation.status;
    ticks++;
    renderer.observe(physics.bodies, physics.core.wheelContactMask, track);
  }, () => motion.capture(physics.bodies, physics.core.riderPose));
  const scene = motion.sample(terminal ? 1 : scheduler.fraction);
  renderer.draw(track, scene.bodies, scene.pose);
  status.textContent = `Course ${track.id} · ${automatic ? 'solver replay' : 'manual arrows'} · tick ${ticks} · ${terminal === 1 || terminal === 2 ? 'FINISH' : terminal ? 'CRASH' : 'running'}`;
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);
