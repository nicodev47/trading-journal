/**
 * A proposed value acts like a suggestion although it is a real value: what is typed or pasted replaces it
 * entirely, and deleting any part of it clears it. It works from the change itself (old → new text), so it
 * holds for phone keyboards, a selection typed over, and text inserted without key events.
 */
export function replaceSuggestion(previous: string, next: string): string {
  let start = 0;

  while (start < previous.length && start < next.length && previous[start] === next[start]) start++;

  let end = 0;

  while (
    end < previous.length - start &&
    end < next.length - start &&
    previous[previous.length - 1 - end] === next[next.length - 1 - end]
  ) {
    end++;
  }

  // Only what was inserted is kept; a pure deletion leaves the field empty.
  return next.slice(start, next.length - end);
}
