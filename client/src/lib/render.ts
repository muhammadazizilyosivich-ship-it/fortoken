/**
 * Canvas 2D stadium renderer.
 *
 * A small perspective projector (no WebGL dependency) draws the bowl, the
 * pitch and the selected seat. Two entry points:
 *   renderOverview  – aerial view of the whole stadium with the seat marked
 *   renderSeatView  – the view a spectator has from the chosen seat
 */
import { EYE_HEIGHT, FIELD_LENGTH, FIELD_WIDTH, TOUCHLINE_GAP } from '../../../shared/layout.js';
import type { Seat, Section } from '../types';

export type Vec3 = [number, number, number];

type Camera = { pos: Vec3; target: Vec3; fov: number };
type Face = { points: Vec3[]; fill: string; stroke?: string };
type Projected = { x: number; y: number; z: number };
type Projector = (point: Vec3) => Projected | null;
type Polyline = { points: Vec3[]; stroke: string; width: number };

const NEAR_PLANE = 0.5;
const OVERVIEW_CAMERA: Camera = { pos: [0, 158, 196], target: [0, 0, 4], fov: 42 };
const SEAT_VIEW_FOV = 64;

const deg = (value: number) => (value * Math.PI) / 180;

const sub = (a: Vec3, b: Vec3): Vec3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const dot = (a: Vec3, b: Vec3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a: Vec3, b: Vec3): Vec3 => [
  a[1] * b[2] - a[2] * b[1],
  a[2] * b[0] - a[0] * b[2],
  a[0] * b[1] - a[1] * b[0],
];
const normalize = (v: Vec3): Vec3 => {
  const length = Math.hypot(v[0], v[1], v[2]) || 1;
  return [v[0] / length, v[1] / length, v[2] / length];
};

const shade = (hex: string, factor: number): string => {
  const value = Number.parseInt(hex.replace('#', ''), 16);
  const channel = (shift: number) =>
    Math.max(0, Math.min(255, Math.round(((value >> shift) & 255) * factor)));
  return `rgb(${channel(16)}, ${channel(8)}, ${channel(0)})`;
};

const makeProjector = (camera: Camera, width: number, height: number): Projector => {
  const forward = normalize(sub(camera.target, camera.pos));
  const right = normalize(cross([0, 1, 0], forward));
  const up = cross(forward, right);
  const focal = height / 2 / Math.tan((camera.fov * Math.PI) / 360);

  return (point: Vec3) => {
    const relative = sub(point, camera.pos);
    const z = dot(relative, forward);
    if (z < NEAR_PLANE) return null;
    return {
      x: width / 2 + (dot(relative, right) / z) * focal,
      y: height / 2 - (dot(relative, up) / z) * focal,
      z,
    };
  };
};

const prepare = (canvas: HTMLCanvasElement) => {
  const rect = canvas.getBoundingClientRect();
  const width = Math.max(1, Math.round(rect.width));
  const height = Math.max(1, Math.round(rect.height));
  const ratio = Math.min(2, window.devicePixelRatio || 1);
  const pixelWidth = Math.round(width * ratio);
  const pixelHeight = Math.round(height * ratio);
  if (canvas.width !== pixelWidth || canvas.height !== pixelHeight) {
    canvas.width = pixelWidth;
    canvas.height = pixelHeight;
  }
  const ctx = canvas.getContext('2d');
  if (!ctx) return { ctx: null, width, height };
  ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
  return { ctx, width, height };
};

const paintFaces = (ctx: CanvasRenderingContext2D, project: Projector, faces: Face[]) => {
  const visible: { points: Projected[]; depth: number; face: Face }[] = [];

  for (const face of faces) {
    const points: Projected[] = [];
    let depth = 0;
    let onScreen = true;
    for (const point of face.points) {
      const projected = project(point);
      if (!projected) {
        onScreen = false;
        break;
      }
      points.push(projected);
      depth += projected.z;
    }
    if (!onScreen) continue;
    visible.push({ points, depth: depth / face.points.length, face });
  }

  visible.sort((a, b) => b.depth - a.depth);

  for (const { points, face } of visible) {
    ctx.beginPath();
    ctx.moveTo(points[0].x, points[0].y);
    for (let index = 1; index < points.length; index += 1) {
      ctx.lineTo(points[index].x, points[index].y);
    }
    ctx.closePath();
    ctx.fillStyle = face.fill;
    ctx.fill();
    if (face.stroke) {
      ctx.strokeStyle = face.stroke;
      ctx.lineWidth = 1;
      ctx.stroke();
    }
  }
};

