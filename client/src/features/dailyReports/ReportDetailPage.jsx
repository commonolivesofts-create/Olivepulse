import { useCallback } from 'react';
import { useParams } from 'react-router';
import { FileClock, FileText } from 'lucide-react';
import { Alert } from '../../components/ui/Alert.jsx';
import { BackLink } from '../../components/ui/BackLink.jsx';
import { Badge } from '../../components/ui/Badge.jsx';
import { LinkButton } from '../../components/ui/LinkButton.jsx';
import { PageHeader } from '../../components/ui/PageHeader.jsx';
import { Panel } from '../../components/ui/Panel.jsx';
import { Spinner } from '../../components/ui/Spinner.jsx';
import { useApiData } from '../../hooks/useApiData.js';
import { useDocumentTitle } from '../../hooks/useDocumentTitle.js';
import { formatDate, formatDateTime } from '../../utils/format.js';
import { ReportContent } from './DailyReportParts.jsx';
import { fetchReport } from './dailyReportsApi.js';

/** What changed between two versions of a report, in words (D-50 revisions). */
function changedParts(before, after) {
  const parts = [];
  for (const [key, label] of [
    ['summary', 'summary'],
    ['blockers', 'blockers'],
    ['nextPlan', 'plan for the next day'],
    ['noWorkReason', '"no work" reason'],
  ]) {
    if ((before[key] ?? '') !== (after[key] ?? '')) parts.push(label);
  }
  if (JSON.stringify(before.entries) !== JSON.stringify(after.entries)) {
    parts.push(`entries (${before.entries.length} → ${after.entries.length})`);
  }
  return parts;
}

/** /daily-updates/:id — a submitted report and every change made after submission. */
export function ReportDetailPage() {
  const { id } = useParams();
  const load = useCallback((signal) => fetchReport(id, signal), [id]);
  const { data: report, error, loading } = useApiData(load);
  useDocumentTitle(report ? `Daily update ${report.workDate}` : 'Daily update');

  if (loading && !report) return <Spinner />;
  if (error) {
    return (
      <>
        <BackLink to="/daily-updates/history">My history</BackLink>
        <Alert tone="error" title={error.status === 404 ? 'Report not found' : 'Could not load the report'}>
          {error.status === 404 ? 'This report does not exist or is not one you can see.' : error.message}
        </Alert>
      </>
    );
  }

  return (
    <>
      <BackLink to="/daily-updates/history">My history</BackLink>
      <PageHeader
        title={`Daily update · ${formatDate(report.workDate)}`}
        description={
          report.status === 'SUBMITTED'
            ? `Submitted ${formatDateTime(report.firstSubmittedAt)}${report.isLate ? ' (late)' : ''}`
            : 'Draft — not submitted yet'
        }
        actions={
          <LinkButton to={`/daily-updates/day/${report.workDate}`} icon={FileText}>
            Open the day
          </LinkButton>
        }
      />
      <div className="flex max-w-4xl flex-col gap-4">
        <Panel title="Current version" icon={FileText}>
          <ReportContent content={report} />
        </Panel>
        <Panel
          title="Changes after submission"
          description={report.revisions.length ? `${report.revisions.length} saved` : undefined}
          icon={FileClock}
        >
          {report.revisions.length === 0 ? (
            <p className="text-ink-muted">Not changed since it was submitted.</p>
          ) : (
            <ol className="divide-y divide-line">
              {report.revisions.map((rev) => (
                <li key={rev.revisionNo} className="py-3 first:pt-0 last:pb-0">
                  <p className="flex flex-wrap items-center gap-2">
                    <Badge>Change {rev.revisionNo}</Badge>
                    <span className="text-[13px] text-ink-muted">
                      {formatDateTime(rev.changedAt)} · {rev.actor}
                    </span>
                  </p>
                  <p className="mt-1 text-ink">Changed: {changedParts(rev.before, rev.after).join(', ') || '—'}</p>
                  {rev.changeReason && <p className="mt-0.5 text-[13px] text-ink-muted">Reason: {rev.changeReason}</p>}
                  <details className="mt-2">
                    <summary className="cursor-pointer text-[13px] font-medium text-primary">
                      Show the version before
                    </summary>
                    <Panel className="mt-2" bodyClassName="p-3">
                      <ReportContent content={rev.before} />
                    </Panel>
                  </details>
                </li>
              ))}
            </ol>
          )}
        </Panel>
      </div>
    </>
  );
}
