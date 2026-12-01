import { useSyncExternalStore } from 'react';
import { Building2, Check, Moon, Palette, Sun } from 'lucide-react';
import { useTheme } from '../../hooks/useTheme.js';
import { onPersonalThemeChange, personalTheme, setPersonalTheme } from '../../lib/brand.js';
import { setTheme } from '../../lib/theme.js';
import { THEMES } from '../../lib/themes.js';
import { ICON } from '../ui/iconSizes.js';
import { NavMenu } from './NavMenu.jsx';
import { iconButton } from './shellStyles.js';

/**
 * Theme menu in the top bar (2026-12-01): Light / Dark, and a personal colour theme for this browser. Each card
 * previews the theme in the current mode with its own colours (they are the theme's values, shown as samples).
 * "Company" follows the admin's company colour, or the design colours when none is set.
 */
export function ThemeMenu() {
  const { theme } = useTheme();
  const chosen = useSyncExternalStore(onPersonalThemeChange, personalTheme, () => null);
  return (
    <NavMenu
      align="right"
      panelClassName="w-[26rem] max-w-[calc(100vw-1rem)] max-h-[calc(100vh-5rem)] overflow-y-auto"
      buttonLabel="Theme and colours"
      buttonClassName={(open) => iconButton(open)}
      label={<Palette size={ICON.nav} aria-hidden="true" />}
    >
      {() => (
        <div className="flex flex-col gap-3 p-1.5">
          <div>
            <p className="mb-1.5 text-caption font-semibold tracking-wide text-ink-muted uppercase">Mode</p>
            <div className="grid grid-cols-2 gap-1.5" role="radiogroup" aria-label="Mode">
              {[
                { value: 'light', label: 'Light', icon: Sun },
                { value: 'dark', label: 'Dark', icon: Moon },
              ].map(({ value, label, icon: Icon }) => (
                <button
                  key={value}
                  type="button"
                  role="radio"
                  aria-checked={theme === value}
                  onClick={() => setTheme(value)}
                  className={`flex h-item items-center justify-center gap-2 rounded-full border text-small font-medium transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary ${
                    theme === value
                      ? 'border-primary bg-primary-soft text-primary'
                      : 'border-line text-ink hover:bg-surface-alt'
                  }`}
                >
                  <Icon size={ICON.inline} aria-hidden="true" />
                  {label}
                </button>
              ))}
            </div>
          </div>
          <div>
            {[
              { label: 'Calm', items: THEMES.filter((t) => t.group !== 'colourful'), company: true },
              { label: 'Colourful', items: THEMES.filter((t) => t.group === 'colourful') },
            ].map((section) => (
              <div key={section.label} className="mb-2">
                <p className="mb-1.5 text-caption font-semibold tracking-wide text-ink-muted uppercase">
                  {section.label}
                </p>
                <div
                  className="grid grid-cols-3 gap-1.5 sm:grid-cols-4"
                  role="radiogroup"
                  aria-label={`${section.label} themes`}
                >
                  {section.company && (
                    <ThemeCard name="Company" on={!chosen} onPick={() => setPersonalTheme(null)} icon={Building2} />
                  )}
                  {section.items.map((t) => (
                    <ThemeCard
                      key={t.key}
                      name={t.name}
                      note={t.note}
                      colours={theme === 'dark' ? t.dark : t.light}
                      on={chosen === t.key}
                      onPick={() => setPersonalTheme(t.key)}
                    />
                  ))}
                </div>
              </div>
            ))}
            <p className="mt-2 text-caption text-ink-muted">Only for you, in this browser.</p>
          </div>
        </div>
      )}
    </NavMenu>
  );
}

/** A small preview: page background, a panel with a line, and the accent as a button. */
function ThemeCard({ name, note, colours, on, onPick, icon: Icon }) {
  return (
    <button
      type="button"
      role="radio"
      aria-checked={on}
      onClick={onPick}
      title={note}
      className={`group flex flex-col gap-1 rounded-xl border p-1.5 text-left transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary ${
        on ? 'border-primary ring-1 ring-primary' : 'border-line hover:border-line-strong'
      }`}
    >
      <span
        aria-hidden="true"
        className="relative flex h-12 w-full items-end gap-1 overflow-hidden rounded-lg border border-line bg-app p-1"
        style={colours ? { backgroundColor: colours['--color-app'], borderColor: colours['--color-line'] } : undefined}
      >
        {Icon ? (
          <Icon className="m-auto size-5 text-primary" />
        ) : (
          <>
            <span
              className="h-full flex-1 rounded bg-surface"
              style={colours['--color-surface'] ? { backgroundColor: colours['--color-surface'] } : undefined}
            />
            <span className="flex h-full w-5 flex-col justify-end gap-0.5">
              <span
                className="h-1.5 rounded-full"
                style={{ backgroundColor: colours['--color-pastel-1'] ?? colours['--color-primary-soft'] }}
              />
              <span className="h-3 rounded" style={{ backgroundColor: colours['--color-fill'] }} />
            </span>
          </>
        )}
        {on && (
          <span className="absolute top-1 right-1 flex size-4 items-center justify-center rounded-full bg-fill text-on-fill">
            <Check className="size-3" />
          </span>
        )}
      </span>
      <span className="truncate text-caption font-medium text-ink">{name}</span>
    </button>
  );
}
