import { LockKeyhole } from 'lucide-react';
import { Brand } from '../../components/layout/Brand.jsx';
import { Illustration } from '../../components/ui/Illustration.jsx';

/**
 * Layout of the signed-out pages (sign in, activate, forgot and reset password), Stage 5G: the form card, and on
 * wide screens the line-and-node illustration with the lock on the grid texture beside it, like the reference.
 * Every part of the page is in a landmark (header, main, footer) for screen-reader users (5D-2).
 */
export function AuthLayout({ title, description, children }) {
  return (
    <div className="flex min-h-screen flex-col items-center justify-center px-4 py-10">
      <header className="mb-6">
        <Brand subtitle />
      </header>
      <div className="grid w-full max-w-sm overflow-hidden rounded-2xl border border-line bg-surface lg:max-w-4xl lg:grid-cols-[minmax(0,26rem)_1fr]">
        <main className="p-6 sm:p-8">
          <p className="flex items-center gap-2 font-mono text-caption text-ink-muted" aria-hidden="true">
            <span className="size-2 rounded-full bg-fill" />
            olivepulse / {title.toLowerCase()}
          </p>
          <h1 className="mt-3 text-headline font-semibold text-ink">{title}</h1>
          {description && <p className="mt-1 text-ink-muted">{description}</p>}
          <div className="mt-5">{children}</div>
        </main>
        <div className="hidden items-center justify-center border-l border-line bg-app bg-grid p-8 lg:flex">
          <Illustration icon={LockKeyhole} iconSize={26} className="w-full max-w-sm" />
        </div>
      </div>
      <footer className="mt-6 text-caption text-ink-muted">Employee tasks, projects and daily reports</footer>
    </div>
  );
}
