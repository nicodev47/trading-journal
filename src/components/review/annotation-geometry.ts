import type { AnnotationShape } from '@/lib/types/trade';

export const clamp01 = (value: number) => Math.min(1, Math.max(0, value));

/**
 * Sizes (text, line thickness, markers) are defined at this image width, in pixels, and scale with the
 * image: a drawing looks the same on the small preview and on the zoomed image.
 */
export const REFERENCE_WIDTH = 800;
export const TEXT_FONT = 17;
export const MARKER_RADIUS = 12;
export const DEFAULT_STROKE = 3;
export const ARROW_HEAD = 15;

const CHAR_WIDTH = 0.55;
const MIN_SIZE = 0.15;
const MAX_SIZE = 6;

/** A pointer position as coordinates relative to the image (0–1). */
export function pointFromEvent(
  clientX: number,
  clientY: number,
  box: { left: number; top: number; width: number; height: number }
): { x: number; y: number } {
  if (box.width <= 0 || box.height <= 0) return { x: 0, y: 0 };

  return { x: clamp01((clientX - box.left) / box.width), y: clamp01((clientY - box.top) / box.height) };
}

/** The number for the next marker: one more than the highest used so far. */
export const nextMarkerNumber = (shapes: AnnotationShape[]): number =>
  shapes.reduce((highest, shape) => (shape.kind === 'marker' ? Math.max(highest, shape.n) : highest), 0) + 1;

export function distanceToSegment(px: number, py: number, x1: number, y1: number, x2: number, y2: number): number {
  const dx = x2 - x1;
  const dy = y2 - y1;
  const lengthSquared = dx * dx + dy * dy;
  const t = lengthSquared === 0 ? 0 : Math.max(0, Math.min(1, ((px - x1) * dx + (py - y1) * dy) / lengthSquared));

  return Math.hypot(px - (x1 + t * dx), py - (y1 + t * dy));
}

export interface Bounds {
  x: number;
  y: number;
  w: number;
  h: number;
}

/**
 * The box around a shape, in relative coordinates. `aspect` is the width / height of the image on screen:
 * texts and markers have a size in pixels, so their relative height depends on it.
 */
export function getShapeBounds(shape: AnnotationShape, aspect = 1): Bounds {
  switch (shape.kind) {
    case 'arrow':
    case 'line':
      return { x: Math.min(shape.x1, shape.x2), y: Math.min(shape.y1, shape.y2), w: Math.abs(shape.x2 - shape.x1), h: Math.abs(shape.y2 - shape.y1) };
    case 'rect':
      return { x: shape.x, y: shape.y, w: shape.w, h: shape.h };
    case 'pen': {
      const xs = shape.points.map(point => point[0]);
      const ys = shape.points.map(point => point[1]);
      const x = Math.min(...xs);
      const y = Math.min(...ys);

      return { x, y, w: Math.max(...xs) - x, h: Math.max(...ys) - y };
    }
    case 'text': {
      const size = shape.size ?? 1;
      const w = (shape.text.length * CHAR_WIDTH * TEXT_FONT * size) / REFERENCE_WIDTH;
      const h = ((TEXT_FONT * 1.3 * size) / REFERENCE_WIDTH) * aspect;

      return { x: shape.x, y: shape.y - h / 2, w, h };
    }
    case 'marker': {
      const rx = (MARKER_RADIUS * (shape.size ?? 1)) / REFERENCE_WIDTH;
      const ry = rx * aspect;

      return { x: shape.x - rx, y: shape.y - ry, w: rx * 2, h: ry * 2 };
    }
  }
}

/** True when the point (0–1) touches the shape, with `tolerance` of play (0–1). */
export function hitTestShape(shape: AnnotationShape, x: number, y: number, tolerance: number, aspect = 1): boolean {
  switch (shape.kind) {
    case 'arrow':
    case 'line':
      return distanceToSegment(x, y, shape.x1, shape.y1, shape.x2, shape.y2) <= tolerance;
    case 'rect': {
      const inside = x >= shape.x && x <= shape.x + shape.w && y >= shape.y && y <= shape.y + shape.h;
      const insideShrunk =
        x > shape.x + tolerance && x < shape.x + shape.w - tolerance && y > shape.y + tolerance && y < shape.y + shape.h - tolerance;

      // Only the border counts, so a box drawn around something does not hide what is inside it.
      return inside && !insideShrunk;
    }
    case 'pen':
      return shape.points.some((point, index) => {
        const next = shape.points[index + 1] ?? point;

        return distanceToSegment(x, y, point[0], point[1], next[0], next[1]) <= tolerance;
      });
    case 'text':
    case 'marker': {
      const box = getShapeBounds(shape, aspect);

      return x >= box.x - tolerance && x <= box.x + box.w + tolerance && y >= box.y - tolerance && y <= box.y + box.h + tolerance;
    }
  }
}

