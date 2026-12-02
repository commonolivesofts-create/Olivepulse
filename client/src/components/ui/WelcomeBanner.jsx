import { useEffect, useState } from 'react';
import { Link } from 'react-router';
import { AnimatedNumber } from './KpiCard.jsx';
import { greetingFor } from './greeting.js';

const TONES = {
  brand: 'bg-primary-soft text-primary',
  success: 'bg-success-soft text-success-text',
  info: 'bg-info-soft text-info',
  warning: 'bg-warning-soft text-warning-text',
  danger: 'bg-danger-soft text-danger-text',
};
const dateFmt = new Intl.DateTimeFormat(undefined, { weekday: 'long', day: 'numeric', month: 'long' });
const timeFmt = new Intl.DateTimeFormat(undefined, { hour: '2-digit', minute: '2-digit' });

/** Today's date and the time, ticking every 30 seconds (screen readers skip the ticking time). */
function LiveDate() {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const timer = window.setInterval(() => setNow(new Date()), 30000);
    return () => window.clearInterval(timer);
  }, []);
  return (
    <p className="mb-2 inline-flex items-center gap-2 rounded-full border border-glass-line bg-surface/70 px-2.5 py-1 text-caption font-medium text-ink-muted backdrop-blur-sm">
      <span className="live-dot" aria-hidden="true" />
      {dateFmt.format(now)}
      <span aria-hidden="true" className="font-semibold text-ink tabular-nums">
        {timeFmt.format(now)}
      </span>
    </p>
  );
}

/** A ring that fills to a percentage, with the number in the middle (the banner's headline figure). */
function HeroRing({ value, label }) {
  const r = 44;
  const c = 2 * Math.PI * r;
  const known = value !== null && value !== undefined;
  const shown = known ? Math.max(0, Math.min(100, value)) : 0;
  return (
    <div
      role="img"
      aria-label={`${label}: ${known ? `${value}%` : 'not available'}`}
      className="relative size-[118px] shrink-0 rounded-full bg-surface/60 shadow-[0_12px_30px_var(--color-glass-shadow)] backdrop-blur-md"
    >
      <svg viewBox="0 0 108 108" className="size-full -rotate-90" aria-hidden="true">
        <defs>
          <linearGradient id="hero-ring" x1="0" y1="0" x2="1" y2="1">
            <stop offset="0" stopColor="var(--color-grad-from)" />
            <stop offset="1" stopColor="var(--color-grad-to)" />
          </linearGradient>
        </defs>
        <circle cx="54" cy="54" r={r} fill="none" stroke="var(--color-chart-track)" strokeWidth="9" />
        <circle
          cx="54"
          cy="54"
          r={r}
          fill="none"
          stroke="url(#hero-ring)"
          strokeWidth="9"
          strokeLinecap="round"
          className="ring-fill"
          style={{ '--ring-length': c, '--ring-offset': c * (1 - shown / 100) }}
          strokeDasharray={c}
          strokeDashoffset={c * (1 - shown / 100)}
        />
      </svg>
      <span aria-hidden="true" className="absolute inset-0 flex flex-col items-center justify-center text-center">
        <span className="text-[24px] leading-none font-extrabold text-ink tabular-nums">
          {known ? `${value}%` : '—'}
        </span>
        <span className="mt-1 max-w-[80px] text-overline leading-tight font-medium text-ink-muted">{label}</span>
      </span>
    </div>
  );
}

/**
 * The dashboard's welcome banner (Stage 19, "modern" revision): the theme's flowing pastel gradient with soft colour
 * glows drifting inside, today's date and a live clock, the greeting (or a `title`) and a short line, small link
 * chips (`chips`), an optional headline ring (`ring`, a percentage) and the calendar-and-clock illustration on wide
 * screens. `kpis` shows a frosted panel of up to four numbers instead (the HRMS home uses it).
 * Motion stops with reduced motion or "Pause animations".
 * @param {{ name?: string, title?: string, eyebrow?: string, description: import('react').ReactNode,
 *           actions?: import('react').ReactNode, ring?: { value: number | null, label: string },
 *           chips?: { key: string, label: string, to?: string, icon?: import('react').ElementType }[],
 *           kpis?: { key: string, label: string, value: number | null, icon: import('react').ElementType,
 *                   tone?: keyof TONES, chip?: string, to?: string }[] }} props
 */
