import { useEffect, useId, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { AnimatePresence, motion } from 'framer-motion';
import { Check, ChevronDown } from './symbols.jsx';
import { useFloating } from './floating.js';

const valueSetter = () => Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, 'value').set;

/**
 * A modern dropdown (Stage 18G) that replaces the browser's own select list. The button shows the chosen option;
 * clicking it opens a floating rounded list with a check on the current option.
 *
 * Forms keep working exactly as before: a real <select> with the same name, value, required and onChange stays in
 * the page (hidden). Choosing an option sets that select's value and fires its normal change event, so onChange
 * handlers, FormData and `name` attributes see no difference.
 *
 * Keyboard (WAI-ARIA select-only combobox): Enter, Space, ↓ or ↑ open the list; ↑ ↓ Home End move; Enter or Space
 * choose; Escape closes; typing a letter jumps to the next option starting with it; Tab closes and moves on.
 *
 * @param {{ id?: string, name?: string, value?: string|number, defaultValue?: string|number,
 *           onChange?: (event: Event) => void, onBlur?: () => void, options: { value: string|number, label: string }[],
 *           placeholder?: string, disabled?: boolean, required?: boolean, className?: string,
 *           'aria-label'?: string, 'aria-labelledby'?: string, 'aria-invalid'?: boolean,
 *           'aria-describedby'?: string, renderValue?: (option) => ReactNode,
 *           renderOption?: (option, state: { selected: boolean }) => ReactNode, align?: 'stretch'|'left'|'right' }} props
 *   `className` styles the button (the field look). `renderValue` / `renderOption` draw a richer button and rows (the
 *   entity switcher); `align` places a list wider than its button (Stage 18I).
 */
