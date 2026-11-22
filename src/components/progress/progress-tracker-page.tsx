'use client';

import { MotivationZone } from './motivation-zone';
import { useStreamerMode } from '@/contexts/streamer-mode-context';
import { useMemo, useState } from 'react';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { Button } from '@/components/ui/button';
import {
  MAX_LEVEL,
  buildHeatmap,
  buildQuarterHeatmap,
  type HeatmapCell,
  computeStreaks,
  getActivityLevels,
  summarizeYear,
  toDateKey,
} from '@/lib/progress-tracker';
import type { DailyAnalysis, Trade } from '@/lib/types/trade';
import { cn } from '@/lib/utils';
import { TradingCalendar } from '@/components/trading-journal/trading-calendar';
import { DailyAnalysisDialog } from './daily-analysis-dialog';

// Nothing (off), a case study only (violet, as in the calendar) or a trading day (green).
// Heatmap by kind: nothing, a case study (faded green), a losing day (dark green), a day with a winning trade (green).
const LEVEL_CLASSES = ['bg-white/[0.06]', 'bg-[#b9ecd2]', 'bg-[#1d6b45]', 'bg-profit'];
const ACTIVITY_LABEL = ['niente', 'caso studio', 'trade (loss)', 'trade'];
const MONTH_LABELS = ['Gen', 'Feb', 'Mar', 'Apr', 'Mag', 'Giu', 'Lug', 'Ago', 'Set', 'Ott', 'Nov', 'Dic'];

interface ProgressTrackerPageProps {
  /** Executions of every account except Backtest and Preview. */
  trades: Trade[];
  dailyAnalyses: DailyAnalysis[];
  onSaveAnalysis: (entry: DailyAnalysis) => void;
  onDeleteAnalysis: (date: string) => void;
  /** Shows the entries without any way to change them (import preview). */
  readOnly?: boolean;
}

function StatTile({ title, value, hint }: { title: string; value: string; hint: string }) {
  return (
    <div className="flex min-w-0 flex-col gap-2 rounded-2xl border border-border bg-card p-4">
      <span className="font-sans text-xs font-medium text-muted-foreground">{title}</span>
      <span className="font-sans text-xl font-semibold tabular-nums tracking-tight">{value}</span>
      <span className="font-sans text-[11px] text-muted-foreground">{hint}</span>
    </div>
  );
}

/** Month name above the first week that starts a month inside the block. */
function monthLabelsFor(weeks: HeatmapCell[][]): (number | null)[] {
  return weeks.map((week, index) => {
    const firstIn = week.find(cell => cell.inYear);
    const previous = weeks[index - 1]?.find(cell => cell.inYear);

    if (!firstIn) return null;

    const month = Number(firstIn.date.slice(5, 7)) - 1;

    return !previous || Number(previous.date.slice(5, 7)) - 1 !== month ? month : null;
  });
}

