import { Link } from 'react-router';

export function NotFoundPage() {
  return (
    <main className="mx-auto flex min-h-screen max-w-md flex-col items-center justify-center px-4 text-center">
      <p className="text-[13px] font-medium text-ink-muted">404</p>
      <h1 className="mt-1 text-xl font-semibold text-ink">Page not found</h1>
      <p className="mt-2 text-ink-muted">The page you are looking for does not exist.</p>
      <Link
        to="/"
        className="mt-5 inline-flex h-control items-center rounded-md bg-primary px-4 font-medium text-white hover:bg-primary-hover"
      >
        Go to home page
      </Link>
    </main>
  );
}
