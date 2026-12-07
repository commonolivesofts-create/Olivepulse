import { useEffect, useId, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Check, ChevronDown, Search, X } from './symbols.jsx';
import { FieldError, FieldHint, inputClassName, labelClassName } from './TextField.jsx';
import { ICON } from './iconSizes.js';
import { useFloating } from './floating.js';

/** Lower case without accents, so "zoe" finds "Zoë". */
const fold = (text) =>
  String(text ?? '')
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '')
    .toLocaleLowerCase();

/**
 * The groups and options matching the search text (every word must appear in the label or description), each option
 * with its position in one flat list (for the arrow keys).
 */
function filterGroups(groups, query) {
  const words = fold(query).split(/\s+/).filter(Boolean);
  const matches = (option) => words.every((w) => fold(`${option.label} ${option.description ?? ''}`).includes(w));
  let position = -1;
  const shown = groups
    .map((group) => ({
      ...group,
      options: group.options.filter(matches).map((option) => {
        position += 1;
        return { ...option, position };
      }),
    }))
    .filter((group) => group.options.length > 0);
  return { shown, flat: shown.flatMap((group) => group.options) };
}

/**
 * A dropdown with the search INSIDE it (D-113), for choosing people from long lists. The field is a
 * "select-only combobox" (WAI-ARIA): click it, or press Enter, Space or Arrow down, and a panel opens with a search box
 * at the top and the options below it, in their groups (e.g. "Team members" / "All employees"). Typing filters the list
 * at once; Arrow up/down (Home/End) move through the options while the typing stays in the search box; Enter chooses,
 * Escape closes and puts the focus back on the field, Tab leaves. Screen readers hear the field, the group, the number
 * of results and the chosen option. On phones the rows are 44px high.
 *
 * `multiple`: several values (an array); Enter or a click adds or removes one and the panel stays open; the chosen
 * ones are listed under the field as pills with a remove button.
 *
 * @param {{ label: string, value: string | string[], onChange: (value: string | string[]) => void,
 *           groups: { label?: string, options: { value: string, label: string, description?: string }[] }[],
 *           multiple?: boolean, placeholder?: string, hint?: string, error?: string, disabled?: boolean,
 *           className?: string, id?: string }} props
 */