export function WelcomeBanner({ name, title, eyebrow, description, kpis = [], actions, ring, chips = [] }) {
  const greeting = greetingFor(new Date().getHours());
  const middle = kpis.length > 0;
  const chipClass =
    'inline-flex items-center gap-1.5 rounded-full border border-glass-line bg-surface/75 px-3 py-1 text-caption font-semibold text-ink shadow-[0_4px_12px_var(--color-glass-shadow)] backdrop-blur-sm';
  return (
    <section
      aria-label="Welcome"
      className={`hero-surface hero-animated grid items-center gap-5 rounded-3xl p-5 sm:p-6 ${
        middle
          ? 'xl:grid-cols-[minmax(200px,0.9fr)_minmax(0,2fr)_200px]'
          : 'lg:grid-cols-[minmax(0,1fr)_auto] xl:grid-cols-[minmax(0,1fr)_auto_220px]'
      }`}
    >
      {/* Soft colour glows drifting inside the banner (decorative). */}
      <span aria-hidden="true" className="hero-glow hero-glow-a" />
      <span aria-hidden="true" className="hero-glow hero-glow-b" />
      <span aria-hidden="true" className="hero-glow hero-glow-c" />

      <div className="relative min-w-0">
        {eyebrow ? (
          <p className="mb-2 inline-flex items-center gap-1.5 rounded-full border border-glass-line bg-surface/70 px-2.5 py-0.5 text-overline font-semibold tracking-wide text-primary uppercase">
            <span aria-hidden="true" className="size-1.5 rounded-full bg-primary" />
            {eyebrow}
          </p>
        ) : (
          <LiveDate />
        )}
        <h1 className="text-[24px] leading-tight font-extrabold tracking-tight text-ink sm:text-[28px]">
          {title ?? (
            <>
              {`${greeting}, `}
              <span className="bg-[linear-gradient(120deg,var(--color-primary),var(--color-grad-to))] bg-clip-text text-transparent">
                {name}
              </span>
              !
            </>
          )}
        </h1>
        <div className="mt-1.5 max-w-[56ch] text-small text-ink-muted">{description}</div>
        {(chips.length > 0 || actions) && (
          <div className="mt-3.5 flex flex-wrap items-center gap-2">
            {chips.map((chip) => {
              const Icon = chip.icon;
              const body = (
                <>
                  {Icon && <Icon className="size-3.5 text-primary" aria-hidden="true" />}
                  {chip.label}
                </>
              );
              return chip.to ? (
                <Link
                  key={chip.key}
                  to={chip.to}
                  className={`${chipClass} transition-transform hover:-translate-y-0.5 focus-visible:outline-2 focus-visible:outline-primary`}
                >
                  {body}
                </Link>
              ) : (
                <span key={chip.key} className={chipClass}>
                  {body}
                </span>
              );
            })}
            {actions}
          </div>
        )}
      </div>

      {middle && <KpiPanel kpis={kpis} />}
      {ring && (
        <div className="relative flex justify-center">
          <HeroRing value={ring.value} label={ring.label} />
        </div>
      )}

      <BannerIllustration />
    </section>
  );
}

/** Up to four numbers in a frosted panel with thin dividers (the HRMS home's banner). */
function KpiPanel({ kpis }) {
  return (
    <div
      className="glow-border-live relative grid grid-cols-2 gap-y-3 rounded-2xl border border-glass-line bg-surface/65 px-1 py-3 shadow-[0_8px_24px_var(--color-glass-shadow)] backdrop-blur-md sm:grid-cols-4"
      style={kpis.length < 4 ? { gridTemplateColumns: `repeat(${kpis.length}, minmax(0, 1fr))` } : undefined}
    >
      {kpis.map((kpi, index) => {
        const Icon = kpi.icon;
        const body = (
          <>
            <div className="flex items-center justify-between gap-2">
              <span
                aria-hidden="true"
                className={`icon-breathe flex size-[30px] items-center justify-center rounded-[9px] ${TONES[kpi.tone ?? 'brand']}`}
              >
                <Icon className="size-4" />
              </span>
              {kpi.chip && (
                <span className="rounded-full border border-success-line bg-success-soft px-1.5 text-overline font-bold text-success-text tabular-nums">
                  {kpi.chip}
                </span>
              )}
            </div>
            <p className="mt-1.5 text-[26px] leading-tight font-extrabold tracking-tight text-ink tabular-nums">
              {kpi.value === null ? '—' : <AnimatedNumber value={kpi.value} />}
            </p>
            <p className="text-caption font-medium text-ink-muted">{kpi.label}</p>
          </>
        );
        return (
          <div
            key={kpi.key}
            className={`flex min-w-0 flex-col px-3.5 ${index % 2 === 1 ? 'border-l' : 'sm:border-l'} border-ink/10 ${
              index === 0 ? 'border-l-0 sm:border-l-0' : ''
            }`}
          >
            {kpi.to ? (
              <Link
                to={kpi.to}
                className="-m-1 flex flex-col rounded-lg p-1 transition-colors hover:bg-surface/70 focus-visible:outline-2 focus-visible:outline-primary"
              >
                {body}
              </Link>
            ) : (
              <div className="flex flex-col">{body}</div>
            )}
          </div>
        );
      })}
    </div>
  );
}

/**
 * A soft 3D-style calendar, checklist and clock among leaves, drawn in the theme's colours (decorative; wide
 * screens only, so it never takes space from the numbers).
 */
