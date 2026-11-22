import assert from 'node:assert/strict';
import test from 'node:test';
import {
  isCheckDue,
  lastSaturdayStart,
  onlyNewHolidays,
  parseFeedHolidays,
  parseNagerHolidays,
  readOnlineHolidays,
} from '../src/lib/bank-holiday-updates.ts';
import { isUsBankHoliday, setExtraUsBankHolidays } from '../src/lib/bank-holidays.ts';
import type { NewsEvent } from '../src/lib/news.ts';

test('il controllo parte dal weekend e si fa una volta a settimana', () => {
  const saturday = new Date(2026, 10, 21, 9); // sabato 21 novembre 2026
  const wednesday = new Date(2026, 10, 18, 9);
  const monday = new Date(2026, 10, 23, 9);

  assert.equal(new Date(lastSaturdayStart(saturday)).getDate(), 21);
  assert.equal(new Date(lastSaturdayStart(wednesday)).getDate(), 14);
  assert.equal(isCheckDue(null, saturday), true);
  // Controllato mercoledì: sabato tocca di nuovo.
  assert.equal(isCheckDue(wednesday.getTime(), saturday), true);
  // Controllato sabato: lunedì non serve.
  assert.equal(isCheckDue(saturday.getTime(), monday), false);
  // Mai aperto nel weekend: lo fa lunedì.
  assert.equal(isCheckDue(wednesday.getTime(), monday), true);
});

test('Nager.Date: solo le festività bancarie valide in tutto il paese', () => {
  const dates = parseNagerHolidays([
    { date: '2026-10-12', name: 'Columbus Day', global: false, types: ['Public'] },
    { date: '2026-10-12', name: 'Columbus Day', global: true, types: ['Bank'] },
    { date: '2026-04-03', name: 'Good Friday', global: false, types: ['Public'] },
    { date: '2026-11-26', name: 'Thanksgiving Day', global: true, types: ['Public', 'Bank'] },
    { date: 'nope', global: true, types: ['Bank'] },
  ]);

  assert.deepEqual(Object.keys(dates).sort(), ['2026-10-12', '2026-11-26']);
});

test('restano solo i giorni che le regole non conoscono', () => {
  const fresh = onlyNewHolidays({
    '2026-07-03': 'Independence Day', // sabato 4 luglio: le banche non chiudono il venerdì
    '2026-11-26': 'Thanksgiving Day',
    '2027-03-15': 'Nuova festività',
  });

  assert.deepEqual(fresh, { '2027-03-15': 'Nuova festività' });
});

test('dal calendario di Forex Factory solo le chiusure delle banche in dollari', () => {
  const event = (title: string, currency: string, impact: NewsEvent['impact']): NewsEvent => ({
    id: title,
    title,
    currency,
    impact,
    timestamp: new Date('2027-01-09T00:00:00-05:00').getTime(),
    forecast: '',
    previous: '',
  });

  assert.deepEqual(
    parseFeedHolidays([
      event('Bank Holiday', 'USD', 'Holiday'),
      event('Good Friday', 'USD', 'Holiday'),
      event('Bank Holiday', 'GBP', 'Holiday'),
      event('Non-Farm Employment Change', 'USD', 'High'),
    ]),
    { '2027-01-09': 'Bank Holiday' }
  );
});

test('i giorni trovati online compaiono nel calendario', () => {
  assert.equal(isUsBankHoliday('2027-03-15'), false);
  setExtraUsBankHolidays({ '2027-03-15': 'Nuova festività' });
  assert.equal(isUsBankHoliday('2027-03-15'), true);
  setExtraUsBankHolidays({});
});

test('una copia salvata rovinata viene ignorata', () => {
  assert.equal(readOnlineHolidays({ getItem: () => '{oops' }), null);
  assert.equal(readOnlineHolidays({ getItem: () => '{"checkedAt":"x","dates":{}}' }), null);
  assert.deepEqual(readOnlineHolidays({ getItem: () => '{"checkedAt":5,"dates":{}}' }), { checkedAt: 5, dates: {} });
});
