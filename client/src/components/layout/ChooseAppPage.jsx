import { useEffect, useId, useState } from 'react';
import { Navigate, useNavigate, useSearchParams } from 'react-router';
import { ArrowRight, Blocks, ListChecks } from 'lucide-react';
import { useDocumentTitle } from '../../hooks/useDocumentTitle.js';
import { useAuth } from '../../features/auth/authContext.js';
import { Brand } from './Brand.jsx';
import { APP_START, rememberedApp, setRememberedApp } from './appChoice.js';
import { setAppPanel } from './useAppPanel.js';
import { useNav } from './useNav.js';

const APPS = [
  {
    value: 'tasks',
    title: 'Task Operations',
    icon: ListChecks,
    lines: ['Tasks, projects and daily updates', 'Your work and your team’s work'],
  },
  {
    value: 'hrms',
    title: 'Attendance & HR',
    icon: Blocks,
    lines: ['Attendance, leave, payroll and people', 'Approvals and HR reports'],
  },
];

function greeting(hour) {
  if (hour < 12) return 'Good morning';
  if (hour < 17) return 'Good afternoon';
  return 'Good evening';
}

/**
 * /choose-app (Stage 17B): shown right after sign-in to people who have the workspace switch (Stage 18I: the same
 * rule as the header switch — they oversee others and have both apps; everyone else goes straight to the user panel). Picking one opens it. People with one app never see it (they go straight on). "Open my last choice next
 * time" skips it at the next sign-in; `?pick=1` (the Switch app button) always shows it.
 */
export function ChooseAppPage() {
  useDocumentTitle('Choose an app');
  const { me } = useAuth();
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const remembered = rememberedApp();
  const [remember, setRemember] = useState(Boolean(remembered));
  const rememberId = useId();
  const both = useNav().canSwitchApp;
  const skip = both && remembered && params.get('pick') !== '1';
  // The remembered app becomes the current one (the menu shows its modules); not during rendering.
  useEffect(() => {
    if (skip) setAppPanel(remembered);
  }, [skip, remembered]);

  if (!both) return <Navigate to="/" replace />;
  if (skip) return <Navigate to={APP_START[remembered]} replace />;

  const open = (app) => {
    setRememberedApp(remember ? app : null);
    setAppPanel(app);
    navigate(APP_START[app], { replace: true });
  };

  return (
    <main className="relative flex min-h-dvh items-center justify-center overflow-hidden px-4 py-10 text-ink">
      <div className="aurora" aria-hidden="true">
        <span className="aurora-blob" />
        <span className="aurora-blob" />
        <span className="aurora-blob" />
      </div>
      <div className="relative z-[1] flex w-full max-w-3xl flex-col gap-6">
        <div className="flex flex-col gap-3">
          <Brand />
          <h1 className="text-[28px] leading-tight font-bold tracking-tight">
            {greeting(new Date().getHours())}, {me.employee.displayName.split(' ')[0]}. Where do you want to work?
          </h1>
          <p className="text-ink-muted">You can switch at any time with the switch at the top of the page.</p>
        </div>

        <ul className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          {APPS.map(({ value, title, icon: Icon, lines }) => (
            <li key={value}>
              <button
                type="button"
                onClick={() => open(value)}
                className="glass lift flex h-full w-full flex-col gap-3 rounded-2xl p-6 text-left focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
              >
                <span className="flex size-[44px] items-center justify-center rounded-xl border border-primary/15 bg-primary-soft text-primary">
                  <Icon size={22} aria-hidden="true" />
                </span>
                <span className="text-[18px] font-bold">{title}</span>
                <span className="flex flex-col gap-0.5 text-small text-ink-muted">
                  {lines.map((line) => (
                    <span key={line}>{line}</span>
                  ))}
                </span>
                <span className="mt-auto flex items-center gap-1.5 text-small font-semibold text-primary">
                  Open {title}
                  <ArrowRight size={14} aria-hidden="true" />
                </span>
              </button>
            </li>
          ))}
        </ul>

        <label htmlFor={rememberId} className="flex items-center gap-2 text-small text-ink-muted">
          <input
            id={rememberId}
            type="checkbox"
            checked={remember}
            onChange={(event) => setRemember(event.target.checked)}
            className="size-4 accent-primary"
          />
          Open my last choice next time without asking
        </label>
      </div>
    </main>
  );
}
