# Revisione dei journal Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans (this session implements it inline).

**Goal:** Note e annotazioni di chi guarda un journal in Preview, che tornano all'autore evidenziando i trade commentati.

**Architecture:** Tipi e funzioni pure in `src/lib/journal-review.ts` (unione dei commenti, conteggi); contesto React `ReviewContext` che dà accesso alle revisioni (modalità revisore in Preview, modalità autore nel Journal); componente annotatore SVG con coordinate relative; interfaccia nelle finestre dei trade.

**Tech Stack:** React 18 + Vite, SVG, `node --test` (`npm test`).

**Spec:** `docs/superpowers/specs/2026-11-20-journal-review-design.md`

## Global Constraints
- Testi in italiano; stile del progetto (apici singoli, 2 spazi, `cn`, componenti `Button`/`Dialog`).
- Le annotazioni usano coordinate relative (0–1) e non modificano mai l'immagine.
- Lavoro su `zella-layout`; niente su `main` senza approvazione.

## Review Focus
- Importare due volte lo stesso file non duplica note né figure.
- Un trade senza note ma con sole annotazioni risulta comunque "commentato".
- Annotare un'immagine remota che non si carica: l'annotatore avvisa invece di mostrare un riquadro vuoto.
- Nome del revisore vuoto: si usa "Revisore".
- Un file senza `reviews` (vecchio) si importa come sempre.
- Ricaricare la pagina durante la Preview non fa perdere le note.

### Task 1: Dati e funzioni pure
**Files:** Create `src/lib/journal-review.ts`; Modify `src/lib/types/trade.ts` (`reviews?: Record<string, TradeReview>` in `JournalState` e i tipi); Test `tests/journal-review.test.ts`.
**Interfaces (produce):** `mergeReviews(current, incoming): Record<string, TradeReview>`; `isReviewed(review?): boolean`; `countReviewedTrades(reviews, tradeIds?): number`; `addNote(reviews, tradeId, text, author, now?): Record<string, TradeReview>`; `setAnnotations(reviews, tradeId, imageKey, shapes, author, now?): Record<string, TradeReview>`.
- [ ] Test: `mergeReviews` unisce note per `id` e figure per `id` senza duplicati; un trade con sole figure è `isReviewed`; `addNote` rifiuta testo vuoto e usa "Revisore" senza autore; `setAnnotations` con lista vuota toglie la chiave immagine.
- [ ] Implementare; `npm test` PASS.

### Task 2: Unione all'import e salvataggio
**Files:** Modify `src/hooks/use-trades.ts` (`mergeJournalState` unisce `reviews`; `initialState` senza `reviews`), `src/lib/journal-export.ts` se serve.
- [ ] Test (in `tests/journal-review.test.ts` sulla funzione pura usata): unire `reviews` nell'import "aggiungi"; la sostituzione li porta con sé.
- [ ] Implementare e verificare con `npm test` e build.

### Task 3: Annotatore
**Files:** Create `src/components/review/image-annotator.tsx`, `src/components/review/annotation-geometry.ts`; Test `tests/annotation-geometry.test.ts`.
**Interfaces:** `toRelative(point, box): {x,y}`; `toPixels`; `nextMarkerNumber(shapes): number`; componente `ImageAnnotator({ open, onOpenChange, imageSrc, shapes, readOnly, onSave })`.
- [ ] Test sulle funzioni di geometria (clamp 0–1, numero del pallino successivo).
- [ ] Implementare strumenti matita/freccia/riquadro/testo/pallino, colori, annulla/ripeti, seleziona/cancella.

### Task 4: Contesto e interfaccia della revisione
**Files:** Create `src/contexts/review-context.tsx`, `src/components/review/review-notes.tsx`; Modify `trade-detail-dialog.tsx`, `day-editor-dialog.tsx`, `import-preview.tsx`.
**Interfaces:** `useReview(): { mode: 'reviewer'|'author'|null; reviewerName: string; getReview(tradeId); addNote(tradeId, text); saveAnnotations(tradeId, imageKey, shapes); markSeen(tradeId) } | null`.
- [ ] Preview: provider in modalità revisore con salvataggio automatico nel browser e ripristino; export con `reviews`.
- [ ] Sezione "Note del revisore" e "Annota" sulle immagini nel dettaglio trade e nell'editor del giorno (sola lettura).

### Task 5: Evidenziazione per l'autore
**Files:** Modify `src/App.tsx` (provider modalità autore dai dati del conto aperto, avviso all'import), `calendar-day.tsx`, `trade-log.tsx` (etichetta "Con note" e filtro).
- [ ] Avviso all'import con il numero dei trade commentati.
- [ ] Indicatore nel calendario e nel trade log; sezione in dettaglio/editor con note e "Vedi annotazioni".

### Task 6: Aprire il mio journal in visualizzazione
**Files:** Modify `src/App.tsx`.
- [ ] Voce per aprire il journal attuale in Preview (solo per provare) e parametro `?vista=me` che la apre all'avvio.

### Task 7: Testi e verifica
- [ ] Novità, Help; `npm test`, `npx vite build`, prova nel browser.
