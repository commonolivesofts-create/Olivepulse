import { Link } from 'react-router';
import { motion } from 'framer-motion';
import { ArrowRight, CircleCheck } from 'lucide-react';
import { Skeleton } from './Skeleton.jsx';

const ORDER = { danger: 0, warning: 1, info: 2 };
// Full class names, so Tailwind finds them.
const COUNT = {
  danger: 'border-danger-line bg-danger-soft text-danger-text',
  warning: 'border-warning-line bg-warning-soft text-warning-text',
  info: 'border-info-line bg-info-soft text-info',
};

/**
 * "Needs your attention" (Stage 18D): the first thing on a dashboard. One small card per thing that waits for
 * someone — a count in its status colour, what it is, and a link to the list behind it (D-11). Most urgent first
 * (danger, warning, info); items with a zero count are left out, and with nothing left it says so in green.
 * Cards come in one after another (Framer Motion; none with reduced motion).
 * @param {{ items: { key: string, count: number, label: string, to: string, tone: 'danger'|'warning'|'info' }[],
 *           loading?: boolean, title?: string }} props
 */
export function AttentionStrip({ items, loading = false, title = 'Needs your attention' }) {
  const shown = items
    .filter((item) => item.count > 0)
    .sort((a, b) => ORDER[a.tone] - ORDER[b.tone] || b.count - a.count);
  const total = shown.reduce((sum, item) => sum + item.count, 0);
  return (
    <section aria-labelledby="attention-title" className="scroll-reveal">
      <header className="mb-2 flex items-baseline gap-2 px-0.5">
        <h2 id="attention-title" className="text-body font-semibold text-ink">
          {title}
        </h2>
        {shown.length > 0 && <span className="font-mono text-small text-ink-muted">{total}</span>}
      </header>
      {loading && shown.length === 0 && (
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 xl:grid-cols-6" role="status" aria-label="Loading…">
          {[0, 1, 2].map((i) => (
            <Skeleton key={i} className="h-[58px] rounded-xl" />
          ))}
        </div>
      )}
      {!loading && shown.length === 0 && (
        <p className="flex items-center gap-2 rounded-xl border border-success-line bg-success-soft px-4 py-3 text-small font-medium text-success-text">
          <CircleCheck aria-hidden="true" />
          All clear — nothing needs you right now.
        </p>
      )}
      {shown.length > 0 && (
        <ul className="grid grid-cols-1 gap-2 min-[480px]:grid-cols-2 lg:grid-cols-3 2xl:grid-cols-6">
          {shown.map((item, i) => (
            <motion.li
              key={item.key}
              initial={{ opacity: 0, y: 6 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ delay: i * 0.04 }}
            >
              <Link
                to={item.to}
                className="group flex h-full items-center gap-3 rounded-xl border border-line bg-surface p-2.5 transition-[border-color,transform] duration-200 hover:-translate-y-0.5 hover:border-line-strong focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary motion-reduce:hover:translate-y-0"
              >
                <span
                  className={`flex h-[38px] min-w-[38px] shrink-0 items-center justify-center rounded-lg border px-1.5 font-mono text-body font-bold tabular-nums ${COUNT[item.tone]}`}
                >
                  {item.count}
                </span>
                <span className="min-w-0 flex-1 text-small leading-tight font-medium text-ink">{item.label}</span>
                <ArrowRight
                  aria-hidden="true"
                  className="size-3.5 shrink-0 text-ink-muted transition-transform group-hover:translate-x-0.5 group-hover:text-primary"
                />
              </Link>
            </motion.li>
          ))}
        </ul>
      )}
    </section>
  );
}
