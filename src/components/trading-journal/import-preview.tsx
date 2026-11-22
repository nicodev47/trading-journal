import { useEffect, useMemo, useState } from 'react';
import { X } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { ProfileAvatar } from '@/components/preferences/profile-fields';
import { PreferencesOverrideProvider, usePreferences } from '@/contexts/preferences-context';
import { DefaultDisplaySettingsProvider, useStreamerMode } from '@/contexts/streamer-mode-context';
import { parseImportedJournal } from '@/hooks/use-trades';
import { withImportedChoices } from '@/lib/import-preferences';
import { NewsPage } from '@/components/news/news-page';
import { ProgressTrackerPage } from '@/components/progress/progress-tracker-page';
import { getExportDateSlug, normalizeExportName } from '@/lib/export-filename';
import { downloadJournalArchive } from '@/lib/journal-download';
import {
  createWorkspaceExportData,
  extractProgressJournal,
  extractSenderProfile,
} from '@/lib/journal-export';
import { ReviewProvider, type ReviewApi } from '@/contexts/review-context';
import { addNote, countReviewedTrades, mergeReviews, removeNote, setAnnotations, setNote, type Reviews } from '@/lib/journal-review';
import type { Trade } from '@/lib/types/trade';
import { ProfileDialog } from './profile-dialog';
import { DayEditorDialog } from './day-editor-dialog';
import { TradeLog } from './trade-log';
import { EquityCurve } from './equity-curve';
import { MonthlyAnalysis } from './monthly-analysis';
import { StatsGrid } from './stats-grid';
import { TradeDetailDialog } from './trade-detail-dialog';
import { TradeGroupDetailDialog } from './trade-group-detail-dialog';
import { TradingCalendar } from './trading-calendar';

interface ImportPreviewProps {
  data: string;
  fileName: string;
  view: 'calendar' | 'monthly' | 'progress' | 'news';
  onClose: () => void;
}

/**
 * The reviewer's notes and drawings live only while the Preview is open: they reach the file
 * only when it is exported. Drafts that older versions kept in the browser are cleared.
 */
const clearOldReviewDrafts = () => {
  try {
    Object.keys(localStorage)
      .filter(key => key.startsWith('eclipse-review-draft:'))
      .forEach(key => localStorage.removeItem(key));
  } catch {
    // Nothing to clear.
  }
};

/**
 * Lets the rest of the app leave the Preview through the same check as the "Esci" button:
 * with notes or drawings not exported, the reviewer is asked first.
 */
export const previewLeaveGuard: { current: ((leave: () => void) => void) | null } = { current: null };

type GroupDialog = { title: string; subtitle?: string; trades: Trade[] };

const noop = () => {};

const getTradeDay = (trade: Trade) =>
  (trade.exitDate || trade.entryDate || '').split('T')[0];

