import assert from 'node:assert/strict';
import test from 'node:test';
import { measurePosture, PostureHistory } from '../src/posture.js';

function pose(seated, cropped = []) {
  const image = Array.from({ length: 33 }, () => ({ x: 0.5, y: 0.5, visibility: 0.95 }));
  const world = [];
  for (const [side, x] of [[0, -0.14], [1, 0.14]]) {
    world[11 + side] = { x, y: -0.45, z: 0 };
    world[23 + side] = { x, y: 0, z: 0 };
    world[25 + side] = { x, y: seated ? 0.05 : 0.43, z: seated ? -0.4 : 0 };
    world[27 + side] = { x, y: seated ? 0.45 : 0.86, z: seated ? -0.4 : 0 };
  }
  for (const joint of cropped) image[joint].y = 1.04;
  return { image, world };
}

test('distinguishes ordinary standing and sitting with full-body landmarks', () => {
  for (const [seated, expected] of [[false, 'standing'], [true, 'sitting']]) {
    const { image, world } = pose(seated);
    assert.equal(measurePosture(image, world), expected);
  }
});

test('retains both classifications when hands, ankles, and feet are cut off', () => {
  const cropped = [15, 16, 17, 18, 19, 20, 21, 22, 27, 28, 29, 30, 31, 32];
  for (const [seated, expected] of [[false, 'standing'], [true, 'sitting']]) {
    const { image, world } = pose(seated, cropped);
    assert.equal(measurePosture(image, world), expected);
  }
});

test('accepts one clear side and requires at least one usable knee', () => {
  const { image, world } = pose(true, [12, 24, 26, 27, 28]);
  assert.equal(measurePosture(image, world), 'sitting');
  image[25].visibility = 0.1;
  assert.equal(measurePosture(image, world), 'occluded');
  assert.equal(measurePosture([], []), 'missing');
});

test('reports ambiguity when the two visible sides disagree', () => {
  const { image, world } = pose(true);
  world[26] = { x: 0.14, y: 0.43, z: 0 };
  world[28] = { x: 0.14, y: 0.86, z: 0 };
  assert.equal(measurePosture(image, world), 'unknown');
});

test('requires sustained evidence and clears a stale posture if the person disappears', () => {
  const history = new PostureHistory();
  assert.equal(history.update('standing', 0), 'acquiring');
  assert.equal(history.update('standing', 120), 'acquiring');
  assert.equal(history.update('standing', 240), 'standing');
  assert.equal(history.update('sitting', 300), 'standing');
  assert.equal(history.update('standing', 450), 'standing');
  assert.equal(history.update('missing', 470), 'missing');
  assert.equal(history.update('sitting', 600), 'missing');
  assert.equal(history.update('sitting', 750), 'missing');
  assert.equal(history.update('sitting', 900), 'sitting');
});