export function ProgressTrackerPage({
  trades,
  dailyAnalyses,
  onSaveAnalysis,
  onDeleteAnalysis,
  readOnly = false,
}: ProgressTrackerPageProps) {
  const today = useMemo(() => new Date(), []);
  const [year, setYear] = useState(today.getFullYear());
  const [selectedDate, setSelectedDate] = useState<string | null>(null);
  const [hovered, setHovered] = useState<string | null>(null);
  const { progressQuarters } = useStreamerMode();

  const levels = useMemo(() => getActivityLevels(dailyAnalyses, trades), [dailyAnalyses, trades]);
  // Streaks belong to the year on screen: a past year ends on its last day, a future one has none yet.
  const yearLevels = useMemo(
    () => new Map(Array.from(levels).filter(([date]) => date.startsWith(`${year}-`))),
    [levels, year]
  );
  const streakEnd = useMemo(
    () => (year === today.getFullYear() ? today : new Date(year, 11, 31, 12)),
    [year, today]
  );
  const streaks = useMemo(() => computeStreaks(yearLevels, streakEnd), [yearLevels, streakEnd]);
  const summary = useMemo(() => summarizeYear(year, levels), [year, levels]);
  const weeks = useMemo(() => buildHeatmap(year, levels), [year, levels]);
  const entryByDate = useMemo(
    () => new Map(dailyAnalyses.map(entry => [entry.date, entry])),
    [dailyAnalyses]
  );
  const tradesByDate = useMemo(() => {
    const map = new Map<string, Trade[]>();

    trades.forEach(trade => {
      const key = (trade.exitDate || trade.entryDate || '').split('T')[0];

      map.set(key, [...(map.get(key) ?? []), trade]);
    });

    return map;
  }, [trades]);

  // One bar for the whole year, or four quarters (Q1-Q4) when the setting is on.
  const blocks = useMemo(
    () =>
      progressQuarters
        ? [0, 1, 2, 3].map(quarter => ({
            key: `q${quarter + 1}`,
            title: `Q${quarter + 1}`,
            weeks: buildQuarterHeatmap(year, quarter, levels),
          }))
        : [{ key: 'year', title: null, weeks }],
    [progressQuarters, year, levels, weeks]
  );

  const hoveredCell = hovered
    ? blocks.flatMap(block => block.weeks.flat()).find(cell => cell.inYear && cell.date === hovered)
    : null;
  const hoveredText = hoveredCell
    ? `${new Date(`${hoveredCell.date}T12:00:00`).toLocaleDateString('it-IT', {
        weekday: 'long',
        day: 'numeric',
        month: 'long',
      })}: ${ACTIVITY_LABEL[hoveredCell.level] ?? 'nessuna attività'}`
    : 'Passa sopra un giorno per vedere i dettagli, clicca per aprirlo.';

  const todayKey = toDateKey(today);

  return (
    <div className="flex flex-col gap-4">
      <div className="grid grid-cols-2 gap-3 md:grid-cols-4 md:gap-4 [&>*]:min-w-0">
        <StatTile
          title="Serie attuale"
          value={`${streaks.current} ${streaks.current === 1 ? 'giorno' : 'giorni'}${streaks.current > 14 ? ' 🔥' : ''}`}
          hint="Giorni di fila con un trade o un caso studio"
        />
        <StatTile
          title="Serie più lunga"
          value={`${streaks.longest} ${streaks.longest === 1 ? 'giorno' : 'giorni'}`}
          hint="Il tuo record personale"
        />
        <StatTile
          title={`Giorni attivi nel ${year}`}
          value={String(summary.daysWithEntry)}
          hint="Con un trade o un caso studio"
        />
        <StatTile
          title={`Giorni con un trade nel ${year}`}
          value={String(Array.from(levels.entries()).filter(([date, level]) => date.startsWith(`${year}-`) && level >= 2).length)}
          hint="Giorni in cui hai preso un trade"
        />
      </div>

      <div className="overflow-hidden rounded-2xl border border-border bg-card">
        <div className="flex items-center justify-between gap-3 border-b border-border px-4 py-3.5 sm:px-5">
          <div>
            <h2 className="font-sans text-[15px] font-semibold tracking-tight">Costanza</h2>
          </div>
          <div className="flex items-center gap-2">
            <Button variant="outline" size="icon" className="size-8" onClick={() => setYear(year - 1)}>
              <ChevronLeft className="size-4" />
            </Button>
            <span className="min-w-14 text-center font-sans text-xs font-semibold tabular-nums">{year}</span>
            <Button variant="outline" size="icon" className="size-8" onClick={() => setYear(year + 1)}>
              <ChevronRight className="size-4" />
            </Button>
          </div>
        </div>

        <div className="px-4 py-4 sm:px-5">
          <div
            className={cn(
              'grid gap-x-5 gap-y-6',
              progressQuarters ? 'grid-cols-1 sm:grid-cols-2 xl:grid-cols-4' : 'grid-cols-1'
            )}
          >
            {blocks.map(block => {
              const labels = monthLabelsFor(block.weeks);

              return (
                <div key={block.key} className="min-w-0">
                  {block.title && (
                    <p className="mb-2 text-center font-sans text-xs font-semibold text-foreground">{block.title}</p>
                  )}
                  <div className="flex w-full min-w-0 gap-1.5 sm:gap-2">
                    <div className="flex w-6 shrink-0 flex-col font-sans text-[9px] text-muted-foreground sm:w-7 sm:text-[10px]">
                      <span className="h-4" />
                      <div className="grid min-h-0 flex-1 grid-rows-7 items-center gap-[2px] sm:gap-[3px]">
                        {['Lun', '', 'Mer', '', 'Ven', '', ''].map((label, index) => (
                          <span key={index} className="flex h-0 items-center overflow-visible">{label}</span>
                        ))}
                      </div>
                    </div>
                    <div
                      className="grid min-w-0 flex-1 gap-[2px] sm:gap-[3px]"
                      style={{ gridTemplateColumns: `repeat(${block.weeks.length}, minmax(0, 1fr))` }}
                    >
                      {block.weeks.map((week, index) => (
                        <div key={week[0].date} className="flex min-w-0 flex-col gap-[2px] sm:gap-[3px]">
                          <span className="h-4 whitespace-nowrap font-sans text-[9px] text-muted-foreground sm:text-[10px]">
                            {labels[index] !== null ? MONTH_LABELS[labels[index] as number] : ''}
                          </span>
                          {week.map(cell => (
                            <button
                              key={cell.date}
                              type="button"
                              aria-label={`${cell.date}: ${cell.level} parti compilate`}
                              disabled={!cell.inYear}
                              onMouseEnter={() => setHovered(cell.date)}
                              onMouseLeave={() => setHovered(null)}
                              onClick={() => setSelectedDate(cell.date)}
                              className={cn(
                                'aspect-square w-full rounded-[2px] outline-none transition-transform focus-visible:ring-1 focus-visible:ring-ring sm:rounded-[3px]',
                                cell.inYear ? LEVEL_CLASSES[cell.level] : 'bg-white/[0.025]',
                                cell.inYear && 'hover:scale-125',
                                cell.inYear && cell.date === todayKey && 'ring-1 ring-white/50'
                              )}
                            />
                          ))}
                        </div>
                      ))}
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-border px-4 py-3 sm:px-5">
          <span className="font-sans text-xs text-muted-foreground">{hoveredText}</span>
          <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 font-sans text-[11px] text-muted-foreground">
            {[
              ['Nessuna attività', 0],
              ['Caso studio', 1],
              ['Trade in profitto', 3],
              ['Trade in perdita', 2],
            ].map(([label, level]) => (
              <span key={label} className="flex items-center gap-1.5">
                <span className={cn('size-[14px] rounded-[3px]', LEVEL_CLASSES[level as number])} />
                {label}
              </span>
            ))}
          </div>
        </div>
      </div>

      <TradingCalendar
        readOnly
        onMonthChange={month => setYear(month.getFullYear())}
        trades={trades}
        weeklyPlans={[]}
        activeWorkspace="personal"
        onResetStudentJournal={() => {}}
        onDayClick={setSelectedDate}
        onWeekPlanClick={() => {}}
        onImport={() => {}}
        onExport={() => {}}
        analysisMode={{
          title: 'Calendario delle analisi',
          getCell: date => {
            const entry = entryByDate.get(date);

            return {
              level: levels.get(date) ?? 0,
              manual:
                Boolean(entry?.analysis.trim()) ||
                Boolean(entry?.observations.trim()) ||
                Object.values(entry?.tradeNotes ?? {}).some(note => note.trim()) ||
                (entry?.attachments?.length ?? 0) > 0,
            };
          },
        }}
      />

      <MotivationZone />

      {selectedDate && (
        <DailyAnalysisDialog
          readOnly={readOnly}
          open
          date={selectedDate}
          entry={entryByDate.get(selectedDate)}
          trades={tradesByDate.get(selectedDate) ?? []}
          onClose={() => setSelectedDate(null)}
          onSave={onSaveAnalysis}
          onDelete={onDeleteAnalysis}
        />
      )}
    </div>
  );
}
