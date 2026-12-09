import { useId } from 'react';
import { FieldError, FieldHint, labelClassName } from './TextField.jsx';

/**
 * Stage 21F — a slider with its value in a mono pill (mockup "Grace period"). A native range input (keyboard: arrows,
 * Page Up / Down, Home / End), accent coloured. The range grows to fit a saved value above `max`.
 * `value` and `onChange` use strings like the other fields, so forms keep their shape.
 * @param {{ label: string, hint?: string, error?: string, value: string, onChange: (e: { target: { value: string } }) => void,
 *           min?: number, max?: number, step?: number, unit?: string, disabled?: boolean }} props
 */
export function RangeField({
  label,
  hint,
  error,
  value,
  onChange,
  min = 0,
  max = 60,
  step = 1,
  unit = 'min',
  disabled,
}) {
  const id = useId();
  const hintId = `${id}-hint`;
  const errorId = `${id}-error`;
  const number = Number(value) || 0;
  const top = Math.max(max, number);
  return (
    <div>
      <label htmlFor={id} className={labelClassName}>
        {label}
      </label>
      <div className="flex items-center gap-3.5">
        <input
          id={id}
          type="range"
          min={min}
          max={top}
          step={step}
          value={number}
          onChange={onChange}
          disabled={disabled}
          aria-describedby={[hint && hintId, error && errorId].filter(Boolean).join(' ') || undefined}
          aria-valuetext={`${number} ${unit}`}
          className="h-[34px] w-full max-w-[260px] cursor-pointer accent-[var(--color-fill)] disabled:cursor-not-allowed"
        />
        <span className="min-w-[64px] rounded-[8px] bg-surface-alt px-2.5 py-1.5 text-center font-mono text-[13px] font-medium text-ink tabular-nums">
          {number} {unit}
        </span>
      </div>
      {hint && <FieldHint id={hintId}>{hint}</FieldHint>}
      {error && <FieldError id={errorId}>{error}</FieldError>}
    </div>
  );
}