const paintPolylines = (
  ctx: CanvasRenderingContext2D,
  project: Projector,
  lines: Polyline[],
  closed = false,
) => {
  for (const line of lines) {
    const points: Projected[] = [];
    let onScreen = true;
    for (const point of line.points) {
      const projected = project(point);
      if (!projected) {
        onScreen = false;
        break;
      }
      points.push(projected);
    }
    if (!onScreen || points.length < 2) continue;
    ctx.beginPath();
    ctx.moveTo(points[0].x, points[0].y);
    for (let index = 1; index < points.length; index += 1) {
      ctx.lineTo(points[index].x, points[index].y);
    }
    if (closed) ctx.closePath();
    ctx.strokeStyle = line.stroke;
    ctx.lineWidth = line.width;
    ctx.stroke();
  }
};

const pitchFaces = (): Face[] => {
  const halfLength = FIELD_LENGTH / 2;
  const halfWidth = FIELD_WIDTH / 2;
  const faces: Face[] = [
    {
      points: [
        [-halfLength, 0, -halfWidth],
        [halfLength, 0, -halfWidth],
        [halfLength, 0, halfWidth],
        [-halfLength, 0, halfWidth],
      ],
      fill: '#17673a',
    },
  ];

  const stripes = 12;
  for (let index = 0; index < stripes; index += 2) {
    const x0 = -halfLength + (FIELD_LENGTH * index) / stripes;
    const x1 = -halfLength + (FIELD_LENGTH * (index + 1)) / stripes;
    faces.push({
      points: [
        [x0, 0.02, -halfWidth],
        [x1, 0.02, -halfWidth],
        [x1, 0.02, halfWidth],
        [x0, 0.02, halfWidth],
      ],
      fill: '#1b7a42',
    });
  }

  return faces;
};

const pitchLines = (): Polyline[] => {
  const halfLength = FIELD_LENGTH / 2;
  const halfWidth = FIELD_WIDTH / 2;
  const y = 0.06;
  const stroke = 'rgba(255, 255, 255, 0.72)';
  const lines: Polyline[] = [
    {
      points: [
        [-halfLength, y, -halfWidth],
        [halfLength, y, -halfWidth],
        [halfLength, y, halfWidth],
        [-halfLength, y, halfWidth],
        [-halfLength, y, -halfWidth],
      ],
      stroke,
      width: 1.4,
    },
    {
      points: [
        [0, y, -halfWidth],
        [0, y, halfWidth],
      ],
      stroke,
      width: 1.4,
    },
  ];

  const centreCircle: Vec3[] = [];
  for (let index = 0; index <= 44; index += 1) {
    const angle = (index / 44) * Math.PI * 2;
    centreCircle.push([Math.cos(angle) * 9.15, y, Math.sin(angle) * 9.15]);
  }
  lines.push({ points: centreCircle, stroke, width: 1.3 });

  for (const sign of [-1, 1]) {
    const goalLine = sign * halfLength;
    const boxDepth = 16.5;
    const boxHalf = 20.15;
    lines.push({
      points: [
        [goalLine, y, -boxHalf],
        [goalLine - sign * boxDepth, y, -boxHalf],
        [goalLine - sign * boxDepth, y, boxHalf],
        [goalLine, y, boxHalf],
      ],
      stroke,
      width: 1.3,
    });
    const sixDepth = 5.5;
    const sixHalf = 9.16;
    lines.push({
      points: [
        [goalLine, y, -sixHalf],
        [goalLine - sign * sixDepth, y, -sixHalf],
        [goalLine - sign * sixDepth, y, sixHalf],
        [goalLine, y, sixHalf],
      ],
      stroke,
      width: 1.3,
    });
  }

  return lines;
};

