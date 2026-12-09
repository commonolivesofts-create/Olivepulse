/* Stage 21D — the looks of the roster grid cells (RosterGrid.jsx). */

/** Cell looks by kind. Colours are tokens mixed with transparency, so both modes and both accents follow. */
export const ROSTER_KINDS = {
  present: {
    label: 'Present',
    cell: 'border-transparent bg-[color-mix(in_srgb,var(--color-fill)_24%,transparent)] text-ink',
  },
  late: {
    label: 'Late',
    cell: 'border-transparent bg-[color-mix(in_srgb,var(--color-warning)_32%,transparent)] text-ink',
  },
  half: {
    label: 'Half day',
    cell: 'bg-[linear-gradient(90deg,color-mix(in_srgb,var(--color-fill)_28%,transparent)_50%,transparent_50%)] border-[color-mix(in_srgb,var(--color-fill)_40%,transparent)] text-ink',
  },
  leave: {
    label: 'Leave',
    cell: 'border-transparent bg-[color-mix(in_srgb,var(--color-lilac)_34%,transparent)] text-ink',
  },
  leavePending: {
    label: 'Leave waiting',
    cell: 'border-dashed border-[color-mix(in_srgb,var(--color-lilac)_80%,transparent)] text-ink italic',
  },
  absent: { label: 'Absent', cell: 'border-danger text-danger-text' },
  missing: { label: 'Missing punch', cell: 'border-warning text-warning-text' },
  review: { label: 'To check', cell: 'border-dashed border-ink-faint text-ink-muted' },
  holiday: { label: 'Holiday', cell: 'border-transparent bg-info-soft text-info' },
  scheduled: {
    label: 'Scheduled',
    cell: 'border-line bg-[repeating-linear-gradient(135deg,var(--color-surface-alt)_0_4px,transparent_4px_8px)] text-ink-muted',
  },
  temporary: { label: 'Temporary shift', cell: 'border-primary text-primary' },
  off: { label: 'Off', cell: 'border-transparent text-ink-faint' },
  none: { label: 'Nothing recorded', cell: 'border-transparent text-ink-faint' },
  outside: { label: 'Not in this entity', cell: 'border-transparent bg-surface-alt/40' },
};