export function SearchSelect({
  label,
  value,
  onChange,
  groups,
  multiple = false,
  placeholder = 'Choose…',
  hint,
  error,
  disabled = false,
  className = '',
  id,
}) {
  const generated = useId();
  const fieldId = id ?? `${generated}-field`;
  const labelId = `${generated}-label`;
  const listId = `${generated}-list`;
  const textId = `${generated}-text`;
  const hintId = `${generated}-hint`;
  const errorId = `${generated}-error`;
  const optionId = (index) => `${generated}-option-${index}`;
  const wrapper = useRef(null);
  const field = useRef(null);
  const search = useRef(null);
  const list = useRef(null);
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [active, setActive] = useState(0);
  // Inside a dialog (which scrolls its own content) the list opens in place and the dialog grows; elsewhere it floats.
  const [inPlace, setInPlace] = useState(false);
  const panel = useRef(null);
  // Stage 19: elsewhere the panel floats on top of the page (portal), so cards and tables never cover or clip it.
  const { style: floatStyle } = useFloating(field, open && !inPlace, { maxHeight: 380, minWidth: 240 });
  // React events (focus, keys) still bubble to the wrapper through the portal.
  const floatPanel = (node) => (inPlace ? node : createPortal(node, document.body));

  const chosen = useMemo(() => new Set(multiple ? (value ?? []) : value ? [value] : []), [multiple, value]);
  const all = useMemo(() => groups.flatMap((group) => group.options), [groups]);
  const byValue = useMemo(() => new Map(all.map((option) => [option.value, option])), [all]);

  const { shown, flat } = useMemo(() => filterGroups(groups, query), [groups, query]);
  // The active option, kept inside the list when the search makes it shorter.
  const current = Math.max(0, Math.min(active, flat.length - 1));

  /** Opens the panel; the chosen option (or the first) is active — or the first match of a typed letter. */
  const openPanel = (initialQuery = '') => {
    if (disabled) return;
    const start = filterGroups(groups, initialQuery).flat.findIndex((option) => chosen.has(option.value));
    setQuery(initialQuery);
    setActive(initialQuery || start < 0 ? 0 : start);
    setInPlace(Boolean(field.current?.closest('dialog')));
    setOpen(true);
  };
  const close = ({ refocus = true } = {}) => {
    setOpen(false);
    setQuery('');
    if (refocus) field.current?.focus();
  };

  // When the panel opens, the search box takes the focus.
  useEffect(() => {
    if (open) search.current?.focus();
  }, [open]);

  // The active option stays in view while moving with the arrow keys.
  const activeId = flat.length ? optionId(current) : undefined;
  useEffect(() => {
    if (open && activeId) document.getElementById(activeId)?.scrollIntoView?.({ block: 'nearest' });
  }, [open, activeId]);

  const choose = (option) => {
    if (!option) return;
    if (multiple) {
      const next = chosen.has(option.value) ? [...chosen].filter((v) => v !== option.value) : [...chosen, option.value];
      onChange(next);
      return;
    }
    onChange(option.value);
    close();
  };

  const onFieldKeyDown = (event) => {
    if (['ArrowDown', 'ArrowUp', 'Enter', ' '].includes(event.key)) {
      event.preventDefault();
      openPanel();
    } else if (event.key.length === 1 && /\S/.test(event.key) && !event.ctrlKey && !event.metaKey && !event.altKey) {
      // Typing on the closed field starts a search with that letter.
      event.preventDefault();
      openPanel(event.key);
    }
  };

  const onSearchKeyDown = (event) => {
    const last = flat.length - 1;
    switch (event.key) {
      case 'ArrowDown':
        event.preventDefault();
        setActive(Math.min(last, current + 1));
        break;
      case 'ArrowUp':
        event.preventDefault();
        setActive(Math.max(0, current - 1));
        break;
      case 'Home':
        if (!query) {
          event.preventDefault();
          setActive(0);
        }
        break;
      case 'End':
        if (!query) {
          event.preventDefault();
          setActive(last);
        }
        break;
      case 'Enter':
        event.preventDefault();
        choose(flat[current]);
        break;
      case 'Escape':
        event.preventDefault();
        event.stopPropagation(); // inside a dialog: close the list, not the dialog
        close();
        break;
      case 'Tab':
        close({ refocus: false });
        break;
      default:
    }
  };

  // Clicking or tabbing outside closes the panel.
  const onBlur = (event) => {
    if (open && !wrapper.current?.contains(event.relatedTarget) && !panel.current?.contains(event.relatedTarget)) {
      close({ refocus: false });
    }
  };

  const selected = multiple ? [...chosen].map((v) => byValue.get(v)).filter(Boolean) : [];
  const single = !multiple && value ? byValue.get(value) : null;
  let fieldText = placeholder;
  if (single) fieldText = single.label;
  if (multiple && selected.length > 0) fieldText = `${selected.length} chosen — add more…`;
  const describedBy = [hint && !error ? hintId : null, error ? errorId : null].filter(Boolean).join(' ') || undefined;

  return (
    <div className={className}>
      <label id={labelId} htmlFor={fieldId} className={labelClassName}>
        {label}
      </label>
      <div ref={wrapper} className="relative" onBlur={onBlur}>
        <button
          ref={field}
          id={fieldId}
          type="button"
          role="combobox"
          aria-haspopup="listbox"
          aria-expanded={open}
          aria-controls={listId}
          aria-labelledby={`${labelId} ${textId}`}
          aria-describedby={describedBy}
          aria-invalid={error ? true : undefined}
          disabled={disabled}
          onClick={() => (open ? close() : openPanel())}
          onKeyDown={onFieldKeyDown}
          className={`${inputClassName} ${error ? 'border-danger' : 'border-field'} relative flex items-center pr-9 text-left`}
        >
          <span
            id={textId}
            className={`min-w-0 flex-1 truncate ${single || selected.length ? 'text-ink' : 'text-ink-muted'}`}
          >
            {fieldText}
          </span>
          <ChevronDown
            className={`pointer-events-none absolute top-1/2 right-3 -translate-y-1/2 text-ink-muted transition-transform ${open ? 'rotate-180' : ''}`}
            aria-hidden="true"
          />
        </button>

        {open &&
          floatPanel(
            <div
              ref={panel}
              // Hidden for its first frame, until it is placed (it exists at once, so the search box gets the focus).
              style={inPlace ? undefined : (floatStyle ?? { position: 'fixed', opacity: 0 })}
              // A click anywhere in the panel (a group heading, the gaps) keeps the focus in the search box.
              onMouseDown={(event) => {
                if (event.target !== search.current) event.preventDefault();
              }}
              className={`op-float flex flex-col overflow-hidden rounded-xl border border-line bg-raised p-1 text-ink ${inPlace ? 'mt-1.5' : ''}`}
            >
              <div className="relative border-b border-line p-2">
                <Search
                  size={ICON.inline}
                  className="pointer-events-none absolute top-1/2 left-5 -translate-y-1/2 text-ink-muted"
                  aria-hidden="true"
                />
                <input
                  ref={search}
                  type="search"
                  value={query}
                  onChange={(event) => {
                    setQuery(event.target.value);
                    setActive(0);
                  }}
                  onKeyDown={onSearchKeyDown}
                  aria-label={`Search ${label}`}
                  aria-controls={listId}
                  aria-activedescendant={activeId}
                  aria-autocomplete="list"
                  placeholder="Type to search…"
                  className={`${inputClassName} border-field rounded-full pl-9 [&::-webkit-search-cancel-button]:appearance-none`}
                />
              </div>
              <ul
                ref={list}
                id={listId}
                role="listbox"
                aria-labelledby={labelId}
                aria-multiselectable={multiple || undefined}
                className={`min-h-0 flex-1 overflow-y-auto py-1 ${inPlace ? 'max-h-60' : ''}`}
              >
                {shown.map((group, g) => {
                  const groupLabelId = `${generated}-group-${g}`;
                  const options = group.options.map((option) => {
                    const i = option.position;
                    const isChosen = chosen.has(option.value);
                    return (
                      <li
                        key={option.value}
                        id={optionId(i)}
                        role="option"
                        aria-selected={isChosen}
                        // mousedown, not click: the search box keeps the focus.
                        onMouseDown={(event) => {
                          event.preventDefault();
                          choose(option);
                        }}
                        onMouseMove={() => setActive(i)}
                        className={`flex cursor-pointer items-center gap-2 px-3 py-2 max-sm:min-h-touch ${i === current ? 'bg-primary-soft' : ''}`}
                      >
                        <span
                          className={`flex size-4 shrink-0 items-center justify-center ${isChosen ? 'text-primary' : 'text-transparent'}`}
                          aria-hidden="true"
                        >
                          <Check size={ICON.inline} />
                        </span>
                        <span className="min-w-0 flex-1">
                          <span className={`block truncate ${isChosen ? 'font-medium text-ink' : 'text-ink'}`}>
                            {option.label}
                          </span>
                          {option.description && (
                            <span className="block truncate text-small text-ink-muted">{option.description}</span>
                          )}
                        </span>
                      </li>
                    );
                  });
                  return group.label ? (
                    <li key={group.label} role="presentation">
                      <div
                        id={groupLabelId}
                        className="px-3 pt-2 pb-1 font-mono text-overline tracking-wide text-ink-muted uppercase"
                      >
                        {group.label}
                      </div>
                      <ul role="group" aria-labelledby={groupLabelId}>
                        {options}
                      </ul>
                    </li>
                  ) : (
                    options
                  );
                })}
              </ul>
              {flat.length === 0 && (
                <p className="px-3 py-3 text-small text-ink-muted">
                  {query ? 'Nobody matches the search.' : 'Nothing to choose from.'}
                </p>
              )}
              <p className="sr-only" role="status" aria-live="polite">
                {query ? `${flat.length} of ${all.length} results` : ''}
              </p>
            </div>,
          )}
      </div>

      {multiple && selected.length > 0 && (
        <ul className="mt-2 flex flex-wrap gap-1.5" aria-label={`${label}: chosen`}>
          {selected.map((option) => (
            <li
              key={option.value}
              className="inline-flex items-center gap-1 rounded-full border border-line bg-surface-alt py-0.5 pr-1 pl-2.5 text-small text-ink"
            >
              {option.label}
              <button
                type="button"
                onClick={() => onChange([...chosen].filter((v) => v !== option.value))}
                aria-label={`Remove ${option.label}`}
                className="flex size-6 items-center justify-center rounded-full text-ink-muted hover:bg-primary-soft hover:text-ink focus-visible:outline-2 focus-visible:outline-primary max-sm:size-touch"
              >
                <X size={ICON.inline} aria-hidden="true" />
              </button>
            </li>
          ))}
        </ul>
      )}
      {hint && !error && <FieldHint id={hintId}>{hint}</FieldHint>}
      {error && <FieldError id={errorId}>{error}</FieldError>}
    </div>
  );
}
