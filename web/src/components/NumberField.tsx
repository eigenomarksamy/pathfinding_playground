import { useState } from 'react';

interface NumberFieldProps {
  label: string;
  suffix?: string;
  value: number;
  min: number;
  max: number;
  onCommit(value: number): void;
}

/**
 * a whole number that takes effect on Enter or on leaving the field, never at each key, since
 * half a number is another number. what is out of range is brought into it.
 */
export function NumberField({ label, suffix, value, min, max, onCommit }: NumberFieldProps) {
  // what is being typed, or null while the field shows the value.
  const [draft, setDraft] = useState<string | null>(null);

  const commit = () => {
    const typed = draft === null || draft.trim() === '' ? Number.NaN : Math.round(Number(draft));
    setDraft(null);
    if (Number.isFinite(typed)) {
      onCommit(Math.min(Math.max(typed, min), max));
    }
  };

  return (
    <label className="number">
      <span>{label}</span>
      <input
        type="number"
        inputMode="numeric"
        min={min}
        max={max}
        step={1}
        value={draft ?? value}
        onChange={(event) => setDraft(event.currentTarget.value)}
        onBlur={commit}
        onKeyDown={(event) => event.key === 'Enter' && commit()}
      />
      {suffix !== undefined && <span className="hint">{suffix}</span>}
    </label>
  );
}
