import test from 'node:test';
import assert from 'node:assert/strict';
import { RoadMotion, vergeLayout } from '../src/road-motion.ts';
import { heightAt } from '../src/tracks.ts';
import { tracks } from './fixtures/courses.ts';

test('all 100 native courses carry supported verge sites and each chapter uses both motifs', () => {
  const motifsByChapter = Array.from({ length: 10 }, () => new Set<number>());
  for (const track of tracks) {
    const sites = [...vergeLayout(track).values()].filter(site => site.x > track.spawn.x && site.x < track.finishX);
    assert.ok(sites.length >= 1, `course ${track.id} has a site before its finish`);
    assert.equal(vergeLayout(track), vergeLayout(track));
    const chapter = Math.floor((track.id - 1) / 10);
    for (const site of sites) {
      motifsByChapter[chapter].add(site.column);
      assert.equal(site.y, heightAt(track, site.x));
      assert.equal(Math.floor(site.column / 2), chapter === 0 ? 2 : chapter);
      assert.ok(Math.abs(site.x - track.finishX) >= 4);
    }
  }
  assert.ok(motifsByChapter.every(columns => columns.size === 2));
});

test('a local wheel pass disturbs a site once, freezes on the active clock, settles and resets', () => {
  const road = new RoadMotion();
  const track = tracks[20];
  const sites = [...vergeLayout(track).values()];
  const site = sites[2];
  const neighbor = sites[3];
  road.pass(track, { x: site.x, y: site.y + 10 }, .4, 0);
  road.pass(track, site, 0, 0);
  assert.ok(road.frame(site, 0) < 8);
  road.pass(track, site, .45, 0);
  const first = road.frame(site, 0);
  assert.equal(first, site.facing === 1 ? 8 : 16);
  assert.equal(road.frame(site, 0), first);
  assert.ok(road.frame(neighbor, 0) < 8);
  road.pass(track, site, -.45, 150);
  assert.equal(road.frame(site, 160), first + 2);
  road.advance(2000);
  assert.ok(road.frame(site, 2000) < 8);
  road.pass(track, site, -.45, 2000);
  assert.equal(road.frame(site, 2000), first === 8 ? 16 : 8);
  road.reset();
  assert.ok(road.frame(site, 2000) < 8);
});

test('a fast pass reaches the release pose earlier than a gentle pass', () => {
  const track = tracks[0];
  const site = [...vergeLayout(track).values()][0];
  const gentle = new RoadMotion();
  const fast = new RoadMotion();
  gentle.pass(track, site, .05, 0);
  fast.pass(track, site, .5, 0);
  assert.ok(fast.frame(site, 350) > gentle.frame(site, 350));
});
