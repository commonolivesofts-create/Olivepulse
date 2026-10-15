import { Brand } from '../../components/layout/Brand.jsx';

/** Centered card layout for the signed-out pages (sign in, activate, reset). */
export function AuthLayout({ title, description, children }) {
  return (
    <div className="flex min-h-screen flex-col items-center justify-center px-4 py-10">
      <div className="mb-6">
        <Brand />
      </div>
      <main className="w-full max-w-sm rounded-lg border border-line bg-surface p-6">
        <h1 className="text-[22px] leading-tight font-semibold text-ink">{title}</h1>
        {description && <p className="mt-1 text-ink-muted">{description}</p>}
        <div className="mt-5">{children}</div>
      </main>
      <p className="mt-6 text-[12px] text-ink-muted">Employee tasks, projects and daily reports</p>
    </div>
  );
}
