/**
 * Button classes shared by <Button> and <LinkButton> (Grove, Stage 16C).
 * 7px corners, flat navy fill for the main action, thin borders for the rest, no shadows. 32px high (44px on phones);
 * icon-only buttons are square.
 * States: hover (darker/tinted), pressed (darker + 1px nudge), keyboard focus (2px navy ring), loading, disabled.
 * Disabled buttons get their own quiet colours instead of fading the whole button; a loading button keeps its
 * colours (it is disabled only so it cannot be clicked twice).
 * The `data-force` attribute shows a state permanently — used only by the Admin style guide.
 */
const DISABLED = '[&:disabled:not([aria-busy])]:';

const BASE =
  'inline-flex shrink-0 items-center justify-center gap-1.5 rounded-sm border text-small font-semibold whitespace-nowrap select-none ' +
  'h-control max-sm:h-touch transition-[background-color,border-color,color,transform] duration-150 ' +
  'active:translate-y-px data-[force=pressed]:translate-y-px motion-reduce:transition-none motion-reduce:active:translate-y-0 ' +
  'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary ' +
  'data-[force=focus]:outline-2 data-[force=focus]:outline-offset-2 data-[force=focus]:outline-primary data-[force=focus]:outline ' +
  'disabled:cursor-not-allowed disabled:active:translate-y-0 aria-busy:cursor-wait ' +
  'aria-disabled:pointer-events-none aria-disabled:opacity-50';

export const BUTTON_VARIANTS = {
  primary:
    'border-fill bg-fill text-on-fill hover:border-fill-hover hover:bg-fill-hover active:border-fill-press active:bg-fill-press ' +
    'data-[force=hover]:bg-fill-hover data-[force=pressed]:bg-fill-press ' +
    `${DISABLED}border-transparent ${DISABLED}bg-fill/40`,
  secondary:
    'border-line-strong bg-surface text-ink hover:border-field hover:bg-surface-alt active:bg-line ' +
    'data-[force=hover]:border-field data-[force=hover]:bg-surface-alt data-[force=pressed]:bg-line ' +
    `${DISABLED}border-line ${DISABLED}bg-surface-alt ${DISABLED}text-ink-muted`,
  ghost:
    'border-transparent bg-transparent text-ink-muted hover:bg-surface-alt hover:text-ink active:bg-line active:text-ink ' +
    'data-[force=hover]:bg-surface-alt data-[force=hover]:text-ink data-[force=pressed]:bg-line data-[force=pressed]:text-ink ' +
    `${DISABLED}bg-transparent ${DISABLED}text-ink-muted/70`,
  danger:
    'border-danger/60 bg-surface text-danger-text hover:border-danger hover:bg-danger-soft active:bg-danger-tint ' +
    'data-[force=hover]:border-danger data-[force=hover]:bg-danger-soft data-[force=pressed]:bg-danger-tint ' +
    `${DISABLED}border-line ${DISABLED}bg-surface-alt ${DISABLED}text-ink-muted`,
};

/**
 * @param {{ variant?: keyof BUTTON_VARIANTS, iconOnly?: boolean, className?: string }} options
 */
export function buttonClasses({ variant = 'primary', iconOnly = false, className = '' } = {}) {
  const shape = iconOnly ? 'w-control max-sm:w-touch px-0' : 'px-3.5';
  return `${BASE} ${BUTTON_VARIANTS[variant]} ${shape} ${className}`;
}
