import { useSyncExternalStore } from 'react';
import { Building2, Check, Palette } from 'lucide-react';
import { hasCompanyColour, onPersonalThemeChange, personalTheme, setPersonalTheme } from '../../lib/brand.js';
import { THEMES } from '../../lib/themes.js';
import { ICON } from '../ui/iconSizes.js';
import { NavMenu } from './NavMenu.jsx';
import { iconButton } from './shellStyles.js';

/**
 * Theme picker in the header (Stage 19, 1 Dec 2026): five pastel colour themes, only for this person in this browser.
 * Each card previews the theme with its own colours (the sidebar gradient, a card and the accent). When the admin has
 * set a company colour, "Company" goes back to it; otherwise no choice means Lavender, the design default.
 */
export function ThemeMenu() {
  const chosen = useSyncExternalStore(onPersonalThemeChange, personalTheme, () => null);
  // Read when the menu opens: the company colour arrives from the server after the first paint.
  const company = () => hasCompanyColour();
  return (
    <NavMenu
      align="right"
      panelClassName="w-[22rem] max-w-[calc(100vw-1rem)]"
      buttonLabel="Colour theme"
      buttonClassName={(open) => iconButton(open)}
      label={<Palette size={ICON.nav} aria-hidden="true" />}
    >
      {() => {
        const hasCompany = company();
        const selected = chosen ?? (hasCompany ? null : 'lavender');
        return (
          <div className="flex flex-col gap-2 p-1.5">
            {[
              { mode: 'light', label: 'Light themes' },
              { mode: 'dark', label: 'Dark themes' },
            ].map((group) => (
              <div key={group.mode}>
                <p className="mb-1.5 text-caption font-semibold tracking-wide text-ink-muted uppercase">
                  {group.label}
                </p>
                <div className="grid grid-cols-3 gap-1.5" role="radiogroup" aria-label={group.label}>
                  {group.mode === 'light' && hasCompany && (
                    <ThemeCard
                      name="Company"
                      note="Your company's colour"
                      on={!chosen}
                      onPick={() => setPersonalTheme(null)}
                    />
                  )}
                  {THEMES.filter((t) => t.mode === group.mode).map((t) => (
                    <ThemeCard
                      key={t.key}
                      name={t.name}
                      note={t.note}
                      colours={t.light}
                      on={selected === t.key}
                      onPick={() => setPersonalTheme(t.key)}
                    />
                  ))}
                </div>
              </div>
            ))}
            <p className="text-caption text-ink-muted">Only for you, in this browser.</p>
          </div>
        );
      }}
    </NavMenu>
  );
}

/** A small preview: the sidebar gradient, a white card with a line, and the accent as a button. */
function ThemeCard({ name, note, colours, on, onPick }) {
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
        className="relative flex h-12 w-full gap-1 overflow-hidden rounded-lg border border-line bg-app p-1"
        style={colours ? { backgroundColor: colours['--color-app'] } : undefined}
      >
        {colours ? (
          <>
            <span
              className="h-full w-3 rounded"
              style={{
                backgroundImage: `linear-gradient(180deg, ${colours['--color-side-1']}, ${colours['--color-side-2']}, ${colours['--color-side-3']})`,
              }}
            />
            <span
              className="flex h-full flex-1 flex-col justify-between rounded p-1"
              style={{ backgroundColor: colours['--color-surface'] }}
            >
              <span className="h-1 w-3/4 rounded-full" style={{ backgroundColor: colours['--color-pastel-1'] }} />
              <span className="h-2 w-6 rounded-sm" style={{ backgroundColor: colours['--color-fill'] }} />
            </span>
          </>
        ) : (
          <Building2 className="m-auto size-5 text-primary" />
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
