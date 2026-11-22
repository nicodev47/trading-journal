import { useEffect, useLayoutEffect, useMemo, useRef, useState, type PointerEvent } from 'react';
import { ArrowLeft, ArrowUpRight, Eraser, Hash, MousePointer2, Pencil, Redo2, Slash, Square, Trash2, Type, Undo2, ZoomIn, ZoomOut } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { useCloseAll } from '@/contexts/close-all-context';
import { JournalImage } from '@/components/trading-journal/journal-image';
import { getPreviewImageUrl } from '@/lib/image-upload';
import type { AnnotationShape } from '@/lib/types/trade';
import { cn } from '@/lib/utils';
import { DEFAULT_STROKE, REFERENCE_WIDTH, TEXT_FONT, getHandles, hitTestShape, moveShape, nextMarkerNumber, pointFromEvent, resizeShape, snapLineEnd, type Handle } from './annotation-geometry';
import { AnnotationLayer } from './annotation-layer';

type Tool = 'select' | 'pen' | 'eraser' | 'line' | 'arrow' | 'rect' | 'text' | 'marker';

interface ImageAnnotatorProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** The image as stored on the trade (link or asset://). */
  imageUrl: string;
  title?: string;
  shapes: AnnotationShape[];
  /** Only look at the annotations (the author reading a reviewer's drawings). */
  readOnly?: boolean;
  onSave?: (shapes: AnnotationShape[]) => void;
}

const TOOLS: { id: Tool; label: string; icon: typeof Pencil }[] = [
  { id: 'select', label: 'Seleziona', icon: MousePointer2 },
  { id: 'pen', label: 'Matita', icon: Pencil },
  { id: 'eraser', label: 'Gomma', icon: Eraser },
  { id: 'line', label: 'Linea', icon: Slash },
  { id: 'arrow', label: 'Freccia', icon: ArrowUpRight },
  { id: 'rect', label: 'Riquadro', icon: Square },
  { id: 'text', label: 'Testo', icon: Type },
  { id: 'marker', label: 'Numero', icon: Hash },
];

const ZOOM_STEPS = [1, 1.5, 2, 3, 4, 6];
const ZOOM_MAX = 6;
const COLORS = ['#ff5a5f', '#ffd60a', '#34d27b', '#0a84ff', '#ffffff'];
const THICKNESSES = [
  { value: 2, label: 'Sottile' },
  { value: DEFAULT_STROKE, label: 'Medio' },
  { value: 6, label: 'Spesso' },
];
const HIT_TOLERANCE = 0.025;
/** A grip counts as touched within this many pixels. */
const HANDLE_REACH = 12;
/** Radius of the eraser on screen, in pixels. */
const ERASER_RADIUS = 12;

/** The eraser's cursor: a circle as big as what it rubs out. */
const ERASER_CURSOR = (() => {
  const size = ERASER_RADIUS * 2 + 4;
  const c = size / 2;
  const svg =
    `<svg xmlns='http://www.w3.org/2000/svg' width='${size}' height='${size}'>` +
    `<circle cx='${c}' cy='${c}' r='${ERASER_RADIUS}' fill='rgba(255,255,255,0.15)' stroke='#000' stroke-width='3'/>` +
    `<circle cx='${c}' cy='${c}' r='${ERASER_RADIUS}' fill='none' stroke='#fff' stroke-width='1.5'/></svg>`;

  return `url("data:image/svg+xml,${encodeURIComponent(svg)}") ${c} ${c}, crosshair`;
})();

/**
 * The mouse cursor of the pencil tool: a pen whose body has the colour in use, with its tip as the
 * pointing spot (like the annotation pen of Zoom). The other drawing tools use the crosshair.
 */
const penCursor = (color: string) => {
  const svg =
    `<svg xmlns='http://www.w3.org/2000/svg' width='32' height='32' viewBox='0 0 32 32'>` +
    `<g stroke='#111' stroke-width='1.4' stroke-linejoin='round'>` +
    `<path d='M22 4 L25 1 L31 7 L28 10 Z' fill='#e5e5ea'/>` +
    `<path d='M5 21 L22 4 L28 10 L11 27 Z' fill='${color}'/>` +
    `<path d='M5 21 L11 27 L3 29 Z' fill='#f4e3c1'/>` +
    `<path d='M3 29 L4.2 25 L7 27.8 Z' fill='#111'/>` +
    `</g></svg>`;

  return `url("data:image/svg+xml,${encodeURIComponent(svg)}") 3 29, crosshair`;
};

