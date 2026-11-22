'use client';

import { useState } from 'react';
import livermore from '@/assets/philosophers/livermore.png';
import livermore2 from '@/assets/philosophers/livermore2.png';
import seykota1 from '@/assets/philosophers/seykota1.png';
import seykota2 from '@/assets/philosophers/seykota2.png';
import douglas1 from '@/assets/philosophers/douglas1.png';
import douglas2 from '@/assets/philosophers/douglas2.png';
import kovner1 from '@/assets/philosophers/kovner1.png';
import kovner2 from '@/assets/philosophers/kovner2.png';
import elder1 from '@/assets/philosophers/elder1.png';
import elder2 from '@/assets/philosophers/elder2.png';
import tharp1 from '@/assets/philosophers/tharp1.png';
import tharp2 from '@/assets/philosophers/tharp2.png';
import schwartz1 from '@/assets/philosophers/schwartz1.png';
import schwartz2 from '@/assets/philosophers/schwartz2.png';
import schwager1 from '@/assets/philosophers/schwager1.png';
import schwager2 from '@/assets/philosophers/schwager2.png';
import dennis1 from '@/assets/philosophers/dennis1.png';
import dennis2 from '@/assets/philosophers/dennis2.png';
import bargh1 from '@/assets/philosophers/bargh1.png';
import bargh2 from '@/assets/philosophers/bargh2.png';
import { PortraitCanvas, type PortraitTransition } from './portrait-canvas';

interface Quote {
  theme: string;
  text: string;
  /** Key of PORTRAITS; a quote without one is shown without a portrait. */
  person?: string;
  author: string;
  source?: string;
}

// Portraits: photos redrawn as scan lines, at least two per author.
const PORTRAITS: Record<string, string[]> = {
  livermore: [livermore, livermore2],
  // Ed Seykota: two photos found online, for personal use only (no free licence).
  seykota: [seykota1, seykota2],
  // Traders below: photos found online (sites, podcasts, YouTube), no free licence: for personal use only.
  douglas: [douglas1, douglas2],
  kovner: [kovner1, kovner2],
  elder: [elder1, elder2],
  tharp: [tharp1, tharp2],
  schwartz: [schwartz1, schwartz2],
  schwager: [schwager1, schwager2],
  dennis: [dennis1, dennis2],
  bargh: [bargh1, bargh2],
};

/** TEST: author whose quote is shown first when the page opens. Set to null to start from a random one. */
const TEST_FIRST_AUTHOR: string | null = null;

// Real quotations, translated into Italian.
export const QUOTES: Quote[] = [
  { theme: 'Direzione', person: 'livermore', author: 'Jesse Livermore', source: 'Memorie di un operatore di borsa', text: 'Il mercato ha un solo lato: non è quello rialzista né quello ribassista, ma quello giusto.' },
  { theme: 'Esperienza', person: 'livermore', author: 'Jesse Livermore', source: 'Memorie di un operatore di borsa', text: 'Non c’è nulla di nuovo a Wall Street: ciò che accade oggi nel mercato è già accaduto e accadrà ancora.' },
  { theme: 'Responsabilità', person: 'seykota', author: 'Ed Seykota', source: 'Market Wizards', text: 'Che vinca o che perda, ognuno ottiene dal mercato ciò che vuole. Ad alcuni sembra piacere perdere, così vincono perdendo soldi.' },
  { theme: 'Previsione', person: 'douglas', author: 'Mark Douglas', source: 'Trading in the Zone', text: 'Non devi prevedere il mercato. Devi essere pronto a reagire.' },
  { theme: 'Errori', person: 'schwartz', author: 'Marty Schwartz', text: 'Le perdite fanno parte del trading. Il vero errore è non imparare da esse.' },
  { theme: 'Stop', person: 'kovner', author: 'Bruce Kovner', text: 'Ogni volta che entro in posizione, ho già uno stop prestabilito. So dove uscirò prima ancora di entrare.' },
  { theme: 'Mente', person: 'douglas', author: 'Mark Douglas', source: 'Trading in the Zone', text: 'La costanza che cerchi è nella tua mente, non nei mercati.' },
  { theme: 'Convinzioni', person: 'tharp', author: 'Van K. Tharp', text: 'Non fai trading sui mercati. Puoi fare trading soltanto sulle tue convinzioni riguardo ai mercati.' },
  { theme: 'Operazioni', person: 'elder', author: 'Alexander Elder', text: 'L’obiettivo di un trader di successo è eseguire le operazioni migliori. Il denaro è secondario.' },
  { theme: 'Limiti', person: 'elder', author: 'Alexander Elder', text: 'Essere un trader è un viaggio alla scoperta di sé stessi. Con il tempo affronterai tutti i tuoi limiti psicologici.' },
  { theme: 'Responsabilità', person: 'schwager', author: 'Jack D. Schwager', text: 'Vincere o perdere non cambia una cosa: sei responsabile dei tuoi risultati.' },
  { theme: 'Correttezza', person: 'dennis', author: 'Richard Dennis', text: 'Impara dai tuoi errori. Concentrati sulla correttezza di ciò che fai, non sul risultato casuale di una singola operazione.' },
  { theme: 'Paura', person: 'douglas', author: 'Mark Douglas', source: 'Trading in the Zone', text: 'Per essere costante devi imparare a pensare al trading senza essere guidato dalla paura.' },
];

