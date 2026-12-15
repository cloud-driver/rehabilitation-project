const JOINT_VISIBILITY = 0.52;

const legs = [
  [11, 23, 25, 27],
  [12, 24, 26, 28],
];

export function visibleJoint(point, minimum = JOINT_VISIBILITY) {
  return Boolean(
    point && Number.isFinite(point.x) && Number.isFinite(point.y) &&
    point.x > 0.005 && point.x < 0.995 && point.y > 0.005 && point.y < 0.995 &&
    point.visibility >= minimum
  );
}

function vector(from, to) {
  return [to.x - from.x, to.y - from.y, to.z - from.z];
}

function angle(first, second) {
  const denominator = Math.hypot(...first) * Math.hypot(...second);
  if (denominator < 0.0025) return NaN;
  const cosine = first.reduce((dot, value, index) => dot + value * second[index], 0) / denominator;
  return Math.acos(Math.max(-1, Math.min(1, cosine))) * 180 / Math.PI;
}

function supportedSide(indices, image, world) {
  const joint = (index) => {
    const point = world[index];
    return visibleJoint(image[index]) && point && [point.x, point.y, point.z].every(Number.isFinite)
      ? point
      : null;
  };
  const [shoulder, hip, knee, ankle] = indices.map(joint);
  if (!shoulder || !hip || !knee) return null;

  // MediaPipe's vertical axis points down. The lengths below are in its hip-centered space.
  const torso = vector(hip, shoulder);
  const thigh = vector(hip, knee);
  const torsoLength = Math.hypot(...torso);
  const thighLength = Math.hypot(...thigh);
  if (torsoLength < 0.12 || thighLength < 0.10) return null;

  const torsoUp = -torso[1] / torsoLength;
  const thighDown = thigh[1] / thighLength;
  const hipAngle = angle(torso, thigh);
  const kneeAngle = ankle ? angle(vector(knee, hip), vector(knee, ankle)) : null;
  if (torsoUp < 0.63) return 'unknown';

  if (kneeAngle === null) {
    // A cropped ankle is acceptable when the hips and thighs give a clearer signal.
    if (thighDown >= 0.80 && hipAngle >= 151) return 'standing';
    if (Math.abs(thighDown) <= 0.45 && hipAngle >= 62 && hipAngle <= 127) return 'sitting';
  } else {
    if (thighDown >= 0.72 && hipAngle >= 145 && kneeAngle >= 145) return 'standing';
    if (Math.abs(thighDown) <= 0.53 && hipAngle >= 57 && hipAngle <= 132 &&
        kneeAngle >= 55 && kneeAngle <= 142) return 'sitting';
  }

  return 'unknown';
}

export function measurePosture(image, world) {
  if (!image?.length || !world?.length) return 'missing';
  const sides = legs.map((indices) => supportedSide(indices, image, world)).filter(Boolean);
  if (!sides.length) return 'occluded';
  return sides.every((side) => side === sides[0]) ? sides[0] : 'unknown';
}

export class PostureHistory {
  current = 'acquiring';
  candidate = null;
  since = 0;
  samples = 0;

  update(measurement, timestamp) {
    if (measurement !== this.candidate) {
      this.candidate = measurement;
      this.since = timestamp;
      this.samples = 0;
    }
    this.samples += 1;

    if (measurement === 'missing' || measurement === 'occluded') {
      this.current = measurement;
    } else if (this.samples >= 3 && timestamp - this.since >= 240) {
      this.current = measurement;
    }

    return this.current;
  }
}
