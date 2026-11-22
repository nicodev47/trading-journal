'use client';

import { useEffect, useRef, useState, type ChangeEvent, type DragEvent } from 'react';
import { Download, FileJson, Upload } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { cn } from '@/lib/utils';
import {
  getGuidedExportBaseName,
  normalizeExportFileName,
} from '@/lib/export-filename';
import { parseJournalExport } from '@/lib/journal-export';
import { countReviewedInExport } from '@/lib/journal-review';
import { InvalidArchiveError, readJournalArchive } from '@/lib/journal-archive';
import { storeArchiveAssets } from '@/lib/image-store';
import { downloadJournalArchive } from '@/lib/journal-download';
import {
  SYSTEM_WORKSPACES,
  type JournalWorkspace,
  type JournalWorkspaceMeta,
} from '@/hooks/use-trades';
import { useStreamerMode } from '@/contexts/streamer-mode-context';

interface ImportExportDialogProps {
  isOpen: boolean;
  onClose: () => void;
  mode: 'import' | 'export';
  activeWorkspace: JournalWorkspace;
  workspaceOptions?: JournalWorkspaceMeta[];
  exportData?: string;
  getWorkspaceExportData?: (workspace: JournalWorkspace) => string;
  workspaceHasData?: (workspace: JournalWorkspace) => boolean;
  onImport?: (data: string, workspace: JournalWorkspace) => boolean;
  onAppendImport?: (data: string, workspace: JournalWorkspace) => boolean;
  onPreview?: (data: string, fileName: string) => void;
  /** Called after a real (non-censored) backup file was downloaded. */
  onBackupDone?: () => void;
  /** Restores every journal of a full backup file in one go. */
  onImportAll?: (data: string, mode: 'replace' | 'append') => boolean;
}

const getWorkspaceLabel = (
  workspace: JournalWorkspace,
  workspaceOptions: JournalWorkspaceMeta[] = SYSTEM_WORKSPACES
) => {
  return workspaceOptions.find((item) => item.id === workspace)?.name || workspace;
};

const hasImportableWorkspaceTrades = (jsonString?: string) => {
  if (!jsonString) return false;

  try {
    const data = JSON.parse(jsonString) as Record<string, unknown>;

    return Array.isArray(data.trades) && data.trades.length > 0;
  } catch {
    return false;
  }
};

