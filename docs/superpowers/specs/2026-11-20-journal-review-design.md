# Revisione dei journal: note e annotazioni di chi guarda

## Obiettivo
In modalità visualizzazione (Preview) chi riceve un journal, per esempio un mentore, può scrivere note sui trade e annotare le immagini. Quando esporta e rimanda il file all'autore, i trade commentati risultano evidenziati nel Journal dell'autore.

## Perché
Rivedere a distanza il lavoro di un altro trader: oggi si può solo guardare. L'utente vuole poter commentare e disegnare sulle immagini, e che chi riceve il file veda subito dove ci sono commenti.

## Obiettivi / non obiettivi
- Sì: note per trade (più note, con autore e data); annotazioni sulle immagini (matita, freccia, riquadro, testo, pallini numerati, 5 colori, annulla/ripeti, cancella); i commenti viaggiano nel file ZIP; l'autore, importando, vede i trade commentati evidenziati e può rileggere note e annotazioni.
- No: collaborazione online in tempo reale, account, server; cattura dello schermo, ritaglio, sfocatura.
- Anti-obiettivo: perdere il lavoro del revisore. Le note e le annotazioni si salvano da sole nel browser mentre la Preview è aperta e finiscono nel file esportato.
- Il codice del repository `vorssaint-utils` (GPL-3.0, Swift) non è usato: si prendono solo le idee degli strumenti, riscritti per il web.

## Dati
- Il journal ha un campo facoltativo `reviews`: mappa `idTrade → TradeReview`.
- `TradeReview`: `{ reviewer: string; notes: ReviewNote[]; annotations: Record<imageKey, AnnotationShape[]>; updatedAt: string; seen?: boolean }`.
- `ReviewNote`: `{ id; text; author; createdAt }`.
- `AnnotationShape` con coordinate relative all'immagine (0–1), così valgono per ogni dimensione e anche per i link remoti: `pen` (punti), `arrow`, `rect`, `text`, `marker` (numero), ognuna con `id` e `color`.
- `imageKey` è l'indirizzo dell'immagine del trade (`asset://…` o il link).

## Flusso
1. Il revisore apre un file in Preview. Le note e le annotazioni vivono in memoria e si salvano nel browser (chiave per file) a ogni modifica.
2. Nella Preview, nel dettaglio di un trade e nell'editor del giorno in sola lettura, compaiono la sezione "Note del revisore" e, su ogni immagine, "Annota" che apre l'annotatore.
3. "Esporta" dalla Preview produce lo ZIP con `reviews` incluso. Il nome del revisore è il nome del suo profilo.
4. L'autore importa il file (sostituisci o aggiungi). I commenti si uniscono per id del trade; le note con lo stesso `id` non si duplicano; le figure si uniscono per `id`.
5. Evidenziazione: un'etichetta "Con note" nel trade log, un indicatore nella cella del calendario, un avviso all'import con il numero di trade commentati, e nel dettaglio/editor la sezione con note e il pulsante "Vedi annotazioni" (annotatore in sola lettura).

## Approcci considerati
1. **Commenti dentro il file ZIP, annotazioni come figure vettoriali (scelto):** semplice, senza server, funziona sui link e sulle immagini caricate, non tocca l'originale.
2. Annotazioni "cotte" nell'immagine: perdono l'originale e non funzionano sui link remoti.
3. Online con link condiviso: richiede account e server; fuori portata.

## Aperto per il costruttore
Colori e dimensioni degli strumenti, testi dei pulsanti, formato esatto del salvataggio temporaneo.
