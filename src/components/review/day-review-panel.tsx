import { MessageSquare } from 'lucide-react';
import { useReview } from '@/contexts/review-context';
import { isReviewed } from '@/lib/journal-review';
import type { ScreenshotData } from '@/lib/types/trade';
import { ImageAnnotateButton } from './image-annotate-button';
import { ReviewNotes } from './review-notes';

interface DayReviewPanelProps {
  /** The images are annotated right on their preview; they are listed here only when no preview is shown. */
  showImageRows?: boolean;
  trades: { id: string; label: string; screenshots: ScreenshotData[] }[];
}

/**
 * The review of the trades of one day, below them. It lives outside the (read-only) trade cards so its
 * fields keep working there. A reviewer sees every trade; the author only those that have comments.
 */
export function DayReviewPanel({ trades, showImageRows = false }: DayReviewPanelProps) {
  const review = useReview();

  if (!review) return null;

  // The author only needs the trades that have something to read here: notes, or drawings listed below.
  const shown = trades.filter(
    trade =>
      review.mode === 'reviewer' ||
      (review.reviews[trade.id]?.notes.length ?? 0) > 0 ||
      (showImageRows && isReviewed(review.reviews[trade.id]))
  );

  if (shown.length === 0) return null;

  return (
    <section aria-label="Revisione del giorno" className="flex flex-col gap-3">
      <p className="flex items-center gap-2 font-sans text-xs font-semibold text-[#6cb6ff]">
        <MessageSquare className="size-3.5" />
        {review.mode === 'reviewer' ? 'Revisione: note per ogni trade' : 'Note ricevute'}
      </p>

      {shown.map(trade => (
        <div key={trade.id} className="flex flex-col gap-2.5 rounded-lg border border-border/70 bg-background/30 p-3 sm:p-3.5">
          <p className="font-sans text-xs font-medium text-muted-foreground">{trade.label}</p>

          <ReviewNotes tradeId={trade.id} />

          {showImageRows && trade.screenshots.length > 0 && (
            <div className="flex flex-col gap-1.5">
              {trade.screenshots.map((screenshot, index) => (
                <div key={`${screenshot.url}-${index}`} className="flex items-center justify-between gap-3 rounded-lg border border-border/60 bg-card/50 px-3 py-2">
                  <span className="min-w-0 truncate font-sans text-xs text-foreground">{screenshot.name || `Immagine ${index + 1}`}</span>
                  <ImageAnnotateButton tradeId={trade.id} imageUrl={screenshot.url} />
                </div>
              ))}
            </div>
          )}
        </div>
      ))}
    </section>
  );
}
