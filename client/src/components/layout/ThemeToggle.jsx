import { Moon, Sun } from 'lucide-react';
import { useTheme } from '../../hooks/useTheme.js';
import { buttonClasses } from '../ui/buttonStyles.js';
import { ICON } from '../ui/iconSizes.js';

/** Sun/moon button in the top bar: switches between the light and dark theme at once (Amendment 7.2-B). */
export function ThemeToggle() {
  const { theme, toggleTheme } = useTheme();
  const label = `Switch to ${theme === 'dark' ? 'light' : 'dark'} theme`;
  const Icon = theme === 'dark' ? Sun : Moon;
  return (
    <button
      type="button"
      onClick={toggleTheme}
      aria-label={label}
      title={label}
      className={buttonClasses({ variant: 'ghost', iconOnly: true })}
    >
      <Icon size={ICON.feature} aria-hidden="true" />
    </button>
  );
}
