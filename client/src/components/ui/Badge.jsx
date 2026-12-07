const TONES = {
  neutral: 'border-neutral-line bg-neutral-soft text-neutral-text',
  primary: 'border-primary/20 bg-primary/10 text-primary',
  success: 'border-success-line bg-success-soft text-success-text',
  warning: 'border-warning-line bg-warning-soft text-warning-text',
  danger: 'border-danger-line bg-danger-soft text-danger-text',
  info: 'border-info-line bg-info-soft text-info',
};

/**
 * Stage 20: a pill with a hairline border, a 6px dot and Geist 500 12px (mockup scope pill).
 * Small status label (Stage 18C): the brief's pill rule — a translucent tint of the status colour, a 1px border at
 * 20% and the status text colour, never a solid block. A dot in the same colour, so the state reads by shape as well
 * as by colour. For a code use Tag or CodeChip.
 */
export function Badge({ tone = 'neutral', children }) {
  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-[3px] text-[12px] leading-4 font-medium whitespace-nowrap ${TONES[tone]}`}
    >
      <span aria-hidden="true" className="size-1.5 shrink-0 rounded-full bg-current" />
      {children}
    </span>
  );
}