interface Shown {
  quote: number;
  portrait: number;
  transition: PortraitTransition;
  count: number;
}

const randomBetween = (max: number, except: number) => {
  let next = Math.floor(Math.random() * max);

  while (max > 1 && next === except) next = Math.floor(Math.random() * max);

  return next;
};

const portraitsOf = (quote: Quote): string[] => (quote.person ? PORTRAITS[quote.person] ?? [] : []);
const imageOf = (quote: Quote, portrait: number) => portraitsOf(quote)[portrait];

function pickNext(current: Shown | null): Shown {
  // Pure on purpose: React may run this twice (strict mode), so it must not change anything outside.
  const shownImage = current ? imageOf(QUOTES[current.quote], current.portrait) : null;
  const testIndex = current ? -1 : QUOTES.findIndex(item => item.author === TEST_FIRST_AUTHOR);
  let index = testIndex >= 0 ? testIndex : randomBetween(QUOTES.length, current?.quote ?? -1);
  let portrait = 0;

  // The same picture never appears twice in a row: draw again until the next one differs (if there is one).
  for (let attempt = 0; attempt < 40; attempt++) {
    const quote = QUOTES[index];
    const portraits = portraitsOf(quote);

    portrait = portraits.length === 0 || !quote.person ? 0 : Math.floor(Math.random() * portraits.length);

    if (!shownImage || portraits.length === 0 || portraits[portrait] !== shownImage) break;

    index = randomBetween(QUOTES.length, index);
  }

  const quote = QUOTES[index];
  const before = current ? QUOTES[current.quote] : null;
  const samePerson = Boolean(before?.person) && before?.person === quote.person;

  return { quote: index, portrait, transition: samePerson ? 'sweep' : 'rows', count: (current?.count ?? 0) + 1 };
}

/** A line from a philosopher (with a portrait) or about trading; click anywhere on it for another one. */
export function MotivationZone() {
  const [shown, setShown] = useState<Shown>(() => pickNext(null));
  const quote = QUOTES[shown.quote];
  const portrait = portraitsOf(quote)[shown.portrait];

  return (
    <section className="flex flex-col gap-4">
      <div className="flex items-center justify-center gap-4">
        <span className="h-px w-8 bg-border sm:w-16" />
        <h2 className="font-mono text-[11px] font-medium uppercase tracking-[0.3em] text-muted-foreground">
          Trova la tua motivazione
        </h2>
        <span className="h-px w-8 bg-border sm:w-16" />
      </div>

      <button
        type="button"
        onClick={() => setShown(current => pickNext(current))}
        className="group relative flex w-full cursor-pointer flex-col-reverse items-start justify-center gap-8 overflow-hidden rounded-2xl border border-border bg-card px-6 py-8 text-left transition-colors sm:min-h-[22rem] sm:flex-row sm:items-center sm:gap-24 sm:px-10 sm:py-12"
      >
        <div
          key={shown.count}
          className="flex w-full max-w-[26rem] flex-col gap-6 animate-in fade-in-0 duration-500 ease-out"
        >
          <span className="font-sans text-xs text-muted-foreground">{quote.theme}.</span>
          <p className="font-sans text-xl font-normal leading-snug text-foreground sm:text-[2rem]">{quote.text}</p>
          <span className="font-mono text-[10.5px] uppercase tracking-[0.14em] text-muted-foreground/80">
            {quote.source ? `${quote.author} · ${quote.source}` : quote.author}
          </span>
        </div>

        {portrait && (
          <PortraitCanvas
            src={portrait}
            alt={quote.author}
            transition={shown.transition}
            className="h-44 w-auto shrink-0 select-none opacity-90 sm:h-60"
          />
        )}
      </button>
    </section>
  );
}