const bowlFaces = (sections: Section[]): Face[] => {
  const faces: Face[] = [];
  const frontX = FIELD_LENGTH / 2 + TOUCHLINE_GAP;
  const frontZ = FIELD_WIDTH / 2 + TOUCHLINE_GAP;

  for (const section of sections) {
    const span = section.angleEnd - section.angleStart;
    const segments = Math.max(3, Math.min(16, Math.round(Math.abs(span) / 7)));
    const deckDepth = (section.rows - 1) * section.rowDepth + section.rowDepth;
    const topY = section.baseHeight + (section.rows - 1) * section.rowRise;

    for (let index = 0; index < segments; index += 1) {
      const a0 = deg(section.angleStart + (span * index) / segments);
      const a1 = deg(section.angleStart + (span * (index + 1)) / segments);
      const cos0 = Math.cos(a0);
      const sin0 = Math.sin(a0);
      const cos1 = Math.cos(a1);
      const sin1 = Math.sin(a1);

      const inner0: Vec3 = [cos0 * frontX, section.baseHeight, sin0 * frontZ];
      const inner1: Vec3 = [cos1 * frontX, section.baseHeight, sin1 * frontZ];
      const outer0: Vec3 = [cos0 * (frontX + deckDepth), topY, sin0 * (frontZ + deckDepth)];
      const outer1: Vec3 = [cos1 * (frontX + deckDepth), topY, sin1 * (frontZ + deckDepth)];

      faces.push({
        points: [inner0, inner1, outer1, outer0],
        fill: shade(section.color, 0.9),
        stroke: 'rgba(2, 6, 23, 0.35)',
      });

      faces.push({
        points: [
          [cos0 * (frontX + deckDepth), 0, sin0 * (frontZ + deckDepth)],
          [cos1 * (frontX + deckDepth), 0, sin1 * (frontZ + deckDepth)],
          [cos1 * (frontX + deckDepth), topY, sin1 * (frontZ + deckDepth)],
          [cos0 * (frontX + deckDepth), topY, sin0 * (frontZ + deckDepth)],
        ],
        fill: shade(section.color, 0.42),
      });

      faces.push({
        points: [
          [cos0 * frontX, 0, sin0 * frontZ],
          [cos1 * frontX, 0, sin1 * frontZ],
          [cos1 * frontX, section.baseHeight, sin1 * frontZ],
          [cos0 * frontX, section.baseHeight, sin0 * frontZ],
        ],
        fill: shade(section.color, 0.3),
      });
    }
  }

  return faces;
};

const floodlights = (): { point: Vec3; radius: number }[] => {
  const radiusX = FIELD_LENGTH / 2 + TOUCHLINE_GAP + 26;
  const radiusZ = FIELD_WIDTH / 2 + TOUCHLINE_GAP + 24;
  return [
    { point: [radiusX, 30, radiusZ], radius: 2.2 },
    { point: [-radiusX, 30, radiusZ], radius: 2.2 },
    { point: [radiusX, 30, -radiusZ], radius: 2.2 },
    { point: [-radiusX, 30, -radiusZ], radius: 2.2 },
  ];
};

const paintSky = (ctx: CanvasRenderingContext2D, width: number, height: number) => {
  const gradient = ctx.createLinearGradient(0, 0, 0, height);
  gradient.addColorStop(0, '#070d1b');
  gradient.addColorStop(0.55, '#0d1830');
  gradient.addColorStop(1, '#16233d');
  ctx.fillStyle = gradient;
  ctx.fillRect(0, 0, width, height);
};

const paintFloodlights = (
  ctx: CanvasRenderingContext2D,
  project: Projector,
  width: number,
  height: number,
) => {
  for (const light of floodlights()) {
    const projected = project(light.point);
    if (!projected) continue;
    if (projected.x < -80 || projected.x > width + 80 || projected.y < -80 || projected.y > height + 80) {
      continue;
    }
    const radius = Math.max(2, (light.radius * height) / projected.z / 3);
    const glow = ctx.createRadialGradient(projected.x, projected.y, 0, projected.x, projected.y, radius * 6);
    glow.addColorStop(0, 'rgba(226, 232, 240, 0.85)');
    glow.addColorStop(0.35, 'rgba(148, 197, 255, 0.28)');
    glow.addColorStop(1, 'rgba(148, 197, 255, 0)');
    ctx.fillStyle = glow;
    ctx.beginPath();
    ctx.arc(projected.x, projected.y, radius * 6, 0, Math.PI * 2);
    ctx.fill();
  }
};

