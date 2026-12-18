import assert from 'node:assert/strict';
import test from 'node:test';
import { PostureHistory } from '../src/posture.js';
import { SitStandCounter } from '../src/sit-stand-counter.js';

test('counts full sit–stand–sit cycles once, even when a frame repeats', () => {
  const counter = new SitStandCounter();
  counter.update('standing', 0);
  counter.update('sitting', 500);
  assert.equal(counter.count, 0);

  counter.update('standing', 1200);
  counter.update('standing', 1500);
  assert.equal(counter.count, 0);
  assert.equal(counter.phase, 'return');

  counter.update('sitting', 2000);
  counter.update('sitting', 2300);
  assert.equal(counter.count, 1);
  assert.equal(counter.phase, 'stand');

  counter.update('standing', 3000);
  counter.update('sitting', 3600);
  assert.equal(counter.count, 2);
});

test('keeps a cycle through intermediate poses and brief occlusion', () => {
  const counter = new SitStandCounter();
  counter.update('sitting', 0);
  counter.update('unknown', 250);
  counter.update('standing', 600);
  counter.update('occluded', 700);
  counter.update('unknown', 950);
  counter.update('sitting', 1600);
  assert.equal(counter.count, 1);
});

test('clears unfinished motion after losing tracking but keeps completed cycles', () => {
  const counter = new SitStandCounter();
  counter.update('sitting', 0);
  counter.update('standing', 600);
  counter.update('sitting', 1200);
  counter.update('standing', 1800);
  counter.update('missing', 2000);
  counter.update('occluded', 2400);
  counter.update('sitting', 2800);
  assert.equal(counter.count, 1);

  counter.update('standing', 3400);
  counter.interrupt();
  counter.update('sitting', 3500);
  assert.equal(counter.count, 1);
  counter.reset();
  assert.equal(counter.count, 0);
  assert.equal(counter.phase, 'seat');
});

test('raw one-frame posture changes cannot complete a repetition', () => {
  const history = new PostureHistory();
  const counter = new SitStandCounter();
  const feed = (posture, time) => {
    const confirmed = history.update(posture, time);
    counter.update(confirmed === posture ? posture : 'unknown', time);
  };
  for (const time of [0, 120, 240]) feed('sitting', time);
  feed('standing', 320);
  for (const time of [400, 520, 640]) feed('sitting', time);
  assert.equal(counter.count, 0);
  for (const time of [1000, 1120, 1240]) feed('standing', time);
  for (const time of [1600, 1720, 1840]) feed('sitting', time);
  assert.equal(counter.count, 1);
});

test('counts a sustained hip lift after returning to seated height', () => {
  const counter = new SitStandCounter();
  const height = (value) => [null, { height: value, torsoHeight: 0.25 }];
  counter.update('sitting', 0, height(0.06));
  counter.update('unknown', 300, height(0.12));
  counter.update('sitting', 370, height(0.065));
  assert.equal(counter.count, 0);
  assert.equal(counter.phase, 'stand');

  counter.update('unknown', 500, height(0.125));
  counter.update('unknown', 700, height(0.13));
  assert.equal(counter.phase, 'return');

  counter.update('sitting', 900, height(0.10));
  assert.equal(counter.count, 0);
  counter.update('sitting', 1100, height(0.065));
  counter.update('sitting', 1300, height(0.065));
  assert.equal(counter.count, 1);
});

test('does not infer a lift when visible sides disagree', () => {
  const counter = new SitStandCounter();
  const height = (left, right) => [left, right].map((value) => ({ height: value, torsoHeight: 0.25 }));
  counter.update('sitting', 0, height(0.05, 0.06));
  counter.update('unknown', 300, height(0.13, 0.06));
  counter.update('unknown', 700, height(0.14, 0.07));
  counter.update('sitting', 900, height(0.05, 0.06));
  assert.equal(counter.count, 0);
});