function PreviewContent({ data, fileName, view, onClose, reviewerName }: ImportPreviewProps & { reviewerName: string }) {
  const { preferences } = usePreferences();
  const { streamerMode } = useStreamerMode();
  const journal = useMemo(() => parseImportedJournal(data), [data]);
  const progress = useMemo(
    () => extractProgressJournal(data) ?? { dailyAnalyses: [], missedTrades: [] },
    [data]
  );
  const [group, setGroup] = useState<GroupDialog | null>(null);
  const [selectedDay, setSelectedDay] = useState<string | null>(null);
  const [isProfileOpen, setIsProfileOpen] = useState(false);
  const [isExportConfirmOpen, setIsExportConfirmOpen] = useState(false);
  const [selectedTrade, setSelectedTrade] = useState<Trade | null>(null);
  const [returnToGroup, setReturnToGroup] = useState(false);
  // Comments already in the file (from an earlier round); new ones stay in memory until exported.
  const [reviews, setReviews] = useState<Reviews>(() => mergeReviews(journal?.reviews, {}));

  useEffect(clearOldReviewDrafts, []);
  useEffect(() => () => {
    previewLeaveGuard.current = null;
  }, []);

  // Reviews as they were at the last export (or as the file came): anything else would be lost on exit.
  const [savedReviews, setSavedReviews] = useState(reviews);
  const [pendingLeave, setPendingLeave] = useState<(() => void) | null>(null);
  const isLeaveConfirmOpen = pendingLeave !== null;
  const hasUnsaved = reviews !== savedReviews;

  // Closing or reloading the browser tab with work not exported: the browser asks first.
  useEffect(() => {
    if (!hasUnsaved) return;

    const warn = (event: BeforeUnloadEvent) => {
      event.preventDefault();
      event.returnValue = '';
    };

    window.addEventListener('beforeunload', warn);

    return () => window.removeEventListener('beforeunload', warn);
  }, [hasUnsaved]);

  const reviewApi = useMemo<ReviewApi>(
    () => ({
      mode: 'reviewer',
      reviewerName,
      reviews,
      addNote: (tradeId, text) => setReviews(current => addNote(current, tradeId, text, reviewerName)),
      removeNote: (tradeId, noteId) => setReviews(current => removeNote(current, tradeId, noteId)),
      setNote: (tradeId, text) => setReviews(current => setNote(current, tradeId, text, reviewerName)),
      saveAnnotations: (tradeId, imageKey, shapes) =>
        setReviews(current => setAnnotations(current, tradeId, imageKey, shapes, reviewerName)),
    }),
    [reviews, reviewerName]
  );
  const reviewedCount = countReviewedTrades(reviews, (journal?.trades ?? []).map(trade => trade.id));

  const latestMonth = useMemo(() => {
    const times = (journal?.trades ?? [])
      .map(trade => new Date(trade.exitDate || trade.entryDate).getTime())
      .filter(time => !Number.isNaN(time));

    if (times.length === 0) return null;

    const latest = new Date(Math.max(...times));

    return new Date(latest.getFullYear(), latest.getMonth(), 1);
  }, [journal]);

  if (!journal) return null;

  const handleExport = (then?: () => void) => {
    const exported = reviews;

    void downloadJournalArchive(
      createWorkspaceExportData('personal', { ...journal, reviews }, new Date(), undefined, progress, {
        name: preferences.name,
        photo: preferences.photo,
        assets: preferences.assets,
        setups: preferences.setups,
        windows: preferences.windows,
        emotions: preferences.emotions,
      }),
      `eclipsejournal-${normalizeExportName(preferences.name, 'preview')}-${getExportDateSlug(new Date(), true)}.zip`
    )
      .then(() => {
        setSavedReviews(exported);
        then?.();
      })
      .catch(() => toast.error('Esportazione non riuscita'));
  };

  const requestLeave = (leave: () => void) => (hasUnsaved ? setPendingLeave(() => leave) : leave());
  const requestClose = () => requestLeave(onClose);

  previewLeaveGuard.current = requestLeave;

  const openGroup = (payload: GroupDialog) => {
    if (payload.trades.length === 0) return;

    setGroup(payload);
    setReturnToGroup(false);
  };

  return (
    <ReviewProvider value={reviewApi}>
    <div className="flex flex-1 flex-col">
      <div className="border-b border-border bg-violet-500/[0.06]">
        <div className="mx-auto flex w-full max-w-[1280px] items-center gap-3 px-3.5 py-2.5 sm:px-8 lg:px-12 xl:px-16">
          <button
            type="button"
            onClick={() => setIsProfileOpen(true)}
            aria-label="Apri il profilo del trader"
            className="shrink-0 rounded-full outline-none transition-opacity hover:opacity-80 focus-visible:ring-2 focus-visible:ring-ring"
          >
            <ProfileAvatar
              name={preferences.name}
              photo={preferences.photo}
              className="size-9 text-xs"
            />
          </button>
          <div className="min-w-0 flex-1">
            <p className="truncate text-sm font-semibold text-foreground">
              {preferences.name || 'Journal importato'}
            </p>
            <p className="truncate text-xs text-muted-foreground">{fileName}</p>
            <p className="truncate text-[11px] font-medium text-[#6cb6ff]">
              Modalità revisione · {reviewedCount === 0 ? 'apri un trade per scrivere note e annotare le immagini' : `${reviewedCount} ${reviewedCount === 1 ? 'trade commentato' : 'trade commentati'}`}
            </p>
          </div>
          <Button type="button" variant="outline" size="sm" className="gap-2" onClick={requestClose}>
            <X className="size-4" />
            Esci
          </Button>
        </div>
      </div>

      <main className="mx-auto w-full max-w-[1280px] flex-1 overflow-x-hidden px-3.5 py-3 sm:px-8 sm:py-6 lg:px-12 xl:px-16">
        {view === 'calendar' ? (
          <>
            <StatsGrid trades={journal.trades} />
            <TradingCalendar
              readOnly
              trades={journal.trades}
              weeklyPlans={journal.weeklyPlans}
              activeWorkspace="personal"
              onResetStudentJournal={noop}
              onDayClick={setSelectedDay}
              onWeekPlanClick={noop}
              onImport={noop}
              onExport={() => setIsExportConfirmOpen(true)}
              importTargetMonth={latestMonth}
            />
            <div className="pt-3 sm:pt-4">
              <TradeLog
                trades={journal.trades}
                onOpenTrade={trade => {
                  setReturnToGroup(false);
                  setSelectedTrade(trade);
                }}
              />
            </div>
            <div className="pb-5 pt-3 sm:pb-6 sm:pt-4">
              <EquityCurve trades={journal.trades} onOpenTradeGroup={openGroup} />
            </div>
          </>
        ) : view === 'progress' ? (
          <ProgressTrackerPage
            readOnly
            trades={journal.trades}
            dailyAnalyses={progress.dailyAnalyses}
            onSaveAnalysis={noop}
            onDeleteAnalysis={noop}
          />
        ) : view === 'news' ? (
          <NewsPage />
        ) : (
          <MonthlyAnalysis
            trades={journal.trades}
            tagColors={journal.tagColors}
            onUpdateTrade={noop}
          />
        )}
      </main>

      {selectedDay && (
        <DayEditorDialog
          readOnly
          isOpen
          onClose={() => setSelectedDay(null)}
          date={selectedDay}
          existingTrades={journal.trades.filter(trade => getTradeDay(trade) === selectedDay)}
          onSave={noop}
          onDeleteDay={noop}
          strategies={journal.strategies}
          availableStandardTags={journal.tags}
          customTags={journal.customTags}
          tagColors={journal.tagColors}
          onAddStrategy={noop}
          onRemoveStrategy={noop}
          onAddCustomTag={noop}
          onUpdateTagColor={noop}
          onRemoveTag={noop}
        />
      )}

      <Dialog open={isLeaveConfirmOpen} onOpenChange={open => !open && setPendingLeave(null)}>
        <DialogContent className="w-[calc(100vw-1.75rem)] max-w-[460px] gap-0 rounded-2xl border border-border bg-card p-0">
          <DialogHeader className="border-b border-border px-4 py-3.5 text-left sm:px-5 sm:py-4">
            <DialogTitle className="font-sans text-base">Uscire senza esportare?</DialogTitle>
            <DialogDescription className="font-sans text-sm">
              Le note e le annotazioni non esportate andranno perse. Riaprendo lo stesso file non le ritroverai.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter className="gap-2 px-4 py-3.5 max-sm:[&_button]:w-full sm:px-5 sm:py-4">
            <Button type="button" variant="outline" onClick={() => setPendingLeave(null)}>
              Annulla
            </Button>
            <Button
              type="button"
              className="bg-loss text-white hover:bg-loss/90"
              onClick={() => {
                const leave = pendingLeave;

                setPendingLeave(null);
                leave?.();
              }}
            >
              Esci senza esportare
            </Button>
            <Button
              type="button"
              autoFocus
              className="bg-profit text-background hover:bg-profit/90"
              onClick={() => {
                const leave = pendingLeave;

                setPendingLeave(null);
                handleExport(() => leave?.());
              }}
            >
              Esporta ed esci
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={isExportConfirmOpen} onOpenChange={setIsExportConfirmOpen}>
        <DialogContent className="w-[calc(100vw-1.75rem)] max-w-[460px] gap-0 rounded-2xl border border-border bg-card p-0">
          <DialogHeader className="border-b border-border px-4 py-3.5 text-left sm:px-5 sm:py-4">
            <DialogTitle className="font-sans text-base">Esportare questo journal?</DialogTitle>
            <DialogDescription className="font-sans text-sm">
              Verrà scaricato un file con i dati di questo journal e le tue note e annotazioni: mandalo all’autore, che lo importerà nel suo Journal.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter className="px-4 py-3.5 max-sm:[&_button]:w-full sm:px-5 sm:py-4">
            <Button type="button" variant="outline" onClick={() => setIsExportConfirmOpen(false)}>
              Annulla
            </Button>
            <Button
              type="button"
              className="bg-white text-black hover:bg-white/90"
              onClick={() => {
                setIsExportConfirmOpen(false);
                handleExport();
              }}
            >
              Esporta
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <ProfileDialog
        readOnly
        isOpen={isProfileOpen}
        onClose={() => setIsProfileOpen(false)}
        trades={journal.trades}
        onExportAll={noop}
        onClearAll={noop}
      />

      <TradeDetailDialog
        trade={selectedTrade}
        streamerMode={streamerMode}
        onClose={() => {
          setSelectedTrade(null);
          setGroup(null);
          setReturnToGroup(false);
        }}
        showBackButton={returnToGroup}
        onBack={() => setSelectedTrade(null)}
      />
      <TradeGroupDetailDialog
        open={Boolean(group) && !selectedTrade}
        onOpenChange={open => {
          if (!open) setGroup(null);
        }}
        title={group?.title ?? ''}
        subtitle={group?.subtitle}
        trades={group?.trades ?? []}
        onOpenTrade={trade => {
          setSelectedTrade(trade);
          setReturnToGroup(true);
        }}
      />
    </div>
    </ReviewProvider>
  );
}

/** Read-only view of an exported journal, with the exporter's own preferences. */
export function ImportPreview(props: ImportPreviewProps) {
  const { preferences: own } = usePreferences();
  // Snapshot taken when the preview opens: later edits to the user's own
  // preferences must not change what the preview shows.
  const [preferences] = useState(() =>
    withImportedChoices(
      extractSenderProfile(props.data) ?? { ...own, name: '', photo: null },
      props.data
    )
  );

  return (
    <PreferencesOverrideProvider preferences={preferences}>
      <DefaultDisplaySettingsProvider>
        <PreviewContent {...props} reviewerName={own.name} />
      </DefaultDisplaySettingsProvider>
    </PreferencesOverrideProvider>
  );
}
