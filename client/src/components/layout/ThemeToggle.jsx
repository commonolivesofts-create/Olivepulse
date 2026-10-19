import { Moon, Sun } from 'lucide-react';
import { useTheme } from '../../hooks/useTheme.js';
import { ICON } from '../ui/iconSizes.js';
import { iconButton } from './shellStyles.js';

/** Sun/moon button in the top bar: switches between the light and dark theme at once (Amendment 7.2-B). */
export function ThemeToggle() {
  const { theme, toggleTheme } = useTheme();
  const label = `Switch to ${theme === 'dark' ? 'light' : 'dark'} theme`;
  const Icon = theme === 'dark' ? Sun : Moon;
  return (
    <button type="button" onClick={toggleTheme} aria-label={label} title={label} className={iconButton()}>
      <Icon size={ICON.nav} aria-hidden="true" />
    </button>
  );
}
