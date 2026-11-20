import { BadgeCheck, KeyRound, Mail, MonitorSmartphone, ShieldCheck, UserRound, UsersRound } from 'lucide-react';
import { Avatar } from '../../components/ui/Avatar.jsx';
import { LinkButton } from '../../components/ui/LinkButton.jsx';
import { formatDateTime } from '../../utils/format.js';
import { useAuth } from '../auth/authContext.js';
import { useHomeData } from './homeData.js';
import { Rhythm, TodayUpdate } from './TodayParts.jsx';
import { openCount, useDashboard } from './useDashboard.js';

const dateLabel = new Intl.DateTimeFormat(undefined, {
  weekday: 'long',
  day: 'numeric',
  month: 'long',
  year: 'numeric',
});

function greeting(hour) {
  if (hour < 12) return 'Good morning';
  if (hour < 17) return 'Good afternoon';
  return 'Good evening';
}

/** One fact about the person: an icon, a small label and the value. */
function Fact({ icon: Icon, label, children }) {
  return (
    <div className="flex min-w-0 items-start gap-2.5">
      <span className="op-fact-icon mt-0.5 flex size-8 shrink-0 items-center justify-center rounded-xl">
        <Icon className="size-4" aria-hidden="true" />
      </span>
      <div className="min-w-0">
        <dt className="text-caption text-ink-muted">{label}</dt>
        <dd className="truncate text-small font-medium text-ink">{children}</dd>
      </div>
    </div>
  );
}

/**
 * The top of Home (redesign part 4): one big gradient card across the whole row. On the left the person — avatar,
 * greeting, role and code, one line about the week, their account facts and the account actions (these were the
 * "Your account" and "Security" cards). On the right what matters today: today's daily update with its button and
 * the person's rhythm of recent days (these were "Today's update").
 */