export function SelectMenu({
  id,
  name,
  value,
  defaultValue,
  onChange,
  onBlur,
  options,
  placeholder,
  disabled = false,
  required = false,
  className = '',
  renderValue,
  renderOption,
  align = 'stretch',
  ...aria
}) {
  const generatedId = useId();
  const buttonId = id ?? generatedId;
  const listId = `${buttonId}-list`;
  const selectRef = useRef(null);
  const buttonRef = useRef(null);
  const listRef = useRef(null);
  const controlled = value !== undefined;
  const [inner, setInner] = useState(defaultValue ?? '');
  const current = String(controlled ? (value ?? '') : inner);
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);
  // Stage 19: the list floats on top of the page (portal), so cards and scroll areas never cover or clip it.
  const { style: floatStyle, placement, target } = useFloating(buttonRef, open, { align, minWidth: 192 });

  const all = placeholder !== undefined ? [{ value: '', label: placeholder }, ...options] : options;
  const selectedIndex = all.findIndex((o) => String(o.value) === current);
  const selected = all[selectedIndex];

  const openList = (index = selectedIndex) => {
    if (disabled) return;
    setActive(Math.max(0, index));
    setOpen(true);
  };

  const choose = (index) => {
    const option = all[index];
    setOpen(false);
    buttonRef.current?.focus();
    if (!option || String(option.value) === current) return;
    const select = selectRef.current;
    valueSetter().call(select, String(option.value));
    select.dispatchEvent(new Event('change', { bubbles: true }));
  };

  // Close on a click outside.
  useEffect(() => {
    if (!open) return undefined;
    const onDown = (event) => {
      if (!buttonRef.current?.contains(event.target) && !listRef.current?.contains(event.target)) setOpen(false);
    };
    document.addEventListener('pointerdown', onDown);
    return () => document.removeEventListener('pointerdown', onDown);
  }, [open]);

  // Keep the highlighted option in view.
  useEffect(() => {
    if (open) document.getElementById(`${listId}-${active}`)?.scrollIntoView?.({ block: 'nearest' });
  }, [open, active, listId]);

  const onKeyDown = (event) => {
    const last = all.length - 1;
    if (!open) {
      if (['ArrowDown', 'ArrowUp', 'Enter', ' '].includes(event.key)) {
        event.preventDefault();
        openList(event.key === 'ArrowUp' && selectedIndex < 0 ? last : selectedIndex);
      }
      return;
    }
    if (event.key === 'ArrowDown') {
      event.preventDefault();
      setActive((i) => Math.min(last, i + 1));
    } else if (event.key === 'ArrowUp') {
      event.preventDefault();
      setActive((i) => Math.max(0, i - 1));
    } else if (event.key === 'Home') {
      event.preventDefault();
      setActive(0);
    } else if (event.key === 'End') {
      event.preventDefault();
      setActive(last);
    } else if (event.key === 'Enter' || event.key === ' ') {
      event.preventDefault();
      choose(active);
    } else if (event.key === 'Escape') {
      event.preventDefault();
      setOpen(false);
    } else if (event.key === 'Tab') {
      setOpen(false);
    } else if (event.key.length === 1) {
      const letter = event.key.toLowerCase();
      const next = [...all.slice(active + 1), ...all.slice(0, active + 1)].find((o) =>
        o.label.toLowerCase().startsWith(letter),
      );
      if (next) setActive(all.indexOf(next));
    }
  };

  return (
    <div className="relative">
      <select
        ref={selectRef}
        name={name}
        value={controlled ? current : undefined}
        defaultValue={controlled ? undefined : defaultValue}
        required={required}
        disabled={disabled}
        onChange={(event) => {
          if (!controlled) setInner(event.target.value);
          onChange?.(event);
        }}
        tabIndex={-1}
        aria-hidden="true"
        className="sr-only"
      >
        {all.map((option) => (
          <option key={option.value} value={option.value}>
            {option.label}
          </option>
        ))}
      </select>

      <button
        ref={buttonRef}
        id={buttonId}
        type="button"
        role="combobox"
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-controls={listId}
        aria-activedescendant={open ? `${listId}-${active}` : undefined}
        disabled={disabled}
        onClick={() => (open ? setOpen(false) : openList())}
        onKeyDown={onKeyDown}
        onBlur={onBlur}
        {...aria}
        className={`${className} flex items-center gap-2 pr-2 text-left ${open ? 'border-primary' : ''}`}
      >
        {renderValue && selected ? (
          renderValue(selected)
        ) : (
          <span
            className={`min-w-0 flex-1 truncate ${selected && selected.value !== '' ? 'text-ink' : 'text-ink-muted'}`}
          >
            {selected?.label ?? placeholder ?? ''}
          </span>
        )}
        <span
          aria-hidden="true"
          className={`ml-auto flex size-[22px] shrink-0 items-center justify-center rounded-md transition-colors ${
            open ? 'bg-primary-soft text-primary' : 'text-ink-muted'
          }`}
        >
          <ChevronDown className={`size-3.5 transition-transform duration-200 ${open ? 'rotate-180' : ''}`} />
        </span>
      </button>

      {createPortal(
        <AnimatePresence>
          {open && floatStyle && (
            <motion.ul
              ref={listRef}
              id={listId}
              role="listbox"
              aria-labelledby={aria['aria-labelledby'] ?? buttonId}
              initial={{ opacity: 0, y: placement === 'below' ? -4 : 4, scale: 0.98 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: placement === 'below' ? -4 : 4, scale: 0.98 }}
              transition={{ duration: 0.14 }}
              style={floatStyle}
              className={`op-float overflow-y-auto rounded-2xl border border-line bg-raised p-1.5 text-small text-ink ${
                placement === 'below' ? 'origin-top' : 'origin-bottom'
              } ${align === 'stretch' ? '' : 'w-max min-w-[12rem] max-w-[22rem]'}`}
            >
              {all.map((option, index) => {
                const isSelected = index === selectedIndex;
                return (
                  <li
                    key={option.value}
                    id={`${listId}-${index}`}
                    role="option"
                    aria-selected={isSelected}
                    onPointerDown={(event) => event.preventDefault()}
                    onClick={() => choose(index)}
                    onPointerMove={() => setActive(index)}
                    className={`flex min-h-[34px] cursor-pointer items-center gap-2.5 rounded-xl px-2.5 py-1.5 transition-colors max-sm:min-h-touch ${
                      isSelected
                        ? 'bg-primary-soft font-semibold text-primary'
                        : index === active
                          ? 'bg-surface-alt text-ink'
                          : 'text-ink'
                    } ${option.value === '' && !isSelected ? 'text-ink-muted' : ''} ${
                      index === active && isSelected ? 'ring-1 ring-primary/30 ring-inset' : ''
                    }`}
                  >
                    {renderOption ? (
                      renderOption(option, { selected: isSelected })
                    ) : (
                      <span className="min-w-0 flex-1">{option.label}</span>
                    )}
                    <Check
                      aria-hidden="true"
                      className={`size-4 shrink-0 text-primary transition-opacity ${isSelected ? 'opacity-100' : 'opacity-0'}`}
                    />
                  </li>
                );
              })}
            </motion.ul>
          )}
        </AnimatePresence>,
        target ?? document.body,
      )}
    </div>
  );
}
