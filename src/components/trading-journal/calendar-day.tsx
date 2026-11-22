'use client';

import { MessageSquare } from 'lucide-react';
import { useReview } from '@/contexts/review-context';
import { isReviewed } from '@/lib/journal-review';
import { getEmotion } from '@/lib/trade-emotions';
import { type KeyboardEvent as ReactKeyboardEvent } from 'react';
import { cn } from '@/lib/utils';
import {
  CUSTOM_TAG_PREFIX,
  TRADE_TAGS,
  LEGACY_TRADE_TAGS,
  type DayData,
  type Trade,
} from '@/lib/types/trade';
import { useStreamerMode } from '@/contexts/streamer-mode-context';

export interface AnalysisCell {
  /** 0–4 parts of the daily analysis that are filled in. */
  level: number;
  /** Something was written directly in the Progress Tracker for this day. */
  manual: boolean;
}

interface CalendarDayProps {
  date: Date;
  dayData: DayData | null;
  isCurrentMonth: boolean;
  isToday: boolean;
  tutorialTarget?: string;
  maxPnl: number;
  minPnl: number;
  bankHoliday?: boolean;
  /** Progress Tracker mode: show the daily analysis instead of the P&L. */
  analysis?: AnalysisCell;
  onClick: () => void;
}


const SETUP_LABELS: Record<string, string> = {
  Continuation: 'Cont',
  'Reversal Sequence': 'Rev.Seq',
  'Reversal Sequence Fail': 'Rev.Seq.F',
  'Reversal Sequence Failed': 'Rev.Seq.F',
};

const getCompactSetupLabel = (setup: string) =>
  SETUP_LABELS[setup] || setup;

const getTagLabel = (value: string) => {
  const standardTag = [...TRADE_TAGS, ...LEGACY_TRADE_TAGS].find((tag) => tag.value === value);

  if (standardTag) return `${standardTag.emoji} ${standardTag.label}`;
  if (value.startsWith(CUSTOM_TAG_PREFIX)) {
    return value.slice(CUSTOM_TAG_PREFIX.length);
  }

  return value;
};

const getPrimarySetup = (trades: Trade[]) => {
  const counts = new Map<string, number>();
  const firstIndex = new Map<string, number>();

  trades.forEach((trade, index) => {
    const setup = trade.strategy?.trim();

    if (!setup) return;

    counts.set(setup, (counts.get(setup) ?? 0) + 1);
    if (!firstIndex.has(setup)) firstIndex.set(setup, index);
  });

  return Array.from(counts.entries()).sort((a, b) => {
    const countDiff = b[1] - a[1];

    if (countDiff !== 0) return countDiff;

    return (firstIndex.get(a[0]) ?? 0) - (firstIndex.get(b[0]) ?? 0);
  })[0]?.[0];
};

const getUniqueTags = (trades: Trade[]) => {
  const tags: string[] = [];
  const seen = new Set<string>();

  trades.forEach((trade) => {
    (trade.tags ?? []).forEach((tag) => {
      if (seen.has(tag)) return;

      seen.add(tag);
      tags.push(tag);
    });
  });

  return tags;
};


