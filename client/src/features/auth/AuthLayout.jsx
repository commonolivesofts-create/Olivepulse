import { CalendarCheck2, Fingerprint, ListChecks, ShieldCheck } from '../../components/ui/symbols.jsx';
import { Brand } from '../../components/layout/Brand.jsx';

const FEATURES = [
  { icon: ListChecks, title: 'Tasks and projects', text: 'Plan, track and finish work with your team.' },
  { icon: Fingerprint, title: 'Attendance from the devices', text: 'Punches, hours and lateness — no manual sheets.' },
  {
    icon: CalendarCheck2,
    title: 'Leave, requests and payroll',
    text: 'Apply, approve and see your balances in one place.',
  },
];

/**
 * Layout of the signed-out pages (sign in, activate, forgot and reset password). Stage 20 (mockup v2): the plain
 * page colour, a welcome panel (mono eyebrow, a large Bricolage heading with the accent, flat feature cards) on wide
 * screens, and the form on a flat panel. Every part of
 * the page is in a landmark (header, main, footer) for screen-reader users (5D-2).
 */
export function AuthLayout({ title, description, children }) {
  return (
    <div className="relative flex min-h-screen flex-col items-center justify-center overflow-hidden px-4 py-10">
      <div className="relative z-[1] grid w-full max-w-sm items-center gap-10 lg:max-w-5xl lg:grid-cols-[1fr_minmax(0,26rem)]">
        <header className="flex flex-col gap-6 max-lg:items-center">
          <Brand subtitle />
          <div className="hidden lg:block">
            <p className="font-mono text-[11px] leading-none font-medium tracking-[0.1em] text-ink-faint uppercase">
              Tasks · Attendance · Leave
            </p>
            <h2 className="mt-3 max-w-md font-heading text-[44px] leading-[1.05] font-bold tracking-[-0.04em] text-ink">
              Your team&apos;s work and time, <span className="text-primary">in one place.</span>
            </h2>
            <p className="mt-3 max-w-md text-body text-ink-muted">
              OlivePulse brings tasks, daily updates, attendance, leave and payroll together for everyone at work.
            </p>
            <ul className="mt-8 flex max-w-md flex-col gap-3">
              {FEATURES.map(({ icon: Icon, title: name, text }) => (
                <li
                  key={name}
                  className="flex items-start gap-3 rounded-[14px] border border-line bg-surface p-3.5 shadow-[0_14px_34px_-22px_var(--color-glass-shadow)]"
                >
                  <span className="flex size-[30px] shrink-0 items-center justify-center rounded-[9px] bg-surface-alt text-primary">
                    <Icon size={18} />
                  </span>
                  <span>
                    <span className="block text-small font-semibold text-ink">{name}</span>
                    <span className="block text-caption text-ink-muted">{text}</span>
                  </span>
                </li>
              ))}
            </ul>
          </div>
        </header>

        <main className="rounded-[22px] border border-line bg-surface p-6 shadow-[0_30px_80px_-30px_var(--color-glass-shadow)] sm:p-8">
          <span
            className="flex size-[40px] items-center justify-center rounded-[12px] bg-fill text-on-fill"
            aria-hidden="true"
          >
            <ShieldCheck size={20} />
          </span>
          <h1 className="mt-4 font-heading text-[26px] leading-tight font-bold tracking-[-0.03em] text-ink">{title}</h1>
          {description && <p className="mt-1 text-ink-muted">{description}</p>}
          <div className="mt-6">{children}</div>
        </main>
      </div>

      <footer className="relative z-[1] mt-8 font-mono text-[11px] tracking-[0.05em] text-ink-faint">
        Employee tasks, projects, attendance and daily reports
      </footer>
    </div>
  );
}
