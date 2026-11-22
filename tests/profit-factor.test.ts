import assert from 'node:assert/strict';
import test from 'node:test';
import { calculateProfitFactorDetails } from '../src/lib/calculations.ts';
import type { Trade } from '../src/lib/types/trade.ts';

const trade = (pnl: number) => ({ pnl, commission: 0, exitDate: '2026-06-01T10:00:00', entryDate: '2026-06-01T09:00:00' }) as unknown as Trade;

test('profit factor = profitto medio / perdita media', () => {
  // vincite 100 e 300 (media 200), perdita 200 (media 200)
  const result = calculateProfitFactorDetails([trade(100), trade(300), trade(-200)]);

  assert.equal(result.value, 1);
});

test('con piu vincite la media win supera la media loss', () => {
  // vincite 500 e 500 (media 500), perdite 250 e 250 (media 250)
  const result = calculateProfitFactorDetails([trade(500), trade(500), trade(-250), trade(-250)]);

  assert.equal(result.value, 2);
});
