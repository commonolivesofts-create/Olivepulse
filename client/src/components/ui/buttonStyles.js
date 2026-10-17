/**
 * Button classes shared by <Button> and <LinkButton>.
 * States: hover (lighter/tinted), pressed (darker + 1px nudge), keyboard focus (2px ring), loading, disabled.
 * Disabled buttons get their own quiet colours instead of fading the whole button; a loading button keeps its
 * colours (it is disabled only so it cannot be clicked twice).
 * The `data-force` attribute shows a state permanently — used only by the Admin style guide.
 */
const DISABLED = '[&:disabled:not([aria-busy])]:';

const BASE =
  'inline-flex shrink-0 items-center justify-center gap-1.5 rounded-lg border font-medium whitespace-nowrap select-none ' +
  'h-control max-sm:h-touch transition-[background-color,border-color,color,transform] ' +
  'active:translate-y-px data-[force=pressed]:translate-y-px motion-reduce:transition-none motion-reduce:active:translate-y-0 ' +
  'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary ' +
  'data-[force=focus]:outline-2 data-[force=focus]:outline-offset-2 data-[force=focus]:outline-primary data-[force=focus]:outline ' +
  'disabled:cursor-not-allowed disabled:active:translate-y-0 aria-busy:cursor-wait ' +
  'aria-disabled:pointer-events-none aria-disabled:opacity-50';

export const BUTTON_VARIANTS = {
  primary:
    'border-primary-press bg-primary text-white hover:bg-primary-hover active:bg-primary-press ' +
    'data-[force=hover]:bg-primary-hover data-[force=pressed]:bg-primary-press ' +
    `${DISABLED}border-transparent ${DISABLED}bg-primary/45`,
  secondary:
    'border-field bg-surface text-ink hover:border-ink-muted hover:bg-surface-alt active:bg-line ' +
    'data-[force=hover]:border-ink-muted data-[force=hover]:bg-surface-alt data-[force=pressed]:bg-line ' +
    `${DISABLED}border-line-strong ${DISABLED}bg-surface-alt ${DISABLED}text-ink-muted`,
  ghost:
    'border-transparent bg-transparent text-ink-muted hover:bg-surface-alt hover:text-ink active:bg-line active:text-ink ' +
    'data-[force=hover]:bg-surface-alt data-[force=hover]:text-ink data-[force=pressed]:bg-line data-[force=pressed]:text-ink ' +
    `${DISABLED}bg-transparent ${DISABLED}text-ink-muted/70`,
  danger:
    'border-danger bg-surface text-danger-text hover:bg-danger-soft active:bg-danger-tint ' +
    'data-[force=hover]:bg-danger-soft data-[force=pressed]:bg-danger-tint ' +
    `${DISABLED}border-line-strong ${DISABLED}bg-surface-alt ${DISABLED}text-ink-muted`,
};

/**
 * @param {{ variant?: keyof BUTTON_VARIANTS, iconOnly?: boolean, className?: string }} options
 */
export function buttonClasses({ variant = 'primary', iconOnly = false, className = '' } = {}) {
  const shape = iconOnly ? 'w-control max-sm:w-touch px-0' : 'px-3.5';
  return `${BASE} ${BUTTON_VARIANTS[variant]} ${shape} ${className}`;
}