/** Aerial view of the whole bowl with the selected seat highlighted. */
export const renderOverview = (
  canvas: HTMLCanvasElement,
  options: { sections: Section[]; selectedSeat: Seat | null },
) => {
  const { ctx, width, height } = prepare(canvas);
  if (!ctx) return;

  paintSky(ctx, width, height);
  const project = makeProjector(OVERVIEW_CAMERA, width, height);

  paintFaces(ctx, project, pitchFaces());
  paintFaces(ctx, project, bowlFaces(options.sections));
  paintPolylines(ctx, project, pitchLines());
  paintFloodlights(ctx, project, width, height);

  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.font = '600 11px ui-sans-serif, system-ui, sans-serif';

  for (const section of options.sections) {
    const middle = deg((section.angleStart + section.angleEnd) / 2);
    const deckDepth = section.rows * section.rowDepth;
    const topY = section.baseHeight + (section.rows - 1) * section.rowRise;
    const point: Vec3 = [
      Math.cos(middle) * (FIELD_LENGTH / 2 + TOUCHLINE_GAP + deckDepth),
      topY + 2.4,
      Math.sin(middle) * (FIELD_WIDTH / 2 + TOUCHLINE_GAP + deckDepth),
    ];
    const projected = project(point);
    if (!projected) continue;
    if (projected.x < 30 || projected.x > width - 30 || projected.y < 12 || projected.y > height - 12) {
      continue;
    }
    ctx.shadowColor = 'rgba(2, 6, 23, 0.9)';
    ctx.shadowBlur = 6;
    ctx.fillStyle = 'rgba(241, 245, 249, 0.92)';
    ctx.fillText(section.name, projected.x, projected.y);
    ctx.shadowBlur = 0;
  }

  const seat = options.selectedSeat;
  if (!seat) return;

  const seatPoint: Vec3 = [seat.x, seat.y, seat.z];
  const seatTop: Vec3 = [seat.x, seat.y + 7, seat.z];
  const seatProjected = project(seatPoint);
  const topProjected = project(seatTop);

  if (seatProjected && topProjected) {
    ctx.strokeStyle = 'rgba(248, 250, 252, 0.85)';
    ctx.lineWidth = 1.6;
    ctx.setLineDash([5, 4]);
    ctx.beginPath();
    ctx.moveTo(seatProjected.x, seatProjected.y);
    ctx.lineTo(topProjected.x, topProjected.y);
    ctx.stroke();
    ctx.setLineDash([]);

    const halo = ctx.createRadialGradient(
      topProjected.x,
      topProjected.y,
      0,
      topProjected.x,
      topProjected.y,
      26,
    );
    halo.addColorStop(0, 'rgba(56, 189, 248, 0.55)');
    halo.addColorStop(1, 'rgba(56, 189, 248, 0)');
    ctx.fillStyle = halo;
    ctx.beginPath();
    ctx.arc(topProjected.x, topProjected.y, 26, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = '#f8fafc';
    ctx.beginPath();
    ctx.arc(topProjected.x, topProjected.y, 5, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#0ea5e9';
    ctx.lineWidth = 2;
    ctx.stroke();
  }
};

/** The view a spectator has from the chosen seat. */
export const renderSeatView = (
  canvas: HTMLCanvasElement,
  options: { sections: Section[]; seat: Seat | null },
) => {
  const { ctx, width, height } = prepare(canvas);
  if (!ctx) return;

  paintSky(ctx, width, height);

  const seat = options.seat;
  if (!seat) {
    ctx.fillStyle = 'rgba(148, 163, 184, 0.75)';
    ctx.font = '600 13px ui-sans-serif, system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('Select a seat to preview the view', width / 2, height / 2);
    return;
  }

  const camera: Camera = {
    pos: [seat.x, seat.y + EYE_HEIGHT, seat.z],
    target: [0, 0.8, 0],
    fov: SEAT_VIEW_FOV,
  };
  const project = makeProjector(camera, width, height);

  paintFaces(ctx, project, pitchFaces());
  paintFaces(ctx, project, bowlFaces(options.sections));
  paintPolylines(ctx, project, pitchLines());
  paintFloodlights(ctx, project, width, height);

  // The row in front of the spectator, so the view reads as "from a seat".
  const railHeight = Math.max(10, height * 0.055);
  const railGradient = ctx.createLinearGradient(0, height - railHeight, 0, height);
  railGradient.addColorStop(0, 'rgba(6, 11, 24, 0.15)');
  railGradient.addColorStop(1, 'rgba(6, 11, 24, 0.92)');
  ctx.fillStyle = railGradient;
  ctx.fillRect(0, height - railHeight * 2.2, width, railHeight * 2.2);
};

/** Hit test used to jump to a stand by clicking the aerial view. */
export const pickSection = (
  canvas: HTMLCanvasElement,
  sections: Section[],
  clientX: number,
  clientY: number,
): string | null => {
  const rect = canvas.getBoundingClientRect();
  const width = Math.max(1, Math.round(rect.width));
  const height = Math.max(1, Math.round(rect.height));
  const project = makeProjector(OVERVIEW_CAMERA, width, height);
  const x = clientX - rect.left;
  const y = clientY - rect.top;

  let best: { id: string; depth: number } | null = null;

  for (const section of sections) {
    const deckDepth = section.rows * section.rowDepth;
    const topY = section.baseHeight + (section.rows - 1) * section.rowRise;
    const corners: Vec3[] = [
      [Math.cos(deg(section.angleStart)) * (FIELD_LENGTH / 2 + TOUCHLINE_GAP), section.baseHeight, Math.sin(deg(section.angleStart)) * (FIELD_WIDTH / 2 + TOUCHLINE_GAP)],
      [Math.cos(deg(section.angleEnd)) * (FIELD_LENGTH / 2 + TOUCHLINE_GAP), section.baseHeight, Math.sin(deg(section.angleEnd)) * (FIELD_WIDTH / 2 + TOUCHLINE_GAP)],
      [Math.cos(deg(section.angleEnd)) * (FIELD_LENGTH / 2 + TOUCHLINE_GAP + deckDepth), topY, Math.sin(deg(section.angleEnd)) * (FIELD_WIDTH / 2 + TOUCHLINE_GAP + deckDepth)],
      [Math.cos(deg(section.angleStart)) * (FIELD_LENGTH / 2 + TOUCHLINE_GAP + deckDepth), topY, Math.sin(deg(section.angleStart)) * (FIELD_WIDTH / 2 + TOUCHLINE_GAP + deckDepth)],
    ];

    const projected: Projected[] = [];
    let depth = 0;
    let ok = true;
    for (const corner of corners) {
      const point = project(corner);
      if (!point) {
        ok = false;
        break;
      }
      projected.push(point);
      depth += point.z;
    }
    if (!ok) continue;

    const inside =
      pointInTriangle(x, y, projected[0], projected[1], projected[2]) ||
      pointInTriangle(x, y, projected[0], projected[2], projected[3]);
    if (inside && (!best || depth < best.depth)) {
      best = { id: section.id, depth };
    }
  }

  return best?.id ?? null;
};

const pointInTriangle = (
  px: number,
  py: number,
  a: Projected,
  b: Projected,
  c: Projected,
): boolean => {
  const area = (b.x - a.x) * (c.y - a.y) - (c.x - a.x) * (b.y - a.y);
  if (Math.abs(area) < 0.0001) return false;
  const s = ((b.x - a.x) * (py - a.y) - (b.y - a.y) * (px - a.x)) / area;
  const t = ((c.x - a.x) * (py - a.y) - (c.y - a.y) * (px - a.x)) / -area;
  return s >= 0 && t >= 0 && s + t <= 1;
};
