import { House } from 'lucide-react';
import { LinkButton } from '../../components/ui/LinkButton.jsx';

export function NotFoundPage() {
  return (
    <main className="mx-auto flex min-h-screen max-w-md flex-col items-center justify-center px-4 text-center">
      <p className="text-[13px] font-semibold tracking-widest text-ink-muted uppercase">404</p>
      <h1 className="mt-1 text-[24px] font-semibold text-ink">Page not found</h1>
      <p className="mt-2 text-ink-muted">The page you are looking for does not exist.</p>
      <LinkButton to="/" variant="primary" icon={House} className="mt-5">
        Go to home page
      </LinkButton>
    </main>
  );
}
