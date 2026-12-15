import { visibleJoint } from './posture.js';

const sides = [
  { shoulder: 11, elbow: 13, wrist: 15, fingers: [17, 19, 21], hip: 23, knee: 25, ankle: 27, heel: 29, toe: 31 },
  { shoulder: 12, elbow: 14, wrist: 16, fingers: [18, 20, 22], hip: 24, knee: 26, ankle: 28, heel: 30, toe: 32 },
];
const face = [0, 2, 5, 7, 8];
const core = [11, 12, 23, 24];
const down = [0, -1, 0];

function position(point) {
  if (!point || ![point.x, point.y, point.z].every((value) => Number.isFinite(value) && Math.abs(value) < 3)) return null;
  return [point.x, -point.y, point.z];
}

function delta(start, end) {
  return start && end ? start.map((value, axis) => end[axis] - value) : null;
}

function length(vector) {
  return vector ? Math.hypot(...vector) : 0;
}

function unit(vector) {
  const magnitude = length(vector);
  return magnitude > 0.01 ? vector.map((value) => value / magnitude) : null;
}

function translate(start, direction, distance = 1) {
  return start.map((value, axis) => value + direction[axis] * distance);
}

function dot(a, b) {
  return a.reduce((sum, value, axis) => sum + value * b[axis], 0);
}

export function estimateSkeleton(image, world, posture) {
  const points = {};
  const estimated = new Set();
  const model = world?.map(position) ?? [];
  for (const [id, point] of model.entries()) {
    if (point && visibleJoint(image?.[id], 0.39)) points[id] = point;
  }

  // An isolated joint is insufficient to place the rest of the body.
  const tracked = new Set(Object.keys(points).map(Number));
  if (core.filter((id) => tracked.has(id)).length < 2) return { points, estimated };

  const observed = (from, to) => tracked.has(from) && tracked.has(to) ? delta(points[from], points[to]) : null;
  const torsoLengths = sides.map(({ hip, shoulder }) => length(observed(hip, shoulder)))
    .filter((distance) => distance >= 0.15 && distance <= 0.85);
  const torso = torsoLengths.length
    ? torsoLengths.reduce((sum, distance) => sum + distance, 0) / torsoLengths.length
    : 0.45;

  function add(from, to, offset) {
    if (points[from] && !points[to] && offset) {
      points[to] = translate(points[from], offset);
      estimated.add(to);
    }
  }

  function modelOffset(from, to, maxRatio) {
    const offset = delta(model[from], model[to]);
    const distance = length(offset);
    return distance > torso * 0.02 && distance <= torso * maxRatio ? offset : null;
  }

  function addModel(from, to, maxRatio) {
    add(from, to, modelOffset(from, to, maxRatio));
  }

  function completePair(first, second, maxRatio) {
    addModel(first, second, maxRatio);
    addModel(second, first, maxRatio);
  }

  // Attach inferred positions to the reconstructed joint next to them.
  completePair(11, 12, 1.1);
  completePair(23, 24, 0.85);
  for (const { shoulder, hip } of sides) completePair(shoulder, hip, 1.35);
  if (!points[0]) {
    const visibleFace = face.find((id) => tracked.has(id));
    if (visibleFace !== undefined) addModel(visibleFace, 0, 0.4);
    else for (const { shoulder } of sides) addModel(shoulder, 0, 0.95);
  }
  for (const id of face) addModel(0, id, 0.45);

  const lateral = delta(points[24], points[23]) ?? delta(points[12], points[11]);
  const forward = lateral && unit([lateral[2], 0, -lateral[0]]);
  const stanceKnown = posture === 'standing' || posture === 'sitting';

  for (const [index, side] of sides.entries()) {
    const { shoulder, elbow, wrist, fingers, hip, knee, ankle, heel, toe } = side;
    const opposite = sides[1 - index];
    addModel(shoulder, elbow, 1.07);
    addModel(elbow, wrist, 1.0);
    for (const finger of fingers) addModel(wrist, finger, 0.55);

    const otherThigh = observed(opposite.hip, opposite.knee);
    const thighPrior = stanceKnown ? unit(otherThigh) ?? (posture === 'standing' ? down : forward) : null;
    const predictedThigh = modelOffset(hip, knee, 1.45);
    const thighDirection = unit(predictedThigh);
    if (thighPrior && (!thighDirection || dot(thighPrior, thighDirection) < 0.70)) {
      add(hip, knee, translate([0, 0, 0], thighPrior, length(otherThigh) || torso * 0.95));
    } else {
      add(hip, knee, predictedThigh);
    }

    if (stanceKnown) {
      const otherShin = observed(opposite.knee, opposite.ankle);
      const thigh = delta(points[hip], points[knee]);
      const thighUnit = unit(thigh);
      const shinPrior = unit(otherShin) ?? (posture === 'standing' && thighUnit?.[1] < -0.70 ? thighUnit : down);
      const predictedShin = unit(modelOffset(knee, ankle, 1.55));
      const shinDirection = predictedShin && dot(predictedShin, shinPrior) >= 0.70 ? predictedShin : shinPrior;
      const shinLength = length(otherShin) || length(thigh) * 0.95 || torso * 0.9;
      add(knee, ankle, translate([0, 0, 0], shinDirection, shinLength));
    } else {
      addModel(knee, ankle, 1.55);
    }

    addModel(ankle, heel, 0.42);
    addModel(ankle, toe, 0.65);
    if (stanceKnown && forward) {
      add(ankle, heel, translate([0, -torso * 0.10, 0], forward, -torso * 0.10));
      add(ankle, toe, translate([0, -torso * 0.13, 0], forward, torso * 0.37));
    }
  }

  return { points, estimated };
}
