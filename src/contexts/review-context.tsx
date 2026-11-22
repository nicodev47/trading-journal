import { createContext, useContext, useMemo, type ReactNode } from 'react';
import type { AnnotationShape, TradeReview } from '@/lib/types/trade';

/** The reviews of the journal being shown, and (for a reviewer) the way to change them. */
export interface ReviewApi {
  /** `reviewer`: someone looking at a journal in Preview, who can comment. `author`: the owner reading the comments. */
  mode: 'reviewer' | 'author';
  reviewerName: string;
  reviews: Record<string, TradeReview>;
  addNote: (tradeId: string, text: string) => void;
  removeNote: (tradeId: string, noteId: string) => void;
  /** Replaces the trade's single note; an empty text removes it. */
  setNote: (tradeId: string, text: string) => void;
  saveAnnotations: (tradeId: string, imageKey: string, shapes: AnnotationShape[]) => void;
}

const ReviewContext = createContext<ReviewApi | null>(null);

export function ReviewProvider({ value, children }: { value: ReviewApi; children: ReactNode }) {
  return <ReviewContext.Provider value={value}>{children}</ReviewContext.Provider>;
}

/** The author's side: comments can be read, never changed. */
export function AuthorReviewProvider({
  reviews,
  children,
}: {
  reviews: Record<string, TradeReview> | undefined;
  children: ReactNode;
}) {
  const value = useMemo<ReviewApi>(
    () => ({
      mode: 'author',
      reviewerName: '',
      reviews: reviews ?? {},
      addNote: () => {},
      removeNote: () => {},
      setNote: () => {},
      saveAnnotations: () => {},
    }),
    [reviews]
  );

  return <ReviewContext.Provider value={value}>{children}</ReviewContext.Provider>;
}

/** The reviews in force here, or null where there are none (nothing to show). */
export const useReview = () => useContext(ReviewContext);
