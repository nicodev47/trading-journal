import type { AnnotationShape, ReviewNote, TradeReview } from './types/trade.ts';

export type Reviews = Record<string, TradeReview>;

const DEFAULT_REVIEWER = 'Revisore';

const makeId = () => `r-${Math.random().toString(36).slice(2, 10)}${Date.now().toString(36)}`;

/** True when the trade has at least a note or a drawing. */
export function isReviewed(review?: TradeReview): boolean {
  return Boolean(review && (review.notes.length > 0 || Object.values(review.annotations).some(shapes => shapes.length > 0)));
}

/** How many trades carry comments; `tradeIds` limits the count to those trades. */
export function countReviewedTrades(reviews: Reviews | undefined, tradeIds?: string[]): number {
  const entries = Object.entries(reviews ?? {});
  const wanted = tradeIds ? new Set(tradeIds) : null;

  return entries.filter(([id, review]) => (!wanted || wanted.has(id)) && isReviewed(review)).length;
}

const emptyReview = (reviewer: string, now: Date): TradeReview => ({
  reviewer: reviewer.trim() || DEFAULT_REVIEWER,
  notes: [],
  annotations: {},
  updatedAt: now.toISOString(),
});

/** Adds a note to a trade (empty text is ignored). */
export function addNote(
  reviews: Reviews,
  tradeId: string,
  text: string,
  author: string,
  now = new Date(),
  createId: () => string = makeId
): Reviews {
  const clean = text.trim();

  if (!clean) return reviews;

  const name = author.trim() || DEFAULT_REVIEWER;
  const current = reviews[tradeId] ?? emptyReview(name, now);
  const note: ReviewNote = { id: createId(), text: clean, author: name, createdAt: now.toISOString() };

  return { ...reviews, [tradeId]: { ...current, notes: [...current.notes, note], updatedAt: now.toISOString() } };
}

export function removeNote(reviews: Reviews, tradeId: string, noteId: string, now = new Date()): Reviews {
  const current = reviews[tradeId];

  if (!current) return reviews;

  return { ...reviews, [tradeId]: { ...current, notes: current.notes.filter(note => note.id !== noteId), updatedAt: now.toISOString() } };
}

/**
 * The single note of a trade, written like the trade's own notes: the text replaces whatever was there
 * (spaces kept while typing), and an empty text removes it. Earlier files may hold several notes; they are merged into this one.
 */
export function setNote(
  reviews: Reviews,
  tradeId: string,
  text: string,
  author: string,
  now = new Date(),
  createId: () => string = makeId
): Reviews {
  const name = author.trim() || DEFAULT_REVIEWER;
  const current = reviews[tradeId] ?? emptyReview(name, now);

  if (!text.trim()) {
    if (!reviews[tradeId]) return reviews;

    return { ...reviews, [tradeId]: { ...current, notes: [], updatedAt: now.toISOString() } };
  }

  const first = current.notes[0];
  const note: ReviewNote = first
    ? { ...first, text, author: name }
    : { id: createId(), text, author: name, createdAt: now.toISOString() };

  return { ...reviews, [tradeId]: { ...current, notes: [note], updatedAt: now.toISOString() } };
}

/** The text of a trade's note (older files with several notes show them one after the other). */
export const noteText = (review?: TradeReview) => (review?.notes ?? []).map(note => note.text).join('\n\n');

/** Replaces the drawings of one image of a trade; an empty list removes the image. */
export function setAnnotations(
  reviews: Reviews,
  tradeId: string,
  imageKey: string,
  shapes: AnnotationShape[],
  author: string,
  now = new Date()
): Reviews {
  const current = reviews[tradeId] ?? emptyReview(author, now);
  const annotations = { ...current.annotations };

  if (shapes.length > 0) annotations[imageKey] = shapes;
  else delete annotations[imageKey];

  return { ...reviews, [tradeId]: { ...current, annotations, updatedAt: now.toISOString() } };
}

const unionById = <T extends { id: string }>(current: T[], incoming: T[]): T[] => {
  const known = new Set(current.map(item => item.id));

  return [...current, ...incoming.filter(item => !known.has(item.id))];
};

/** Merges reviews trade by trade: notes and drawings are joined by id, so importing a file twice changes nothing. */
export function mergeReviews(current: Reviews | undefined, incoming: Reviews | undefined): Reviews {
  const merged: Reviews = { ...(current ?? {}) };

  Object.entries(incoming ?? {}).forEach(([tradeId, review]) => {
    const existing = merged[tradeId];

    if (!existing) {
      merged[tradeId] = review;
      return;
    }

    const annotations = { ...existing.annotations };

    Object.entries(review.annotations).forEach(([imageKey, shapes]) => {
      annotations[imageKey] = unionById(annotations[imageKey] ?? [], shapes);
    });

    merged[tradeId] = {
      ...existing,
      // A note can be rewritten under the same id: the copy from the more recent review wins.
      notes:
        review.updatedAt > existing.updatedAt
          ? unionById(review.notes, existing.notes)
          : unionById(existing.notes, review.notes),
      annotations,
      updatedAt: existing.updatedAt > review.updatedAt ? existing.updatedAt : review.updatedAt,
    };
  });

  return merged;
}

/** How many trades carry comments in an exported file (a journal or a full backup). 0 when there are none. */
export function countReviewedInExport(json: string): number {
  try {
    const data = JSON.parse(json) as { reviews?: Reviews; workspaces?: Record<string, { reviews?: Reviews } | undefined> };
    const sets = [data.reviews, ...Object.values(data.workspaces ?? {}).map(workspace => workspace?.reviews)];

    return sets.reduce((total, reviews) => total + countReviewedTrades(reviews), 0);
  } catch {
    return 0;
  }
}