function BannerIllustration() {
  return (
    <div aria-hidden="true" className="float-slow relative -my-4 hidden h-[130px] xl:block">
      <svg viewBox="0 0 230 130" className="size-full">
        <defs>
          <linearGradient id="wb-leaf" x1="0" y1="0" x2="1" y2="1">
            <stop offset="0" stopColor="var(--color-mint)" />
            <stop offset="1" stopColor="var(--color-chart-success)" />
          </linearGradient>
          <linearGradient id="wb-body" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0" stopColor="var(--color-surface)" />
            <stop offset="1" stopColor="var(--color-pastel-1)" />
          </linearGradient>
          <linearGradient id="wb-head" x1="0" y1="0" x2="1" y2="0">
            <stop offset="0" stopColor="var(--color-grad-from)" />
            <stop offset="1" stopColor="var(--color-grad-to)" />
          </linearGradient>
          <linearGradient id="wb-rim" x1="0" y1="0" x2="1" y2="1">
            <stop offset="0" stopColor="var(--color-pastel-1)" />
            <stop offset="1" stopColor="var(--color-grad-from)" />
          </linearGradient>
          <radialGradient id="wb-glow" cx="0.5" cy="0.5" r="0.5">
            <stop offset="0" stopColor="var(--color-surface)" stopOpacity="0.9" />
            <stop offset="1" stopColor="var(--color-surface)" stopOpacity="0" />
          </radialGradient>
          <filter id="wb-shadow" x="-20%" y="-20%" width="140%" height="150%">
            <feDropShadow dx="0" dy="6" stdDeviation="6" floodColor="var(--color-grad-from)" floodOpacity="0.18" />
          </filter>
        </defs>
        <ellipse cx="130" cy="70" rx="95" ry="60" fill="url(#wb-glow)" />
        <path d="M42 128 C 30 95, 40 60, 70 42 C 74 75, 66 105, 42 128 Z" fill="url(#wb-leaf)" opacity="0.85" />
        <path d="M56 128 C 60 100, 80 80, 108 76 C 96 100, 80 118, 56 128 Z" fill="var(--color-mint)" />
        <path d="M212 128 C 222 100, 214 72, 192 58 C 186 86, 192 110, 212 128 Z" fill="url(#wb-leaf)" opacity="0.8" />
        <g transform="rotate(-7 130 70)" filter="url(#wb-shadow)">
          <rect x="78" y="26" width="112" height="92" rx="12" fill="url(#wb-body)" />
          <path d="M78 38 a12 12 0 0 1 12 -12 h88 a12 12 0 0 1 12 12 v10 h-112 z" fill="url(#wb-head)" />
          <g fill="var(--color-surface)" stroke="var(--color-grad-from)" strokeWidth="1.5">
            <rect x="97" y="18" width="7" height="16" rx="3.5" />
            <rect x="122" y="18" width="7" height="16" rx="3.5" />
            <rect x="147" y="18" width="7" height="16" rx="3.5" />
            <rect x="167" y="18" width="7" height="16" rx="3.5" />
          </g>
          <rect x="90" y="58" width="18" height="14" rx="4" fill="var(--color-pastel-1)" />
          <rect x="113" y="58" width="18" height="14" rx="4" fill="var(--color-mint)" />
          <rect x="136" y="58" width="18" height="14" rx="4" fill="var(--color-pastel-1)" />
          <rect x="159" y="58" width="18" height="14" rx="4" fill="var(--color-pastel-2)" />
          <rect x="90" y="78" width="18" height="14" rx="4" fill="var(--color-pastel-2)" />
          <rect x="113" y="78" width="18" height="14" rx="4" fill="var(--color-pastel-1)" />
          <rect x="136" y="78" width="18" height="14" rx="4" fill="var(--color-peach)" />
          <rect x="90" y="98" width="18" height="12" rx="4" fill="var(--color-pastel-1)" />
          <g fill="none" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
            <path d="M117 65 l3 3 l6 -6" stroke="var(--color-success)" />
            <path d="M94 85 l3 3 l6 -6" stroke="var(--color-chart-info)" />
            <path d="M140 65 l3 3 l6 -6" stroke="var(--color-grad-from)" />
          </g>
        </g>
        <g filter="url(#wb-shadow)">
          <circle cx="184" cy="92" r="27" fill="url(#wb-rim)" />
          <circle cx="184" cy="92" r="21" fill="var(--color-surface)" />
          <path
            d="M184 74v3M184 107v3M166 92h3M199 92h3"
            stroke="var(--color-pastel-1)"
            strokeWidth="1.5"
            strokeLinecap="round"
          />
          <path d="M184 92 V80 M184 92 L193 97" stroke="var(--color-primary)" strokeWidth="2.4" strokeLinecap="round" />
          <circle cx="184" cy="92" r="2.4" fill="var(--color-primary)" />
        </g>
        <g fill="var(--color-surface)">
          <circle cx="62" cy="30" r="3" />
          <circle cx="216" cy="40" r="2.5" />
          <circle cx="150" cy="10" r="2" />
        </g>
      </svg>
    </div>
  );
}
