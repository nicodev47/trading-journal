import assert from 'node:assert/strict';
import test from 'node:test';
import { shiftWeek, weekKeyOf } from '../src/lib/news.ts';

test('la settimana parte dal lunedì (ora di Roma)', () => {
  assert.equal(weekKeyOf(new Date('2026-11-18T20:00:00+01:00').getTime()), '2026-11-16');
  assert.equal(weekKeyOf(new Date('2026-11-16T00:30:00+01:00').getTime()), '2026-11-16');
  assert.equal(weekKeyOf(new Date('2026-11-22T12:00:00+01:00').getTime()), '2026-11-16');
});

test('shiftWeek passa alla settimana prima o dopo', () => {
  assert.equal(shiftWeek('2026-11-16', 1), '2026-11-23');
  assert.equal(shiftWeek('2026-11-16', -1), '2026-11-09');
  assert.equal(shiftWeek('2026-12-28', 1), '2027-01-04');
});
