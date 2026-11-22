import assert from 'node:assert/strict';
import test from 'node:test';
import {
  arrowHeadPoints,
  clamp01,
  distanceToSegment,
  getHandles,
  getShapeBounds,
  hitTestShape,
  moveShape,
  snapLineEnd,
  nextMarkerNumber,
  pointFromEvent,
  resizeShape,
} from '../src/components/review/annotation-geometry.ts';
import type { AnnotationShape } from '../src/lib/types/trade.ts';

const rect = { left: 100, top: 50, width: 400, height: 200 };

test('un punto è sempre dentro l’immagine, con coordinate tra 0 e 1', () => {
  assert.deepEqual(pointFromEvent(300, 150, rect), { x: 0.5, y: 0.5 });
  assert.deepEqual(pointFromEvent(50, 400, rect), { x: 0, y: 1 });
  assert.equal(clamp01(-3), 0);
  assert.equal(clamp01(7), 1);
  assert.deepEqual(pointFromEvent(10, 10, { left: 0, top: 0, width: 0, height: 0 }), { x: 0, y: 0 });
});

test('il numero del pallino successivo parte da 1 e segue il più alto', () => {
  const marker = (n: number): AnnotationShape => ({ id: `m${n}`, kind: 'marker', color: '#fff', x: 0.1, y: 0.1, n });

  assert.equal(nextMarkerNumber([]), 1);
  assert.equal(nextMarkerNumber([marker(1), marker(2), marker(5)]), 6);
});

test('la distanza da un segmento tiene conto degli estremi', () => {
  assert.equal(distanceToSegment(0.5, 0.5, 0, 0.5, 1, 0.5), 0);
  assert.equal(distanceToSegment(2, 0, 0, 0, 1, 0), 1);
  assert.equal(distanceToSegment(0.5, 0.5, 0.2, 0.2, 0.2, 0.2) > 0.4, true);
});

test('si seleziona una figura toccandola vicino al disegno e non lontano', () => {
  const arrow: AnnotationShape = { id: 'a', kind: 'arrow', color: '#fff', x1: 0.1, y1: 0.1, x2: 0.9, y2: 0.1 };
  const box: AnnotationShape = { id: 'r', kind: 'rect', color: '#fff', x: 0.2, y: 0.2, w: 0.4, h: 0.4 };
  const pen: AnnotationShape = { id: 'p', kind: 'pen', color: '#fff', points: [[0.1, 0.9], [0.5, 0.9]] };
  const text: AnnotationShape = { id: 't', kind: 'text', color: '#fff', x: 0.3, y: 0.7, text: 'ciao' };

  assert.equal(hitTestShape(arrow, 0.5, 0.11, 0.03), true);
  assert.equal(hitTestShape(arrow, 0.5, 0.4, 0.03), false);
  assert.equal(hitTestShape(box, 0.2, 0.4, 0.03), true); // il bordo
  assert.equal(hitTestShape(box, 0.4, 0.4, 0.03), false); // dentro: non copre quello che c'è sotto
  assert.equal(hitTestShape(box, 0.9, 0.9, 0.03), false);
  assert.equal(hitTestShape(pen, 0.3, 0.9, 0.03), true);
  assert.equal(hitTestShape(text, 0.31, 0.7, 0.03), true);
});

test('la punta della freccia è un triangolo rivolto verso la fine', () => {
  const [tip, left, right] = arrowHeadPoints(0, 0, 100, 0, 10);

  assert.deepEqual(tip, [100, 0]);
  assert.ok(left[0] < 100 && right[0] < 100);
  assert.ok(Math.abs(left[1] + right[1]) < 1e-9);
});

const box: AnnotationShape = { id: 'r', kind: 'rect', color: '#fff', x: 0.2, y: 0.2, w: 0.4, h: 0.3 };
const arrow: AnnotationShape = { id: 'a', kind: 'arrow', color: '#fff', x1: 0.1, y1: 0.1, x2: 0.5, y2: 0.3 };
const label: AnnotationShape = { id: 't', kind: 'text', color: '#fff', x: 0.3, y: 0.5, text: 'abcd' };

test('i disegni si spostano senza uscire dall’immagine', () => {
  const shifted = moveShape(box, 0.1, 0.1) as typeof box;

  assert.deepEqual([shifted.x, shifted.y].map(value => +value.toFixed(6)), [0.3, 0.3]);
  const farRight = moveShape(box, 5, 5) as typeof box;

  assert.equal(+(farRight.x + farRight.w).toFixed(6), 1);
  assert.equal((moveShape(box, -5, -5) as typeof box).x, 0);

  const moved = moveShape(arrow, 0.2, 0) as typeof arrow;

  assert.deepEqual([moved.x1, moved.x2].map(value => +value.toFixed(6)), [0.3, 0.7]);
});