/** The three corners of an arrow head at (x2, y2), `size` long, pointing away from (x1, y1). */
export function arrowHeadPoints(x1: number, y1: number, x2: number, y2: number, size: number): [number, number][] {
  const angle = Math.atan2(y2 - y1, x2 - x1);
  const spread = Math.PI / 7;

  return [
    [x2, y2],
    [x2 - size * Math.cos(angle - spread), y2 - size * Math.sin(angle - spread)],
    [x2 - size * Math.cos(angle + spread), y2 - size * Math.sin(angle + spread)],
  ];
}

/** Moves a shape by (dx, dy), never letting it leave the image. */
export function moveShape(shape: AnnotationShape, dx: number, dy: number, aspect = 1): AnnotationShape {
  const box = getShapeBounds(shape, aspect);
  const mx = Math.min(Math.max(dx, -box.x), 1 - (box.x + box.w));
  const my = Math.min(Math.max(dy, -box.y), 1 - (box.y + box.h));

  switch (shape.kind) {
    case 'arrow':
    case 'line':
      return { ...shape, x1: shape.x1 + mx, y1: shape.y1 + my, x2: shape.x2 + mx, y2: shape.y2 + my };
    case 'rect':
    case 'text':
    case 'marker':
      return { ...shape, x: shape.x + mx, y: shape.y + my };
    case 'pen':
      return { ...shape, points: shape.points.map(([px, py]) => [px + mx, py + my] as [number, number]) };
  }
}

export interface Handle {
  id: 'start' | 'end' | 'nw' | 'ne' | 'sw' | 'se';
  x: number;
  y: number;
}

/** The grips to reshape a selected shape: two ends for an arrow, four corners for a box, one corner for the rest. */
export function getHandles(shape: AnnotationShape, aspect = 1): Handle[] {
  if (shape.kind === 'arrow' || shape.kind === 'line') {
    return [
      { id: 'start', x: shape.x1, y: shape.y1 },
      { id: 'end', x: shape.x2, y: shape.y2 },
    ];
  }

  const box = getShapeBounds(shape, aspect);

  if (shape.kind === 'rect') {
    return [
      { id: 'nw', x: box.x, y: box.y },
      { id: 'ne', x: box.x + box.w, y: box.y },
      { id: 'sw', x: box.x, y: box.y + box.h },
      { id: 'se', x: box.x + box.w, y: box.y + box.h },
    ];
  }

  return [{ id: 'se', x: box.x + box.w, y: box.y + box.h }];
}

/** Drags one grip of a shape to `point` (relative coordinates). */
/**
 * With Shift held, a line or arrow snaps to the nearest 45° (horizontal, vertical or diagonal), keeping its length.
 * Measured on screen: x is scaled by the image's aspect, so 45° looks like 45° on a wide image too.
 */
export function snapLineEnd(fromX: number, fromY: number, toX: number, toY: number, aspect = 1): { x: number; y: number } {
  const dx = (toX - fromX) * aspect;
  const dy = toY - fromY;
  const length = Math.hypot(dx, dy);

  if (length === 0) return { x: toX, y: toY };

  const step = Math.PI / 4;
  const angle = Math.round(Math.atan2(dy, dx) / step) * step;

  return { x: clamp01(fromX + (Math.cos(angle) * length) / aspect), y: clamp01(fromY + Math.sin(angle) * length) };
}

export function resizeShape(shape: AnnotationShape, handle: Handle['id'], point: { x: number; y: number }, aspect = 1): AnnotationShape {
  const px = clamp01(point.x);
  const py = clamp01(point.y);

  switch (shape.kind) {
    case 'arrow':
    case 'line':
      return handle === 'start' ? { ...shape, x1: px, y1: py } : { ...shape, x2: px, y2: py };
    case 'rect': {
      // The opposite corner stays where it is.
      const fixedX = handle === 'nw' || handle === 'sw' ? shape.x + shape.w : shape.x;
      const fixedY = handle === 'nw' || handle === 'ne' ? shape.y + shape.h : shape.y;

      return { ...shape, x: Math.min(px, fixedX), y: Math.min(py, fixedY), w: Math.abs(px - fixedX), h: Math.abs(py - fixedY) };
    }
    case 'pen': {
      const box = getShapeBounds(shape, aspect);
      const scaleX = box.w > 0 ? (px - box.x) / box.w : 1;
      const scaleY = box.h > 0 ? (py - box.y) / box.h : 1;
      const scale = Math.max(0.1, Math.max(scaleX, scaleY));

      return {
        ...shape,
        points: shape.points.map(([x, y]) => [clamp01(box.x + (x - box.x) * scale), clamp01(box.y + (y - box.y) * scale)] as [number, number]),
      };
    }
    case 'text':
    case 'marker': {
      const box = getShapeBounds(shape, aspect);
      // A number grows from its centre, a text from its left edge: the grip is measured from there,
      // so dragging it back towards the middle makes a number small again.
      const ratio =
        box.w <= 0
          ? 1
          : shape.kind === 'marker'
            ? Math.max(0.05, (px - shape.x) / (box.w / 2))
            : Math.max(0.05, (px - box.x) / box.w);
      const size = Math.min(MAX_SIZE, Math.max(MIN_SIZE, (shape.size ?? 1) * ratio));

      return { ...shape, size };
    }
  }
}
