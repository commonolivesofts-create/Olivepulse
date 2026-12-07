import { useEffect, useState } from 'react';
import { Search } from './symbols.jsx';
import { searchInputClassName } from './TextField.jsx';

/**
 * Search box (a pill) that reports its value after the user stops typing (300 ms),
 * so the list is not reloaded on every keystroke.
 */
export function SearchInput({ value, onChange, label = 'Search', placeholder = 'Search…' }) {
  const [text, setText] = useState(value ?? '');

  useEffect(() => {
    if (text === (value ?? '')) return undefined;
    const timer = setTimeout(() => onChange(text), 300);
    return () => clearTimeout(timer);
  }, [text, value, onChange]);

  return (
    <label className="group relative block min-w-0 flex-1">
      <span className="sr-only">{label}</span>
      <Search
        className="pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 text-ink-muted transition-colors group-focus-within:text-primary"
        aria-hidden="true"
      />
      <input
        type="search"
        value={text}
        onChange={(e) => setText(e.target.value)}
        placeholder={placeholder}
        className={`${searchInputClassName} border-field pl-9`}
      />
    </label>
  );
}
