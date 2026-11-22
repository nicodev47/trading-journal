import { useEffect, useState } from 'react';
import { setExtraUsBankHolidays } from '@/lib/bank-holidays';
import {
  BANK_HOLIDAYS_STORAGE_KEY,
  isCheckDue,
  onlyNewHolidays,
  parseFeedHolidays,
  parseNagerHolidays,
  readOnlineHolidays,
} from '@/lib/bank-holiday-updates';
import { parseNewsFeed } from '@/lib/news';

const storage = () => {
  try {
    return window.localStorage;
  } catch {
    return undefined;
  }
};

const fetchJson = async (url: string) => {
  const response = await fetch(url, { cache: 'no-store' });

  if (!response.ok) throw new Error(String(response.status));

  return (await response.json()) as unknown;
};

/** One check per page load at most, shared by every calendar on screen. */
let running: Promise<void> | null = null;
const listeners = new Set<() => void>();

// The days saved by the last check are known from the very first render.
setExtraUsBankHolidays(readOnlineHolidays(storage())?.dates ?? {});

async function check() {
  const year = new Date().getFullYear();
  const saved = readOnlineHolidays(storage());
  // Forex Factory publishes next week's file at some point over the weekend: this week's is always there.
  const [thisYear, nextYear, thisWeek, nextWeek] = await Promise.allSettled([
    fetchJson(`https://date.nager.at/api/v3/PublicHolidays/${year}/US`),
    fetchJson(`https://date.nager.at/api/v3/PublicHolidays/${year + 1}/US`),
    fetchJson('/api/ff-calendar'),
    fetchJson('/api/ff-calendar?week=next'),
  ]);

  // Without the official list the check did not happen: it is tried again at the next opening.
  if (thisYear.status === 'rejected' && nextYear.status === 'rejected') return;

  const found = {
    ...(thisYear.status === 'fulfilled' ? parseNagerHolidays(thisYear.value) : {}),
    ...(nextYear.status === 'fulfilled' ? parseNagerHolidays(nextYear.value) : {}),
    ...(thisWeek.status === 'fulfilled' ? parseFeedHolidays(parseNewsFeed(thisWeek.value)) : {}),
    ...(nextWeek.status === 'fulfilled' ? parseFeedHolidays(parseNewsFeed(nextWeek.value)) : {}),
  };
  // Closures from the weekly feed only show up in their own week: earlier ones are kept (the last two years).
  const kept = Object.fromEntries(Object.entries(saved?.dates ?? {}).filter(([day]) => Number(day.slice(0, 4)) >= year - 1));
  const dates = onlyNewHolidays({ ...kept, ...found });

  try {
    storage()?.setItem(BANK_HOLIDAYS_STORAGE_KEY, JSON.stringify({ checkedAt: Date.now(), dates }));
  } catch {
    // Not saved: the next opening checks again.
  }

  setExtraUsBankHolidays(dates);
  listeners.forEach(listener => listener());
}

/**
 * Checks the US bank holidays online once a week (from the weekend on, so the coming week is ready)
 * and re-renders the calendar when something new turns up. Offline, the calculated holidays stay.
 */
export function useBankHolidayUpdates() {
  const [version, setVersion] = useState(0);

  useEffect(() => {
    const listener = () => setVersion(current => current + 1);

    listeners.add(listener);

    if (!running && isCheckDue(readOnlineHolidays(storage())?.checkedAt)) {
      running = check().catch(() => {});
    }

    return () => {
      listeners.delete(listener);
    };
  }, []);

  return version;
}
