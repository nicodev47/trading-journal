import { getUsBankHolidays } from './bank-holidays.ts';
import type { NewsEvent } from './news.ts';

/**
 * Weekly online check of the US bank holidays. The rules in bank-holidays.ts stay in charge of the usual
 * holidays and of when they are observed; the check only adds days the rules cannot know: a new federal
 * holiday, or an extraordinary closure (a national day of mourning) announced in the Forex Factory calendar.
 */

export const BANK_HOLIDAYS_STORAGE_KEY = 'eclipsejournal_bank_holidays_online';

export interface OnlineHolidays {
  /** When the last successful check ran (ms). */
  checkedAt: number;
  /** YYYY-MM-DD → name, only days the rules do not already cover. */
  dates: Record<string, string>;
}

const isRecord = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null;
const DAY = 24 * 60 * 60 * 1000;

/** Start (local midnight) of the most recent Saturday: today on a Saturday. */
export function lastSaturdayStart(now: Date): number {
  const start = new Date(now.getFullYear(), now.getMonth(), now.getDate());

  start.setDate(start.getDate() - ((start.getDay() + 1) % 7));

  return start.getTime();
}

/**
 * A check is due once a week, from the weekend on: when there has been none since last Saturday.
 * Opening the app on Saturday or Sunday prepares the coming week; if it was not opened over the
 * weekend, the first opening afterwards does it.
 */
export const isCheckDue = (checkedAt: number | null | undefined, now = new Date()) =>
  !checkedAt || checkedAt < lastSaturdayStart(now);

/** New Year, Juneteenth, Independence Day, Veterans Day, Christmas. */
const FIXED_DATES = ['01-01', '06-19', '07-04', '11-11', '12-25'];

const dayNumber = (dateKey: string) => Date.UTC(+dateKey.slice(0, 4), +dateKey.slice(5, 7) - 1, +dateKey.slice(8, 10)) / DAY;

/**
 * Keeps only the days that are really new: one falling within a day of a holiday the rules already
 * have is the same holiday (e.g. sources that move a Saturday 4 July to Friday, which banks do not do).
 */
export function onlyNewHolidays(dates: Record<string, string>): Record<string, string> {
  return Object.fromEntries(
    Object.entries(dates).filter(([dateKey]) => {
      const year = +dateKey.slice(0, 4);
      const known = [year - 1, year, year + 1].flatMap(y => [
        ...getUsBankHolidays(y).keys(),
        // Fixed-date holidays on their own date too: on a Saturday the rules skip them on purpose.
        ...FIXED_DATES.map(monthDay => `${y}-${monthDay}`),
      ]);

      return !known.some(day => Math.abs(dayNumber(day) - dayNumber(dateKey)) <= 1);
    })
  );
}

const DATE_KEY = /^\d{4}-\d{2}-\d{2}$/;

/** Nager.Date public holidays: only the nationwide ones marked as bank holidays. */
export function parseNagerHolidays(raw: unknown): Record<string, string> {
  if (!Array.isArray(raw)) return {};

  return Object.fromEntries(
    raw.flatMap(item =>
      isRecord(item) &&
      typeof item.date === 'string' &&
      DATE_KEY.test(item.date) &&
      item.global === true &&
      Array.isArray(item.types) &&
      item.types.includes('Bank')
        ? [[item.date, typeof item.name === 'string' ? item.name : 'Bank Holiday']]
        : []
    )
  );
}

const NEW_YORK_DAY = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/New_York', year: 'numeric', month: '2-digit', day: '2-digit' });

/**
 * Dollar closures announced in the Forex Factory calendar. Only bank closures count (the feed also lists
 * market-only holidays such as Good Friday, when banks are open).
 */
export function parseFeedHolidays(events: NewsEvent[]): Record<string, string> {
  return Object.fromEntries(
    events
      .filter(event => event.currency === 'USD' && event.impact === 'Holiday' && /bank|mourning|closed|closure/i.test(event.title))
      .map(event => [NEW_YORK_DAY.format(new Date(event.timestamp)), event.title])
  );
}

export function readOnlineHolidays(storage: Pick<Storage, 'getItem'> | undefined): OnlineHolidays | null {
  try {
    const parsed = JSON.parse(storage?.getItem(BANK_HOLIDAYS_STORAGE_KEY) ?? 'null') as unknown;

    return isRecord(parsed) && typeof parsed.checkedAt === 'number' && isRecord(parsed.dates)
      ? { checkedAt: parsed.checkedAt, dates: parsed.dates as Record<string, string> }
      : null;
  } catch {
    return null;
  }
}
