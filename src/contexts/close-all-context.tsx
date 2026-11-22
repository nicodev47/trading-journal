import { createContext, useCallback, useContext, type ReactNode } from 'react';

/**
 * Windows opened from inside other windows (an image annotator inside a trade, inside a day) get
 * two ways out: the arrow closes only themselves, the X closes every window under them too.
 * Each window that can hold others registers how it closes; the X calls them all, innermost first.
 */
const CloseAllContext = createContext<(() => void) | null>(null);

export function CloseAllProvider({ onClose, children }: { onClose: () => void; children: ReactNode }) {
  const parent = useContext(CloseAllContext);
  const closeAll = useCallback(() => {
    onClose();
    parent?.();
  }, [onClose, parent]);

  return <CloseAllContext.Provider value={closeAll}>{children}</CloseAllContext.Provider>;
}

/** Closes every window this one was opened from, or null when it was opened on its own. */
export const useCloseAll = () => useContext(CloseAllContext);
