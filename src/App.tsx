import { AuthorReviewProvider } from '@/contexts/review-context';
import { useState, useCallback, useEffect, useRef } from 'react';
import { TradingCalendar } from '@/components/trading-journal/trading-calendar';
import { StatsGrid } from '@/components/trading-journal/stats-grid';
import { EquityCurve } from '@/components/trading-journal/equity-curve';
import { MonthlyAnalysis } from '@/components/trading-journal/monthly-analysis';
import { DayEditorDialog } from '@/components/trading-journal/day-editor-dialog';
import { TradeDetailDialog } from '@/components/trading-journal/trade-detail-dialog';
import { TradeGroupDetailDialog } from '@/components/trading-journal/trade-group-detail-dialog';
import { WeeklyPlanDialog, type WeeklyPlanData } from '@/components/trading-journal/weekly-plan-dialog';
import { ImportExportDialog } from '@/components/trading-journal/import-export-dialog';
import {
  useJournalWorkspaces,
  useTrades,
  hasStoredWorkspaceContent,
  type JournalWorkspace,
} from '@/hooks/use-trades';
import { Toaster } from '@/components/ui/sonner';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import type { JournalState, Trade } from '@/lib/types/trade';
import { ProfileDialog } from '@/components/trading-journal/profile-dialog';
import { toast } from 'sonner';
import { StreamerModeProvider } from '@/contexts/streamer-mode-context';
import { PreferencesProvider, usePreferences } from '@/contexts/preferences-context';
import { OnboardingScreen } from '@/components/onboarding/onboarding-screen';
import { useStreamerMode } from '@/contexts/streamer-mode-context';
import { WhatsNewDialog } from '@/components/trading-journal/whats-new-dialog';
import { Download, RotateCcw } from 'lucide-react';
import {
  getDefaultExportBaseName,
  getGuidedExportBaseName,
  normalizeExportName,
  normalizeExportFileName,
} from '@/lib/export-filename';
import { extractImportedPreferences, planPreferencesImport } from '@/lib/import-preferences';
import { AppShell, type AppView } from '@/components/shell/app-shell';
import { TradeLog } from '@/components/trading-journal/trade-log';
import { NewsPage } from '@/components/news/news-page';
import { ProgressTrackerPage } from '@/components/progress/progress-tracker-page';
import { StrategiesPage } from '@/components/trading-journal/strategies-page';
import { readProgressJournal, useProgressJournal } from '@/hooks/use-progress-journal';
import { ImportPreview, previewLeaveGuard } from '@/components/trading-journal/import-preview';
import { downloadJournalArchive } from '@/lib/journal-download';
import { createFullBackupExportData, extractSenderProfile, parseJournalExport } from '@/lib/journal-export';
import {
  getBackupBaseline,
  setBackupBaseline,
  shouldRemindBackup,
} from '@/lib/backup-reminder';
import { TutorialTour } from '@/components/trading-journal/tutorial/tutorial-tour';
import { TutorialWelcomeDialog } from '@/components/trading-journal/tutorial/tutorial-welcome-dialog';
import { TUTORIAL_STEPS } from '@/components/trading-journal/tutorial/tutorial-steps';
import {
  createTutorialTrades,
  getTutorialDemoDateKey,
  isValidTutorialTradeSet,
  TUTORIAL_SEEN_KEY,
} from '@/components/trading-journal/tutorial/tutorial-constants';
import { hasWorkspaceContent } from '@/lib/workspace-content';
import {
  createWorkspaceExportData,
  extractProgressJournal,
  getAppendImportTargetMonth,
} from '@/lib/journal-export';

const UPDATE_BANNER_KEY =
  'dismissedUpdateBanner_eclipsejournal_v13';
const BACKTEST_STORAGE_KEY = 'eclipse-trading-journal-data-backtest';

type TradeGroupDialogState = {
  title: string;
  subtitle?: string;
  trades: Trade[];
};

const getValidDate = (value: unknown) => {
  if (typeof value !== 'string' || !value.trim()) return null;

  const date = new Date(value);

  return Number.isNaN(date.getTime()) ? null : date;
};

const getEarliestImportedTradeMonth = (jsonString: string) => {
  try {
    const data = JSON.parse(jsonString) as Record<string, unknown>;

    if (!Array.isArray(data.trades)) return null;

    const earliestDate = data.trades.reduce<Date | null>((earliest, item) => {
      if (!item || typeof item !== 'object') return earliest;

      const trade = item as Record<string, unknown>;
      const validDates = [
        getValidDate(trade.exitDate),
        getValidDate(trade.entryDate),
      ].filter((date): date is Date => Boolean(date));

      validDates.forEach((date) => {
        if (!earliest || date.getTime() < earliest.getTime()) {
          earliest = date;
        }
      });

      return earliest;
    }, null);

    if (!earliestDate) return null;

    return new Date(earliestDate.getFullYear(), earliestDate.getMonth(), 1);
  } catch {
    return null;
  }
};

const getLatestTradeMonth = (trades: Trade[]) => {
  const latestDate = trades.reduce<Date | null>((latest, trade) => {
    const validDates = [
      getValidDate(trade.exitDate),
      getValidDate(trade.entryDate),
    ].filter((date): date is Date => Boolean(date));

    validDates.forEach((date) => {
      if (!latest || date.getTime() > latest.getTime()) {
        latest = date;
      }
    });

    return latest;
  }, null);

  if (!latestDate) return null;

  return new Date(latestDate.getFullYear(), latestDate.getMonth(), 1);
};

const getWorkspaceNavigationTargetMonth = (
  workspace: JournalWorkspace,
  trades: Trade[]
) => {
  if (workspace === 'personal') {
    return new Date();
  }

  if (workspace === 'backtest' || workspace === 'student') {
    return getLatestTradeMonth(trades);
  }

  if (workspace.startsWith('backtest-')) {
    return getLatestTradeMonth(trades);
  }

  if (workspace.startsWith('preview-')) {
    return getLatestTradeMonth(trades);
  }

  return null;
};

const getBacktestHasData = () => {
  try {
    const raw = localStorage.getItem(BACKTEST_STORAGE_KEY);

    if (!raw) return false;

    const data = JSON.parse(raw) as Record<string, unknown>;

    return (
      (Array.isArray(data.trades) && data.trades.length > 0) ||
      (Array.isArray(data.strategies) && data.strategies.length > 0) ||
      (Array.isArray(data.weeklyPlans) && data.weeklyPlans.length > 0) ||
      (Array.isArray(data.customTags) && data.customTags.length > 0) ||
      (Array.isArray(data.nonExecutedDays) && data.nonExecutedDays.length > 0) ||
      (Array.isArray(data.missedTrades) && data.missedTrades.length > 0)
    );
  } catch {
    return false;
  }
};

const getBacktestHasTrades = () => {
  try {
    const raw = localStorage.getItem(BACKTEST_STORAGE_KEY);

    if (!raw) return false;

    const data = JSON.parse(raw) as Record<string, unknown>;

    return Array.isArray(data.trades) && data.trades.length > 0;
  } catch {
    return false;
  }
};

