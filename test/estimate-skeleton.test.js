import assert from 'node:assert/strict';
import test from 'node:test';
import { estimateSkeleton } from '../src/estimate-skeleton.js';
import { measurePosture } from '../src/posture.js';

function frame(posture, cropped = []) {
  const image = Array.from({ length: 33 }, () => ({ x: 0.5, y: 0.5, visibility: 0.95 }));
  const world = [];
  for (const [side, x] of [[0, -0.14], [1, 0.14]]) {
    const seated = posture === 'sitting';
    world[11 + side] = { x, y: -0.45, z: 0 };
    world[23 + side] = { x, y: 0, z: 0 };
    world[25 + side] = { x, y: seated ? 0.05 : 0.43, z: seated ? -0.4 : 0 };
    world[27 + side] = { x, y: seated ? 0.45 : 0.86, z: seated ? -0.4 : 0 };
  }
  for (const joint of cropped) image[joint].y = 1.03;
  return { image, world };
}

test('joints seen in-frame are kept at their original coordinates', () => {
  const { image, world } = frame('standing');
  const { points, estimated } = estimateSkeleton(image, world, 'standing');
  assert.deepEqual(points[27], [-0.14, -0.86, 0]);
  assert.equal(estimated.has(27), false);
});

test('fills cropped ankles and feet from a standing or seated thigh even when the model has no feet', () => {
  for (const pose of ['standing', 'sitting']) {
    const { image, world } = frame(pose, [27, 28, 29, 30, 31, 32]);
    world[27] = undefined;
    world[28] = undefined;
    const posture = measurePosture(image, world);
    assert.equal(posture, pose);
    const { points, estimated } = estimateSkeleton(image, world, posture);
    assert.equal(estimated.has(25), false);
    for (const side of [0, 1]) {
      const knee = points[25 + side];
      const ankle = points[27 + side];
      assert(ankle[1] < knee[1] - 0.35);
      assert.equal(ankle[2], knee[2]);
      assert(estimated.has(27 + side) && estimated.has(29 + side) && estimated.has(31 + side));
    }
    assert.equal(world[27], undefined, 'rendering must not feed the inferred point back into detection');
  }
});

test('uses the visible leg to continue an occluded seated leg', () => {
  const { image, world } = frame('sitting', [25, 27]);
  world[25] = { x: -0.14, y: 0.41, z: 0 };
  const { points, estimated } = estimateSkeleton(image, world, measurePosture(image, world));
  assert(estimated.has(25));
  assert.deepEqual(points[25], [-0.14, -0.05, -0.4]);
  assert.equal(estimated.has(26), false);
});

test('uses a plausible model estimate for a wrist with no known stance', () => {
  const { image, world } = frame('standing', [15]);
  world[13] = { x: -0.27, y: -0.24, z: 0.1 };
  world[15] = { x: -0.35, y: -0.02, z: 0.15 };
  const { points, estimated } = estimateSkeleton(image, world, 'unknown');
  assert.equal(estimated.has(13), false);
  assert.equal(estimated.has(15), true);
  assert(Math.abs(points[15][1] - 0.02) < 0.0001);
});

test('does not invent a body from a lone visible joint or missing landmarks', () => {
  const { image, world } = frame('standing');
  for (const [id, joint] of image.entries()) {
    if (id !== 11) joint.visibility = 0.05;
  }
  assert.deepEqual(estimateSkeleton(image, world, 'standing'), {
    points: { 11: [-0.14, 0.45, 0] },
    estimated: new Set(),
  });
  assert.deepEqual(estimateSkeleton(undefined, undefined, 'missing'), { points: {}, estimated: new Set() });
});
