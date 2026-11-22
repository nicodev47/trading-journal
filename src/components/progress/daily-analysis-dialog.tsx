'use client';

import { CloseAllProvider } from '@/contexts/close-all-context';
import { useEffect, useRef, useState } from 'react';
import { Plus, Star, Trash2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { cn } from '@/lib/utils';
import { Textarea } from '@/components/ui/textarea';
import { useStreamerMode } from '@/contexts/streamer-mode-context';
import { generateId } from '@/lib/calculations';
import type { DailyAnalysis, ScreenshotData, Trade } from '@/lib/types/trade';
import { AttachmentsField } from './attachments-field';
import { ReviewNotes } from '@/components/review/review-notes';
import { TradeDetailDialog } from '@/components/trading-journal/trade-detail-dialog';
import { TradeGroupContent } from '@/components/trading-journal/trade-group-detail-dialog';

interface DailyAnalysisDialogProps {
  open: boolean;
  date: string;
  entry?: DailyAnalysis;
  trades: Trade[];
  onClose: () => void;
  onSave: (entry: DailyAnalysis) => void;
  onDelete: (date: string) => void;
  /** Shows the day without any way to change it (import preview). */
  readOnly?: boolean;
}

/** Reviews of a case study are kept next to those of the trades, under their own key. */
export const caseReviewKey = (date: string, slot: number) => `case:${date}:${slot}`;

const formatDate = (date: string) => {
  const parsed = new Date(`${date}T12:00:00`);

  return Number.isNaN(parsed.getTime())
    ? date
    : parsed.toLocaleDateString('it-IT', {
        weekday: 'long',
        day: 'numeric',
        month: 'long',
        year: 'numeric',
      });
};

function Section({
  title,
  hint,
  action,
  children,
}: {
  title: string;
  hint?: string;
  action?: React.ReactNode;
  children: React.ReactNode;
}) {
  return (
    <section className="flex flex-col gap-3 rounded-xl border border-border bg-background/30 p-3.5 sm:p-4">
      <div className="flex items-start justify-between gap-3">
        <div>
          {title && <h3 className="font-sans text-[13px] font-semibold tracking-tight">{title}</h3>}
          {hint && <p className="mt-0.5 font-sans text-xs text-muted-foreground">{hint}</p>}
        </div>
        {action}
      </div>
      {children}
    </section>
  );
}

export function DailyAnalysisDialog({
  open,
  date,
  entry,
  trades,
  onClose,
  onSave,
  onDelete,
  readOnly = false,
}: DailyAnalysisDialogProps) {
  const { streamerMode } = useStreamerMode();
  const [analysis, setAnalysis] = useState('');
  const [observations, setObservations] = useState('');
  const [openedTrade, setOpenedTrade] = useState<Trade | null>(null);
  const [extraSlots, setExtraSlots] = useState(1);
  const [activeSlot, setActiveSlot] = useState(1);
  const [toRemove, setToRemove] = useState<number | null>(null);
  const [confirmDeleteCase, setConfirmDeleteCase] = useState(false);
  const [attachments, setAttachments] = useState<ScreenshotData[]>([]);
  const [tradeNotes, setTradeNotes] = useState<Record<string, string>>({});
  const [favorites, setFavorites] = useState<number[]>([]);
  const loadedDate = useRef<string | null>(null);
  const timer = useRef<number | null>(null);

  // Load the draft when a day is opened (and only then, not on every save).
  useEffect(() => {
    if (!open) {
      loadedDate.current = null;
      return;
    }

    if (loadedDate.current === date) return;

    loadedDate.current = date;
    setAnalysis(entry?.analysis ?? '');
    setObservations(entry?.observations ?? '');
    setAttachments(entry?.attachments ?? []);
    setTradeNotes(entry?.tradeNotes ?? {});
    setFavorites(entry?.favoriteTrades ?? []);
    setExtraSlots(1);
    setActiveSlot(1);
  }, [open, date, entry]);

  type Draft = {
    analysis: string;
    observations: string;
    attachments: ScreenshotData[];
    tradeNotes: Record<string, string>;
    favoriteTrades: number[];
  };
  const pending = useRef<Draft | null>(null);
  const latest = useRef({ date, entry, onSave, onDelete });

  latest.current = { date, entry, onSave, onDelete };

  const flush = () => {
    if (timer.current) window.clearTimeout(timer.current);

    timer.current = null;

    const next = pending.current;

    pending.current = null;

    if (!next) return;

    const { date: day, entry: current, onSave: save, onDelete: remove } = latest.current;
    const empty =
      !next.analysis.trim() &&
      !next.observations.trim() &&
      !Object.values(next.tradeNotes).some(note => note.trim()) &&
      next.favoriteTrades.length === 0 &&
      next.attachments.length === 0;

    if (empty) {
      remove(day);
      return;
    }

    const now = new Date().toISOString();

    save({
      id: current?.id ?? generateId(),
      date: day,
      ...next,
      caseStudies: current?.caseStudies ?? [],
      createdAt: current?.createdAt ?? now,
      updatedAt: now,
    });
  };

  const persist = (next: Draft) => {
    if (readOnly) return;

    pending.current = next;

    if (timer.current) window.clearTimeout(timer.current);

    timer.current = window.setTimeout(flush, 500);
  };

  const update = (patch: Partial<Draft>) => {
    const next = { analysis, observations, attachments, tradeNotes, favoriteTrades: favorites, ...patch };

    if (patch.analysis !== undefined) setAnalysis(patch.analysis);
    if (patch.observations !== undefined) setObservations(patch.observations);
    if (patch.attachments !== undefined) setAttachments(patch.attachments);
    if (patch.tradeNotes !== undefined) setTradeNotes(patch.tradeNotes);
    if (patch.favoriteTrades !== undefined) setFavorites(patch.favoriteTrades);

    persist(next);
  };

  // Never lose the last keystrokes when the page is left.
  useEffect(() => flush, []); // eslint-disable-line react-hooks/exhaustive-deps

  const hasTrades = trades.length > 0;
  const dateLabel = new Date(`${date}T12:00:00`).toLocaleDateString('it-IT', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
  });

  // Trade blocks of the day: "Trade 1" always, more can be added (a day can
  // have several). A block lives as long as it has files or is still open.
  const slotOf = (item: ScreenshotData) => item.tradeSlot ?? 1;
  const usedSlots = Math.max(
    attachments.reduce((max, item) => Math.max(max, slotOf(item)), 1),
    ...Object.entries(tradeNotes)
      .filter(([, note]) => note.trim())
      .map(([key]) => Number(key)),
  );
  const slotCount = Math.max(usedSlots, extraSlots);
  const slots = Array.from({ length: slotCount }, (_, index) => index + 1);

  // Removes a trade block and moves the following ones up by one.
  const removeSlot = (slot: number) => {
    const notes = slots.map(number => (number === 1 ? observations : (tradeNotes[String(number)] ?? '')));

    notes.splice(slot - 1, 1);

    const nextNotes: Record<string, string> = {};

    notes.slice(1).forEach((text, index) => {
      if (text) nextNotes[String(index + 2)] = text;
    });

    setExtraSlots(Math.max(1, slotCount - 1));
    setActiveSlot(1);
    update({
      observations: notes[0] ?? '',
      tradeNotes: nextNotes,
      favoriteTrades: favorites.filter(number => number !== slot).map(number => (number > slot ? number - 1 : number)),
      attachments: attachments
        .filter(item => slotOf(item) !== slot)
        .map(item => (slotOf(item) > slot ? { ...item, tradeSlot: slotOf(item) - 1 } : item)),
    });
  };

  const hasCase =
    Boolean(entry) ||
    Boolean(analysis.trim()) ||
    Boolean(observations.trim()) ||
    attachments.length > 0 ||
    Object.values(tradeNotes).some(note => note.trim()) ||
    favorites.length > 0;

  const deleteCase = () => {
    if (timer.current) window.clearTimeout(timer.current);

    timer.current = null;
    pending.current = null;
    onDelete(date);
    onClose();
  };

  const analysisCard = (
    <div className="overflow-hidden rounded-2xl border border-border bg-card">
      <div className="border-b border-border px-4 py-3.5 sm:px-6 sm:py-4">
        <DialogTitle className="font-sans text-base capitalize">{formatDate(date)}</DialogTitle>
        <DialogDescription className="mt-0.5 font-sans text-xs">
          {hasTrades
            ? readOnly
              ? 'Analisi della giornata del trader.'
              : 'Qui scrivi l’analisi della giornata: si salva da solo.'
            : 'Nessun trade eseguito questo giorno. Esegui un caso studio sulla giornata.'}
        </DialogDescription>
      </div>

      <div className="flex flex-col gap-4 p-4 sm:p-6">
        {slots.map(slot => {
          const files = attachments.filter(item => slotOf(item) === slot);
          const isFavorite = favorites.includes(slot);
          const note = slot === 1 ? observations : (tradeNotes[String(slot)] ?? '');

          if (readOnly && files.length === 0 && !note.trim()) return null;

          return (
            <div
              key={slot}
              className="flex min-w-0 flex-col gap-3 rounded-[14px] border border-border bg-secondary/15 p-3 sm:gap-3.5 sm:p-4"
              onFocusCapture={() => setActiveSlot(slot)}
              onPointerDownCapture={() => setActiveSlot(slot)}
            >
              {/* Same header as a trade in the calendar day: "Trade N", star and bin. */}
              <div className="flex items-center justify-between">
                <span className="font-sans tabular-nums text-xs font-medium text-muted-foreground">Trade {slot}</span>

                <div className="flex items-center gap-2">
                  {(!readOnly || isFavorite) && (
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon"
                      disabled={readOnly}
                      onClick={() =>
                        update({
                          favoriteTrades: isFavorite ? favorites.filter(number => number !== slot) : [...favorites, slot],
                        })
                      }
                      aria-label={isFavorite ? 'Rimuovi dai trade preferiti' : 'Segna come trade preferito'}
                      aria-pressed={isFavorite}
                      className={cn(
                        'size-7 rounded-lg text-muted-foreground hover:bg-secondary/70 hover:text-foreground focus-visible:ring-1 focus-visible:ring-yellow-400/70 disabled:opacity-100',
                        isFavorite && 'text-yellow-400 hover:text-yellow-300',
                      )}
                    >
                      <Star className={cn('size-[19px]', isFavorite && 'fill-current')} />
                    </Button>
                  )}

                  {!readOnly && (
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon"
                      disabled={slotCount === 1 && files.length === 0 && !note.trim()}
                      onClick={() => (files.length > 0 || note.trim() ? setToRemove(slot) : removeSlot(slot))}
                      aria-label={`Elimina trade ${slot}`}
                      className="size-7 rounded-lg border border-transparent text-muted-foreground hover:border-loss/80 hover:bg-loss/90 hover:text-white"
                    >
                      <Trash2 className="size-4" />
                    </Button>
                  )}
                </div>
              </div>

              <Section title="Analisi Trade">
                <AttachmentsField
                  value={files}
                  readOnly={readOnly}
                  reviewKey={caseReviewKey(date, slot)}
                  listenPaste={slot === Math.min(activeSlot, slotCount)}
                  onChange={value =>
                    update({
                      attachments: [
                        ...attachments.filter(item => slotOf(item) !== slot),
                        ...value.map(item => ({ ...item, tradeSlot: slot })),
                      ],
                    })
                  }
                />
              </Section>

              <Section title="Cosa ho visto">
                <Textarea
                  value={note}
                  readOnly={readOnly}
                  tabIndex={readOnly ? -1 : undefined}
                  onChange={event =>
                    slot === 1
                      ? update({ observations: event.target.value })
                      : update({ tradeNotes: { ...tradeNotes, [String(slot)]: event.target.value } })
                  }
                  placeholder="Dimmi com’è andata la giornata, cosa hai visto, se hai valutato qualche ingresso e come ti sei sentito emotivamente."
                  className={cn(
                    'min-h-[96px] resize-y border-border/70 bg-background/60 text-sm',
                    // Read-only: the text can still be selected, but no caret, focus ring or resize handle.
                    readOnly &&
                      'resize-none caret-transparent focus-visible:border-border/70 focus-visible:ring-0'
                  )}
                />
                <ReviewNotes tradeId={caseReviewKey(date, slot)} className="mt-3" />
              </Section>
            </div>
          );
        })}

        {!readOnly && (
          <div className="flex flex-wrap items-center gap-3 rounded-lg border border-border/70 bg-background/30 px-3 py-3 sm:gap-4 sm:px-4">
            <Button
              variant="outline"
              size="sm"
              onClick={() => {
                setExtraSlots(slotCount + 1);
                setActiveSlot(slotCount + 1);
              }}
              className="gap-2 border-border max-sm:w-full"
            >
              <Plus className="size-4" />
              Aggiungi trade
            </Button>

            <span className="font-sans tabular-nums text-xs text-muted-foreground sm:text-sm">
              Trade: {slotCount}
            </span>
          </div>
        )}
      </div>

      {!readOnly && (
        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-border px-4 py-3 sm:px-6">
          {hasCase ? (
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => setConfirmDeleteCase(true)}
              className="gap-2 border-destructive/40 text-destructive hover:bg-destructive/10 hover:text-destructive max-sm:w-full"
            >
              <Trash2 className="size-4" />
              Elimina caso studio
            </Button>
          ) : (
            <span />
          )}
          <Button
            type="button"
            size="sm"
            onClick={() => {
              flush();
              onClose();
            }}
            className="bg-primary text-primary-foreground hover:bg-primary/90 max-sm:w-full"
          >
            Salva
          </Button>
        </div>
      )}
    </div>
  );

  return (
    <CloseAllProvider
      onClose={() => {
        flush();
        onClose();
      }}
    >
    <Dialog
      open={open}
      onOpenChange={next => {
        if (!next) {
          flush();
          onClose();
        }
      }}
    >
      <DialogContent
        className={
          hasTrades
            ? 'ej-scrollbar flex max-h-[92dvh] w-[calc(100vw-1.25rem)] max-w-[860px] flex-col gap-4 overflow-y-auto border-0 bg-transparent p-0 shadow-none sm:w-[94vw]'
            : 'ej-scrollbar max-h-[92dvh] w-[calc(100vw-1.25rem)] max-w-3xl gap-0 overflow-y-auto p-0 sm:w-[92vw]'
        }
        onOpenAutoFocus={event => event.preventDefault()}
      >
        {hasTrades && (
          <div className="shrink-0 overflow-hidden rounded-2xl border border-border bg-card">
            <TradeGroupContent
              title={`Trade del ${dateLabel}`}
              subtitle="Operazioni registrate nella Execution Map."
              trades={trades}
              columnHeaders
              onOpenTrade={trade => setOpenedTrade(trade)}
            />
          </div>
        )}

        {hasTrades ? <div className="shrink-0">{analysisCard}</div> : analysisCard}
      </DialogContent>
    </Dialog>

      <Dialog open={confirmDeleteCase} onOpenChange={setConfirmDeleteCase}>
        <DialogContent className="max-h-[92dvh] w-[calc(100vw-1.75rem)] max-w-[460px] border-border bg-card">
          <DialogHeader>
            <DialogTitle>Eliminare questo caso studio?</DialogTitle>
            <DialogDescription>
              Verranno rimossi tutti i trade, le immagini e il testo di questa giornata.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter className="max-sm:[&_button]:w-full">
            <Button type="button" variant="outline" onClick={() => setConfirmDeleteCase(false)}>
              Annulla
            </Button>
            <Button
              type="button"
              autoFocus
              className="bg-loss text-white hover:bg-loss/90"
              onClick={() => {
                setConfirmDeleteCase(false);
                deleteCase();
              }}
            >
              Elimina caso studio
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={toRemove !== null} onOpenChange={next => !next && setToRemove(null)}>
        <DialogContent className="max-h-[92dvh] w-[calc(100vw-1.75rem)] max-w-[460px] border-border bg-card">
          <DialogHeader>
            <DialogTitle>Eliminare questo trade?</DialogTitle>
            <DialogDescription>Le immagini e il testo di questo trade verranno rimossi.</DialogDescription>
          </DialogHeader>
          <DialogFooter className="max-sm:[&_button]:w-full">
            <Button type="button" variant="outline" onClick={() => setToRemove(null)}>
              Annulla
            </Button>
            <Button
              type="button"
              autoFocus
              className="bg-loss text-white hover:bg-loss/90"
              onClick={() => {
                if (toRemove !== null) removeSlot(toRemove);

                setToRemove(null);
              }}
            >
              Elimina trade
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* "Apri" on a trade of the day opens its detail on top of this window. */}
      <TradeDetailDialog
        trade={openedTrade}
        streamerMode={streamerMode}
        showBackButton
        onBack={() => setOpenedTrade(null)}
        onClose={() => {
          // The X closes the detail and the day window under it.
          setOpenedTrade(null);
          flush();
          onClose();
        }}
      />
    </CloseAllProvider>
  );
}
