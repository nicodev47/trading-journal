import assert from 'node:assert/strict';
import test from 'node:test';
import {
  addNote,
  countReviewedInExport,
  countReviewedTrades,
  isReviewed,
  mergeReviews,
  removeNote,
  setAnnotations,
  setNote,
} from '../src/lib/journal-review.ts';
import type { AnnotationShape } from '../src/lib/types/trade.ts';

const now = new Date('2026-11-20T10:00:00Z');
const arrow = (id: string): AnnotationShape => ({ id, kind: 'arrow', color: '#ff5a5f', x1: 0.1, y1: 0.1, x2: 0.5, y2: 0.4 });

test('una nota vuota viene rifiutata e senza autore si usa "Revisore"', () => {
  assert.deepEqual(addNote({}, 't1', '   ', 'Marco', now), {});

  const reviews = addNote({}, 't1', ' Entrata troppo presto ', '', now);

  assert.equal(reviews.t1.notes.length, 1);
  assert.equal(reviews.t1.notes[0].text, 'Entrata troppo presto');
  assert.equal(reviews.t1.notes[0].author, 'Revisore');
  assert.equal(reviews.t1.reviewer, 'Revisore');
});

test('un trade con sole annotazioni risulta commentato, uno senza niente no', () => {
  const reviews = setAnnotations({}, 't1', 'asset://img-1', [arrow('a1')], 'Marco', now);

  assert.equal(isReviewed(reviews.t1), true);
  assert.equal(isReviewed(undefined), false);
  assert.equal(isReviewed({ reviewer: 'x', notes: [], annotations: {}, updatedAt: '' }), false);
  assert.equal(countReviewedTrades(reviews), 1);
  assert.equal(countReviewedTrades(reviews, ['t2']), 0);
});

test('una lista di figure vuota toglie l’immagine, e senza più niente il trade non è commentato', () => {
  const withShapes = setAnnotations({}, 't1', 'asset://img-1', [arrow('a1')], 'Marco', now);
  const cleared = setAnnotations(withShapes, 't1', 'asset://img-1', [], 'Marco', now);

  assert.deepEqual(cleared.t1.annotations, {});
  assert.equal(isReviewed(cleared.t1), false);
});

test('una nota si può togliere', () => {
  const one = addNote({}, 't1', 'prima', 'Marco', now, () => 'n1');
  const two = addNote(one, 't1', 'seconda', 'Marco', now, () => 'n2');

  assert.deepEqual(removeNote(two, 't1', 'n1').t1.notes.map(note => note.id), ['n2']);
});

test('unire due volte lo stesso file non duplica note né figure', () => {
  const incoming = addNote(
    setAnnotations({}, 't1', 'asset://img-1', [arrow('a1')], 'Marco', now),
    't1',
    'Ottimo stop',
    'Marco',
    now,
    () => 'n1'
  );
  const once = mergeReviews({}, incoming);
  const twice = mergeReviews(once, incoming);

  assert.equal(twice.t1.notes.length, 1);
  assert.equal(twice.t1.annotations['asset://img-1'].length, 1);
  assert.deepEqual(twice, once);
});

test('unire commenti di due revisori tiene tutto, e un file senza reviews non cambia nulla', () => {
  const a = addNote({}, 't1', 'da Marco', 'Marco', now, () => 'n1');
  const b = addNote({}, 't1', 'da Lucia', 'Lucia', now, () => 'n2');
  const merged = mergeReviews(a, b);

  assert.deepEqual(merged.t1.notes.map(note => note.author).sort(), ['Lucia', 'Marco']);
  assert.deepEqual(mergeReviews(a, undefined), a);
  assert.deepEqual(mergeReviews(undefined, undefined), {});
});

test('si contano i trade commentati di un file importato, anche in un backup completo', () => {
  const reviews = addNote({}, 't1', 'ok', 'Marco', now, () => 'n1');

  assert.equal(countReviewedInExport(JSON.stringify({ trades: [], reviews })), 1);
  assert.equal(countReviewedInExport(JSON.stringify({ workspaces: { personal: { reviews }, backtest: {} } })), 1);
  assert.equal(countReviewedInExport(JSON.stringify({ trades: [] })), 0);
  assert.equal(countReviewedInExport('non json'), 0);
});

test('setNote keeps a single note per trade, and an empty text removes it', () => {
  const at = new Date('2026-11-21T10:00:00Z');
  let reviews = setNote({}, 't1', 'Buon trade', 'Nico', at, () => 'n1');

  assert.equal(reviews.t1.notes.length, 1);
  reviews = setNote(reviews, 't1', 'Buon trade, ma ingresso presto ', 'Nico', at, () => 'n2');
  assert.deepEqual(reviews.t1.notes.map(note => [note.id, note.text]), [['n1', 'Buon trade, ma ingresso presto ']]);
  reviews = setNote(reviews, 't1', '  ', 'Nico', at);
  assert.equal(reviews.t1.notes.length, 0);
  assert.equal(setNote({}, 't2', '', 'Nico', at).t2, undefined);
});

test('mergeReviews takes the rewritten note from the more recent review', () => {
  const first = setNote({}, 't1', 'Prima versione', 'Nico', new Date('2026-11-20T10:00:00Z'), () => 'n1');
  const later = setNote(first, 't1', 'Versione corretta', 'Nico', new Date('2026-11-21T10:00:00Z'));

  assert.equal(mergeReviews(first, later).t1.notes[0].text, 'Versione corretta');
  assert.equal(mergeReviews(later, first).t1.notes[0].text, 'Versione corretta');
});
