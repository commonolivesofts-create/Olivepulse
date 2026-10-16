import { Badge } from '../../components/ui/Badge.jsx';
import { Tabs } from '../../components/ui/Tabs.jsx';
import { useAuth } from '../auth/authContext.js';
import { formatMinutes } from '../tasks/taskLabels.js';
import { dayStateLabel, workTypeLabel } from './dailyReportLabels.js';

export function DayStateBadge({ state }) {
  const { label, tone } = dayStateLabel(state);
  return <Badge tone={tone}>{label}</Badge>;
}

/** Tabs between the daily-update pages. */
export function DailyUpdatesTabs() {
  const { hasPermission } = useAuth();
  return (
    <Tabs
      label="Daily updates"
      className="mb-4"
      items={[
        { to: '/daily-updates/today', label: 'Today' },
        { to: '/daily-updates/history', label: 'My history' },
        ...(hasPermission('daily_reports.view_compliance')
          ? [{ to: '/daily-updates/team', label: 'Team', end: false }]
          : []),
        ...(hasPermission('daily_reports.manage_exceptions')
          ? [{ to: '/daily-updates/exceptions', label: 'Excused days' }]
          : []),
      ]}
    />
  );
}

/** A report shown read-only: summary, entries, no-work reason, blockers and plan (also used for revisions). */
export function ReportContent({ content }) {
  const text = (value) => value || <span className="text-ink-muted">—</span>;
  return (
    <div className="flex flex-col gap-4">
      <Section title="Summary">{text(content.summary)}</Section>
      {content.noWorkReason ? (
        <Section title="No work to report">{content.noWorkReason}</Section>
      ) : (
        <Section title="Work done">
          {content.entries.length === 0 ? (
            <span className="text-ink-muted">No entries.</span>
          ) : (
            <ol className="divide-y divide-line rounded-lg border border-line">
              {content.entries.map((entry, index) => (
                <li key={index} className="flex flex-col gap-1 px-3 py-2.5">
                  <p className="flex flex-wrap items-center gap-2 text-[13px] text-ink-muted">
                    <Badge>{workTypeLabel(entry.workType)}</Badge>
                    {entry.task && (
                      <span>
                        {entry.task.taskNo} · {entry.task.title}
                      </span>
                    )}
                    {!entry.task && entry.project && <span>{entry.project.projectCode}</span>}
                    {entry.minutesSpent !== null && entry.minutesSpent !== undefined && (
                      <span className="ml-auto tabular-nums">{formatMinutes(entry.minutesSpent)}</span>
                    )}
                  </p>
                  <p className="break-words whitespace-pre-line text-ink">{entry.description}</p>
                  {entry.progressNote && (
                    <p className="text-[13px] whitespace-pre-line text-ink-muted">Progress: {entry.progressNote}</p>
                  )}
                </li>
              ))}
            </ol>
          )}
        </Section>
      )}
      <Section title="Blockers">{text(content.blockers)}</Section>
      <Section title="Plan for the next day">{text(content.nextPlan)}</Section>
    </div>
  );
}

function Section({ title, children }) {
  return (
    <div>
      <h3 className="mb-1 text-[13px] font-semibold text-ink">{title}</h3>
      <div className="break-words whitespace-pre-line text-ink">{children}</div>
    </div>
  );
}