function AppContent() {
 const { streamerMode, showReviews } = useStreamerMode();
 const { preferences, justCompletedOnboarding, updatePreferences } = usePreferences();
 const {
   workspaces,
   maxCustomWorkspaces,
   createWorkspace,
   createWorkspaces,
   updateWorkspace,
   deleteWorkspace,
 } = useJournalWorkspaces();
 const [activeWorkspace, setActiveWorkspace] = useState<JournalWorkspace>('personal');
const [activeView, setActiveView] = useState<AppView>('calendar');
const [isHelpOpen, setIsHelpOpen] = useState(false);
const [isWhatsNewOpen, setIsWhatsNewOpen] = useState(false);
const [isUpdateBannerVisible, setIsUpdateBannerVisible] = useState(() => {
  try {
    return localStorage.getItem(UPDATE_BANNER_KEY) !== 'true';
  } catch {
    return true;
  }
});
const [isProfileOpen, setIsProfileOpen] = useState(false);
const [isResetPreviewConfirmOpen, setIsResetPreviewConfirmOpen] = useState(false);
const [isBacktestResetDialogOpen, setIsBacktestResetDialogOpen] = useState(false);
const [backtestHasData, setBacktestHasData] = useState(() => getBacktestHasData());
const [backtestHasTrades, setBacktestHasTrades] = useState(() => getBacktestHasTrades());
const [personalProfileTrades, setPersonalProfileTrades] = useState<Trade[]>([]);
const [privacyMode, setPrivacyMode] = useState(false);
const [selectedTrade, setSelectedTrade] = useState<Trade | null>(null);
const [tradeGroupDialog, setTradeGroupDialog] = useState<TradeGroupDialogState | null>(null);
const [isTradeGroupOpen, setIsTradeGroupOpen] = useState(false);
const [returnToTradeGroup, setReturnToTradeGroup] = useState(false);
const [isTutorialWelcomeOpen, setIsTutorialWelcomeOpen] = useState(() => {
  if (justCompletedOnboarding) return false;

  try {
    return localStorage.getItem(TUTORIAL_SEEN_KEY) !== 'true';
  } catch {
    return true;
  }
});
const [isTutorialActive, setIsTutorialActive] = useState(false);
const [tutorialStepIndex, setTutorialStepIndex] = useState(0);
const [tutorialTrades, setTutorialTrades] = useState<Trade[]>([]);
const [importTargetMonth, setImportTargetMonth] = useState<Date | null>(null);
const [importPreview, setImportPreview] = useState<{ data: string; fileName: string } | null>(null);
const tutorialDemoDateKey = getTutorialDemoDateKey();

  useEffect(() => {
    if (!isHelpOpen) return;

    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';

    return () => {
      document.body.style.overflow = previousOverflow;
    };
  }, [isHelpOpen]);

  const progress = useProgressJournal(activeWorkspace);
  // Who is exporting: shown to whoever opens the file in the import preview.
  const exportProfile = {
    name: preferences.name,
    photo: preferences.photo,
    assets: preferences.assets,
    setups: preferences.setups,
    windows: preferences.windows,
    emotions: preferences.emotions,
  };
  // Progress Tracker of any journal: the open one is read from state, the others from storage.
  const getProgressFor = (workspace: string) =>
    workspace === activeWorkspace
      ? { dailyAnalyses: progress.dailyAnalyses, missedTrades: progress.missedTrades }
      : readProgressJournal(workspace);
  const {
    trades,
    missedTrades,
    tags,
    strategies,
    customTags,
    tagColors,
    weeklyPlans,
    isLoaded,
    addTrade,
    updateTrade,
    deleteTrade,
    addStrategy,
    removeStrategy,
    removeTag,
    addCustomTag,
    updateTagColor,
    saveWeeklyPlan,
    getWeeklyPlan,
    exportData,
    importData,
    appendImportData,
    clearAllData,
    getWorkspaceData,
    clearWorkspaceData,
    getTradesByDate,
    reviews: journalReviews,
  } = useTrades(activeWorkspace);

  const [selectedDate, setSelectedDate] = useState<string | null>(null);
  const [selectedWeek, setSelectedWeek] = useState<{ weekKey: string; weekLabel: string } | null>(null);
  const [importExportMode, setImportExportMode] = useState<'import' | 'export' | null>(null);
  const showBacktestResetButton = activeWorkspace === 'backtest' && backtestHasData;
  const previewHasContent =
    (activeWorkspace === 'student' || activeWorkspace.startsWith('preview-')) &&
    hasWorkspaceContent(getWorkspaceData(activeWorkspace));
  const showPreviewWorkspace = true;
  const visibleTrades = isTutorialActive ? tutorialTrades : trades;

  useEffect(() => {
    if (!isTutorialActive) return;

    if (!isValidTutorialTradeSet(tutorialTrades)) {
      setTutorialTrades(createTutorialTrades(preferences));
      return;
    }

    const step = TUTORIAL_STEPS[tutorialStepIndex];
    const calendarTargets = new Set([
      'calendar',
      'workspace-tabs',
      'import-export-buttons',
      'stats-grid',
      'detailed-stats-equity',
      'profile-button',
      'help-button',
    ]);

    if (step?.target === 'trade-editor') {
      setActiveView('calendar');
      setIsHelpOpen(false);
      setSelectedDate(tutorialDemoDateKey);
      return;
    }

    if (step?.target && calendarTargets.has(step.target)) {
      setActiveView('calendar');
    }

    if (step?.target === 'analysis-section') {
      setActiveView('monthly');
    }

    if (step?.target === 'progress-tab') {
      setActiveView('progress');
    }

    if (step?.target === 'news-tab') {
      setActiveView('news');
    }

    if (selectedDate) {
      setSelectedDate(null);
    }

    if (isHelpOpen) {
      setIsHelpOpen(false);
    }
  }, [
    isHelpOpen,
    isTutorialActive,
    selectedDate,
    tutorialTrades,
    tutorialDemoDateKey,
    tutorialStepIndex,
  ]);

  const markTutorialSeen = () => {
    try {
      localStorage.setItem(TUTORIAL_SEEN_KEY, 'true');
    } catch {
      // The tutorial stays dismissed for the current session.
    }
  };

  const closeTutorial = useCallback(() => {
    markTutorialSeen();
    setIsTutorialActive(false);
    setIsTutorialWelcomeOpen(false);
    setTutorialStepIndex(0);
    setTutorialTrades([]);
    setSelectedDate(null);
    setSelectedWeek(null);
    setImportExportMode(null);
    setIsProfileOpen(false);
    setIsHelpOpen(false);
  }, []);

  const handleStartTutorial = () => {
    setSelectedDate(null);
    setSelectedWeek(null);
    setImportExportMode(null);
    setIsProfileOpen(false);
    setIsHelpOpen(false);
    setTutorialTrades(createTutorialTrades(preferences));
    setTutorialStepIndex(0);
    setIsTutorialWelcomeOpen(false);
    setIsTutorialActive(true);
    setActiveView('calendar');
  };

  const autoStartedTutorial = useRef(false);

  useEffect(() => {
    if (!justCompletedOnboarding || autoStartedTutorial.current) return;

    autoStartedTutorial.current = true;
    handleStartTutorial();
  }, [justCompletedOnboarding]);

  const totalTrades = workspaces.reduce(
    (sum, workspace) => sum + getWorkspaceData(workspace.id).trades.length,
    0
  );
  const justImportedRef = useRef(false);
  const exportCurrentJournalRef = useRef<() => void>(() => {});

  // Remind about a backup after 3 new trades since the last one. Data that
  // just came from an import file counts as already backed up.
  useEffect(() => {
    if (isTutorialActive || isTutorialWelcomeOpen) return;

    if (justImportedRef.current) {
      justImportedRef.current = false;
      setBackupBaseline(totalTrades);
      return;
    }

    if (!shouldRemindBackup({ totalTrades, baseline: getBackupBaseline() })) return;

    // Small delay so the toast is not fired before the Toaster is mounted.
    const timer = window.setTimeout(() => {
      setBackupBaseline(totalTrades);
      toast.info('Ricordati di fare un backup', {
        description:
          'Hai inserito nuove operazioni dall’ultimo backup. I dati sono salvati nella cache del browser: esporta una copia per non perderli.',
        duration: 12000,
        action: { label: 'Esporta', onClick: () => exportCurrentJournalRef.current() },
      });
    }, 1500);

    return () => window.clearTimeout(timer);
  }, [totalTrades, isTutorialActive, isTutorialWelcomeOpen]);

  const handleRestartTutorial = () => {
    setIsHelpOpen(false);
    setIsTutorialActive(false);
    setTutorialTrades([]);
    setTutorialStepIndex(0);
    setIsTutorialWelcomeOpen(true);
  };

  const handleTutorialNext = () => {
    const step = TUTORIAL_STEPS[tutorialStepIndex];

    if (step?.target === 'trade-editor') {
      setSelectedDate(null);
    }

    if (step?.action === 'complete' || tutorialStepIndex >= TUTORIAL_STEPS.length - 1) {
      closeTutorial();
      return;
    }

    setTutorialStepIndex((index) => index + 1);
  };

  useEffect(() => {
    setBacktestHasData(getBacktestHasData());
    setBacktestHasTrades(getBacktestHasTrades());
  }, [activeWorkspace, trades, strategies, weeklyPlans, customTags, missedTrades]);

  const handleDayClick = (date: string) => {
    if (isTutorialActive) return;

    setSelectedDate(date);
  };

  const handleWeekPlanClick = (weekKey: string, weekLabel: string) => {
    if (isTutorialActive) return;

    setSelectedWeek({ weekKey, weekLabel });
  };

  const handleSaveDayTrades = (dayTrades: Trade[]) => {
    if (isTutorialActive) {
      setSelectedDate(null);
      return;
    }

    const existingTrades = selectedDate ? getTradesByDate(selectedDate) : [];
    existingTrades.forEach((trade) => deleteTrade(trade.id));

    dayTrades.forEach((trade) => {
      addTrade(trade);
    });

    if (activeWorkspace === 'backtest') {
      const nextTradeCount = trades.length - existingTrades.length + dayTrades.length;

      setBacktestHasData(
        nextTradeCount > 0 ||
        strategies.length > 0 ||
        weeklyPlans.length > 0 ||
        customTags.length > 0 ||
        missedTrades.length > 0
      );
      setBacktestHasTrades(nextTradeCount > 0);
    }
  };

  const handleDeleteDay = () => {
    if (isTutorialActive) {
      setSelectedDate(null);
      return;
    }

    if (selectedDate) {
      const existingTrades = getTradesByDate(selectedDate);
      existingTrades.forEach((trade) => deleteTrade(trade.id));
      setSelectedDate(null);

      if (activeWorkspace === 'backtest') {
        const nextTradeCount = trades.length - existingTrades.length;

        setBacktestHasData(
          nextTradeCount > 0 ||
          strategies.length > 0 ||
          weeklyPlans.length > 0 ||
          customTags.length > 0 ||
          missedTrades.length > 0
        );
        setBacktestHasTrades(nextTradeCount > 0);
      }
    }
  };

  const handleCloseDayEditor = () => {
    setSelectedDate(null);
  };

  const handleSaveWeeklyPlan = useCallback((data: WeeklyPlanData) => {
    saveWeeklyPlan({
      weekKey: data.weekKey,
      approach: data.approach,
      calendarScreenshots: data.calendarScreenshots,
      notes: data.notes,
    });

    if (activeWorkspace === 'backtest') {
      setBacktestHasData(true);
    }
  }, [activeWorkspace, saveWeeklyPlan]);

  const handleWorkspaceChange = (workspace: JournalWorkspace) => {
    const targetMonth = getWorkspaceNavigationTargetMonth(
      workspace,
      getWorkspaceData(workspace).trades
    );

    setSelectedDate(null);
    setSelectedWeek(null);
    setImportExportMode(null);
    setIsResetPreviewConfirmOpen(false);
    setIsBacktestResetDialogOpen(false);
    setBacktestHasData(getBacktestHasData());
    setBacktestHasTrades(getBacktestHasTrades());
    setImportTargetMonth(targetMonth);
    setActiveWorkspace(workspace);
  };

  const getWorkspaceExportData = useCallback((workspace: JournalWorkspace) => {
    return createWorkspaceExportData(workspace, getWorkspaceData(workspace), new Date(), undefined, getProgressFor(workspace), exportProfile);
  }, [getWorkspaceData, progress.dailyAnalyses, progress.missedTrades, activeWorkspace, preferences]);

  // Opening the address with ?vista=me shows the open journal in Preview (review mode), to try it on your own data.
  const openedOwnViewRef = useRef(false);

  useEffect(() => {
    if (!isLoaded || openedOwnViewRef.current) return;

    if (new URLSearchParams(window.location.search).get('vista') !== 'me') return;

    openedOwnViewRef.current = true;
    window.history.replaceState(null, '', window.location.pathname);
    setImportPreview({
      data: getWorkspaceExportData(activeWorkspace),
      fileName: 'Il mio journal · modalità revisione',
    });
  }, [isLoaded, activeWorkspace, getWorkspaceExportData]);

  // Used by the backup reminder: downloads the open journal as a ZIP file (data + images).
  exportCurrentJournalRef.current = () => {
    void downloadJournalArchive(
      getWorkspaceExportData(activeWorkspace),
      `${getGuidedExportBaseName(activeWorkspace)}.zip`
    )
      .then(() => {
        setBackupBaseline(totalTrades);
        toast.success('Journal esportato');
      })
      .catch(() => toast.error('Esportazione non riuscita'));
  };

  const getWorkspaceHasImportData = useCallback((workspace: JournalWorkspace) => {
    return hasWorkspaceContent(getWorkspaceData(workspace));
  }, [getWorkspaceData]);

  const completeImportNavigation = (
    data: string,
    workspace: JournalWorkspace
  ) => {
    if (workspace === 'backtest') {
      setBacktestHasData(getBacktestHasData());
      setBacktestHasTrades(getBacktestHasTrades());
    }

    if (workspace === 'student' && !hasStoredWorkspaceContent('student')) {
      if (activeWorkspace === 'student') {
        handleWorkspaceChange('personal');
        setActiveView('calendar');
        setImportTargetMonth(new Date());
      }
      return;
    }

    handleWorkspaceChange(workspace);
    setActiveView('calendar');
    setImportTargetMonth(getEarliestImportedTradeMonth(data));
  };

  // Empty journal + file with a profile: restore it (new device). Otherwise keep
  // the user's profile and only add the assets/setups the imported trades use.
  const adoptImportedPreferences = (
    data: string,
    emptyBeforeImport = !workspaces.some(workspace =>
      hasWorkspaceContent(getWorkspaceData(workspace.id))
    )
  ) => {
    const journalIsEmpty = emptyBeforeImport;
    const plan = planPreferencesImport(preferences, data, journalIsEmpty);

    if (Object.keys(plan.patch).length === 0) return;

    updatePreferences(plan.patch);

    if (plan.restored) {
      toast.info('Profilo e preferenze ripristinati dal file');
      return;
    }

    toast.info('Preferenze aggiornate con i dati importati', {
      description: [
        plan.addedAssets.length ? `Asset: ${plan.addedAssets.join(', ')}` : '',
        plan.addedSetups.length ? `Setup: ${plan.addedSetups.join(', ')}` : '',
        plan.addedEmotions?.length
          ? `Emozioni: ${plan.addedEmotions.map(value => value.slice('custom:'.length)).join(', ')}`
          : '',
      ]
        .filter(Boolean)
        .join(' · '),
    });
  };

  // Progress Tracker entries in a journal file: added to the ones already there.
  const adoptImportedProgress = (data: string, workspace: JournalWorkspace) => {
    const incoming = extractProgressJournal(data);

    if (incoming) progress.importJournalFor(workspace, incoming);
  };

  const handleImportData = (data: string, workspace: JournalWorkspace) => {
    const success = importData(data, workspace);

    if (success) {
      justImportedRef.current = true;
      window.setTimeout(() => { justImportedRef.current = false; }, 1500);
      adoptImportedPreferences(data);
      adoptImportedProgress(data, workspace);
      completeImportNavigation(data, workspace);
    }

    return success;
  };

  const handleAppendImportData = (data: string, workspace: JournalWorkspace) => {
    const targetMonth = getAppendImportTargetMonth(
      data,
      getWorkspaceData(workspace).trades
    );
    const success = appendImportData(data, workspace);

    if (success) {
      justImportedRef.current = true;
      window.setTimeout(() => { justImportedRef.current = false; }, 1500);
      adoptImportedPreferences(data);
      adoptImportedProgress(data, workspace);
      completeImportNavigation(data, workspace);
      setImportTargetMonth(targetMonth);
    }

    return success;
  };

  // Restores every journal of a full backup file in one go. Journals that do not
  // exist yet (custom accounts, Backtest sessions) are created first.
  const handleImportFullBackup = (data: string, mode: 'replace' | 'append') => {
    const parsed = parseJournalExport(data);

    if (parsed?.kind !== 'full-backup') return false;

    const journalIsEmpty = !workspaces.some(workspace =>
      hasWorkspaceContent(getWorkspaceData(workspace.id))
    );
    const entries = Object.entries(parsed.data.workspaces) as [JournalWorkspace, JournalState][];
    const existingIds = new Set<string>(workspaces.map(workspace => workspace.id));
    const metaOf = (id: string) =>
      parsed.data.workspaceOptions.find(option => option.id === id);
    const isCustomId = (id: string) => /^(custom|backtest|preview)-\d+-/.test(id);
    // A custom journal already present under the same name receives the data.
    const sameNameIds = new Map<string, JournalWorkspace>();

    entries.forEach(([id]) => {
      if (existingIds.has(id) || !isCustomId(id)) return;

      const name = metaOf(id)?.name.trim().toLowerCase();
      const match = workspaces.find(
        workspace =>
          workspace.name.trim().toLowerCase() === name &&
          (workspace.group ?? 'account') === (metaOf(id)?.group ?? 'account')
      );

      if (match) sameNameIds.set(id, match.id);
    });

    const missing = entries.filter(
      ([id]) => !existingIds.has(id) && isCustomId(id) && !sameNameIds.has(id)
    );
    const createdWorkspaces = createWorkspaces(
      missing.map(([id]) => ({
        name: metaOf(id)?.name ?? '',
        group: metaOf(id)?.group,
        notes: metaOf(id)?.notes,
      }))
    );
    const createdIds = new Map<string, JournalWorkspace>(sameNameIds);

    missing.forEach(([id], index) => {
      const created = createdWorkspaces[index];

      if (created) createdIds.set(id, created.id);
    });

    const idMap = new Map<string, string>();
    let restored: JournalWorkspace | null = null;
    let restoredCount = 0;
    const skipped: string[] = [];

    entries.forEach(([id, state]) => {
      const target = existingIds.has(id) ? id : createdIds.get(id);

      if (!target) {
        skipped.push(metaOf(id)?.name ?? id);
        return;
      }

      idMap.set(id, target);

      const json = JSON.stringify(state);
      const ok = mode === 'replace' ? importData(json, target) : appendImportData(json, target);

      if (ok) {
        restoredCount += 1;
        restored ??= target;
      } else {
        skipped.push(metaOf(id)?.name ?? id);
      }
    });

    if (restoredCount === 0) return false;

    // Each journal gets its own Progress Tracker; the one of older backups goes to Personale.
    Object.entries(parsed.data.progressJournals ?? {}).forEach(([id, data]) => {
      const target = idMap.get(id);

      if (target) progress.importJournalFor(target, data);
    });

    if (parsed.data.progressJournal) {
      progress.importJournalFor(idMap.get('personal') ?? 'personal', parsed.data.progressJournal);
    }

    const allTrades = entries.flatMap(([, state]) => state.trades);

    justImportedRef.current = true;
    window.setTimeout(() => { justImportedRef.current = false; }, 1500);
    adoptImportedPreferences(JSON.stringify({ trades: allTrades }), journalIsEmpty);

    if (skipped.length > 0) {
      toast.warning(`Non importati: ${skipped.join(', ')}`);
    }

    toast.success(
      restoredCount === 1 ? '1 journal importato' : `${restoredCount} journal importati`
    );
    completeImportNavigation(
      JSON.stringify({ trades: allTrades }),
      existingIds.has(activeWorkspace) && entries.some(([id]) => id === activeWorkspace)
        ? activeWorkspace
        : (restored as JournalWorkspace | null) ?? activeWorkspace
    );

    return true;
  };

  const handleResetStudentJournal = () => {
    if (
      activeWorkspace !== 'student' &&
      !activeWorkspace.startsWith('preview-')
    ) return;

    setIsResetPreviewConfirmOpen(true);
  };

  const confirmResetPreview = () => {
    if (
      activeWorkspace !== 'student' &&
      !activeWorkspace.startsWith('preview-')
    ) {
      setIsResetPreviewConfirmOpen(false);
      return;
    }

    setSelectedDate(null);
    setSelectedWeek(null);
    setImportExportMode(null);
    clearWorkspaceData(activeWorkspace);
    setIsResetPreviewConfirmOpen(false);
    setActiveView('calendar');
    setImportTargetMonth(new Date());
    setActiveWorkspace('personal');
  };

  const handleResetBacktestJournal = () => {
    if (activeWorkspace !== 'backtest') return;

    setSelectedDate(null);
    setSelectedWeek(null);
    setImportExportMode(null);
    clearAllData();
    setBacktestHasData(false);
    setBacktestHasTrades(false);
    setIsBacktestResetDialogOpen(false);
  };

  const handleBackupAndResetBacktest = () => {
    if (activeWorkspace !== 'backtest') return;

    const backtestData = getWorkspaceData('backtest');
    const backupData = JSON.stringify(backtestData, null, 2);
    const backupBaseName = getDefaultExportBaseName(
      'backtest',
      backtestData.trades
    );

    // The journal is cleared only once the backup file has been created.
    void downloadJournalArchive(
      backupData,
      normalizeExportFileName(backupBaseName, backupBaseName, 'zip')
    )
      .then(handleResetBacktestJournal)
      .catch(() => toast.error('Backup non riuscito: il journal non è stato azzerato'));
  };

  const handleOpenProfile = () => {
    setPersonalProfileTrades(
      isTutorialActive ? tutorialTrades : getWorkspaceData('personal').trades
    );
    setIsProfileOpen(true);
  };

  const handleExportAllJournals = () => {
    const included = workspaces.filter(workspace =>
      hasWorkspaceContent(getWorkspaceData(workspace.id))
    );

    if (included.length === 0) {
      toast.info('Non ci sono dati da esportare');
      return;
    }

    const journals = Object.fromEntries(
      included.map(workspace => {
        // Profile data left over from older versions is never exported.
        const { preferences: _preferences, ...journal } = getWorkspaceData(
          workspace.id
        ) as JournalState & { preferences?: unknown };

        return [workspace.id, journal];
      })
    );
    const backupData = createFullBackupExportData(journals, included, new Date(), Object.fromEntries(
      included.map(workspace => [workspace.id, getProgressFor(workspace.id)])
    ), exportProfile);

    void downloadJournalArchive(backupData, `${getGuidedExportBaseName('full-backup')}.zip`)
      .then(() => {
        setBackupBaseline(totalTrades);
        toast.success('Tutti i journal sono stati esportati');
      })
      .catch(() => toast.error('Esportazione non riuscita'));
  };

  const handleClearAllJournals = () => {
    workspaces.forEach((workspace) => clearWorkspaceData(workspace.id));
    setPersonalProfileTrades([]);
    setBacktestHasData(false);
    setBacktestHasTrades(false);
    setSelectedDate(null);
    setSelectedWeek(null);
    setImportExportMode(null);
    setActiveView('calendar');
    setImportTargetMonth(new Date());
    setActiveWorkspace('personal');
    toast.success('Tutti i dati dei journal sono stati eliminati');
  };

  const handleBackupWorkspace = (workspace: JournalWorkspace) => {
    const workspaceData = getWorkspaceData(workspace);
    const workspaceName = workspaces.find((item) => item.id === workspace)?.name;
    const backupData = createWorkspaceExportData(workspace, workspaceData, new Date(), undefined, getProgressFor(workspace), exportProfile);
    const backupBaseName = getDefaultExportBaseName(
      workspace,
      workspaceData.trades,
      workspaceName
    );

    void downloadJournalArchive(
      backupData,
      normalizeExportFileName(backupBaseName, backupBaseName, 'zip')
    )
      .then(() => toast.success(`Backup di ${workspaceName ?? 'conto'} scaricato`))
      .catch(() => toast.error('Backup non riuscito'));
  };

  const handleDeleteWorkspace = (workspace: JournalWorkspace) => {
    const workspaceName = workspaces.find((item) => item.id === workspace)?.name;

    clearWorkspaceData(workspace);
    const success = deleteWorkspace(workspace);

    if (!success) {
      toast.error('Impossibile eliminare il conto');
      return false;
    }

    if (workspace === 'personal') {
      setPersonalProfileTrades([]);
    }

    if (workspace === 'backtest') {
      setBacktestHasData(false);
      setBacktestHasTrades(false);
    }

    if (activeWorkspace === workspace && workspace !== 'personal' && workspace !== 'backtest') {
      handleWorkspaceChange(
        workspace.startsWith('backtest-')
          ? 'backtest'
          : workspace.startsWith('preview-')
            ? 'student'
            : 'personal'
      );
    }

    toast.success(
      workspace === 'personal' ||
      workspace === 'secondary' ||
      workspace === 'backtest' ||
      workspace === 'backtest-2' ||
      workspace === 'preview-2' ||
      workspace === 'student'
        ? `${workspaceName ?? 'Conto'} ripristinato`
        : `${workspaceName ?? 'Conto'} eliminato`
    );
    return true;
  };

  const handleDismissUpdateBanner = () => {
    setIsUpdateBannerVisible(false);

    try {
      localStorage.setItem(UPDATE_BANNER_KEY, 'true');
    } catch {
      // The banner remains dismissed for the current session.
    }
  };

  const handleOpenTradeGroup = (payload: TradeGroupDialogState) => {
    if (payload.trades.length === 0) return;

    setTradeGroupDialog(payload);
    setIsTradeGroupOpen(true);
    setReturnToTradeGroup(false);
  };

  const handleOpenWhatsNewFromHelp = () => {
    setIsHelpOpen(false);
    setIsWhatsNewOpen(true);
  };

  if (!isLoaded) {
    return (
      <div className="flex h-screen items-center justify-center bg-background">
        <div className="font-sans tabular-nums text-sm text-muted-foreground">Caricamento...</div>
      </div>
    );
  }

  const bannerNode = isUpdateBannerVisible ? (
        <div className="border-b border-border bg-white/[0.03]">
          <div className="relative grid min-h-11 w-full items-center gap-x-3 gap-y-1.5 px-6 py-2 sm:grid-cols-[1fr_auto_1fr]">
            <div className="hidden sm:block" aria-hidden="true" />
            <div className="min-w-0 text-center">
              <p className="font-sans text-xs font-semibold text-foreground sm:text-sm">
                EclipseJournal v1.3 è disponibile!
              </p>
              <p className="font-sans text-[11px] text-muted-foreground">
                Revisione più comoda, onboarding guidato, bank holiday aggiornati ogni settimana e Progress Tracker per anno.
              </p>
            </div>
            <div className="flex items-center justify-center gap-1.5 sm:justify-start">
              <button
                type="button"
                onClick={() => setIsWhatsNewOpen(true)}
                className="shrink-0 rounded-full bg-[#0a84ff] px-3.5 py-1.5 font-sans text-xs font-medium text-white transition hover:bg-[#0a84ff]/90"
              >
                Visualizza novità
              </button>
              <button
                type="button"
                onClick={handleDismissUpdateBanner}
                className="flex size-7 shrink-0 items-center justify-center rounded-full text-sm leading-none text-muted-foreground transition hover:bg-white/10 hover:text-white"
                aria-label="Chiudi annuncio aggiornamento"
              >
                ×
              </button>
            </div>
          </div>
        </div>
  ) : null;

  return (
    // "Visualizza annotazioni" off: no notes and no drawings anywhere, the images look as they were sent.
    <AuthorReviewProvider reviews={showReviews ? journalReviews : undefined}>
      <AppShell
        banner={bannerNode}
        activeView={activeView}
        activeWorkspace={activeWorkspace}
        workspaces={workspaces}
        showPreviewWorkspace={showPreviewWorkspace}
        maxCustomWorkspaces={maxCustomWorkspaces}
        onWorkspaceChange={(workspace) => {
          const leave = () => {
            setImportPreview(null);
            handleWorkspaceChange(workspace);
          };

          if (importPreview && previewLeaveGuard.current) previewLeaveGuard.current(leave);
          else leave();
        }}
        previewLabel={
          importPreview
            ? extractSenderProfile(importPreview.data)?.name || importPreview.fileName
            : undefined
        }
        onExitPreview={() => (previewLeaveGuard.current ? previewLeaveGuard.current(() => setImportPreview(null)) : setImportPreview(null))}
        legacyPreviewWorkspaceIds={workspaces
          .filter(
            workspace =>
              workspace.group === 'preview' &&
              hasWorkspaceContent(getWorkspaceData(workspace.id))
          )
          .map(workspace => workspace.id)}
        onCreateWorkspace={createWorkspace}
        onUpdateWorkspace={updateWorkspace}
        onBackupWorkspace={handleBackupWorkspace}
        onDeleteWorkspace={handleDeleteWorkspace}
        pinnedForTutorial={
          isTutorialActive &&
          TUTORIAL_STEPS[tutorialStepIndex]?.target === 'analysis-section'
        }
        onViewChange={(view) => {
          setActiveView(view);
        }}
        onHelpClick={() => setIsHelpOpen(true)}
        onProfileClick={handleOpenProfile}
      >

      {importPreview ? (
        <ImportPreview
          key={`${importPreview.fileName}-${importPreview.data.length}`}
          data={importPreview.data}
          fileName={importPreview.fileName}
          view={
            activeView === 'monthly' || activeView === 'progress' || activeView === 'news'
              ? activeView
              : 'calendar'
          }
          onClose={() => setImportPreview(null)}
        />
      ) : (
      <main className="mx-auto w-full max-w-[1280px] flex-1 overflow-x-hidden px-3.5 py-3 sm:px-8 sm:py-6 lg:px-12 xl:px-16">
        {activeView === 'calendar' ? (
          <>
          <>
  <StatsGrid trades={visibleTrades} />

  <TradingCalendar
    trades={visibleTrades}
    navigationTrades={isTutorialActive ? [] : trades}
    weeklyPlans={isTutorialActive ? [] : weeklyPlans}
    activeWorkspace={activeWorkspace}
    showPreviewWorkspace={previewHasContent}
    showResetButton={!isTutorialActive && showBacktestResetButton}
    onResetStudentJournal={handleResetStudentJournal}
    onResetBacktestJournal={() => setIsBacktestResetDialogOpen(true)}
    onDayClick={handleDayClick}
    onWeekPlanClick={handleWeekPlanClick}
    onImport={() => {
      if (!isTutorialActive) setImportExportMode('import');
    }}
    onExport={() => {
      if (!isTutorialActive) setImportExportMode('export');
    }}
    importTargetMonth={importTargetMonth}
    tutorialDemoDateKey={isTutorialActive ? tutorialDemoDateKey : undefined}
  />

  <div data-tutorial="detailed-stats-equity">
    <div data-tutorial-part="detailed-stats" className="pt-3 sm:pt-4">
      <TradeLog
        trades={visibleTrades}
        onOpenTrade={(trade) => {
          setReturnToTradeGroup(false);
          setSelectedTrade(trade);
        }}
      />
    </div>

    <div
      data-tutorial-part="equity"
      className="pb-5 pt-3 sm:pb-6 sm:pt-4"
    >
      <EquityCurve
        trades={visibleTrades}
        onOpenTradeGroup={handleOpenTradeGroup}
      />
    </div>
  </div>
</>
          </>
        ) : activeView === 'monthly' ? (
          <MonthlyAnalysis
            trades={visibleTrades}
            tagColors={tagColors}
            onUpdateTrade={updateTrade}
          />
        ) : activeView === 'strategies' ? (
          <StrategiesPage trades={visibleTrades} />
        ) : activeView === 'news' ? (
          <NewsPage />
        ) : (
          <ProgressTrackerPage
            trades={visibleTrades}
            dailyAnalyses={progress.dailyAnalyses}
            onSaveAnalysis={progress.saveDailyAnalysis}
            onDeleteAnalysis={progress.deleteDailyAnalysis}
          />
        )}
      </main>
      )}

      <footer className="border-t border-border bg-card py-4">
        <div className="mx-auto max-w-6xl px-4 text-center">
          <span className="font-sans tabular-nums text-xs text-muted-foreground">
            Powered by{' '}
            <a
              href="https://eclipsetradingclub.it"
              target="_blank"
              rel="noopener noreferrer"
              className="text-profit hover:underline"
            >
              Eclipse Trading Club
            </a>
          </span>
        </div>
      </footer>
      </AppShell>

      {selectedDate && (
        <DayEditorDialog
          isOpen={!!selectedDate}
          isTutorialMode={isTutorialActive}
          onClose={handleCloseDayEditor}
          date={selectedDate}
          existingTrades={
            isTutorialActive
              ? visibleTrades.filter(
                  (trade) =>
                    (trade.exitDate || trade.entryDate).split('T')[0] ===
                    selectedDate
                )
              : getTradesByDate(selectedDate)
          }
          onSave={handleSaveDayTrades}
          onDeleteDay={handleDeleteDay}
          strategies={strategies}
          availableStandardTags={tags}
          customTags={customTags}
          tagColors={tagColors}
          onAddStrategy={addStrategy}
          onRemoveStrategy={removeStrategy}
          onAddCustomTag={addCustomTag}
          onUpdateTagColor={updateTagColor}
          onRemoveTag={removeTag}
        />
      )}

      {selectedWeek && (
        <WeeklyPlanDialog
          isOpen={!!selectedWeek}
          onClose={() => setSelectedWeek(null)}
          weekKey={selectedWeek.weekKey}
          weekLabel={selectedWeek.weekLabel}
          initialData={getWeeklyPlan(selectedWeek.weekKey)}
          onSave={handleSaveWeeklyPlan}
        />
      )}

      <TradeDetailDialog
        trade={selectedTrade}
        streamerMode={streamerMode}
        onUpdateTrade={(id, updates) => {
          updateTrade(id, updates);
          setSelectedTrade((currentTrade) =>
            currentTrade?.id === id
              ? { ...currentTrade, ...updates }
              : currentTrade
          );
        }}
        onClose={() => {
          setSelectedTrade(null);
          setReturnToTradeGroup(false);
        }}
        showBackButton={returnToTradeGroup}
        onBack={() => {
          setSelectedTrade(null);
          if (returnToTradeGroup) {
            setIsTradeGroupOpen(true);
          }
        }}
      />
      <TradeGroupDetailDialog
        open={isTradeGroupOpen && Boolean(tradeGroupDialog)}
        onOpenChange={(open) => {
          setIsTradeGroupOpen(open);
          if (!open) setReturnToTradeGroup(false);
        }}
        title={tradeGroupDialog?.title ?? ''}
        subtitle={tradeGroupDialog?.subtitle}
        trades={tradeGroupDialog?.trades ?? []}
        onOpenTrade={(trade) => {
          setIsTradeGroupOpen(false);
          setSelectedTrade(trade);
          setReturnToTradeGroup(true);
        }}
      />

      <ImportExportDialog
        isOpen={!!importExportMode}
        onClose={() => setImportExportMode(null)}
        mode={importExportMode === 'export' ? 'export' : 'import'}
        activeWorkspace={activeWorkspace}
        workspaceOptions={workspaces}
        exportData={exportData()}
        getWorkspaceExportData={getWorkspaceExportData}
        workspaceHasData={getWorkspaceHasImportData}
        onBackupDone={() => setBackupBaseline(totalTrades)}
        onImportAll={importExportMode === 'import' ? handleImportFullBackup : undefined}
        onPreview={(data, fileName) => setImportPreview({ data, fileName })}
        onImport={importExportMode === 'import' ? handleImportData : undefined}
        onAppendImport={
          importExportMode === 'import' ? handleAppendImportData : undefined
        }
      />

      <ProfileDialog
        isOpen={isProfileOpen}
        onClose={() => setIsProfileOpen(false)}
        trades={personalProfileTrades}
        onExportAll={handleExportAllJournals}
        onClearAll={handleClearAllJournals}
      />

      <Dialog
        open={isResetPreviewConfirmOpen}
        onOpenChange={setIsResetPreviewConfirmOpen}
      >
        <DialogContent className="max-h-[92dvh] w-[calc(100vw-1.75rem)] max-w-md rounded-2xl border border-border bg-background shadow-xl">
          <DialogHeader>
            <DialogTitle className="font-sans text-lg font-semibold text-foreground">
              Reset Preview?
            </DialogTitle>
            <DialogDescription className="font-sans text-sm leading-relaxed text-muted-foreground">
              Questa azione cancellerà tutti i trade, le strategie e i piani salvati nella Preview. I dati del journal Personale e del Backtest non verranno modificati.
            </DialogDescription>
          </DialogHeader>

          <DialogFooter className="gap-2 sm:justify-end">
            <Button
              type="button"
              variant="outline"
              onClick={() => setIsResetPreviewConfirmOpen(false)}
            >
              Annulla
            </Button>
            <Button
              type="button"
              onClick={confirmResetPreview}
              className="gap-2 bg-loss text-white hover:bg-loss/90"
            >
              <RotateCcw className="size-4" />
              Reset Preview
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog
        open={isBacktestResetDialogOpen}
        onOpenChange={setIsBacktestResetDialogOpen}
      >
        <DialogContent className="max-h-[92dvh] w-[calc(100vw-1.75rem)] max-w-[520px] overflow-hidden rounded-2xl border border-border bg-card p-0">
          <DialogHeader className="border-b border-border px-4 py-3.5 sm:px-5 sm:py-4">
            <div className="flex items-start gap-3">
              <div className="flex size-10 shrink-0 items-center justify-center rounded-full border border-loss/30 bg-loss/10 text-loss">
                <RotateCcw className="size-5" />
              </div>
              <div className="min-w-0">
                <DialogTitle className="font-sans text-lg font-semibold text-foreground">
                  Reset Backtest
                </DialogTitle>
                <DialogDescription className="mt-1 font-sans text-sm text-muted-foreground">
                  Prima di resettare il Backtest ti consigliamo di esportare un backup dei tuoi dati.
                </DialogDescription>
              </div>
            </div>
          </DialogHeader>

          <div className="ej-scrollbar max-h-[calc(92dvh-9rem)] overflow-y-auto px-4 py-4 sm:px-5 sm:py-5">
            <div className="rounded-lg border border-loss/30 bg-loss/10 p-4">
              <p className="font-sans text-sm leading-relaxed text-foreground">
                Questa azione cancellerà trade, strategie e piani salvati nel Backtest.
                Il journal Personale e Preview non verranno modificati.
                Consigliato: scarica un backup prima di procedere.
              </p>
            </div>
          </div>

          <DialogFooter className="flex-col gap-2 border-t border-border bg-background/25 px-4 py-3.5 sm:flex-row sm:items-center sm:justify-between sm:px-5 sm:py-4 max-sm:[&_button]:w-full">
            <Button
              type="button"
              onClick={handleBackupAndResetBacktest}
              className="gap-2 bg-primary text-primary-foreground hover:bg-primary/90"
            >
              <Download className="size-4" />
              Scarica backup e resetta
            </Button>

            <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
              <Button
                type="button"
                variant="outline"
                onClick={() => setIsBacktestResetDialogOpen(false)}
              >
                Annulla
              </Button>
              <Button
                type="button"
                onClick={handleResetBacktestJournal}
                className="gap-2 bg-loss text-white hover:bg-loss/90"
              >
                <RotateCcw className="size-4" />
                Reset Backtest
              </Button>
            </div>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {isHelpOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 px-4 py-6"
          role="dialog"
          aria-modal="true"
          aria-labelledby="help-dialog-title"
          onMouseDown={(event) => {
            if (event.target === event.currentTarget) setIsHelpOpen(false);
          }}
        >
          <div className="ej-scrollbar max-h-[90dvh] w-full max-w-4xl overflow-y-auto overscroll-contain rounded-2xl border border-border bg-card shadow-2xl">
            <div className="sticky top-0 z-10 flex items-center justify-between gap-3 border-b border-border bg-card/95 px-4 py-3.5 backdrop-blur md:px-6 md:py-4">
              <div>
                <h2 id="help-dialog-title" className="font-sans tabular-nums text-lg font-semibold text-foreground">
                  Guida EclipseJournal
                </h2>
                <p className="mt-1 max-w-xl font-sans text-xs text-muted-foreground sm:text-sm">
                  Una guida rapida per capire conti, calendario, trade, emozioni, Progress Tracker, analisi, backup e profilo.
                </p>
              </div>

              <button
                type="button"
                onClick={() => setIsHelpOpen(false)}
                className="rounded-lg border border-border bg-background px-3 py-1.5 font-sans tabular-nums text-xs text-muted-foreground transition hover:border-highlight/50 hover:text-foreground"
              >
                Chiudi
              </button>
            </div>

            <div className="grid grid-cols-1 gap-3 p-4 md:grid-cols-2 md:p-6">
              <section className="rounded-[14px] border border-profit/30 bg-profit/5 p-4 md:col-span-2">
                <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
                  <div>
                    <h3 className="font-sans text-sm font-semibold text-foreground">
                      Tutorial
                    </h3>
                    <p className="mt-1 font-sans text-xs leading-relaxed text-muted-foreground">
                      Fai un tour rapido dell’app con dati demo temporanei. I tuoi dati reali non vengono modificati.
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={handleRestartTutorial}
                    className="shrink-0 rounded-lg border border-profit/30 bg-profit/10 px-3 py-2 font-sans text-xs font-semibold text-profit transition hover:border-highlight/60 hover:bg-primary/15"
                  >
                    Riavvia tutorial
                  </button>
                </div>
              </section>

              <section className="rounded-[14px] border border-border bg-white/[0.07] p-4 md:col-span-2">
                <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
                  <div>
                    <h3 className="font-sans text-sm font-semibold text-foreground">
                      EclipseJournal v1.3 — Novità
                    </h3>
                    <p className="mt-1 font-sans text-xs leading-relaxed text-muted-foreground">
                      Scopri le novità di questa versione: revisione dei journal, onboarding, bank holiday e Progress Tracker per anno.
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={handleOpenWhatsNewFromHelp}
                    className="shrink-0 rounded-lg border border-border bg-white/[0.07] px-3 py-2 font-sans text-xs font-semibold text-foreground transition hover:border-border hover:bg-white/[0.07]"
                  >
                    Visualizza novità
                  </button>
                </div>
              </section>

              {[
                {
                  icon: '📅',
                  title: 'Calendario P/L',
                  description: 'Segui l’andamento delle tue giornate operative in modo semplice e visivo.',
                  bullets: [
                    'Clicca su un giorno per aggiungere o modificare i trade.',
                    'Verde indica una giornata positiva, rosso una giornata negativa.',
                    'Il numero in basso mostra quanti trade hai inserito.',
                    'La stella indica il tuo giorno preferito o più importante.',
                  ],
                },
                {
                  icon: '👤',
                  title: 'Spazi di Lavoro',
                  description: 'Crea e organizza conti separati senza mischiare dati e analisi.',
                  bullets: [
                    'Personale è il tuo journal principale.',
                    'Puoi aggiungere conti e sessioni Backtest.',
                    'Durante la creazione puoi aggiungere una nota facoltativa con obiettivi o regole.',
                    'Ogni spazio conserva separatamente trade, calendario e statistiche.',
                  ],
                },
                {
                  icon: '➕',
                  title: 'Nuovo trade',
                  description: 'Registra tutti i dettagli importanti di ogni operazione.',
                  bullets: [
                    'Inserisci P&L, simbolo, direzione, orario e setup: orario e direzione restano vuoti se non li compili.',
                    'Aggiungi note per ricordare cosa è successo nel trade.',
                    'Salva link di TradingView per i grafici, oppure premi Aggiungi senza link e scegli l’immagine dal tuo PC, o incolla uno screenshot con Ctrl+V.',
                    'Usa la stella per segnare i trade più importanti.',
                  ],
                },
                {
                  icon: '📸',
                  title: 'Trade Recap Card',
                  description: 'Crea una card visiva del singolo trade, pronta da salvare o condividere.',
                  bullets: [
                    'Mostra P&L, asset, direzione, orario, setup e data.',
                    'Puoi copiarla negli appunti.',
                    'Puoi scaricarla come immagine.',
                    'È pensata per recap personali, social e journaling visivo.',
                  ],
                },
                {
                  icon: '🧠',
                  title: 'Tag, emozioni e note',
                  description: 'Organizza meglio i trade e rendi più facile la review.',
                  bullets: [
                    'Usa i tag rapidi (uscite, stop, size, revenge, fuori piano...) o crea tag personalizzati, per esempio i concetti che usi.',
                    'Nelle emozioni scegli come ti sentivi: crea le tue e con Gestisci cambi colore o elimini.',
                    'Scrivi cosa hai fatto bene, cosa migliorare e cosa hai imparato.',
                    'Tag, emozioni e note vengono inclusi nel backup.',
                  ],
                },
                {
                  icon: '🏆',
                  title: 'Progress Tracker',
                  description: 'Misura la tua costanza: ogni conto ha il suo Progress Tracker.',
                  bullets: [
                    'Ogni giorno con un trade o un caso studio si colora di verde.',
                    'La serie conta i giorni di fila: sabato e domenica non la interrompono.',
                    'Clicca un giorno per scrivere l’analisi e vedere i trade di quella giornata.',
                    'Nel profilo, in Impostazioni Progress Tracker, puoi dividere la mappa in Q1, Q2, Q3 e Q4.',
                  ],
                },
                {
                  icon: '📰',
                  title: 'News e bank holiday',
                  description: 'Sapere quando sono le notizie e i giorni da evitare.',
                  bullets: [
                    'La sezione News mostra gli eventi economici.',
                    'I bank holiday sono i giorni in cui conviene evitare di operare: statisticamente il mercato è più laterale.',
                    'I bank holiday compaiono anche nel calendario.',
                  ],
                },
                {
                  icon: '🙈',
                  title: 'Modalità Streamer',
                  description: 'Nasconde i valori economici quando condividi lo schermo o registri contenuti.',
                  bullets: [
                    'Sostituisce profitti e perdite visibili con valori nascosti.',
                    'Utile per video, live, call e condivisioni pubbliche.',
                    'I dati reali restano salvati normalmente.',
                    'Puoi attivarla o disattivarla quando vuoi.',
                  ],
                },
                {
                  icon: '📊',
                  title: 'Profilo trader',
                  description: 'Tieni traccia dei tuoi progressi e della tua identità da trader.',
                  bullets: [
                    'Visualizza livello, rank e statistiche principali.',
                    'Personalizza nome, stile e informazioni del profilo.',
                    'Segui la crescita del tuo journal nel tempo.',
                    'Nelle Impostazioni trovi Impostazioni dashboard (settimana, setup, tag, emozioni nel calendario) e Impostazioni Progress Tracker.',
                    'Usa la player card per avere una panoramica rapida.',
                  ],
                },
                {
                  icon: '📈',
                  title: 'Analisi',
                  description: 'Approfondisci performance, abitudini e qualità operativa.',
                  bullets: [
                    'Esplora grafici chiari e coerenti con il tema dell’app.',
                    'Clicca sui grafici per aprire i trade filtrati.',
                    'Analizza setup, direzione, performance e distribuzione.',
                    'Tag Analytics ed Emotion Analytics mostrano trade, P&L e winrate di ogni tag e di ogni emozione.',
                    'Usa Execution Map e le statistiche per leggere meglio il journal.',
                  ],
                },
                {
                  icon: '💬',
                  title: 'Revisione dei journal',
                  description: 'Commenta il journal di un altro trader e rimanda il file all’autore.',
                  bullets: [
                    'Apri il file in Preview: nella finestra di un giorno, sotto i trade, scrivi le note e annota le immagini con matita, freccia, riquadro, testo e numeri.',
                    'Il tuo lavoro si salva da solo nel browser mentre la Preview è aperta.',
                    'Premi Esporta nella Preview: il file contiene il journal e le tue note e annotazioni. Mandalo all’autore.',
                    'L’autore lo importa: i trade commentati hanno un segno nel calendario, l’etichetta “Con note” nel Trade log (con filtro) e un avviso all’import.',
                    'Le annotazioni sono disegni sopra l’immagine: l’originale non viene mai modificato.',
                  ],
                },
                {
                  icon: '📥',
                  title: 'Dati e backup',
                  description: 'Gestisci i dati della pagina aperta in modo semplice e sicuro.',
                  bullets: [
                    'Import ed Export lavorano sempre sulla pagina attualmente aperta.',
                    'Export scarica un file ZIP con i dati del conto o Backtest corrente e una cartella con tutte le immagini caricate dal PC.',
                    'Import legge il file ZIP e permette di aggiungere i dati al profilo oppure aprirli in Preview, con le immagini incluse.',
                    'I dati sono salvati nella cache del browser: fai backup regolari per non perderli.',
                    'Il backup salva trade, note, setup, tag, emozioni, piani, link, immagini e il Progress Tracker.',
                    'Il file include anche il tuo profilo: chi lo apre in Preview vede il tuo nome, la tua foto, il tuo Progress Tracker e le News.',
                  ],
                },
                {
                  icon: '⚠️',
                  title: 'Backup e sicurezza',
                  description: 'Proteggi i tuoi dati prima di fare modifiche importanti.',
                  bullets: [
                    'Esporta periodicamente un backup (file ZIP).',
                    'Prima di importare, usa “Scarica i dati attuali” per salvare la pagina aperta.',
                    'L’import non modifica gli altri conti o spazi di lavoro.',
                    'Le azioni delicate mostrano messaggi di conferma.',
                    'I dati restano nel browser finché non li cancelli o resetti manualmente.',
                  ],
                  danger: true,
                },
              ].map(section => (
                <section
                  key={section.title}
                  className={`rounded-[14px] border p-4 ${
                    section.danger
                      ? 'border-loss/30 bg-loss/5'
                      : 'border-border bg-background/35'
                  }`}
                >
                  <div className="flex items-start gap-3">
                    <div
                      className={`flex size-9 shrink-0 items-center justify-center overflow-hidden rounded-lg border text-lg leading-none ${
                        section.danger
                          ? 'border-loss/30 bg-loss/10'
                          : 'border-border bg-secondary/45'
                      }`}
                      aria-hidden="true"
                    >
                      {section.icon}
                    </div>

                    <div className="min-w-0">
                      <h3
                        className={`font-sans text-sm font-semibold ${
                          section.danger ? 'text-loss' : 'text-foreground'
                        }`}
                      >
                        {section.title}
                      </h3>
                      <p className="mt-1 font-sans text-xs leading-relaxed text-muted-foreground">
                        {section.description}
                      </p>
                    </div>
                  </div>

                  <ul className="mt-3 space-y-1.5 border-t border-border/70 pt-3">
                    {section.bullets.map(bullet => (
                      <li
                        key={bullet}
                        className="flex gap-2 font-sans text-xs leading-relaxed text-muted-foreground"
                      >
                        <span
                          className={section.danger ? 'text-loss' : 'text-profit'}
                          aria-hidden="true"
                        >
                          •
                        </span>
                        <span>{bullet}</span>
                      </li>
                    ))}
                  </ul>
                </section>
              ))}
            </div>
          </div>
        </div>
      )}

      <WhatsNewDialog
        open={isWhatsNewOpen}
        onOpenChange={setIsWhatsNewOpen}
      />

      <TutorialWelcomeDialog
        open={isTutorialWelcomeOpen}
        onStart={handleStartTutorial}
        onSkip={closeTutorial}
      />

      <TutorialTour
        active={isTutorialActive}
        stepIndex={tutorialStepIndex}
        onNext={handleTutorialNext}
        onSkip={closeTutorial}
      />

      <Toaster />
    </AuthorReviewProvider>
  );
}

function OnboardingGate() {
  const { needsOnboarding } = usePreferences();

  return needsOnboarding ? <OnboardingScreen /> : <AppContent />;
}

export default function App() {
  return (
    <PreferencesProvider>
      <StreamerModeProvider>
        <OnboardingGate />
      </StreamerModeProvider>
    </PreferencesProvider>
  );
}
