export type TutorialStep = {
  target: string;
  title: string;
  description: string;
  cta: string;
  action?: 'complete';
};

export const TUTORIAL_STEPS: TutorialStep[] = [
  {
    target: 'calendar',
    title: 'Calendario P/L',
    description:
      'Il calendario è il cuore del journal: ogni giorno mostra il risultato delle tue operazioni.\n\nClicca su un giorno per aggiungere i trade con P&L, setup, note e link ai grafici. Il giorno di oggi è evidenziato e il calendario mostra gli asset che hai scelto.',
    cta: 'Avanti',
  },
  {
    target: 'trade-editor',
    title: 'Inserimento trade',
    description:
      'Qui inserisci le operazioni del giorno: puoi aggiungere uno o più trade con P&L, asset, direzione, orario, setup, note e link ai grafici.\n\nI menu di asset e setup mostrano le tue scelte e le modifiche si salvano in automatico.\n\nPer i grafici incolla un link di TradingView e premi Aggiungi. Senza link, Aggiungi apre i file del tuo PC e puoi caricare le immagini direttamente, oppure incollare uno screenshot con Ctrl+V.',
    cta: 'Avanti',
  },
  {
    target: 'workspace-tabs',
    title: 'Conti e spazi di lavoro',
    description:
      'Gli spazi di lavoro tengono separate operatività e analisi.\n\nDal selettore crei conti e sessioni Backtest, con una nota facoltativa per obiettivi e regole.\n\nOgni spazio ha i suoi trade, il suo calendario e le sue statistiche, e può essere rinominato, modificato o esportato.',
    cta: 'Avanti',
  },
  {
    target: 'import-export-buttons',
    title: 'Dati e backup',
    description:
      'I dati del journal sono salvati nella cache del tuo browser, non su un server: se la cancelli o cambi dispositivo, li perdi. Per questo è importante fare backup regolari.\n\nExport scarica un file ZIP con i dati della pagina aperta e una cartella con le immagini caricate dal PC, senza toccare gli altri conti. Con Import scegli il file ZIP e decidi se aggiungere i dati al profilo oppure aprirli in Preview, una pagina a parte che non cambia nulla nel tuo journal.',
    cta: 'Avanti',
  },
  {
    target: 'stats-grid',
    title: 'Statistiche principali',
    description:
      'Sopra al calendario trovi il riepilogo delle tue performance: P&L netto, win rate, aspettativa per trade (con media win e media loss) e profit factor, sempre a colpo d’occhio.',
    cta: 'Avanti',
  },
  {
    target: 'detailed-stats-equity',
    title: 'Trade log ed Equity',
    description:
      'Sotto al calendario trovi il Trade log con le tue ultime operazioni: apri un trade per vederne il dettaglio.\n\nInsieme alla curva Equity ti mostra come sta andando il journal nel tempo.',
    cta: 'Avanti',
  },
  {
    target: 'analysis-section',
    title: 'Reports',
    description:
      'La sezione Reports (nella barra laterale) raccoglie grafici e dati sul tuo journal, filtrabili per i tuoi asset e setup.\n\nLa pagina scorrerà per mostrarti distribuzioni, statistiche mensili, Execution Map e Trade Log.\n\nClicca sui grafici per vedere le operazioni collegate a ogni dato.',
    cta: 'Avanti',
  },
  {
    target: 'progress-tab',
    title: 'Progress Tracker',
    description:
      'Il Progress Tracker misura la tua costanza: ogni giorno in cui inserisci un trade o un caso studio si colora di verde, e la serie ti dice quanti giorni di fila sei stato presente.\n\nOgni conto ha il suo Progress Tracker. Clicca un giorno per aprirlo, scrivere l’analisi e vedere i trade di quella giornata.',
    cta: 'Avanti',
  },
  {
    target: 'news-tab',
    title: 'News',
    description:
      'La sezione News è un calendario economico: ti mostra le notizie della settimana con orario e impatto, così sai quando il mercato può muoversi con più forza.\n\nPuoi filtrarle per impatto e per valuta e aggiornarle quando vuoi.\n\nInoltre i Bank Holiday vengono segnati in automatico all’interno del calendario, puoi modificare questa scelta nelle impostazioni.',
    cta: 'Avanti',
  },
  {
    target: 'profile-button',
    title: 'Profilo trader',
    description:
      'Il profilo raccoglie la tua identità e i tuoi progressi.\n\nNella scheda Profilo cambi nome e foto, vedi livello, rank e XP e, con il pulsante Share, crei la card del tuo profilo da condividere. Anche ogni trade ha la sua card Share.',
    cta: 'Avanti',
  },
  {
    target: 'profile-button',
    title: 'Le tue impostazioni',
    description:
      'Nella scheda Impostazioni del profilo modifichi quando vuoi gli asset, i setup e le finestre operative scelti all’inizio: menu, analisi e calendario si aggiornano di conseguenza.\n\nNella scheda Dati puoi esportare tutti i tuoi journal.',
    cta: 'Avanti',
  },
  {
    target: 'help-button',
    title: 'Help',
    description:
      'In Help trovi la guida rapida, le novità degli aggiornamenti e il pulsante per rivedere questo tutorial quando vuoi.\n\nOra puoi chiudere il tutorial ed esplorare l’app con calma: i dati che vedi sono demo e spariranno.',
    cta: 'Fine',
    action: 'complete',
  },
];
