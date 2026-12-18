import { visibleJoint } from './posture.js';

const VISIBILITY_GAP_MS = 750;
const LIFT_HOLD_MS = 180;
const LIFT_HEIGHT_RATIO = 0.20;
const RETURN_HEIGHT_RATIO = 0.10;
const sides = [[11, 23, 25], [12, 24, 26]];

export function measureSeatHeights(image) {
  return sides.map((indices) => {
    const joints = indices.map((index) => image?.[index]);
    if (!joints.every((joint) => visibleJoint(joint))) return null;
    const [shoulder, hip, knee] = joints;
    const torsoHeight = hip.y - shoulder.y;
    return torsoHeight >= 0.06 ? { height: knee.y - hip.y, torsoHeight } : null;
  });
}

export class SitStandCounter {
  count = 0;
  phase = 'seat';
  lostSince = null;
  seatedHeights = [];
  liftSince = null;
  partialLift = false;

  update(posture, timestamp, heights = []) {
    const lost = posture === 'missing' || posture === 'occluded';
    if (lost) {
      this.lostSince ??= timestamp;
      this.liftSince = null;
    }
    if (this.lostSince !== null && timestamp - this.lostSince >= VISIBILITY_GAP_MS) {
      this.interrupt();
    }
    if (lost) return;
    this.lostSince = null;

    if (this.phase === 'seat' && posture === 'sitting') {
      this.rememberSeat(heights);
    } else if (this.phase !== 'seat' && posture === 'standing') {
      this.phase = 'return';
      this.partialLift = false;
    } else if (this.phase !== 'seat') {
      this.updateLift(posture, timestamp, heights);
    }
  }

  updateLift(posture, timestamp, heights) {
    const changes = this.seatedHeights.map((seated, index) => {
      const current = heights[index];
      return seated && current ? (current.height - seated.height) / seated.torsoHeight : null;
    }).filter((change) => change !== null);

    if (this.phase === 'return') {
      const returnedToSeat = changes.length && changes.every((change) => change <= RETURN_HEIGHT_RATIO);
      if (posture === 'sitting' && (!this.partialLift || returnedToSeat)) {
        this.count += 1;
        this.rememberSeat(heights);
      }
      return;
    }

    // The demonstration lifts the hips while the knees remain bent. Compare each
    // visible hip to its knee and use the seated torso height to normalize the lift.
    if (changes.length && changes.every((change) => change >= LIFT_HEIGHT_RATIO)) {
      this.liftSince ??= timestamp;
      if (timestamp - this.liftSince >= LIFT_HOLD_MS) {
        this.phase = 'return';
        this.partialLift = true;
      }
    } else {
      this.liftSince = null;
      if (posture === 'sitting' && !this.seatedHeights.some(Boolean)) this.rememberSeat(heights);
    }
  }

  rememberSeat(heights) {
    this.phase = 'stand';
    this.seatedHeights = heights;
    this.liftSince = null;
    this.partialLift = false;
  }

  interrupt() {
    this.phase = 'seat';
    this.lostSince = null;
    this.seatedHeights = [];
    this.liftSince = null;
    this.partialLift = false;
  }

  reset() {
    this.count = 0;
    this.interrupt();
  }
}
