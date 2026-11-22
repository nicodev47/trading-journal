import { useEffect, useRef, useState } from 'react';
import { Plus, Trash2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { getRomeUtcLabel } from '@/lib/timezone';
import { cn } from '@/lib/utils';
import { replaceSuggestion } from '@/lib/suggested-value';
import { MAX_LABEL_LENGTH, capitalizeSetup, type OperatingWindowConfig } from '@/lib/preferences';

interface WindowsEditorProps {
  value: OperatingWindowConfig[];
  onChange: (windows: OperatingWindowConfig[]) => void;
  /** The first window added comes already filled in with the suggestion (onboarding), as real, editable values. */
  prefillFirst?: boolean;
}

const isValidClock = (value: string) => {
  const match = /^(\d{2}):(\d{2})$/.exec(value);

  if (!match) return false;

  const hours = Number(match[1]);
  const minutes = Number(match[2]);

  return (hours <= 23 && minutes <= 59) || (hours === 24 && minutes === 0);
};

type Field = 'name' | 'start' | 'end';

function TimeInput({
  value,
  label,
  placeholder = '00:00',
  inputRef,
  onCommit,
  onComplete,
  className,
  suggested,
  onTouched,
}: {
  value: string;
  label: string;
  className?: string;
  /** The value is the proposed one: typing replaces it instead of adding to it. */
  suggested?: boolean;
  onTouched?: () => void;
  placeholder?: string;
  inputRef?: React.Ref<HTMLInputElement>;
  onCommit: (value: string) => void;
  onComplete?: () => void;
}) {
  const [draft, setDraft] = useState(value);

  useEffect(() => setDraft(value), [value]);

  const type = (text: string) => {
    const digits = text.replace(/\D/g, '').slice(0, 4);
    const formatted = digits.length > 2 ? `${digits.slice(0, 2)}:${digits.slice(2)}` : digits;

    setDraft(formatted);

    if (isValidClock(formatted)) {
      onCommit(formatted);
      if (formatted.length === 5) onComplete?.();
    }
  };

  return (
    <Input
      ref={inputRef}
      value={draft}
      inputMode="numeric"
      // A proposed time is already 5 characters long: the limit would block the first key that replaces it.
      maxLength={suggested ? undefined : 5}
      placeholder={placeholder}
      aria-label={label}
      onChange={event => {
        if (suggested) {
          onTouched?.();
          type(replaceSuggestion(draft, event.target.value));
          return;
        }

        type(event.target.value);
      }}
      onBlur={() => {
        if (!isValidClock(draft)) setDraft(value);
      }}
      className={cn('w-[96px] text-left tabular-nums max-sm:w-full', className)}
    />
  );
}

function WindowRow({
  window,
  index,
  onUpdate,
  onRemove,
  suggested,
  onTouched,
}: {
  window: OperatingWindowConfig;
  index: number;
  onUpdate: (patch: Partial<OperatingWindowConfig>) => void;
  onRemove: () => void;
  /** Fields still holding the proposed value. */
  suggested?: Set<Field>;
  onTouched?: (field: Field) => void;
}) {
  const endRef = useRef<HTMLInputElement>(null);
  const suggest = index === 0;

  return (
    <div className="grid grid-cols-[1fr_auto_auto_auto] items-center gap-2 max-sm:grid-cols-[1fr_auto]">
      <Input
        value={window.name}
        maxLength={MAX_LABEL_LENGTH}
        placeholder={suggest ? 'Apertura NY' : 'Nome (es. Apertura)'}
        onChange={event => {
          if (suggested?.has('name')) {
            onTouched?.('name');
            onUpdate({ name: replaceSuggestion(window.name, event.target.value) });
            return;
          }

          onUpdate({ name: event.target.value });
        }}
        onBlur={event => onUpdate({ name: capitalizeSetup(event.target.value) })}
        className="max-sm:col-span-1"
      />
      <Button
        type="button"
        variant="ghost"
        size="icon"
        aria-label="Rimuovi finestra"
        className="text-muted-foreground sm:order-last"
        onClick={onRemove}
      >
        <Trash2 className="size-4" />
      </Button>
      <TimeInput
        value={window.start}
        label="Inizio"
        placeholder={suggest ? '15:30' : '00:00'}
        onCommit={start => onUpdate({ start })}
        onComplete={() => endRef.current?.focus()}
        suggested={suggested?.has('start')}
        onTouched={() => onTouched?.('start')}
      />
      <TimeInput
        value={window.end}
        label="Fine"
        placeholder={suggest ? '16:10' : '00:00'}
        inputRef={endRef}
        onCommit={end => onUpdate({ end })}
        suggested={suggested?.has('end')}
        onTouched={() => onTouched?.('end')}
      />
    </div>
  );
}

export function WindowsEditor({ value, onChange, prefillFirst }: WindowsEditorProps) {
  // The prefilled row and which of its fields still hold the proposed value.
  const [suggestion, setSuggestion] = useState<{ id: string; fields: Set<Field> } | null>(null);
  const update = (id: string, patch: Partial<OperatingWindowConfig>) =>
    onChange(value.map(item => (item.id === id ? { ...item, ...patch } : item)));

  const add = () => {
    const id = `w-${Date.now()}`;

    if (prefillFirst && value.length === 0) {
      setSuggestion({ id, fields: new Set<Field>(['name', 'start', 'end']) });
      onChange([{ id, name: 'Apertura NY', start: '15:30', end: '16:10' }]);
      return;
    }

    onChange([...value, { id, name: '', start: '', end: '' }]);
  };

  const touch = (id: string, field: Field) =>
    setSuggestion(current => {
      if (!current || current.id !== id || !current.fields.has(field)) return current;

      const fields = new Set(current.fields);

      fields.delete(field);

      return { id, fields };
    });

  return (
    <div className="flex flex-col gap-3">
      {value.map((window, index) => (
        <WindowRow
          key={window.id}
          window={window}
          index={index}
          onUpdate={patch => update(window.id, patch)}
          suggested={suggestion?.id === window.id ? suggestion.fields : undefined}
          onTouched={field => touch(window.id, field)}
          onRemove={() => onChange(value.filter(item => item.id !== window.id))}
        />
      ))}

      <Button type="button" variant="outline" size="sm" className="w-fit gap-2" onClick={add}>
        <Plus className="size-4" />
        Aggiungi finestra
      </Button>

      <p className="text-xs text-muted-foreground">
        Questi orari seguono il fuso orario di Roma ({getRomeUtcLabel()}).
      </p>

      {value.length === 0 && (
        <p className="text-xs text-muted-foreground">
          Non hai una finestra fissa? Nessun problema: userai fasce orarie automatiche calcolate dai tuoi trade.
        </p>
      )}
    </div>
  );
}
