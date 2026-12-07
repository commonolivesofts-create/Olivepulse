/**
 * Stage 20 (mockup v2): 10px corners, 34px high, Geist 600 12.5px. primary = flat workspace accent with dark text
 * ("Approve request"); ink = the page's main call to action, ink with page-coloured text ("New task"); secondary =
 * transparent with a strong hairline; hover lifts 1px.
 *
 * Button classes shared by <Button> and <LinkButton> (Stage 18C).
 * 8px corners; the main action is the accent with a subtle gradient and soft glow (Stage 19),
 * thin borders for the rest, no shadows. 32px high (44px on phones); icon-only buttons are square.
 * States: hover (brighter/tinted), pressed (scale 0.98, the brief's tactile press), keyboard focus (2px navy ring), loading, disabled.
 * Disabled buttons get their own quiet colours instead of fading the whole button; a loading button keeps its
 * colours (it is disabled only so it cannot be clicked twice).
 * The `data-force` attribute shows a state permanently — used only by the Admin style guide.
 */
const DISABLED = '[&:disabled:not([aria-busy])]:';

const BASE =
  'inline-flex shrink-0 items-center justify-center gap-1.5 rounded-[10px] border text-[12.5px] font-semibold whitespace-nowrap select-none ' +
  'h-control max-sm:h-touch transition-[background-color,border-color,color,transform,filter] duration-150 ' +
  'hover:-translate-y-px active:translate-y-0 active:scale-[0.98] data-[force=pressed]:scale-[0.98] motion-reduce:transition-none motion-reduce:hover:translate-y-0 motion-reduce:active:scale-100 ' +
  'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary ' +
  'data-[force=focus]:outline-2 data-[force=focus]:outline-offset-2 data-[force=focus]:outline-primary data-[force=focus]:outline ' +
  'disabled:cursor-not-allowed disabled:active:scale-100 aria-busy:cursor-wait ' +
  'aria-disabled:pointer-events-none aria-disabled:opacity-50';

export const BUTTON_VARIANTS = {
  // Stage 19: a subtle accent gradient (fill → hover shade, so white text stays at least 4.5:1) with a soft glow.
  primary:
    'border-transparent bg-fill text-on-fill hover:bg-fill-hover active:bg-fill-press ' +
    'data-[force=hover]:bg-fill-hover data-[force=pressed]:bg-fill-press ' +
    `${DISABLED}bg-fill/40 ${DISABLED}translate-y-0`,
  ink:
    'border-transparent bg-ink text-app hover:bg-ink/90 active:bg-ink/80 ' +
    'data-[force=hover]:bg-ink/90 data-[force=pressed]:bg-ink/80 ' +
    `${DISABLED}bg-ink/40 ${DISABLED}translate-y-0`,
  secondary:
    'border-line-strong bg-transparent text-ink hover:border-ink-faint hover:bg-surface-alt active:bg-line ' +
    'data-[force=hover]:border-line-strong data-[force=hover]:bg-surface-alt data-[force=pressed]:bg-line ' +
    `${DISABLED}border-line ${DISABLED}bg-surface-alt ${DISABLED}text-ink-muted`,
  ghost:
    'border-transparent bg-transparent text-ink-muted hover:bg-surface-alt hover:text-ink active:bg-line active:text-ink ' +
    'data-[force=hover]:bg-surface-alt data-[force=hover]:text-ink data-[force=pressed]:bg-line data-[force=pressed]:text-ink ' +
    `${DISABLED}bg-transparent ${DISABLED}text-ink-muted/70`,
  danger:
    'border-line-strong bg-transparent text-danger-text hover:border-danger hover:bg-danger-soft active:bg-danger-tint ' +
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