const makeId = () => `s-${Math.random().toString(36).slice(2, 9)}${Date.now().toString(36)}`;

type Drag =
  | { mode: 'move'; start: { x: number; y: number }; original: AnnotationShape }
  | { mode: 'resize'; handle: Handle['id']; original: AnnotationShape }
  | { mode: 'pan'; clientX: number; clientY: number; left: number; top: number };

/** Draw arrows, boxes, text, numbers and free lines over an image; the drawings never touch the image. */
export function ImageAnnotator({ open, onOpenChange, imageUrl, title, shapes, readOnly = false, onSave }: ImageAnnotatorProps) {
  const closeAllWindows = useCloseAll();
  const [draft, setDraft] = useState<AnnotationShape[]>(shapes);
  const [past, setPast] = useState<AnnotationShape[][]>([]);
  const [future, setFuture] = useState<AnnotationShape[][]>([]);
  const [tool, setTool] = useState<Tool>('arrow');
  const [color, setColor] = useState(COLORS[0]);
  const [thickness, setThickness] = useState(DEFAULT_STROKE);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [drawing, setDrawing] = useState<AnnotationShape | null>(null);
  const [live, setLive] = useState<AnnotationShape | null>(null);
  const [textEdit, setTextEdit] = useState<{ x: number; y: number; value: string; editId?: string; numeric?: boolean } | null>(null);
  const [box, setBox] = useState({ width: 0, height: 0 });
  const [zoom, setZoom] = useState(1);
  // The width the image has at 100%: zooming scales it from there (the drawings are relative, so they follow).
  const [baseWidth, setBaseWidth] = useState(0);
  const [failed, setFailed] = useState(false);
  // States (not plain refs) so measuring and the wheel start as soon as the window has really been drawn.
  const [container, setContainer] = useState<HTMLDivElement | null>(null);
  const [scroller, setScroller] = useState<HTMLDivElement | null>(null);
  const startRef = useRef<{ x: number; y: number } | null>(null);
  const textInputRef = useRef<HTMLInputElement>(null);
  const textOpenedAt = useRef(0);
  // What is being drawn or edited is also kept in refs: a quick drag can end before the screen has re-drawn.
  const drawingRef = useRef<AnnotationShape | null>(null);
  const liveRef = useRef<AnnotationShape | null>(null);
  const dragRef = useRef<Drag | null>(null);
  // While the eraser is dragged: the drawings as they are being rubbed out (one undo step at the end).
  const [erased, setErased] = useState<AnnotationShape[] | null>(null);
  const erasedRef = useRef<AnnotationShape[] | null>(null);
  const lastErase = useRef<{ x: number; y: number } | null>(null);
  const zoomAnchor = useRef<{ fx: number; fy: number; clientX: number; clientY: number } | null>(null);
  const aspect = box.width > 0 && box.height > 0 ? box.width / box.height : 1;

  const setCurrentDrawing = (shape: AnnotationShape | null) => {
    drawingRef.current = shape;
    setDrawing(shape);
  };
  const setCurrentLive = (shape: AnnotationShape | null) => {
    liveRef.current = shape;
    setLive(shape);
  };

  const displayed = useMemo(() => {
    const source = erased ?? draft;
    const base = live ? source.map(shape => (shape.id === live.id ? live : shape)) : source;

    return drawing ? [...base, drawing] : base;
  }, [draft, drawing, live, erased]);

  /**
   * Rubs out what is under the eraser at (x, y): a pencil line loses only the bit under it (and may
   * split in two), any other drawing is removed as soon as it is touched.
   */
  const eraseAt = (shapes: AnnotationShape[], x: number, y: number): AnnotationShape[] => {
    const rx = ERASER_RADIUS / Math.max(1, box.width);
    const ry = ERASER_RADIUS / Math.max(1, box.height);
    const inside = (px: number, py: number) => ((px - x) / rx) ** 2 + ((py - y) / ry) ** 2 <= 1;
    const result: AnnotationShape[] = [];

    for (const shape of shapes) {
      if (shape.kind === 'pen') {
        if (!shape.points.some(([px, py]) => inside(px, py))) {
          result.push(shape);
          continue;
        }

        let piece: [number, number][] = [];
        let first = true;
        const flush = () => {
          if (piece.length >= 2) {
            result.push({ ...shape, id: first ? shape.id : makeId(), points: piece });
            first = false;
          }
          piece = [];
        };

        for (const point of shape.points) {
          if (inside(point[0], point[1])) flush();
          else piece.push(point);
        }
        flush();
        continue;
      }

      if (!hitTestShape(shape, x, y, Math.max(rx, ry), aspect)) result.push(shape);
    }

    return result;
  };
  const selected = displayed.find(shape => shape.id === selectedId) ?? null;

  // Each time the window opens it starts from the saved drawings.
  useEffect(() => {
    if (!open) return;

    setDraft(shapes);
    setPast([]);
    setFuture([]);
    setSelectedId(null);
    setCurrentDrawing(null);
    setCurrentLive(null);
    setTextEdit(null);
    setFailed(false);
    setZoom(1);
    setTool('arrow');
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  // The drawings follow the size of the image on screen.
  useEffect(() => {
    if (!open || !container) return;

    const measure = () => setBox({ width: container.clientWidth, height: container.clientHeight });
    const observer = new ResizeObserver(measure);

    measure();
    observer.observe(container);

    return () => observer.disconnect();
  }, [open, container]);

  // The width at 100% is remembered, so zooming has something to scale.
  useEffect(() => {
    if (zoom === 1 && box.width > 0) setBaseWidth(box.width);
  }, [zoom, box.width]);

  const stepZoom = (current: number, direction: 1 | -1) => {
    const index = ZOOM_STEPS.findIndex(step => step >= current - 0.001);
    const next = Math.min(ZOOM_STEPS.length - 1, Math.max(0, (index === -1 ? ZOOM_STEPS.length - 1 : index) + direction));

    return ZOOM_STEPS[next];
  };

  // The scroll wheel zooms the image, towards the cursor (the pinch of a trackpad does too).
  useEffect(() => {
    if (!scroller || !container) return;

    const onWheel = (event: WheelEvent) => {
      event.preventDefault();

      const rect = container.getBoundingClientRect();

      zoomAnchor.current = {
        fx: rect.width > 0 ? (event.clientX - rect.left) / rect.width : 0.5,
        fy: rect.height > 0 ? (event.clientY - rect.top) / rect.height : 0.5,
        clientX: event.clientX,
        clientY: event.clientY,
      };
      setZoom(current => Math.min(ZOOM_MAX, Math.max(1, current * (event.deltaY < 0 ? 1.18 : 1 / 1.18))));
    };

    scroller.addEventListener('wheel', onWheel, { passive: false });

    return () => scroller.removeEventListener('wheel', onWheel);
  }, [scroller, container]);

  // After zooming with the wheel, the point under the cursor stays under the cursor.
  useLayoutEffect(() => {
    const anchor = zoomAnchor.current;

    zoomAnchor.current = null;

    if (!anchor || !scroller || !container) return;

    const rect = container.getBoundingClientRect();

    scroller.scrollLeft += rect.left + anchor.fx * rect.width - anchor.clientX;
    scroller.scrollTop += rect.top + anchor.fy * rect.height - anchor.clientY;
  }, [zoom, scroller, container]);

  const commit = (next: AnnotationShape[]) => {
    setPast(current => [...current, draft]);
    setFuture([]);
    setDraft(next);
  };

  const undo = () => {
    const previous = past[past.length - 1];

    if (!previous) return;

    setFuture(current => [draft, ...current]);
    setPast(current => current.slice(0, -1));
    setDraft(previous);
    setSelectedId(null);
  };

  const redo = () => {
    const next = future[0];

    if (!next) return;

    setPast(current => [...current, draft]);
    setFuture(current => current.slice(1));
    setDraft(next);
  };

  const removeSelected = () => {
    if (!selectedId) return;

    commit(draft.filter(shape => shape.id !== selectedId));
    setSelectedId(null);
  };

  /** Changes the selected drawing (colour, thickness…) as one undoable step. */
  const updateSelected = (change: (shape: AnnotationShape) => AnnotationShape) => {
    if (!selectedId) return;

    commit(draft.map(shape => (shape.id === selectedId ? change(shape) : shape)));
  };

  const pickColor = (next: string) => {
    setColor(next);
    updateSelected(shape => ({ ...shape, color: next }));
  };

  // What is drawn keeps the same size on screen whatever the zoom: zoomed in, it is finer on the image.
  const pickThickness = (next: number) => {
    setThickness(next);
    updateSelected(shape => (shape.kind === 'text' || shape.kind === 'marker' ? shape : { ...shape, width: next / zoom }));
  };

  const pointOf = (event: PointerEvent<SVGSVGElement>) =>
    pointFromEvent(event.clientX, event.clientY, event.currentTarget.getBoundingClientRect());

  const capture = (event: PointerEvent<SVGSVGElement>) => {
    try {
      // Keeps the drag going when the pointer leaves the image.
      event.currentTarget.setPointerCapture(event.pointerId);
    } catch {
      // Not every pointer can be captured; the drag still works inside the image.
    }
  };

  const handleDown = (event: PointerEvent<SVGSVGElement>) => {
    if (readOnly) return;

    // The click that starts a drawing must not move the keyboard focus away (it would close the text field).
    event.preventDefault();

    if (textEdit) {
      commitText();
      return;
    }

    const { x, y } = pointOf(event);

    if (tool === 'select') {
      // A grip of the selected drawing, then a drawing, then the empty image (which is dragged around).
      const grip = selected
        ? getHandles(selected, aspect).find(handle => Math.hypot((x - handle.x) * box.width, (y - handle.y) * box.height) <= HANDLE_REACH)
        : undefined;

      capture(event);

      if (selected && grip) {
        dragRef.current = { mode: 'resize', handle: grip.id, original: selected };
        return;
      }

      const hit = [...draft].reverse().find(shape => hitTestShape(shape, x, y, HIT_TOLERANCE, aspect));

      if (hit) {
        setSelectedId(hit.id);
        dragRef.current = { mode: 'move', start: { x, y }, original: hit };
        return;
      }

      // Holding the left button on the empty image moves it around.
      setSelectedId(null);
      dragRef.current = { mode: 'pan', clientX: event.clientX, clientY: event.clientY, left: scroller?.scrollLeft ?? 0, top: scroller?.scrollTop ?? 0 };
      return;
    }

    if (tool === 'eraser') {
      capture(event);
      setSelectedId(null);
      lastErase.current = { x, y };
      erasedRef.current = eraseAt(draft, x, y);
      setErased(erasedRef.current);
      return;
    }

    if (tool === 'marker') {
      commit([...draft, { id: makeId(), kind: 'marker', color, size: 1 / zoom, x, y, n: nextMarkerNumber(draft) }]);
      return;
    }

    if (tool === 'text') {
      textOpenedAt.current = Date.now();
      setTextEdit({ x, y, value: '' });
      return;
    }

    capture(event);
    startRef.current = { x, y };
    setSelectedId(null);
    setCurrentDrawing(
      tool === 'pen'
        ? { id: makeId(), kind: 'pen', color, width: thickness / zoom, points: [[x, y]] }
        : tool === 'arrow' || tool === 'line'
          ? { id: makeId(), kind: tool, color, width: thickness / zoom, x1: x, y1: y, x2: x, y2: y }
          : { id: makeId(), kind: 'rect', color, width: thickness / zoom, x, y, w: 0, h: 0 }
    );
  };

  const handleMove = (event: PointerEvent<SVGSVGElement>) => {
    const drag = dragRef.current;

    if (drag) {
      if (drag.mode === 'pan') {
        if (scroller) {
          scroller.scrollLeft = drag.left - (event.clientX - drag.clientX);
          scroller.scrollTop = drag.top - (event.clientY - drag.clientY);
        }
        return;
      }

      const point = pointOf(event);

      setCurrentLive(
        drag.mode === 'move'
          ? moveShape(drag.original, point.x - drag.start.x, point.y - drag.start.y, aspect)
          : resizeShape(
              drag.original,
              drag.handle,
              // Shift straightens a line or arrow while one of its ends is dragged.
              event.shiftKey && (drag.original.kind === 'line' || drag.original.kind === 'arrow')
                ? drag.handle === 'start'
                  ? snapLineEnd(drag.original.x2, drag.original.y2, point.x, point.y, aspect)
                  : snapLineEnd(drag.original.x1, drag.original.y1, point.x, point.y, aspect)
                : point,
              aspect
            )
      );
      return;
    }

    if (erasedRef.current) {
      const point = pointOf(event);
      const from = lastErase.current ?? point;
      // A fast stroke is filled in, so nothing between two mouse positions is skipped.
      const steps = Math.max(1, Math.ceil(Math.hypot((point.x - from.x) * box.width, (point.y - from.y) * box.height) / (ERASER_RADIUS * 0.6)));
      let shapes = erasedRef.current;

      for (let step = 1; step <= steps; step++) {
        shapes = eraseAt(shapes, from.x + ((point.x - from.x) * step) / steps, from.y + ((point.y - from.y) * step) / steps);
      }

      lastErase.current = point;
      erasedRef.current = shapes;
      setErased(shapes);
      return;
    }

    const start = startRef.current;
    const current = drawingRef.current;

    if (!current || !start) return;

    const { x, y } = pointOf(event);

    if (current.kind === 'pen') setCurrentDrawing({ ...current, points: [...current.points, [x, y]] });
    else if (current.kind === 'arrow' || current.kind === 'line') {
      // Shift keeps the line straight: horizontal, vertical or at 45°.
      const end = event.shiftKey ? snapLineEnd(current.x1, current.y1, x, y, aspect) : { x, y };

      setCurrentDrawing({ ...current, x2: end.x, y2: end.y });
    }
    else if (current.kind === 'rect') setCurrentDrawing({ ...current, x: Math.min(start.x, x), y: Math.min(start.y, y), w: Math.abs(x - start.x), h: Math.abs(y - start.y) });
  };

  const handleUp = () => {
    if (erasedRef.current) {
      const result = erasedRef.current;
      const changed = result.length !== draft.length || result.some((shape, index) => shape !== draft[index]);

      erasedRef.current = null;
      lastErase.current = null;
      setErased(null);

      if (changed) commit(result);
      return;
    }

    if (dragRef.current) {
      const edited = liveRef.current;

      dragRef.current = null;
      setCurrentLive(null);

      if (edited) commit(draft.map(shape => (shape.id === edited.id ? edited : shape)));
      return;
    }

    const finished = drawingRef.current;

    startRef.current = null;
    setCurrentDrawing(null);

    if (!finished) return;

    const meaningful =
      finished.kind === 'pen'
        ? finished.points.length >= 2
        : finished.kind === 'arrow' || finished.kind === 'line'
          ? Math.hypot(finished.x2 - finished.x1, finished.y2 - finished.y1) > 0.015
          : finished.kind === 'rect'
            ? finished.w > 0.008 && finished.h > 0.008
            : true;

    if (meaningful) commit([...draft, finished]);
  };

  // Double click on a text or a number: change what it says.
  const handleDoubleClick = (event: React.MouseEvent<SVGSVGElement>) => {
    if (readOnly) return;

    const { x, y } = pointFromEvent(event.clientX, event.clientY, event.currentTarget.getBoundingClientRect());
    const hit = [...draft].reverse().find(shape => (shape.kind === 'text' || shape.kind === 'marker') && hitTestShape(shape, x, y, HIT_TOLERANCE, aspect));

    if (!hit || (hit.kind !== 'text' && hit.kind !== 'marker')) return;

    textOpenedAt.current = Date.now();
    setSelectedId(hit.id);
    setTextEdit({ x: hit.x, y: hit.y, value: hit.kind === 'text' ? hit.text : String(hit.n), editId: hit.id, numeric: hit.kind === 'marker' });
  };

  // The text field takes the keyboard as soon as it is on screen.
  useEffect(() => {
    if (!textEdit) return;

    const frame = requestAnimationFrame(() => {
      textInputRef.current?.focus();
      textInputRef.current?.select();
    });

    return () => cancelAnimationFrame(frame);
    // Only when the field opens (its position changes), not on every letter typed.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [textEdit?.x, textEdit?.y, textEdit?.editId]);

  const commitText = () => {
    if (textEdit) {
      const value = textEdit.value.trim();

      if (textEdit.editId) {
        if (value) {
          updateShapeById(textEdit.editId, shape =>
            shape.kind === 'text' ? { ...shape, text: value } : shape.kind === 'marker' && Number.isFinite(Number(value)) ? { ...shape, n: Math.max(0, Math.round(Number(value))) } : shape
          );
        }
      } else if (value) {
        commit([...draft, { id: makeId(), kind: 'text', color, size: 1 / zoom, x: textEdit.x, y: textEdit.y, text: value }]);
      }
    }

    setTextEdit(null);
  };

  const updateShapeById = (id: string, change: (shape: AnnotationShape) => AnnotationShape) =>
    commit(draft.map(shape => (shape.id === id ? change(shape) : shape)));

  const hasChanges = past.length > 0;

  const zoomControls = (
    <div className="flex items-center gap-1" role="group" aria-label="Zoom">
      <Button type="button" size="icon" variant="ghost" className="size-8" aria-label="Riduci lo zoom" disabled={zoom <= 1} onClick={() => setZoom(current => stepZoom(current, -1))}>
        <ZoomOut className="size-4" />
      </Button>
      <button
        type="button"
        aria-label="Torna alla dimensione intera"
        title="Torna alla dimensione intera"
        disabled={zoom === 1}
        onClick={() => setZoom(1)}
        className="h-8 min-w-12 rounded-lg px-2 font-sans text-xs font-medium tabular-nums text-muted-foreground transition-colors hover:bg-white/10 hover:text-foreground disabled:pointer-events-none"
      >
        {Math.round(zoom * 100)}%
      </button>
      <Button type="button" size="icon" variant="ghost" className="size-8" aria-label="Ingrandisci" disabled={zoom >= ZOOM_MAX} onClick={() => setZoom(current => stepZoom(current, 1))}>
        <ZoomIn className="size-4" />
      </Button>
    </div>
  );

  const editing = textEdit ? displayed.find(shape => shape.id === textEdit.editId) : undefined;

  // The arrow (and Esc, or a click outside) goes back to the window underneath; the X closes them all.
  const back = () => onOpenChange(false);
  const closeAll = closeAllWindows ?? back;

  return (
    <Dialog open={open} onOpenChange={next => (next ? onOpenChange(true) : closeAll())}>
      <DialogContent
        onEscapeKeyDown={event => {
          event.preventDefault();
          if (!selectedId) back();
        }}
        onInteractOutside={event => {
          event.preventDefault();
          back();
        }}
        className="flex max-h-[94dvh] w-[calc(100vw-1.5rem)] max-w-5xl flex-col gap-0 overflow-hidden border-border bg-card p-0"
        onKeyDown={event => {
          const typing = (event.target as HTMLElement).tagName === 'INPUT';

          if (readOnly || typing) return;

          if ((event.key === 'Delete' || event.key === 'Backspace') && selectedId) {
            event.preventDefault();
            removeSelected();
          }

          if (event.key === 'Escape' && selectedId) {
            event.preventDefault();
            event.stopPropagation();
            setSelectedId(null);
          }

          if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'z') {
            event.preventDefault();
            if (event.shiftKey) redo();
            else undo();
          }
        }}
      >
        {closeAllWindows && (
          <button
            type="button"
            onClick={back}
            aria-label="Indietro"
            title="Indietro"
            className="absolute right-10 top-2 z-10 flex size-8 items-center justify-center rounded-lg opacity-70 transition-opacity hover:opacity-100 focus-visible:ring-1 focus-visible:ring-ring/50"
          >
            <ArrowLeft className="size-4" />
          </button>
        )}
        <DialogHeader className={cn('border-b border-border px-4 py-3 text-left sm:px-5', closeAllWindows ? 'pr-20' : 'pr-12')}>
          <DialogTitle className="font-sans text-base">{readOnly ? 'Annotazioni' : 'Annota l’immagine'}</DialogTitle>
          <DialogDescription className="font-sans text-xs">
            {title ||
              (readOnly
                ? 'I disegni di chi ha rivisto il trade. Rotella del mouse per ingrandire.'
                : 'Disegna sopra l’immagine: l’originale non viene modificato. Con “Seleziona” puoi spostare, ridimensionare e cambiare ogni disegno; rotella del mouse per ingrandire.')}
          </DialogDescription>
        </DialogHeader>

        {!readOnly && (
          <div className="flex flex-wrap items-center gap-x-4 gap-y-2 border-b border-border px-4 py-2.5 sm:px-5">
            <div className="flex flex-wrap gap-1">
              {TOOLS.map(item => (
                <button
                  key={item.id}
                  type="button"
                  title={item.label}
                  aria-label={item.label}
                  aria-pressed={tool === item.id}
                  onClick={() => setTool(item.id)}
                  className={cn(
                    'flex h-8 items-center gap-1.5 rounded-lg border px-2.5 font-sans text-xs font-medium transition-colors',
                    tool === item.id ? 'border-white/50 bg-white/15 text-foreground' : 'border-transparent text-muted-foreground hover:bg-white/10 hover:text-foreground'
                  )}
                >
                  <item.icon className="size-3.5" />
                  <span className="hidden sm:inline">{item.label}</span>
                </button>
              ))}
            </div>

            <div className="flex items-center gap-1.5" role="group" aria-label="Colore">
              {COLORS.map(item => {
                const current = selected ? selected.color === item : color === item;

                return (
                  <button
                    key={item}
                    type="button"
                    aria-label={`Colore ${item}`}
                    aria-pressed={current}
                    onClick={() => pickColor(item)}
                    className={cn('size-6 rounded-full border-2 transition-transform', current ? 'scale-110 border-white' : 'border-white/20 hover:scale-105')}
                    style={{ backgroundColor: item }}
                  />
                );
              })}
            </div>

            <div className="flex items-center gap-1" role="group" aria-label="Spessore">
              {THICKNESSES.map(item => {
                const current = selected && selected.kind !== 'text' && selected.kind !== 'marker' ? (selected.width ?? DEFAULT_STROKE) === item.value : thickness === item.value;

                return (
                  <button
                    key={item.value}
                    type="button"
                    title={item.label}
                    aria-label={`Spessore ${item.label.toLowerCase()}`}
                    aria-pressed={current}
                    disabled={selected?.kind === 'text' || selected?.kind === 'marker'}
                    onClick={() => pickThickness(item.value)}
                    className={cn(
                      'flex h-8 w-9 items-center justify-center rounded-lg border transition-colors disabled:opacity-30',
                      current ? 'border-white/50 bg-white/15' : 'border-transparent hover:bg-white/10'
                    )}
                  >
                    <span className="block w-5 rounded-full bg-foreground" style={{ height: item.value }} />
                  </button>
                );
              })}
            </div>

            <div className="flex gap-1">
              <Button type="button" size="icon" variant="ghost" className="size-8" aria-label="Annulla l’ultima azione" disabled={past.length === 0} onClick={undo}>
                <Undo2 className="size-4" />
              </Button>
              <Button type="button" size="icon" variant="ghost" className="size-8" aria-label="Ripeti" disabled={future.length === 0} onClick={redo}>
                <Redo2 className="size-4" />
              </Button>
              <Button type="button" size="sm" variant="ghost" className="h-8 gap-1.5 text-xs" disabled={!selectedId} onClick={removeSelected}>
                <Trash2 className="size-3.5" />
                Elimina selezionato
              </Button>
              <Button
                type="button"
                size="sm"
                variant="ghost"
                className="h-8 text-xs text-muted-foreground"
                disabled={draft.length === 0}
                onClick={() => {
                  commit([]);
                  setSelectedId(null);
                }}
              >
                Cancella tutto
              </Button>
            </div>

            {zoomControls}
          </div>
        )}

        {readOnly && <div className="flex justify-end border-b border-border px-4 py-1.5 sm:px-5">{zoomControls}</div>}

        <div ref={setScroller} className="ej-scrollbar flex min-h-0 flex-1 overflow-auto bg-black/30 p-3 sm:p-4">
          {failed ? (
            <p className="m-auto max-w-md px-4 py-10 text-center font-sans text-sm text-muted-foreground">
              Questa immagine non si carica, quindi non si può annotare. Controlla che il link sia ancora valido.
            </p>
          ) : (
            <div
              ref={setContainer}
              className={cn('relative m-auto select-none', zoom > 1 ? 'shrink-0' : 'inline-block max-w-full')}
              style={zoom > 1 && baseWidth > 0 ? { width: baseWidth * zoom } : undefined}
            >
              <JournalImage
                url={imageUrl}
                src={getPreviewImageUrl(imageUrl)}
                alt="Immagine del trade"
                draggable={false}
                className={cn('block select-none', zoom > 1 ? 'h-auto w-full max-w-none' : 'max-h-[62dvh] max-w-full')}
                // The drawing layer takes the size the image has once it is loaded.
                onLoad={event => setBox({ width: event.currentTarget.clientWidth, height: event.currentTarget.clientHeight })}
                onError={() => setFailed(true)}
              />
              {box.width > 0 && (
                <svg
                  width="100%"
                  height="100%"
                  viewBox={`0 0 ${box.width} ${box.height}`}
                  preserveAspectRatio="none"
                  className="absolute inset-0 h-full w-full touch-none"
                  style={{ cursor: readOnly || tool === 'select' ? 'default' : tool === 'text' ? 'text' : tool === 'pen' ? penCursor(color) : tool === 'eraser' ? ERASER_CURSOR : 'crosshair' }}
                  onPointerDown={handleDown}
                  onPointerMove={handleMove}
                  onPointerUp={handleUp}
                  onPointerCancel={handleUp}
                  onDoubleClick={handleDoubleClick}
                >
                  <AnnotationLayer shapes={displayed} width={box.width} height={box.height} selectedId={readOnly ? null : selectedId} />
                </svg>
              )}
              {textEdit && (
                <input
                  ref={textInputRef}
                  value={textEdit.value}
                  inputMode={textEdit.numeric ? 'numeric' : undefined}
                  onChange={event => setTextEdit({ ...textEdit, value: event.target.value })}
                  onKeyDown={event => {
                    if (event.key === 'Enter') commitText();
                    if (event.key === 'Escape') {
                      event.stopPropagation();
                      setTextEdit(null);
                    }
                  }}
                  onBlur={() => {
                    // A focus lost an instant after opening is the click that opened it: take the focus back.
                    if (Date.now() - textOpenedAt.current < 250) textInputRef.current?.focus();
                    else commitText();
                  }}
                  placeholder={textEdit.numeric ? 'Numero' : 'Scrivi e premi Invio'}
                  size={Math.max(4, textEdit.value.length + 1)}
                  className={cn(
                    'absolute z-10 -translate-y-1/2 outline-none',
                    textEdit.numeric
                      ? 'h-8 w-48 rounded-md border border-white/40 bg-black/80 px-2 font-sans text-sm text-white'
                      : // A text is written already looking as it will once confirmed: same size, colour and outline.
                        'border-0 bg-transparent p-0 placeholder:font-normal placeholder:text-white/50'
                  )}
                  style={{
                    left: `${(editing && editing.kind === 'marker' ? editing.x : textEdit.x) * 100}%`,
                    top: `${textEdit.y * 100}%`,
                    ...(textEdit.numeric
                      ? {}
                      : (() => {
                          const size = editing && editing.kind === 'text' ? editing.size ?? 1 : 1 / zoom;
                          const unit = box.width / REFERENCE_WIDTH;

                          return {
                            color: editing && editing.kind === 'text' ? editing.color : color,
                            fontFamily: 'Inter, system-ui, sans-serif',
                            fontWeight: 700,
                            fontSize: TEXT_FONT * unit * size,
                            lineHeight: 1.2,
                            WebkitTextStroke: `${4 * unit * size}px rgba(0,0,0,0.75)`,
                            paintOrder: 'stroke fill',
                            caretColor: '#fff',
                          };
                        })()),
                  }}
                />
              )}
            </div>
          )}
        </div>

        <DialogFooter className="border-t border-border px-4 py-3 max-sm:[&_button]:w-full sm:px-5">
          {readOnly ? (
            <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
              Chiudi
            </Button>
          ) : (
            <>
              <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
                Annulla
              </Button>
              <Button
                type="button"
                className="bg-[#0a84ff] text-white hover:bg-[#0a84ff]/90"
                disabled={!hasChanges && draft === shapes}
                onClick={() => {
                  onSave?.(draft);
                  onOpenChange(false);
                }}
              >
                Salva annotazioni
              </Button>
            </>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
