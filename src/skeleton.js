import { estimateSkeleton } from './estimate-skeleton.js';

const initialView = { yaw: -0.30, pitch: 0.13 };
const centerY = -0.11;
const floorY = -0.99;
const joints = {
  0: [0, 0.68, -0.09],
  2: [-0.036, 0.717, -0.073], 5: [0.036, 0.717, -0.073],
  7: [-0.076, 0.698, -0.006], 8: [0.076, 0.698, -0.006],
  11: [-0.19, 0.46, 0.012], 12: [0.19, 0.46, 0.012],
  13: [-0.285, 0.228, -0.035], 14: [0.29, 0.21, 0.021],
  15: [-0.332, 0.013, -0.10], 16: [0.347, -0.01, -0.035],
  17: [-0.377, -0.067, -0.093], 18: [0.396, -0.084, -0.025],
  19: [-0.353, -0.074, -0.126], 20: [0.37, -0.096, -0.066],
  21: [-0.324, -0.048, -0.139], 22: [0.322, -0.06, -0.080],
  23: [-0.107, 0, 0], 24: [0.107, 0, 0],
  25: [-0.123, -0.421, -0.04], 26: [0.161, -0.409, 0.04],
  27: [-0.16, -0.85, 0.004], 28: [0.20, -0.851, 0.068],
  29: [-0.176, -0.911, 0.03], 30: [0.215, -0.913, 0.096],
  31: [-0.18, -0.93, -0.157], 32: [0.248, -0.934, -0.106],
};
const connections = [
  [7, 2], [2, 0], [0, 5], [5, 8],
  [11, 12], [11, 13], [13, 15], [12, 14], [14, 16],
  [15, 17], [15, 19], [15, 21], [17, 19],
  [16, 18], [16, 20], [16, 22], [18, 20],
  [11, 23], [12, 24], [23, 24],
  [23, 25], [25, 27], [27, 29], [29, 31], [31, 27],
  [24, 26], [26, 28], [28, 30], [30, 32], [32, 28],
  [0, 33], [33, 34],
];
const jointIds = Object.keys(joints).map(Number);

function midpoint(first, second) {
  if (!first || !second) return null;
  return first.map((value, index) => (value + second[index]) / 2);
}

function addCenters(points) {
  return { ...points, 33: midpoint(points[11], points[12]), 34: midpoint(points[23], points[24]) };
}

const referencePoints = addCenters(joints);

export class SkeletonView {
  constructor(canvas, resetButton) {
    this.canvas = canvas;
    this.context = canvas.getContext('2d');
    this.width = 0;
    this.height = 0;
    this.view = { ...initialView };
    this.points = referencePoints;
    this.estimated = new Set();
    this.reference = true;
    this.drag = null;

    const resize = () => {
      this.width = canvas.clientWidth;
      this.height = canvas.clientHeight;
      const ratio = Math.min(window.devicePixelRatio || 1, 2);
      canvas.width = Math.round(this.width * ratio);
      canvas.height = Math.round(this.height * ratio);
      this.context.setTransform(ratio, 0, 0, ratio, 0, 0);
      this.draw();
    };
    new ResizeObserver(resize).observe(canvas);

    resetButton.addEventListener('click', () => {
      this.view = { ...initialView };
      this.draw();
    });
    canvas.addEventListener('pointerdown', (event) => {
      if (event.button !== 0 || this.drag) return;
      this.drag = { id: event.pointerId, x: event.clientX, y: event.clientY };
      canvas.setPointerCapture(event.pointerId);
    });
    canvas.addEventListener('pointermove', (event) => {
      if (this.drag?.id !== event.pointerId) return;
      this.rotate((event.clientX - this.drag.x) * 0.012, (event.clientY - this.drag.y) * 0.010);
      this.drag = { id: event.pointerId, x: event.clientX, y: event.clientY };
    });
    canvas.addEventListener('lostpointercapture', () => { this.drag = null; });
    canvas.addEventListener('keydown', (event) => {
      const directions = { ArrowLeft: [-0.13, 0], ArrowRight: [0.13, 0], ArrowUp: [0, -0.10], ArrowDown: [0, 0.10] };
      const direction = directions[event.key];
      if (!direction) return;
      event.preventDefault();
      this.rotate(...direction);
    });
  }

  rotate(yaw, pitch) {
    this.view.yaw = (this.view.yaw + yaw) % (2 * Math.PI);
    this.view.pitch = Math.max(-0.58, Math.min(0.80, this.view.pitch + pitch));
    this.draw();
  }