export function CalendarDay({
  date,
  dayData,
  isCurrentMonth,
  isToday,
  tutorialTarget,
  maxPnl,
  minPnl,
  bankHoliday = false,
  analysis,
  onClick,
}: CalendarDayProps) {
  const { streamerMode, showCalendarSetup, showCalendarTags, showCalendarEmotions } =
    useStreamerMode();
  const canShowCalendarSetup = showCalendarSetup && !streamerMode;
  const canShowCalendarTags = showCalendarTags && !streamerMode;
  const canShowCalendarEmotions = showCalendarEmotions && !streamerMode;
  const dayEmotions = dayData
    ? Array.from(new Set(dayData.trades.flatMap(trade => trade.emotions ?? [])))
    : [];
  const visibleEmotion = dayEmotions[0] ? getEmotion(dayEmotions[0]) : undefined;
  const review = useReview();
  const reviewedTrades = dayData ? dayData.trades.filter(trade => isReviewed(review?.reviews[trade.id])).length : 0;
  const hasTrades = dayData && dayData.tradeCount > 0;
  const pnl = dayData?.totalPnl ?? 0;
  const tradeCount = dayData?.tradeCount ?? 0;
  const primarySetup = dayData ? getPrimarySetup(dayData.trades) : undefined;
  const uniqueTags = dayData ? getUniqueTags(dayData.trades) : [];
  const visibleTag = uniqueTags[0];
  const hiddenTags = uniqueTags.slice(1);
  const hiddenTagCount = Math.max(uniqueTags.length - 1, 0);
  const visibleTagTitle = visibleTag ? getTagLabel(visibleTag) : undefined;
  const hiddenTagsTitle = hiddenTags.map(getTagLabel).join(', ');
  const hasFavoriteTrade =
    dayData?.trades.some(trade => trade.isFavorite ?? false) ?? false;

  const getIntensity = () => {
    if (!hasTrades) return 0;
    if (pnl > 0 && maxPnl > 0) {
      return Math.min(pnl / maxPnl, 1);
    }
    if (pnl < 0 && minPnl < 0) {
      return Math.min(Math.abs(pnl) / Math.abs(minPnl), 1);
    }
    return 0;
  };

  const intensity = getIntensity();

  const isCaseStudy = Boolean(analysis?.manual) && !hasTrades && !bankHoliday;
  // The light green of the Costanza legend, translucent, with a hairline border of the same green.
  const CASE_STUDY_STYLE = { backgroundColor: 'rgba(185, 236, 210, 0.34)', boxShadow: 'inset 0 0 0 1px rgba(185, 236, 210, 0.2)' };

  const getBackgroundStyle = () => {
    if (!hasTrades) return {};

    if (pnl > 0) {
      const alpha = 0.12 + intensity * 0.2;
      return {
        backgroundColor: `rgba(52, 210, 123, ${alpha})`,
        boxShadow: `inset 0 0 0 1px rgba(52, 210, 123, ${
          0.12 + intensity * 0.22
        })`,
      };
    }

    if (pnl < 0) {
      const alpha = 0.12 + intensity * 0.2;
      return {
        backgroundColor: `rgba(255, 101, 104, ${alpha})`,
        boxShadow: `inset 0 0 0 1px rgba(255, 101, 104, ${
          0.16 + intensity * 0.24
        })`,
      };
    }

    return {
      backgroundColor: 'rgba(255, 255, 255, 0.03)',
      boxShadow: 'inset 0 0 0 1px rgba(255, 255, 255, 0.08)',
    };
  };

  const fullPnl = `${pnl.toLocaleString('it-IT', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })} USD`;

  const compactPnl = (() => {
    const abs = Math.abs(pnl);
    const sign = pnl < 0 ? '-' : '';

    if (abs >= 1000000) {
      return `${sign}${(abs / 1000000).toLocaleString('it-IT', {
        maximumFractionDigits: 1,
      })}M`;
    }

    if (abs >= 1000) {
      return `${sign}${(abs / 1000).toLocaleString('it-IT', {
        maximumFractionDigits: 1,
      })}k`;
    }

    return `${pnl.toLocaleString('it-IT', { maximumFractionDigits: 0 })}`;
  })();

  const handleDayKeyDown = (event: ReactKeyboardEvent<HTMLDivElement>) => {
    if (event.key !== 'Enter' && event.key !== ' ') return;

    event.preventDefault();
    onClick();
  };

  if (!isCurrentMonth) {
    return (
      <div
        aria-hidden="true"
        className="flex h-[78px] w-full bg-background p-1 min-[380px]:h-[84px] min-[380px]:p-1.5 sm:h-[92px] sm:p-2 md:h-[106px] md:p-2.5"
      >
        <span className="font-sans text-[12px] font-semibold leading-none tracking-[-0.04em] text-muted-foreground/25 min-[380px]:text-[13px] sm:text-[15px] md:text-[17px]">
          {date.getDate()}
        </span>
      </div>
    );
  }

  return (
    <div
      role="button"
      tabIndex={0}
      onClick={onClick}
      onKeyDown={handleDayKeyDown}
      data-tutorial={tutorialTarget}
      className={cn(
        'group relative flex h-[78px] w-full min-w-0 cursor-pointer flex-col bg-background p-1 pb-4 text-left transition-colors hover:bg-secondary/30 focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-inset focus-visible:ring-ring min-[380px]:h-[84px] min-[380px]:p-1.5 min-[380px]:pb-4 sm:h-[92px] sm:p-2 sm:pb-5 md:h-[106px] md:p-2.5 md:pb-6',
        isToday && 'ring-1 ring-inset ring-white/35'
      )}
      style={isCaseStudy ? CASE_STUDY_STYLE : getBackgroundStyle()}
    >
      <div className="flex h-full w-full min-w-0 flex-col gap-1 sm:gap-1.5">
        <span
          className={cn(
            'font-sans text-[12px] font-semibold leading-none tracking-[-0.04em] min-[380px]:text-[13px] sm:text-[15px] md:text-[17px]',
            'text-foreground'
          )}
        >
          {date.getDate()}
        </span>

        {/* A case study is written like the P&L of a trading day, in the violet of analysis days. */}

        {isCaseStudy && (
          // Written like the P&L of a trading day, in the light green of the case-study cell.
          <span className="block w-full min-w-0 shrink-0 truncate font-sans text-[8px] font-semibold leading-tight tracking-tight text-[#b9ecd2] min-[380px]:text-[9px] sm:text-[11px] md:text-sm">
            Caso studio
          </span>
        )}

        {hasTrades && (
          <>
            <span
              className={cn(
                'block w-full min-w-0 shrink-0 truncate font-sans text-[8px] font-semibold leading-tight tabular-nums tracking-tight min-[380px]:text-[9px] sm:text-[11px] md:text-sm',
                pnl > 0 && 'text-profit',
                pnl < 0 && 'text-loss',
                pnl === 0 && 'text-muted-foreground'
              )}
            >
              {streamerMode ? (
                '******'
              ) : (
                <>
                  <span className="sm:hidden">{compactPnl}</span>
                  <span className="hidden sm:inline">{fullPnl}</span>
                </>
              )}
            </span>

            {(canShowCalendarSetup || canShowCalendarTags || canShowCalendarEmotions) && (
              <div className="flex max-h-[26px] w-full min-w-0 flex-wrap items-center gap-1 overflow-hidden sm:max-h-[30px]">
                {canShowCalendarSetup && primarySetup && (
                  <span
                    className={cn(
                      'inline-flex max-w-[46px] shrink items-center rounded-full border border-white/10 bg-background/55 px-1.5 py-[2px] font-sans tabular-nums text-[7px] font-semibold leading-none text-foreground/80 shadow-sm min-[380px]:max-w-[56px] min-[380px]:text-[8px] sm:max-w-[70px] sm:px-2 sm:text-[9px] md:max-w-[92px]'
                    )}
                    title={primarySetup}
                  >
                    <span className="min-w-0 truncate whitespace-nowrap">
                      {getCompactSetupLabel(primarySetup)}
                    </span>
                  </span>
                )}

                {canShowCalendarEmotions && visibleEmotion && (
                  <span
                    className="inline-flex max-w-[54px] shrink items-center gap-0.5 rounded-full border border-border/80 bg-secondary/45 px-1.5 py-[2px] font-sans tabular-nums text-[7px] font-semibold leading-none text-muted-foreground shadow-sm min-[380px]:max-w-[62px] min-[380px]:text-[8px] sm:max-w-[78px] sm:px-2 sm:text-[9px]"
                    title={dayEmotions.map(value => getEmotion(value)?.label ?? value).join(', ')}
                  >
                    {visibleEmotion.emoji && <span aria-hidden="true">{visibleEmotion.emoji}</span>}
                    <span className="min-w-0 truncate whitespace-nowrap">
                      {visibleEmotion.label}
                      {dayEmotions.length > 1 ? ` +${dayEmotions.length - 1}` : ''}
                    </span>
                  </span>
                )}

                {canShowCalendarTags && visibleTag && (
                  <span
                    className={cn(
                      'inline-flex max-w-[46px] shrink items-center rounded-full border border-border/80 bg-secondary/45 px-1.5 py-[2px] font-sans tabular-nums text-[7px] font-semibold leading-none text-muted-foreground shadow-sm min-[380px]:max-w-[54px] min-[380px]:text-[8px] sm:max-w-[64px] sm:px-2 sm:text-[9px]'
                    )}
                    title={visibleTagTitle}
                  >
                    <span className="min-w-0 truncate whitespace-nowrap">
                      {getTagLabel(visibleTag)}
                    </span>
                  </span>
                )}
              </div>
            )}

            <span className="mt-auto" aria-hidden="true" />
          </>
        )}

      </div>



      {reviewedTrades > 0 && (
        <span
          className="pointer-events-none absolute right-1 top-1 inline-flex items-center gap-0.5 rounded-full bg-[#0a84ff]/25 px-1.5 py-0.5 font-sans text-[9px] font-semibold leading-none text-[#8cc7ff] sm:right-1.5 sm:top-1.5"
          title={`${reviewedTrades} ${reviewedTrades === 1 ? 'trade con note' : 'trade con note'}`}
        >
          <MessageSquare className="size-2.5" aria-hidden="true" />
          {reviewedTrades}
        </span>
      )}

      {bankHoliday && (
        <div
          className={cn(
            'pointer-events-none absolute flex justify-center',
            // With trades, the pill sits to the right of the trade count (not over it) and is smaller.
            hasTrades
              ? 'bottom-1 left-4 right-1 min-[380px]:bottom-1.5 min-[380px]:left-5 sm:bottom-1.5 sm:left-7 md:bottom-2 md:left-9'
              : 'inset-x-1 inset-y-0 items-center'
          )}
        >
          <span
            className={cn(
              'max-w-full truncate rounded-full border border-border bg-background/70 font-sans font-medium leading-none text-foreground',
              hasTrades
                ? 'px-1.5 py-[1px] text-[7px] min-[380px]:text-[8px] sm:px-2 sm:py-[3px] sm:text-[9px]'
                : 'px-1.5 py-[2px] text-[8px] min-[380px]:text-[9px] sm:px-3 sm:py-1 sm:text-[11px]'
            )}
          >
            Bank holiday
          </span>
        </div>
      )}

      {hasTrades && (
        <span
          className="absolute bottom-1 left-1 font-sans tabular-nums text-[8px] leading-none text-muted-foreground min-[380px]:bottom-1.5 min-[380px]:left-1.5 min-[380px]:text-[9px] sm:bottom-2 sm:left-2 sm:text-[10px] md:bottom-2.5 md:left-2.5 md:text-xs"
        >
          {tradeCount}
        </span>
      )}

      {canShowCalendarTags && hiddenTagCount > 0 && (
        <div
          className="group/tag-menu absolute bottom-1 right-1 z-20 min-[380px]:bottom-1.5 min-[380px]:right-1.5 sm:bottom-2 sm:right-2 md:bottom-2.5 md:right-2.5"
          onClick={(event) => event.stopPropagation()}
          onKeyDown={(event) => event.stopPropagation()}
        >
          <span
            className={cn(
              'inline-flex items-center rounded-full border border-border/80 bg-background/65 px-1 py-[2px] font-sans tabular-nums text-[7px] font-semibold leading-none text-muted-foreground shadow-sm transition hover:border-border hover:bg-background/90 hover:text-foreground min-[380px]:text-[8px] sm:px-1.5 sm:text-[9px]'
            )}
            title={hiddenTagsTitle}
          >
            +{hiddenTagCount}
          </span>

          <div
            className="pointer-events-none absolute bottom-full right-0 z-50 mb-1 max-w-[min(150px,calc(100vw-2rem))] rounded-lg border border-border/80 bg-background/95 px-1.5 py-1.5 text-left opacity-0 shadow-lg backdrop-blur transition group-hover/tag-menu:opacity-100"
          >
            <div className="flex max-w-full flex-col gap-0.5">
              {hiddenTags.map((tag) => (
                <span
                  key={tag}
                  className="max-w-full truncate rounded-sm border border-border/60 bg-secondary/35 px-1.5 py-0.5 font-sans text-[10px] font-medium leading-tight text-foreground"
                  title={getTagLabel(tag)}
                >
                  {getTagLabel(tag)}
                </span>
              ))}
            </div>
          </div>
        </div>
      )}

      {hasFavoriteTrade && (
        <span
          aria-label="Trade preferito"
          className="pointer-events-none absolute right-1 top-1 text-[13px] leading-none min-[380px]:right-1.5 min-[380px]:top-1.5 min-[380px]:text-[16px] sm:right-2 sm:top-2 sm:text-[18px]"
        >
          ⭐️
        </span>
      )}
    </div>
  );
}
