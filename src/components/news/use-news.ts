import { useCallback, useEffect, useMemo, useState } from 'react';
import { parseNewsFeed, shiftWeek, weekKeyOf, type NewsEvent } from '@/lib/news';

const CACHE_KEY = 'eclipse-news-cache';
/** Every week that was loaded stays here, so past weeks can still be browsed. */
const ARCHIVE_KEY = 'eclipse-news-archive';
const MAX_WEEKS = 26;
/** The feed is refreshed upstream every few minutes: do not hammer it. */
const CACHE_MS = 10 * 60 * 1000;

interface Cache {
  fetchedAt: number;
  events: NewsEvent[];
}

type Archive = Record<string, NewsEvent[]>;

const readCache = (): Cache | null => {
  try {
    const parsed = JSON.parse(localStorage.getItem(CACHE_KEY) ?? 'null') as Cache | null;

    return parsed && Array.isArray(parsed.events) ? parsed : null;
  } catch {
    return null;
  }
};

const readArchive = (): Archive => {
  try {
    const parsed = JSON.parse(localStorage.getItem(ARCHIVE_KEY) ?? 'null') as Archive | null;

    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch {
    return {};
  }
};

const keyOfEvents = (events: NewsEvent[]) => (events.length ? weekKeyOf(events[Math.floor(events.length / 2)].timestamp) : null);

async function fetchWeek(next: boolean): Promise<NewsEvent[]> {
  const response = await fetch(next ? '/api/ff-calendar?week=next' : '/api/ff-calendar', { cache: 'no-store' });

  if (!response.ok) throw new Error(String(response.status));

  const events = parseNewsFeed(await response.json());

  if (events.length === 0) throw new Error('empty');

  return events;
}

export function useNews() {
  const [archive, setArchive] = useState<Archive>(readArchive);
  const [currentKey, setCurrentKey] = useState<string | null>(() => {
    const cached = readCache();

    return cached ? keyOfEvents(cached.events) : null;
  });
  const [selectedKey, setSelectedKey] = useState<string | null>(null);
  const [fetchedAt, setFetchedAt] = useState<number | null>(() => readCache()?.fetchedAt ?? null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(false);
  const [nextUnavailable, setNextUnavailable] = useState(false);

  const remember = useCallback((events: NewsEvent[]) => {
    const key = keyOfEvents(events);

    if (!key) return null;

    setArchive(current => {
      const next = { ...current, [key]: events };
      const keys = Object.keys(next).sort();

      keys.slice(0, Math.max(0, keys.length - MAX_WEEKS)).forEach(old => delete next[old]);

      try {
        localStorage.setItem(ARCHIVE_KEY, JSON.stringify(next));
      } catch {
        // The weeks simply won't be kept.
      }

      return next;
    });

    return key;
  }, []);

  const load = useCallback(
    async (force: boolean) => {
      const cached = readCache();

      if (!force && cached && Date.now() - cached.fetchedAt < CACHE_MS) {
        remember(cached.events);
        return;
      }

      setLoading(true);
      setError(false);

      try {
        const events = await fetchWeek(false);
        const stamp = Date.now();

        try {
          localStorage.setItem(CACHE_KEY, JSON.stringify({ fetchedAt: stamp, events }));
        } catch {
          // The news simply won't be cached.
        }

        setCurrentKey(remember(events));
        setFetchedAt(stamp);
      } catch {
        setError(true);
      } finally {
        setLoading(false);
      }
    },
    [remember]
  );

  useEffect(() => {
    void load(false);
  }, [load]);

  const weekKey = selectedKey ?? currentKey ?? Object.keys(archive).sort().pop() ?? null;
  const events = useMemo(() => (weekKey ? (archive[weekKey] ?? []) : []), [archive, weekKey]);
  const previousKey = weekKey ? shiftWeek(weekKey, -1) : null;
  const nextKey = weekKey ? shiftWeek(weekKey, 1) : null;
  const limitKey = currentKey ? shiftWeek(currentKey, 1) : null;
  const canPrevious = Boolean(previousKey);
  const canNext = Boolean(nextKey && (!limitKey || nextKey <= limitKey));

  const goNext = useCallback(async () => {
    if (!nextKey) return;

    setNextUnavailable(false);

    if (archive[nextKey] || !limitKey || nextKey !== limitKey) {
      setSelectedKey(nextKey);
      return;
    }

    setLoading(true);

    try {
      const loaded = await fetchWeek(true);
      const key = remember(loaded);

      setSelectedKey(key ?? nextKey);
    } catch {
      // The week is shown empty: the feed publishes it later.
      setSelectedKey(nextKey);
      setNextUnavailable(true);
    } finally {
      setLoading(false);
    }
  }, [archive, limitKey, nextKey, remember]);

  const goPrevious = useCallback(() => {
    if (!previousKey) return;

    setNextUnavailable(false);
    setSelectedKey(previousKey);
  }, [previousKey]);

  return {
    events,
    fetchedAt,
    loading,
    error,
    weekKey,
    isCurrentWeek: weekKey !== null && weekKey === currentKey,
    canPrevious,
    canNext,
    nextUnavailable,
    goPrevious,
    goNext,
    goCurrent: () => {
      setNextUnavailable(false);
      setSelectedKey(null);
    },
    refresh: () => load(true),
  };
}