export function ProfileHero() {
  const { me, hasPermission } = useAuth();
  const { user, employee, role } = me;
  const canSubmit = hasPermission('daily_reports.submit_own');
  const canReport = hasPermission('reports.view');
  const canSeeSessions = hasPermission('sessions.view_own');
  const days = useHomeData('days', canSubmit);
  const sessions = useHomeData('sessions', canSeeSessions);
  const { data: dash } = useDashboard(canReport);
  const now = new Date();
  const seesOthers = role.dataScope !== 'SELF';

  let sessionText = '…';
  if (sessions.error) sessionText = 'Could not load';
  else if (sessions.data)
    sessionText = sessions.data.length === 1 ? '1 (this device)' : `${sessions.data.length} devices`;

  return (
    <section
      aria-label="You and today"
      className="op-hero relative mb-6 grid overflow-hidden rounded-[28px] border border-line lg:grid-cols-[minmax(0,1.35fr)_minmax(0,1fr)]"
    >
      <div className="op-hero-glow" aria-hidden="true">
        <i />
        <i />
        <i />
      </div>
      {/* OlivePulse signature: a heartbeat line running along the bottom, and a soft light sweeping across. */}
      <svg
        className="op-ecg pointer-events-none absolute inset-x-0 bottom-0 h-16 w-full"
        viewBox="0 0 1200 64"
        preserveAspectRatio="none"
        aria-hidden="true"
      >
        <path
          className="op-ecg-line"
          d="M0,40 L160,40 L185,40 L200,18 L215,56 L232,8 L250,40 L420,40 L445,40 L460,26 L472,48 L488,40 L700,40 L725,40 L740,18 L755,56 L772,8 L790,40 L960,40 L985,40 L1000,26 L1012,48 L1028,40 L1200,40"
          fill="none"
          strokeWidth="1.5"
          vectorEffect="non-scaling-stroke"
        />
      </svg>
      <span className="op-sweep" aria-hidden="true" />

      {/* The person */}
      <div className="relative flex min-w-0 flex-col p-5 sm:p-7 lg:p-8">
        <p className="flex items-center gap-2 font-mono text-overline tracking-wider text-ink-muted uppercase">
          <span className="op-live" aria-hidden="true" />
          {dateLabel.format(now)}
        </p>

        <div className="mt-5 flex flex-wrap items-center gap-5">
          <span className="op-avatar-ring rounded-full p-[3px]">
            <span className="block rounded-full bg-surface p-[3px]">
              <Avatar name={employee.displayName} size="xl" />
            </span>
          </span>
          <div className="min-w-0">
            <h1 className="text-[clamp(26px,3vw,40px)] leading-[1.08] font-semibold tracking-[-0.04em] text-ink">
              {greeting(now.getHours())}, <span className="op-name">{employee.displayName.split(' ')[0]}</span>
            </h1>
            <p className="mt-2 flex flex-wrap items-center gap-2 text-small">
              <span className="inline-flex items-center gap-1 rounded-full bg-primary-soft px-2.5 py-0.5 font-medium text-primary">
                <BadgeCheck className="size-3.5" aria-hidden="true" />
                {role.name}
              </span>
              <span className="rounded-full border border-line bg-surface/70 px-2.5 py-0.5 font-mono text-caption text-ink-muted">
                {employee.employeeCode}
              </span>
              {employee.jobTitle && <span className="text-ink-muted">{employee.jobTitle}</span>}
            </p>
          </div>
        </div>

        {dash?.setup && (
          <p className="mt-5 max-w-2xl text-[15px] leading-relaxed text-ink-muted">
            {seesOthers ? 'Your team' : 'You'} filed{' '}
            <strong className="font-semibold text-ink">{dash.thisWeek.rate ?? 0}%</strong> of daily updates and finished{' '}
            <strong className="font-semibold text-ink">{dash.thisWeek.completed}</strong>{' '}
            {dash.thisWeek.completed === 1 ? 'task' : 'tasks'} this week
            {dash.tasks && (
              <>
                {' '}
                · <strong className="font-semibold text-ink">{openCount(dash.tasks)}</strong> open
                {dash.tasks.overdue > 0 && (
                  <>
                    , <strong className="font-semibold text-danger-text">{dash.tasks.overdue} overdue</strong>
                  </>
                )}
              </>
            )}
            .
          </p>
        )}

        <dl className="mt-6 grid grid-cols-1 gap-x-6 gap-y-4 sm:grid-cols-2 xl:grid-cols-3">
          <Fact icon={Mail} label="Email">
            <span title={user.email}>{user.email}</span>
          </Fact>
          <Fact icon={UsersRound} label="Manager">
            {employee.manager?.displayName ?? 'No manager'}
          </Fact>
          <Fact icon={UserRound} label="Last sign-in">
            {formatDateTime(user.lastLoginAt)}
          </Fact>
          <Fact icon={ShieldCheck} label="Password changed">
            {formatDateTime(user.passwordChangedAt)}
          </Fact>
          {canSeeSessions && (
            <Fact icon={MonitorSmartphone} label="Signed-in devices">
              {sessionText}
            </Fact>
          )}
        </dl>

        <div className="mt-6 flex flex-wrap gap-2 lg:mt-auto lg:pt-6">
          <LinkButton to="/me/profile" icon={UserRound}>
            My profile
          </LinkButton>
          <LinkButton to="/me/password" icon={KeyRound}>
            Change password
          </LinkButton>
          {canSeeSessions && (
            <LinkButton to="/me/sessions" icon={MonitorSmartphone}>
              Manage sessions
            </LinkButton>
          )}
        </div>
      </div>

      {/* Today */}
      {canSubmit && (
        <div className="op-hero-side relative m-3 flex min-w-0 flex-col justify-center gap-1 rounded-[22px] border border-line/80 bg-surface/75 backdrop-blur-xl lg:ml-0">
          <TodayUpdate days={days} />
          <div className="mx-5 border-t border-dashed border-line sm:mx-6" />
          <Rhythm days={days} />
        </div>
      )}
    </section>
  );
}
