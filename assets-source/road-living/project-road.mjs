// Run with the archived camera used for the supplied QA captures (31b7131 for campaign, 8c00f63 for volcanic 51).
// The frozen results used by the artist are in registration/projections.lua.
import { writeFileSync } from 'node:fs';
import { tracks, archive } from '../../tests/fixtures/courses.ts';
import { Physics } from '../../src/physics.ts';
import { Renderer } from '../../src/renderer.ts';
import { auditBodies } from '../../src/stage-audit.ts';
import { rigParts } from '../../src/art.ts';
import { heightAt } from '../../src/tracks.ts';
const sink = new Proxy({}, { get(target,key) {
  if (key === 'createLinearGradient') return () => ({addColorStop() {}});
  return target[key] ?? (() => {});
}});
globalThis.window = { devicePixelRatio: 1, matchMedia: () => ({matches:false}) };
globalThis.document = {createElement: () => ({getContext: () => sink})};
const img = {width:1536,height:1536};
const art = Object.fromEntries(rigParts.map(key => [key,img]));
const campaign = { riders:new Map(), environments:Array.from({length:10}, () => ({
  background:img, near:img, rock:img, soil:img, gravel:img, edge:img,
})), effects:{contact:img,verge:img,finish:Array(3).fill(img)} };
const cases = [
  ['forest',2,1280,720,'campaign-2026-11-25/stage-02-middle-1280x720.png'],
  ['canyon',12,1280,720,'campaign-2026-11-25/candidate-12-middle-1280x720.png'],
  ['coast',37,1280,720,'campaign-2026-11-25/candidate-37-middle-1280x720.png'],
  ['quarry',42,390,844,'campaign-2026-11-25/pixel14-stage-42-middle-390x844.png'],
  ['volcanic',51,1280,720,'redesign-2026-11-24/pixel-stage-51-middle-1280x720.png'],
  ['autumn',61,1280,720,'campaign-2026-11-25/atmosphere-before-61-middle-1280x720.png'],
  ['city',75,1280,720,'campaign-2026-11-25/stage-75-middle-1280x720.png'],
  ['dawn',96,390,844,'campaign-2026-11-25/pixel14-stage-96-middle-390x844.png']
];
let source='return {\n';
for (const [name,id,w,h,file] of cases) {
  const track=tracks[id-1];
  const initial=new Physics(archive,track).bodies;
  const bodies=auditBodies(track,initial,'middle');
  const renderer=new Renderer({width:w,height:h,clientWidth:w,clientHeight:h,getContext:() => sink},art,campaign);
  renderer.reset();renderer.draw(track,bodies,0);
  const scale=renderer.scale;
  const origin=renderer.screen({x:0,y:0});
  const road=Array.from({length:w}, (_,x) => Math.round(origin.y-heightAt(track,(x+.5-origin.x)/scale)*scale));
  const tires=bodies.slice(1,3).map(wheel => renderer.screen(wheel));
  source+=`  {name="${name}",path="docs/qa/${file}",scale=${scale},ox=${origin.x},oy=${origin.y},id=${id},tires={{${tires[0].x},${tires[0].y}},{${tires[1].x},${tires[1].y}}},road={${road.join(',')}}},\n`;
  console.log(name,'contact at frame center',road[w>>1],'range',Math.min(...road),Math.max(...road));
}
writeFileSync(process.argv[2], source+'}\n');
