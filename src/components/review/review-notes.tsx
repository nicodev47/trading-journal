import { MessageSquare } from 'lucide-react';
import { Textarea } from '@/components/ui/textarea';
import { useReview } from '@/contexts/review-context';
import { noteText } from '@/lib/journal-review';
import { cn } from '@/lib/utils';

/**
 * The reviewer's note on a trade: one plain text field, like the trade's own notes, saved as it is typed.
 * The author only reads it; nothing is shown to the author when the trade has no note.
 */
export function ReviewNotes({ tradeId, className }: { tradeId: string; className?: string }) {
  const review = useReview();

  if (!review) return null;

  const text = noteText(review.reviews[tradeId]);
  const canWrite = review.mode === 'reviewer';
  const author = review.reviews[tradeId]?.notes[0]?.author;

  if (!canWrite && !text.trim()) return null;

  return (
    <div className={cn('flex flex-col gap-2.5 rounded-lg border border-[#0a84ff]/35 bg-[#0a84ff]/[0.06] p-3', className)}>
      <p className="flex items-center gap-2 font-sans text-[11px] font-semibold uppercase tracking-wider text-[#6cb6ff]">
        <MessageSquare className="size-3.5" />
        {canWrite ? 'Nota del revisore' : `Nota ricevuta${author ? ` · ${author}` : ''}`}
      </p>

      {canWrite ? (
        <Textarea
          value={text}
          onChange={event => review.setNote(tradeId, event.target.value)}
          placeholder="Scrivi una nota…"
          className="min-h-[90px] resize-y border-border/70 bg-background/60 text-sm sm:min-h-[110px]"
        />
      ) : (
        <p className="whitespace-pre-wrap break-words rounded-lg bg-background/50 px-3 py-2 font-sans text-sm leading-relaxed text-foreground">
          {text}
        </p>
      )}
    </div>
  );
}