  update(image, world, { reference = false, posture } = {}) {
    const { points, estimated } = estimateSkeleton(image, world, posture);
    this.reference = reference;
    this.points = reference ? referencePoints : addCenters(points);
    this.estimated = estimated;
    if (estimated.has(11) || estimated.has(12)) estimated.add(33);
    if (estimated.has(23) || estimated.has(24)) estimated.add(34);
    this.draw();
  }

  project([x, y, z]) {
    const { yaw, pitch } = this.view;
    const horizontal = x * Math.cos(yaw) + z * Math.sin(yaw);
    const depth = z * Math.cos(yaw) - x * Math.sin(yaw);
    const relativeY = y - centerY;
    const vertical = relativeY * Math.cos(pitch) + depth * Math.sin(pitch);
    const distance = relativeY * -Math.sin(pitch) + depth * Math.cos(pitch);
    const scale = Math.min(this.height * 0.435, this.width * 0.73) * 4.2 / Math.max(0.8, 4.2 + distance);

    return { x: this.width * 0.5 + horizontal * scale, y: this.height * 0.505 - vertical * scale, depth: distance };
  }

  line(start, end, stroke, width) {
    const ctx = this.context;
    ctx.beginPath();
    ctx.moveTo(start.x, start.y);
    ctx.lineTo(end.x, end.y);
    ctx.strokeStyle = stroke;
    ctx.lineWidth = width;
    ctx.stroke();
  }

  drawGrid() {
    const ctx = this.context;
    ctx.save();
    const base = this.project([0, floorY, 0]);
    const extent = Math.min(1.8, 7 * 0.24);
    const fade = ctx.createRadialGradient(base.x, base.y, 25, base.x, base.y, this.width * 0.47);
    fade.addColorStop(0, '#48736d');
    fade.addColorStop(0.55, '#304e4caa');
    fade.addColorStop(1, '#29434400');

    for (let step = -7; step <= 7; step += 1) {
      const value = step * 0.24;
      this.line(this.project([value, floorY, -extent]), this.project([value, floorY, extent]), fade, step === 0 ? 1.2 : 1);
      this.line(this.project([-extent, floorY, value]), this.project([extent, floorY, value]), fade, step === 0 ? 1.2 : 1);
    }
    ctx.restore();
  }

  drawAxes() {
    const ctx = this.context;
    const origin = { x: 32, y: this.height - 30 };
    const center = this.project([0, centerY, 0]);
    ctx.font = '10px ui-monospace, monospace';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';

    for (const [label, direction, color] of [
      ['Z', [0, centerY, 0.8], '#7aa3df'],
      ['X', [0.8, centerY, 0], '#e58d98'],
      ['Y', [0, centerY + 0.8, 0], '#8dd3b5'],
    ]) {
      const point = this.project(direction);
      const dx = point.x - center.x;
      const dy = point.y - center.y;
      const scale = 20 / Math.max(40, Math.hypot(dx, dy));
      const end = { x: origin.x + dx * scale, y: origin.y + dy * scale };
      this.line(origin, end, color, 1.5);
      if (Math.hypot(dx * scale, dy * scale) > 8) {
        ctx.fillStyle = color;
        ctx.fillText(label, origin.x + dx * scale * 1.43, origin.y + dy * scale * 1.43);
      }
    }
  }

  draw() {
    if (!this.width || !this.height) return;
    const ctx = this.context;
    ctx.clearRect(0, 0, this.width, this.height);
    ctx.lineCap = 'round';
    this.drawGrid();
    this.drawAxes();

    const projected = Object.fromEntries(
      Object.entries(this.points).filter(([, point]) => point).map(([id, point]) => [id, this.project(point)])
    );
    const strokes = connections
      .map(([from, to]) => [projected[from], projected[to], this.estimated.has(from) || this.estimated.has(to)])
      .filter(([a, b]) => a && b)
      .sort(([a, b], [c, d]) => c.depth + d.depth - a.depth - b.depth);

    for (const [start, end, estimated] of strokes) {
      if (estimated) {
        ctx.setLineDash([5, 5]);
        this.line(start, end, '#ffab6134', 5);
        this.line(start, end, '#ffab61', 2.1);
        ctx.setLineDash([]);
      } else {
        this.line(start, end, this.reference ? '#6bb9aa25' : '#77e4c52a', 6);
        this.line(start, end, this.reference ? '#70b7aa' : '#75dbbe', 2.1);
      }
    }

    for (const id of jointIds) {
      const point = projected[id];
      if (!point) continue;
      ctx.beginPath();
      ctx.arc(point.x, point.y, id <= 8 || (id >= 17 && id <= 22) ? 2.2 : 3.6, 0, Math.PI * 2);
      ctx.fillStyle = this.reference ? '#9bd2c7' : '#d7fff2';
      if (this.estimated.has(id)) ctx.fillStyle = '#ffc18c';
      ctx.fill();
    }
  }
}