test('la maniglia di un angolo cambia il riquadro tenendo fermo l’angolo opposto', () => {
  const grown = resizeShape(box, 'se', { x: 0.9, y: 0.8 }) as typeof box;

  assert.deepEqual([grown.x, grown.y, grown.w, grown.h].map(value => +value.toFixed(2)), [0.2, 0.2, 0.7, 0.6]);

  const flipped = resizeShape(box, 'nw', { x: 0.8, y: 0.9 }) as typeof box;

  assert.deepEqual([flipped.x, flipped.y].map(value => +value.toFixed(2)), [0.6, 0.5]);
});

test('le due estremità di una freccia si spostano una alla volta', () => {
  const head = resizeShape(arrow, 'end', { x: 0.9, y: 0.9 }) as typeof arrow;
  const tail = resizeShape(arrow, 'start', { x: 0.0, y: 0.2 }) as typeof arrow;

  assert.deepEqual([head.x1, head.x2, head.y2], [0.1, 0.9, 0.9]);
  assert.deepEqual([tail.x1, tail.y1, tail.x2], [0, 0.2, 0.5]);
});

test('trascinando la maniglia un testo si ingrandisce e si rimpicciolisce, con un limite', () => {
  const bounds = getShapeBounds(label, 1);
  const bigger = resizeShape(label, 'se', { x: bounds.x + bounds.w * 2, y: 0.6 }, 1) as typeof label;
  const tiny = resizeShape(label, 'se', { x: bounds.x + bounds.w * 0.01, y: 0.6 }, 1) as typeof label;

  assert.equal(+(bigger.size ?? 1).toFixed(2), 2);
  assert.ok((tiny.size ?? 1) >= 0.15);
});

test('un numero ingrandito torna piccolo trascinando la maniglia verso il centro', () => {
  const marker = { id: 'm', kind: 'marker' as const, color: '#fff', x: 0.5, y: 0.5, n: 1 };
  const big = resizeShape(marker, 'se', { x: 0.7, y: 0.7 }, 1.5) as typeof marker & { size?: number };
  const handle = getHandles(big, 1.5)[0];
  const smaller = resizeShape(big, 'se', { x: 0.5 + (handle.x - 0.5) / 4, y: handle.y }, 1.5) as typeof big;

  assert.ok((big.size ?? 1) > 3);
  assert.ok((smaller.size ?? 1) < (big.size ?? 1) / 3);
});

test('ogni tipo di disegno ha le sue maniglie', () => {
  assert.deepEqual(getHandles(arrow).map(handle => handle.id), ['start', 'end']);
  assert.equal(getHandles(box).length, 4);
  assert.deepEqual(getHandles(label).map(handle => handle.id), ['se']);
  assert.deepEqual(getHandles({ id: 'p', kind: 'pen', color: '#fff', points: [[0.1, 0.1], [0.3, 0.2]] }).map(handle => handle.id), ['se']);
});

test('il riquadro di un testo tiene conto della forma dell’immagine', () => {
  const wide = getShapeBounds(label, 2);
  const square = getShapeBounds(label, 1);

  assert.ok(wide.h > square.h);
  assert.equal(wide.w, square.w);
});

test('una linea si seleziona, si sposta e si accorcia come una freccia, con le due estremità', () => {
  const line: AnnotationShape = { id: 'l', kind: 'line', color: '#fff', x1: 0.1, y1: 0.5, x2: 0.6, y2: 0.5 };

  assert.equal(hitTestShape(line, 0.3, 0.51, 0.03), true);
  assert.equal(hitTestShape(line, 0.3, 0.8, 0.03), false);
  assert.deepEqual(getHandles(line).map(handle => handle.id), ['start', 'end']);

  const shorter = resizeShape(line, 'end', { x: 0.3, y: 0.5 }) as typeof line;
  const moved = moveShape(line, 0.1, 0.1) as typeof line;

  assert.equal(shorter.x2, 0.3);
  assert.deepEqual([moved.x1, moved.y1].map(value => +value.toFixed(6)), [0.2, 0.6]);
});

test('snapLineEnd straightens a line to the nearest 45°, as seen on screen', () => {
  const flat = snapLineEnd(0.2, 0.5, 0.6, 0.53, 2);
  assert.ok(Math.abs(flat.y - 0.5) < 1e-9);
  const up = snapLineEnd(0.5, 0.8, 0.51, 0.3);
  assert.ok(Math.abs(up.x - 0.5) < 1e-9);
  // On a 2:1 image a screen diagonal moves half as far in x (normalised) as in y.
  const diagonal = snapLineEnd(0.2, 0.2, 0.42, 0.58, 2);
  assert.ok(Math.abs((diagonal.x - 0.2) * 2 - (diagonal.y - 0.2)) < 1e-9);
});
