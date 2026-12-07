import { useSyncExternalStore } from 'react';
import { colourMode, onColourModeChange, toggleColourMode } from '../../lib/brand.js';
import { Icon } from '../ui/Icon.jsx';
import { iconButton } from './shellStyles.js';

/**
 * Stage 20 sun/moon button in the header (replaces the Stage 19 palette menu): switches between dark (default) and
 * light, only for this person in this browser. The icon pops in when it changes (stops with reduced motion).
 */
export function ThemeMenu() {
  const mode = useSyncExternalStore(onColourModeChange, colourMode, () => 'dark');
  const dark = mode === 'dark';
  return (
    <button
      type="button"
      onClick={toggleColourMode}
      className={iconButton(false)}
      aria-label={dark ? 'Switch to light mode' : 'Switch to dark mode'}
      title={dark ? 'Light mode' : 'Dark mode'}
    >
      <span key={mode} className="op-icon-pop flex">
        <Icon name={dark ? 'light_mode' : 'dark_mode'} size={20} />
      </span>
    </button>
  );
}
