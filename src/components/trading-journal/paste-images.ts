import { toast } from 'sonner';
import { saveUploadedImage } from '@/lib/image-store';
import type { ScreenshotData } from '@/lib/types/trade';

/** What these helpers need from a paste event (React's and the browser's both fit). */
interface PasteEvent {
  clipboardData: DataTransfer | null;
  preventDefault: () => void;
}

/** Images in the clipboard of a paste event (screenshots copied with Cmd/Ctrl+C or the screenshot tool). */
export const getPastedImages = (event: PasteEvent): File[] =>
  Array.from(event.clipboardData?.files ?? []).filter(file => file.type.startsWith('image/'));

/**
 * Stores the pasted images and hands them back as attachments. A single image takes the name typed in
 * the "nome" field; otherwise they are named "Immagine incollata", "Immagine incollata 2"…
 * Returns false when the paste held no image (a normal text paste goes on as usual).
 */
export function pasteImages(
  event: PasteEvent,
  typedName: string,
  onUploaded: (screenshots: ScreenshotData[]) => void
): boolean {
  const files = getPastedImages(event);

  if (files.length === 0) return false;

  event.preventDefault();

  void (async () => {
    const saved: ScreenshotData[] = [];

    for (const [index, file] of files.entries()) {
      const name = files.length === 1 && typedName.trim() ? typedName.trim() : `Immagine incollata${index > 0 ? ` ${index + 1}` : ''}`;

      try {
        saved.push(await saveUploadedImage(file, name));
      } catch (error) {
        toast.error(error instanceof Error ? error.message : 'Impossibile aggiungere l’immagine');
      }
    }

    if (saved.length > 0) {
      onUploaded(saved);
      toast.success(saved.length === 1 ? 'Immagine incollata' : `${saved.length} immagini incollate`);
    }
  })();

  return true;
}
