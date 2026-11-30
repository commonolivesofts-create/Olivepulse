import { CalendarCheck2, Fingerprint, ListChecks, ShieldCheck } from 'lucide-react';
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
 * Layout of the signed-out pages (sign in, activate, forgot and reset password). Stage 18H: the pastel aurora
 * behind, a welcome panel with what OlivePulse does on wide screens, and the form on a glass card. Every part of
 * the page is in a landmark (header, main, footer) for screen-reader users (5D-2).
 */
export function AuthLayout({ title, description, children }) {
  return (
    <div className="relative flex min-h-screen flex-col items-center justify-center overflow-hidden px-4 py-10">
      <div className="aurora" aria-hidden="true">
        <span className="aurora-blob" />
        <span className="aurora-blob" />
        <span className="aurora-blob" />
      </div>

      <div className="relative z-[1] grid w-full max-w-sm items-center gap-10 lg:max-w-5xl lg:grid-cols-[1fr_minmax(0,26rem)]">
        <header className="flex flex-col gap-6 max-lg:items-center">
          <Brand subtitle />
          <div className="hidden lg:block">
            <h2 className="max-w-md text-[34px] leading-[1.1] font-bold tracking-tight text-ink">
              Your team&apos;s work and time, in one place.
            </h2>
            <p className="mt-3 max-w-md text-body text-ink-muted">
              OlivePulse brings tasks, daily updates, attendance, leave and payroll together for everyone at work.
            </p>
            <ul className="mt-8 flex max-w-md flex-col gap-3">
              {FEATURES.map(({ icon: Icon, title: name, text }) => (
                <li key={name} className="glass flex items-start gap-3 rounded-2xl p-3.5">
                  <span className="flex size-[36px] shrink-0 items-center justify-center rounded-xl border border-primary/15 bg-primary-soft text-primary">
                    <Icon className="size-4" aria-hidden="true" />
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

        <main className="glass rounded-3xl p-6 sm:p-8">
          <span
            className="flex size-[40px] items-center justify-center rounded-xl bg-fill text-on-fill"
            aria-hidden="true"
          >
            <ShieldCheck className="size-5" />
          </span>
          <h1 className="mt-4 text-headline font-bold tracking-tight text-ink">{title}</h1>
          {description && <p className="mt-1 text-ink-muted">{description}</p>}
          <div className="mt-6">{children}</div>
        </main>
      </div>

      <footer className="relative z-[1] mt-8 text-caption text-ink-muted">
        Employee tasks, projects, attendance and daily reports
      </footer>
    </div>
  );
}
