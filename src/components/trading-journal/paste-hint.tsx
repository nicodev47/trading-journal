import { useEffect, useRef, useState } from 'react';
import { Button } from '@/components/ui/button';

const PASTE_HINT_KEY = 'eclipsejournal-paste-hint-seen';

/** TEST: while true the bubble shows every time. Set to false to show it only the first time. */
const ALWAYS_SHOW = false;

const readSeen = () => {
  if (ALWAYS_SHOW) return false;

  try {
    return localStorage.getItem(PASTE_HINT_KEY) === 'true';
  } catch {
    return false;
  }
};

const rememberSeen = () => {
  if (ALWAYS_SHOW) return;

  try {
    localStorage.setItem(PASTE_HINT_KEY, 'true');
  } catch {
    // Without storage the bubble simply shows again next time.
  }
};

const isMac = () => typeof navigator !== 'undefined' && /Mac|iPhone|iPad/i.test(navigator.platform);

/** The bubble pops in, then the two keys are pressed one after the other, once. It plays once, only when the bubble appears. */
const PASTE_HINT_CSS = `
@keyframes ej-hint-pop { from { opacity: 0; transform: translateY(8px) scale(0.96); } to { opacity: 1; transform: translateY(0) scale(1); } }
@keyframes ej-hint-press { 0%, 100% { transform: translateY(0) scale(1); background-color: rgba(255,255,255,0.10); } 40% { transform: translateY(2px) scale(0.94); background-color: rgba(52,210,123,0.35); } }
.ej-hint-pop { animation: ej-hint-pop 0.45s cubic-bezier(0.22, 1, 0.36, 1) both; }
.ej-hint-key { animation: ej-hint-press 0.45s ease-in-out 1 both; will-change: transform; }
@media (prefers-reduced-motion: reduce) { .ej-hint-pop, .ej-hint-key { animation: none; } }
`;

/**
 * A speech bubble above the "Aggiungi" row (it takes its own space, covers nothing) that tells the user a screenshot can also be
 * pasted (Ctrl+V). Closing it, or closing the window it lives in, counts as seen.
 */
export function PasteHint() {
  const [open, setOpen] = useState(() => !readSeen());
  const openRef = useRef(open);

  const markSeen = () => {
    openRef.current = false;
    setOpen(false);
    rememberSeen();
  };

  // Leaving the window while the bubble is up counts as having seen it. A bubble that was only on
  // screen for an instant (React remounting it) does not count.
  useEffect(() => {
    const shownAt = Date.now();

    return () => {
      if (openRef.current && Date.now() - shownAt > 800) rememberSeen();
    };
  }, []);

  if (!open) return null;

  return (
    // The row below is [180px | link | Aggiungi (about 90px)] with 8px gaps, so the middle of the link
    // field is 45px to the right of the middle of the row: the bubble is centred there (on a phone
    // the field is full width and the bubble is simply centred).
    <div className="mb-2.5 flex justify-center md:pl-[90px]">
      <style>{PASTE_HINT_CSS}</style>
      <div className="ej-hint-pop relative max-w-full">
        <div
          role="status"
          className="flex flex-wrap items-center justify-center gap-x-2.5 gap-y-2 rounded-xl border border-profit/30 bg-[#14201a] px-3.5 py-2.5 shadow-[0_8px_28px_rgba(0,0,0,0.4)]"
        >
          <p className="font-sans text-xs leading-relaxed text-foreground sm:text-sm">
            Puoi anche incollare uno screenshot con{' '}
            {/* The shortcut is drawn as keyboard keys. */}
            {(isMac() ? ['⌘', 'V'] : ['Ctrl', 'V']).map((key, index) => (
              <span key={key}>
                {index > 0 && <span className="mx-0.5 text-muted-foreground">+</span>}
                <kbd
                  style={{ animationDelay: `${0.6 + index * 0.3}s` }}
                  className="ej-hint-key inline-block rounded-md border border-white/25 border-b-2 bg-white/10 px-1.5 py-0.5 font-mono text-[11px] font-semibold leading-none text-foreground">
                  {key}
                </kbd>
              </span>
            ))}
          </p>
          <Button
            type="button"
            size="sm"
            className="h-7 rounded-full bg-profit px-3.5 text-xs font-semibold text-black hover:bg-profit/90"
            onClick={markSeen}
          >
            Ho capito
          </Button>
        </div>
        {/* The tail points down from the middle of the bubble, i.e. at the middle of the link field. */}
        <svg
          aria-hidden="true"
          width="18"
          height="10"
          viewBox="0 0 18 10"
          className="absolute left-1/2 top-full -mt-px -translate-x-1/2"
        >
          <path d="M0 0 L9 9 L18 0 Z" fill="#14201a" />
          <path d="M0.5 0 L9 8.5 L17.5 0" fill="none" stroke="rgba(52,210,123,0.3)" strokeWidth="1" />
        </svg>
      </div>
    </div>
  );
}