export function ImportExportDialog({
  isOpen,
  onClose,
  mode,
  activeWorkspace,
  exportData,
  getWorkspaceExportData,
  workspaceHasData,
  onImport,
  onAppendImport,
  onPreview,
  onBackupDone,
  onImportAll,
  workspaceOptions: providedWorkspaceOptions,
}: ImportExportDialogProps) {
  const { streamerMode } = useStreamerMode();
  const workspaceOptions = providedWorkspaceOptions ?? SYSTEM_WORKSPACES;
  const [exportFileName, setExportFileName] = useState(() =>
    getGuidedExportBaseName(activeWorkspace)
  );
  const [selectedFileName, setSelectedFileName] = useState('');
  const [pendingImportData, setPendingImportData] = useState<string | null>(null);
  const [importStep, setImportStep] = useState<'choose' | 'profile'>('choose');
  const [importError, setImportError] = useState('');
  const [isAppendConfirmOpen, setIsAppendConfirmOpen] = useState(false);
  const [pendingConfirm, setPendingConfirm] = useState<'direct' | 'preview' | null>(null);
  const [isOverwriteConfirmOpen, setIsOverwriteConfirmOpen] = useState(false);
  const [isDragging, setIsDragging] = useState(false);
  const [isBackupNameOpen, setIsBackupNameOpen] = useState(false);
  const [returnToOverwriteAfterBackup, setReturnToOverwriteAfterBackup] = useState(false);
  const [backupFileName, setBackupFileName] = useState('');
  const fileInputRef = useRef<HTMLInputElement>(null);
  const selectedWorkspaceLabel = getWorkspaceLabel(activeWorkspace, workspaceOptions);
  const selectedWorkspaceExportData =
    getWorkspaceExportData?.(activeWorkspace) || exportData;
  const selectedWorkspaceHasData = workspaceHasData
    ? workspaceHasData(activeWorkspace)
    : hasImportableWorkspaceTrades(selectedWorkspaceExportData);
  const [fullBackupSummary, setFullBackupSummary] = useState<
    { name: string; trades: number }[] | null
  >(null);
  const [fullBackupPreviewData, setFullBackupPreviewData] = useState<string | null>(null);
  const isFullBackup = fullBackupSummary !== null;
  const importTargetLabel = isFullBackup ? 'tutti i journal del file' : selectedWorkspaceLabel;
  const importHasData = isFullBackup
    ? workspaceOptions.some(workspace => workspaceHasData?.(workspace.id))
    : selectedWorkspaceHasData;
  const canAppendImport =
    importHasData && (isFullBackup ? !!onImportAll : !!onAppendImport);
  const selectedExportLabel = getWorkspaceLabel(activeWorkspace, workspaceOptions);
  const selectedExportData = getWorkspaceExportData?.(activeWorkspace) || exportData;
  const suggestedExportFileName = getGuidedExportBaseName(activeWorkspace);

  useEffect(() => {
    if (!isOpen) return;

    setExportFileName(getGuidedExportBaseName(activeWorkspace));
    setSelectedFileName('');
    setPendingImportData(null);
    setImportStep('choose');
    setFullBackupSummary(null);
    setFullBackupPreviewData(null);
    setPendingConfirm(null);
    setImportError('');
    setIsAppendConfirmOpen(false);
    setIsOverwriteConfirmOpen(false);
    setIsDragging(false);
    setIsBackupNameOpen(false);
    setReturnToOverwriteAfterBackup(false);
    setBackupFileName('');
  }, [activeWorkspace, isOpen, mode, workspaceHasData]);

  const handleClose = () => {
    setExportFileName(getGuidedExportBaseName(activeWorkspace));
    setSelectedFileName('');
    setPendingImportData(null);
    setImportStep('choose');
    setFullBackupSummary(null);
    setFullBackupPreviewData(null);
    setPendingConfirm(null);
    setImportError('');
    setIsAppendConfirmOpen(false);
    setIsOverwriteConfirmOpen(false);
    setIsDragging(false);
    setIsBackupNameOpen(false);
    setReturnToOverwriteAfterBackup(false);
    setBackupFileName('');
    onClose();
  };

  /** Downloads the export as a ZIP: the journal data plus the images uploaded from the computer. */
  const downloadExport = async (data: string, fileName: string) => {
    await downloadJournalArchive(data, fileName);
    // A censored (streamer mode) export is not a usable backup.
    if (!streamerMode) onBackupDone?.();
  };

  const handleDownload = async () => {
    if (!selectedExportData) return;

    try {
      await downloadExport(
        selectedExportData,
        normalizeExportFileName(exportFileName, suggestedExportFileName, 'zip')
      );
    } catch {
      toast.error('Esportazione non riuscita');
      return;
    }

    toast.success('Dati esportati correttamente');
    handleClose();
  };

  const handleBackupDownload = (returnToOverwrite = false) => {
    if (!selectedWorkspaceExportData) {
      toast.error('Backup non disponibile');
      return;
    }

    setBackupFileName(getGuidedExportBaseName(activeWorkspace));
    setReturnToOverwriteAfterBackup(returnToOverwrite);
    setIsOverwriteConfirmOpen(false);
    setIsBackupNameOpen(true);
  };

  const confirmBackupDownload = async () => {
    if (!selectedWorkspaceExportData) return;

    const fallback = getGuidedExportBaseName(activeWorkspace);

    try {
      await downloadExport(
        selectedWorkspaceExportData,
        normalizeExportFileName(backupFileName, fallback, 'zip')
      );
    } catch {
      toast.error('Backup non riuscito');
      return;
    }

    setBackupFileName(fallback);
    setIsBackupNameOpen(false);
    setIsOverwriteConfirmOpen(returnToOverwriteAfterBackup);
    toast.success(`Backup ${selectedWorkspaceLabel} esportato`);
  };

  /** Tells the author when the file brings comments from a reviewer. */
  const announceReviews = (data: string) => {
    const count = countReviewedInExport(data);

    if (count === 0) return;

    toast.success(count === 1 ? 'Hai ricevuto 1 trade commentato' : `Hai ricevuto ${count} trade commentati`, {
      description: 'Li trovi evidenziati nel calendario e nel Trade log (filtro “Con note”).',
      duration: 9000,
    });
  };

  const importDirectly = (data: string) => {
    const success = isFullBackup
      ? onImportAll?.(data, 'replace') ?? false
      : onImport?.(data, activeWorkspace) ?? false;

    if (!success) {
      setImportError('Il formato dei dati non è valido.');
      toast.error('Importazione non riuscita');
      return false;
    }

    toast.success(`Dati importati in ${importTargetLabel}`);
    announceReviews(data);
    handleClose();
    return true;
  };

  const processImportText = (text: string) => {
    try {
      const parsed = parseJournalExport(text);

      if (!parsed) {
        throw new Error('Invalid journal structure');
      }

      if (parsed.kind === 'full-backup') {
        const entries = Object.entries(parsed.data.workspaces);

        setFullBackupSummary(
          entries.map(([id, state]) => ({
            name:
              parsed.data.workspaceOptions.find(option => option.id === id)?.name ?? id,
            trades: state?.trades.length ?? 0,
          }))
        );
        // Preview shows one journal: the open one when present, else the first.
        const previewState =
          parsed.data.workspaces[activeWorkspace] ?? entries[0]?.[1];

        setFullBackupPreviewData(previewState ? JSON.stringify(previewState) : null);
        setPendingImportData(text);
        return;
      }

      setFullBackupSummary(null);
      setFullBackupPreviewData(null);
      setPendingImportData(text);
    } catch {
      setImportError('Il file selezionato non contiene dati validi del journal.');
      toast.error('Formato dati non valido');
    }
  };

  const prepareImport = async (file: File) => {
    setSelectedFileName(file.name);
    setPendingImportData(null);
    setImportStep('choose');
    setPendingConfirm(null);
    setImportError('');

    const lowerName = file.name.toLowerCase();
    const isZip = lowerName.endsWith('.zip') || file.type === 'application/zip' || file.type === 'application/x-zip-compressed';
    const isJson = lowerName.endsWith('.json') || file.type === 'application/json';

    if (!isZip && !isJson) {
      setImportError('Seleziona un file ZIP valido.');
      toast.error('Importa un file ZIP');
      return;
    }

    if (isZip) {
      try {
        const archive = await readJournalArchive(file);

        // The images go in this browser's storage; the journal data follows the usual import steps.
        await storeArchiveAssets(archive.assets);

        processImportText(archive.json);
      } catch (error) {
        const message = error instanceof InvalidArchiveError ? error.message : 'Impossibile leggere il file ZIP.';

        setImportError(message);
        toast.error(message);
      }

      return;
    }

    const reader = new FileReader();

    reader.onload = event => {
      processImportText(typeof event.target?.result === 'string' ? event.target.result : '');
    };

    reader.onerror = () => {
      setImportError('Impossibile leggere il file JSON.');
      toast.error('Impossibile leggere il file JSON');
    };

    reader.readAsText(file);
  };

  const handleFileUpload = (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];

    if (file) {
      prepareImport(file);
    }

    event.target.value = '';
  };

  const handleDragOver = (event: DragEvent<HTMLButtonElement>) => {
    event.preventDefault();
    event.stopPropagation();
    setIsDragging(true);
  };

  const handleDragLeave = (event: DragEvent<HTMLButtonElement>) => {
    event.preventDefault();
    event.stopPropagation();
    setIsDragging(false);
  };

  const handleDrop = (event: DragEvent<HTMLButtonElement>) => {
    event.preventDefault();
    event.stopPropagation();
    setIsDragging(false);

    const file = event.dataTransfer.files?.[0];

    if (file) {
      prepareImport(file);
    }
  };

  const handleReplaceImport = () => {
    if (!pendingImportData) return;

    importDirectly(pendingImportData);
  };

  const handleAppendImport = () => {
    if (!pendingImportData || !canAppendImport) return;

    const success = isFullBackup
      ? onImportAll?.(pendingImportData, 'append') ?? false
      : onAppendImport?.(pendingImportData, activeWorkspace) ?? false;

    if (!success) {
      setImportError('Il formato dei dati non è valido.');
      toast.error('Importazione non riuscita');
      return;
    }

    toast.success(`Dati aggiunti in ${importTargetLabel}`);
    announceReviews(pendingImportData);
    setIsAppendConfirmOpen(false);
    handleClose();
  };

  return (
    <Dialog open={isOpen} onOpenChange={open => !open && handleClose()}>
      <DialogContent className="max-h-[92dvh] w-[calc(100vw-1.75rem)] max-w-[560px] overflow-hidden rounded-2xl border border-border bg-card p-0 shadow-[0_16px_36px_rgba(0,0,0,0.28)] outline-none focus:outline-none focus-visible:outline-none focus-visible:ring-0 sm:max-w-[560px]">
        <DialogHeader className="border-b border-border px-4 py-3.5 sm:px-5 sm:py-4">
          <DialogTitle className="flex items-center gap-2 font-sans tabular-nums text-base">
            {mode === 'export' ? (
              <>
                <Download className="size-4 text-profit" />
                Salva esportazione
              </>
            ) : (
              <>
                <Upload className="size-4 text-profit" />
                Importa Dati
              </>
            )}
          </DialogTitle>
          <DialogDescription className="font-sans text-sm">
            {mode === 'export'
              ? `Stai esportando i dati della pagina aperta: ${selectedExportLabel}.`
              : pendingImportData
                ? importStep === 'choose'
                  ? 'Come vuoi usare il file selezionato?'
                  : `Scegli come importare i dati in ${importTargetLabel}.`
                : `Seleziona il file ZIP da importare in ${importTargetLabel}.`}
          </DialogDescription>
        </DialogHeader>

        {mode === 'export' ? (
          <>
              <div className="ej-scrollbar max-h-[calc(92dvh-9rem)] space-y-3 overflow-y-auto px-4 py-4 sm:px-5 sm:py-5">
                {streamerMode && (
                  <div className="rounded-lg border border-border bg-white/[0.07] p-3.5">
                    <div className="flex items-start gap-3">
                      <span className="text-lg leading-none" aria-hidden="true">🙈</span>
                      <div>
                        <p className="font-sans text-sm font-semibold text-foreground">
                          Modalità Streamer attiva
                        </p>
                        <p className="mt-1 font-sans text-xs leading-relaxed text-foreground/70">
                          Attenzione! I dati che stai per esportare hanno la modalità
                          Streamer attiva: i tuoi profitti e le tue perdite sono
                          censurati.
                        </p>
                      </div>
                    </div>
                  </div>
                )}

                <Label htmlFor="export-file-name" className="font-sans tabular-nums text-xs tracking-normalr">
                  Nome del file
                </Label>
                <Input
                  id="export-file-name"
                  value={exportFileName}
                  onChange={event => setExportFileName(event.target.value)}
                  onBlur={() => {
                    if (!exportFileName.trim()) setExportFileName(suggestedExportFileName);
                  }}
                  onKeyDown={event => {
                    if (event.key === 'Enter') {
                      event.preventDefault();
                      handleDownload();
                    }
                  }}
                  className="h-10 border-border bg-background/70 font-sans tabular-nums text-sm "
                  autoFocus
                />
                <p className="font-sans text-xs text-muted-foreground">
                  Il file verrà salvato come{' '}
                  <span className="break-all font-sans tabular-nums text-foreground">
                    {normalizeExportFileName(exportFileName, suggestedExportFileName, 'zip')}
                  </span>
                </p>
              </div>

              <DialogFooter className="border-t border-border bg-background/25 px-4 py-3.5 max-sm:[&_button]:w-full sm:px-5 sm:py-4">
                <Button type="button" variant="outline" onClick={handleClose}>
                  Annulla
                </Button>
                <Button
                  type="button"
                  disabled={!selectedExportData}
                  onClick={handleDownload}
                  className="gap-2 bg-white text-black hover:bg-white/90"
                >
                  <Download className="size-4" />
                  Scarica file
                </Button>
              </DialogFooter>
            </>
        ) : pendingImportData && importStep === 'choose' ? (
          <>
            <div className="space-y-3 px-4 py-4 sm:px-5 sm:py-5">
              <div className="flex items-center gap-3 rounded-lg border border-border bg-background/45 p-3">
                <FileJson className="size-6 shrink-0 text-profit" />
                <span className="block truncate font-sans text-sm text-foreground">
                  {selectedFileName}
                </span>
              </div>

              <button
                type="button"
                onClick={() => setImportStep('profile')}
                className="flex w-full flex-col gap-1 rounded-lg border border-border bg-background/35 p-4 text-left transition-colors hover:border-white/25 hover:bg-white/[0.04]"
              >
                <span className="font-sans text-sm font-semibold text-foreground">
                  Aggiungi al profilo
                </span>
                <span className="font-sans text-xs text-muted-foreground">
                  Importa i dati in {importTargetLabel}: aggiungili a quelli attuali oppure sostituiscili.
                </span>
              </button>

              {onPreview && (
                <button
                  type="button"
                  onClick={() => setPendingConfirm('preview')}
                  className="flex w-full flex-col gap-1 rounded-lg border border-border bg-background/35 p-4 text-left transition-colors hover:border-white/25 hover:bg-white/[0.04]"
                >
                  <span className="font-sans text-sm font-semibold text-foreground">
                    Preview
                  </span>
                  <span className="font-sans text-xs text-muted-foreground">
                    Apri il profilo e i dati del file in una pagina a parte. Non cambia nulla nel tuo journal.
                  </span>
                </button>
              )}
            </div>

            <DialogFooter className="border-t border-border bg-background/25 px-4 py-3.5 max-sm:[&_button]:w-full sm:px-5 sm:py-4">
              <Button type="button" variant="outline" onClick={handleClose}>
                Annulla
              </Button>
            </DialogFooter>
          </>
        ) : pendingImportData ? (
          <>
            <div className="ej-scrollbar max-h-[calc(92dvh-9rem)] space-y-4 overflow-y-auto px-4 py-4 sm:px-5 sm:py-5">
              <div className="flex items-center gap-3 rounded-lg border border-border bg-background/45 p-3">
                <FileJson className="size-6 shrink-0 text-profit" />
                <div className="min-w-0">
                  <span className="block truncate font-sans tabular-nums text-sm text-foreground">
                    {selectedFileName}
                  </span>
                  <span className="mt-0.5 block font-sans text-xs text-muted-foreground">
                    {isFullBackup ? `Backup completo: ${fullBackupSummary?.length ?? 0} journal` : `Importa nella pagina aperta: ${importTargetLabel}`}
                  </span>
                </div>
              </div>

              {isFullBackup && fullBackupSummary && (
                <ul className="space-y-1 rounded-lg border border-border bg-background/35 p-3 font-sans text-xs text-muted-foreground">
                  {fullBackupSummary.map(item => (
                    <li key={item.name} className="flex justify-between gap-3">
                      <span className="truncate text-foreground">{item.name}</span>
                      <span className="shrink-0 tabular-nums">{item.trades} trade</span>
                    </li>
                  ))}
                </ul>
              )}

              <div className="rounded-lg border border-border bg-background/35 p-4">
                {!importHasData ? (
                  <div className="space-y-2 font-sans text-sm">
                    <p className="text-foreground">
                      {isFullBackup ? 'Il tuo journal' : importTargetLabel} non contiene ancora dati.
                    </p>
                    <p className="text-muted-foreground">
                      {isFullBackup
                        ? 'Puoi ripristinare direttamente tutti i journal del file.'
                        : 'Puoi importare direttamente il file nella pagina aperta.'}
                    </p>
                  </div>
                ) : canAppendImport ? (
                  <div className="font-sans text-sm">
                    <p className="text-foreground">
                      Puoi aggiungere i dati inseriti nei dati attuali oppure
                      sovrascrivere i dati già esistenti con quelli del file
                      importato:
                    </p>
                    <ul className="mt-3 space-y-2 text-muted-foreground">
                      <li className="flex gap-2">
                        <span aria-hidden="true">•</span>
                        <span>
                          <span className="font-semibold text-foreground">
                            Aggiungi ai dati attuali
                          </span>{' '}
                          mantiene i dati già presenti e aggiunge quelli del
                          file importato.
                        </span>
                      </li>
                      <li className="flex gap-2">
                        <span aria-hidden="true">•</span>
                        <span>
                          <span className="font-semibold text-foreground">
                            Sovrascrivi dati
                          </span>{' '}
                          elimina i dati attuali di {importTargetLabel} e
                          li sostituisce con quelli del file importato.
                        </span>
                      </li>
                    </ul>
                  </div>
                ) : (
                  <p className="font-sans text-sm text-foreground">
                    Il file importato sovrascriverà i dati attuali di{' '}
                    {importTargetLabel}.
                  </p>
                )}
                {importHasData && (
                  <p className="mt-2 font-sans text-sm text-muted-foreground">
                    Prima di sovrascrivere, ti consigliamo di esportare un backup
                    dei dati attuali.
                  </p>
                )}
              </div>

              {importHasData && !isFullBackup && (
                <div className="rounded-lg border border-profit/30 bg-profit/10 p-3.5">
                  <p className="font-sans text-xs leading-relaxed text-muted-foreground">
                    L’import modifica solo la pagina attualmente aperta.
                    Gli altri spazi non verranno modificati.
                  </p>
                </div>
              )}

              {importHasData && !isFullBackup && (
                <div className="rounded-lg border border-border bg-white/[0.07] p-4">
                  <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                    <div className="min-w-0">
                      <p className="font-sans text-sm font-semibold text-foreground">
                        Proteggi i dati attuali
                      </p>
                      <p className="mt-1 font-sans text-xs leading-relaxed text-foreground/70">
                        Scarica una copia della pagina aperta prima di procedere con l’importazione.
                      </p>
                    </div>
                    <Button
                      type="button"
                      variant="outline"
                      onClick={() => handleBackupDownload(false)}
                      className="shrink-0 gap-2 border-border bg-white/[0.07] text-foreground hover:bg-white/[0.07] hover:text-foreground"
                    >
                      <Download className="size-4" />
                      Scarica backup
                    </Button>
                  </div>
                </div>
              )}

              {importError && (
                <p className="rounded-lg border border-loss/40 bg-loss/10 px-3 py-2 font-sans text-xs text-loss">
                  {importError}
                </p>
              )}
            </div>

            <DialogFooter className="border-t border-border bg-background/25 px-4 py-3.5 max-sm:[&_button]:w-full sm:px-5 sm:py-4">
              <Button type="button" variant="outline" onClick={handleClose}>
                Annulla
              </Button>
              {canAppendImport && (
                <Button
                  type="button"
                  onClick={() => setIsAppendConfirmOpen(true)}
                  className="gap-2 bg-profit text-background hover:bg-profit/90"
                >
                  <Upload className="size-4" />
                  Aggiungi ai dati attuali
                </Button>
              )}
              {importHasData ? (
                <Button
                  type="button"
                  onClick={() => setIsOverwriteConfirmOpen(true)}
                  className="gap-2 bg-loss text-white hover:bg-loss/90"
                >
                  <Upload className="size-4" />
                  Sovrascrivi dati
                </Button>
              ) : (
                <Button
                  type="button"
                  onClick={() => setPendingConfirm('direct')}
                  className="gap-2 bg-primary text-primary-foreground hover:bg-primary/90 hover:text-primary-foreground"
                >
                  <Upload className="size-4" />
                  Importa dati
                </Button>
              )}
            </DialogFooter>
          </>
        ) : (
          <>
            <div className="ej-scrollbar max-h-[calc(92dvh-8rem)] space-y-3 overflow-y-auto px-4 py-4 sm:px-5 sm:py-5">
              <input
                ref={fileInputRef}
                type="file"
                accept=".zip,.json,application/zip,application/json"
                onChange={handleFileUpload}
                className="hidden"
              />

              <Button
                type="button"
                variant="outline"
                onClick={() => fileInputRef.current?.click()}
                onDragOver={handleDragOver}
                onDragEnter={handleDragOver}
                onDragLeave={handleDragLeave}
                onDrop={handleDrop}
                className={cn(
                  'h-32 w-full flex-col gap-2 rounded-lg border-dashed transition-colors',
                  isDragging
                    ? 'border-profit bg-profit/10 text-profit'
                    : 'border-border bg-background/35 hover:border-highlight/70 hover:bg-primary/5'
                )}
              >
                <Upload
                  className={cn(
                    'size-7',
                    isDragging ? 'text-profit' : 'text-muted-foreground'
                  )}
                />
                <span className="font-sans tabular-nums text-sm">
                  {isDragging ? 'Rilascia qui il file' : 'Scegli o trascina il file ZIP'}
                </span>
              </Button>

              {importError && (
                <p className="rounded-lg border border-loss/40 bg-loss/10 px-3 py-2 font-sans text-xs text-loss">
                  {importError}
                </p>
              )}
            </div>

            <DialogFooter className="border-t border-border bg-background/25 px-4 py-3.5 sm:px-5 sm:py-4">
              <Button type="button" variant="outline" onClick={handleClose}>
                Annulla
              </Button>
            </DialogFooter>
          </>
        )}
      </DialogContent>

      <Dialog
        open={pendingConfirm !== null}
        onOpenChange={open => !open && setPendingConfirm(null)}
      >
        <DialogContent className="max-h-[92dvh] w-[calc(100vw-1.75rem)] max-w-[460px] overflow-hidden rounded-2xl border border-border bg-card p-0 shadow-[0_20px_48px_rgba(0,0,0,0.36)] outline-none focus:outline-none focus-visible:outline-none focus-visible:ring-0">
          <DialogHeader className="border-b border-border px-4 py-3.5 sm:px-5 sm:py-4">
            <DialogTitle className="font-sans tabular-nums text-base">
              {pendingConfirm === 'preview' ? 'Aprire in Preview?' : 'Confermi l’importazione?'}
            </DialogTitle>
            <DialogDescription className="font-sans text-sm">
              {pendingConfirm === 'preview'
                ? `Il file ${selectedFileName} verrà aperto in Preview: il tuo journal non cambia.`
                : `I dati del file ${selectedFileName} verranno importati in ${importTargetLabel}.`}
            </DialogDescription>
          </DialogHeader>

          <DialogFooter className="px-4 py-3.5 max-sm:[&_button]:w-full sm:px-5 sm:py-4">
            <Button type="button" variant="outline" onClick={() => setPendingConfirm(null)}>
              Annulla
            </Button>
            <Button
              type="button"
              className="bg-profit text-background hover:bg-profit/90"
              onClick={() => {
                const action = pendingConfirm;

                setPendingConfirm(null);

                if (action === 'preview' && pendingImportData) {
                  onPreview?.(isFullBackup ? fullBackupPreviewData ?? pendingImportData : pendingImportData, selectedFileName);
                  handleClose();
                } else if (action === 'direct') {
                  handleReplaceImport();
                }
              }}
            >
              {pendingConfirm === 'preview' ? 'Apri Preview' : 'Importa'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog
        open={isAppendConfirmOpen}
        onOpenChange={setIsAppendConfirmOpen}
      >
        <DialogContent className="max-h-[92dvh] w-[calc(100vw-1.75rem)] max-w-[500px] overflow-hidden rounded-2xl border border-border bg-card p-0 shadow-[0_20px_48px_rgba(0,0,0,0.36)] outline-none focus:outline-none focus-visible:outline-none focus-visible:ring-0">
          <DialogHeader className="border-b border-border px-4 py-3.5 sm:px-5 sm:py-4">
            <DialogTitle className="font-sans tabular-nums text-base text-profit">
              Conferma import
            </DialogTitle>
            <DialogDescription className="font-sans text-sm">
              Stai per aggiungere i dati del file importato ai dati già presenti
              in {selectedWorkspaceLabel}.
            </DialogDescription>
          </DialogHeader>

          <div className="ej-scrollbar max-h-[calc(92dvh-9rem)] space-y-3 overflow-y-auto px-4 py-4 sm:px-5 sm:py-5">
            <p className="font-sans text-sm leading-relaxed text-foreground">
              I dati attuali non verranno eliminati, ma il journal potrebbe
              contenere operazioni duplicate se il file è già stato importato in
              precedenza.
            </p>

            <div className="rounded-lg border border-profit/30 bg-profit/10 p-4">
              <p className="font-sans text-sm leading-relaxed text-muted-foreground">
                Ti consigliamo di controllare il file prima in Preview oppure
                esportare un backup dei dati attuali.
              </p>
            </div>
          </div>

          <DialogFooter className="border-t border-border bg-background/25 px-4 py-3.5 max-sm:[&_button]:w-full sm:px-5 sm:py-4">
            <Button
              type="button"
              variant="outline"
              onClick={() => setIsAppendConfirmOpen(false)}
            >
              Annulla
            </Button>
            <Button
              type="button"
              onClick={handleAppendImport}
              className="gap-2 bg-primary text-primary-foreground hover:bg-primary/90 hover:text-background"
            >
              <Upload className="size-4" />
              Aggiungi dati
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog
        open={isOverwriteConfirmOpen}
        onOpenChange={setIsOverwriteConfirmOpen}
      >
        <DialogContent className="max-h-[92dvh] w-[calc(100vw-1.75rem)] max-w-[500px] overflow-hidden rounded-2xl border border-border bg-card p-0 shadow-[0_20px_48px_rgba(0,0,0,0.36)] outline-none focus:outline-none focus-visible:outline-none focus-visible:ring-0">
          <DialogHeader className="border-b border-border px-4 py-3.5 sm:px-5 sm:py-4">
            <DialogTitle className="font-sans tabular-nums text-base text-loss">
              Prima di sovrascrivere
            </DialogTitle>
            <DialogDescription className="font-sans text-sm">
              {isFullBackup
                ? 'La sovrascrittura sostituirà i dati di tutti i journal presenti nel file con quelli del file importato.'
                : 'La sovrascrittura sostituirà i dati della pagina aperta con quelli del file importato.'}
            </DialogDescription>
          </DialogHeader>

          <div className="ej-scrollbar max-h-[calc(92dvh-9rem)] space-y-3 overflow-y-auto px-4 py-4 sm:px-5 sm:py-5">
            <div className="rounded-lg border border-loss/30 bg-loss/10 p-4">
              <p className="font-sans text-sm leading-relaxed text-foreground">
                Prima di continuare, ti consigliamo di esportare un backup dei dati attuali.
              </p>
            </div>

            {!isFullBackup && (
              <p className="font-sans text-xs leading-relaxed text-muted-foreground">
                Il backup esportato riguarda i dati attuali di{' '}
                {selectedWorkspaceLabel} e non importa ancora nulla.
              </p>
            )}
          </div>

          <DialogFooter className="border-t border-border bg-background/25 px-4 py-3.5 max-sm:[&_button]:w-full sm:px-5 sm:py-4">
            <Button
              type="button"
              variant="outline"
              onClick={() => setIsOverwriteConfirmOpen(false)}
            >
              Annulla
            </Button>
            {!isFullBackup && (
              <Button
                type="button"
                onClick={() => handleBackupDownload(true)}
                className="gap-2 bg-white text-black hover:bg-white/90 hover:text-black"
              >
                <Download className="size-4" />
                Esporta backup
              </Button>
            )}
            <Button
              type="button"
              onClick={handleReplaceImport}
              className="gap-2 bg-loss text-white hover:bg-loss/90"
            >
              <Upload className="size-4" />
              Sovrascrivi direttamente
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog
        open={isBackupNameOpen}
        onOpenChange={(open) => {
          setIsBackupNameOpen(open);
          if (!open && returnToOverwriteAfterBackup) {
            setIsOverwriteConfirmOpen(true);
          }
        }}
      >
        <DialogContent className="max-h-[92dvh] w-[calc(100vw-1.75rem)] max-w-[500px] overflow-hidden rounded-2xl border border-border bg-card p-0 shadow-[0_20px_48px_rgba(0,0,0,0.36)] outline-none focus:outline-none focus-visible:outline-none focus-visible:ring-0">
          <DialogHeader className="border-b border-border px-4 py-3.5 sm:px-5 sm:py-4">
            <DialogTitle className="flex items-center gap-2 font-sans tabular-nums text-base">
              <Download className="size-4 text-profit" />
              Salva esportazione
            </DialogTitle>
            <DialogDescription className="font-sans text-sm">
              Stai esportando i dati di {selectedWorkspaceLabel}.
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-3 px-4 py-4 sm:px-5 sm:py-5">
            <Label htmlFor="backup-file-name" className="font-sans tabular-nums text-xs tracking-normalr">
              Nome del file
            </Label>
            <Input
              id="backup-file-name"
              value={backupFileName}
              onChange={(event) => setBackupFileName(event.target.value)}
              onBlur={() => {
                if (!backupFileName.trim()) {
                  setBackupFileName(getGuidedExportBaseName(activeWorkspace));
                }
              }}
              onKeyDown={(event) => {
                if (event.key === 'Enter') {
                  event.preventDefault();
                  confirmBackupDownload();
                }
              }}
              className="h-10 border-border bg-background/70 font-sans tabular-nums text-sm "
              autoFocus
            />
            <p className="font-sans text-xs text-muted-foreground">
              Il file verrà salvato come{' '}
              <span className="break-all font-sans tabular-nums text-foreground">
                {normalizeExportFileName(
                  backupFileName,
                  getGuidedExportBaseName(activeWorkspace),
                  'zip'
                )}
              </span>
            </p>
          </div>

          <DialogFooter className="border-t border-border bg-background/25 px-4 py-3.5 max-sm:[&_button]:w-full sm:px-5 sm:py-4">
            <Button
              type="button"
              variant="outline"
              onClick={() => {
                setIsBackupNameOpen(false);
                setIsOverwriteConfirmOpen(returnToOverwriteAfterBackup);
              }}
            >
              Indietro
            </Button>
            <Button
              type="button"
              onClick={confirmBackupDownload}
              className="gap-2 bg-white text-black hover:bg-white/90"
            >
              <Download className="size-4" />
              Scarica file
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </Dialog>
  );
}
