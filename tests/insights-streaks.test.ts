import assert from 'node:assert/strict';
import test from 'node:test';
import { longestRun, runPeriod } from '../src/lib/insights.ts';
import type { Trade } from '../src/lib/types/trade.ts';

const trade = (exitDate: string, pnl: number) => ({ exitDate, pnl, commission: 0 }) as unknown as Trade;

test('la serie nel mese corrente dice solo il mese', () => {
  const trades = [trade('2026-06-02T10:00:00', 10), trade('2026-06-03T10:00:00', 10), trade('2026-06-04T10:00:00', -5)];
  const run = longestRun(trades, 'win');

  assert.equal(run.length, 2);
  assert.equal(runPeriod(run), ' nel mese di Giugno');
});

test('una serie che attraversa due mesi nomina entrambi', () => {
  const trades = [trade('2026-06-29T10:00:00', 10), trade('2026-06-30T10:00:00', 10), trade('2026-07-01T10:00:00', 10)];
  const run = longestRun(trades, 'win');

  assert.equal(run.length, 3);
  assert.equal(runPeriod(run), ' tra il mese di Giugno e Luglio');
});

test('una serie che attraversa due anni aggiunge l’anno', () => {
  const trades = [trade('2026-12-30T10:00:00', -10), trade('2027-01-02T10:00:00', -10)];
  const run = longestRun(trades, 'loss');

  assert.equal(runPeriod(run), ' tra il mese di Dicembre 2026 e Gennaio 2027');
});

test('senza trade la serie non ha periodo', () => {
  assert.equal(longestRun([], 'win').length, 0);
  assert.equal(runPeriod(longestRun([], 'win')), '');
});
