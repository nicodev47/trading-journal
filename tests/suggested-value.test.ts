import assert from 'node:assert/strict';
import test from 'node:test';
import { replaceSuggestion } from '../src/lib/suggested-value.ts';

test('il primo carattere sostituisce il valore proposto, ovunque sia il cursore', () => {
  assert.equal(replaceSuggestion('Apertura NY', 'Apertura NYL'), 'L');
  assert.equal(replaceSuggestion('Apertura NY', 'LApertura NY'), 'L');
  assert.equal(replaceSuggestion('Apertura NY', 'AperturaL NY'), 'L');
  assert.equal(replaceSuggestion('15:30', '15:309'), '9');
  assert.equal(replaceSuggestion('15:30', '015:30'), '0');
});

test('selezionare e scrivere, o incollare, tiene solo il testo nuovo', () => {
  assert.equal(replaceSuggestion('Apertura NY', 'L'), 'L');
  assert.equal(replaceSuggestion('Apertura NY', 'Apertura NYLondra'), 'Londra');
});

test('cancellare una parte del valore proposto svuota il campo', () => {
  assert.equal(replaceSuggestion('Apertura NY', 'Apertura N'), '');
  assert.equal(replaceSuggestion('15:30', '1530'), '');
});
