import { useState } from 'react';
import { PenLine } from 'lucide-react';
import { useReview } from '@/contexts/review-context';
import { cn } from '@/lib/utils';
import { ImageAnnotator } from './image-annotator';

interface ImageAnnotateButtonProps {
  tradeId: string;
  /** The image as stored on the trade (link or asset://). */
  imageUrl: string;
  className?: string;
}

/**
 * "Annota" for a reviewer, "Vedi annotazioni" for the author (only when the image has drawings).
 * Renders nothing where there is no review context.
 */
export function ImageAnnotateButton({ tradeId, imageUrl, className }: ImageAnnotateButtonProps) {
  const review = useReview();
  const [open, setOpen] = useState(false);

  if (!review) return null;

  const shapes = review.reviews[tradeId]?.annotations[imageUrl] ?? [];
  const canDraw = review.mode === 'reviewer';

  if (!canDraw && shapes.length === 0) return null;

  return (
    <>
      {/* Not a form field on purpose: it must keep working inside a disabled (read-only) fieldset. */}
      <span
        role="button"
        tabIndex={0}
        onClick={() => setOpen(true)}
        onKeyDown={event => {
          if (event.key === 'Enter' || event.key === ' ') {
            event.preventDefault();
            setOpen(true);
          }
        }}
        className={cn(
          'inline-flex cursor-pointer items-center gap-1 rounded-md border border-[#0a84ff]/40 bg-[#0a84ff]/10 px-2 py-1 font-sans text-[11px] font-medium text-[#6cb6ff] transition-colors hover:bg-[#0a84ff]/20',
          className
        )}
      >
        <PenLine className="size-3.5" />
        {canDraw ? 'Annota' : 'Vedi annotazioni'}
      </span>
      <ImageAnnotator
        open={open}
        onOpenChange={setOpen}
        imageUrl={imageUrl}
        shapes={shapes}
        readOnly={!canDraw}
        onSave={next => review.saveAnnotations(tradeId, imageUrl, next)}
      />
    </>
  );
}
