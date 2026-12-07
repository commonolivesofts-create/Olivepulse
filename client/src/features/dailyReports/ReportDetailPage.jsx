import { useCallback, useState } from 'react';
import { useLocation, useParams } from 'react-router';
import { FileClock, FileText, Paperclip, ShieldCheck } from '../../components/ui/symbols.jsx';
import { Alert } from '../../components/ui/Alert.jsx';
import { AttachmentsEditor } from '../../components/ui/Attachments.jsx';
import { BackLink } from '../../components/ui/BackLink.jsx';
import { Badge } from '../../components/ui/Badge.jsx';
import { LinkButton } from '../../components/ui/LinkButton.jsx';
import { PageHeader } from '../../components/ui/PageHeader.jsx';
import { Panel } from '../../components/ui/Panel.jsx';
import { Spinner } from '../../components/ui/Spinner.jsx';
import { useApiData } from '../../hooks/useApiData.js';
import { useDocumentTitle } from '../../hooks/useDocumentTitle.js';
import { formatDate, formatDateTime } from '../../utils/format.js';
import { formatMinutes } from '../tasks/taskLabels.js';
import { ReportContent } from './DailyReportParts.jsx';
import { fetchReport, removeReportFile, reportFileUrl } from './dailyReportsApi.js';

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
  const names = (content) => (content.attachments ?? []).map((f) => f.name).join('\n');
  if (names(before) !== names(after)) parts.push('files');
  if (JSON.stringify(before.entries) !== JSON.stringify(after.entries)) {
    const minutes = (content) => content.entries.reduce((sum, e) => sum + (e.minutesSpent ?? 0), 0);
    if (before.entries.length !== after.entries.length) {
      parts.push(`number of entries (${before.entries.length} → ${after.entries.length})`);
    }
    if (minutes(before) !== minutes(after)) {
      parts.push(`time spent (${formatMinutes(minutes(before))} → ${formatMinutes(minutes(after))})`);
    }
    if (before.entries.length === after.entries.length && minutes(before) === minutes(after)) {
      parts.push('entry details');
    }
  }
  return parts;
}

/** /daily-updates/:id — a submitted report and every change made after submission. */
export function ReportDetailPage() {
  const { id } = useParams();
  const load = useCallback((signal) => fetchReport(id, signal), [id]);
  const { data: report, error, loading, reload } = useApiData(load);
  const location = useLocation();
  const [removed, setRemoved] = useState(null);
  const flash = removed ?? location.state?.flash;
  useDocumentTitle(report ? `Daily update ${report.workDate}` : 'Daily update');

  if (loading && !report) return <Spinner />;
  if (error) {
    return (
      <>
        <BackLink to="/daily-updates/history">My history</BackLink>
        {/* A page heading also when the record cannot be shown (WCAG 2.4.6, 5D-2). */}
        <PageHeader title={error.status === 404 ? 'Report not found' : 'Could not load the report'} />
        <Alert tone="error">
          {error.status === 404 ? 'This report does not exist or is not one you can see.' : error.message}
        </Alert>
      </>
    );
  }

  // Shown to everyone who can read the report (D-55): the latest correction and its reason.
  const correction = report.revisions.find((rev) => rev.correction);
  const back = report.mine
    ? { to: '/daily-updates/history', label: 'My history' }
    : { to: `/daily-updates/people/${report.employee.id}`, label: report.employee.displayName };

  return (
    <>
      <BackLink to={back.to}>{back.label}</BackLink>
      <PageHeader
        title={
          report.mine
            ? `Daily update · ${formatDate(report.workDate)}`
            : `${report.employee.displayName} · ${formatDate(report.workDate)}`
        }
        description={
          report.status === 'SUBMITTED'
            ? `Submitted ${report.submitSource === 'AUTO' ? 'automatically ' : ''}${formatDateTime(report.firstSubmittedAt)}${report.isLate ? ' (late)' : ''}`
            : 'Draft — not submitted yet'
        }
        actions={
          <>
            {report.mine && (
              <LinkButton to={`/daily-updates/day/${report.workDate}`} icon={FileText}>
                Open the day
              </LinkButton>
            )}
            {report.can.correct && (
              <LinkButton to={`/daily-updates/${report.id}/correct`} icon={ShieldCheck}>
                Correct report
              </LinkButton>
            )}
          </>
        }
      />
      <div className="flex flex-col gap-4">
        {flash && <Alert tone={flash.tone}>{flash.message}</Alert>}
        {correction && (
          <Alert tone="warning" title="Corrected by an Admin">
            {correction.actor} on {formatDateTime(correction.changedAt)}: “{correction.changeReason}”
          </Alert>
        )}
        <Panel title="Current version" icon={FileText}>
          <ReportContent content={report} reportId={report.id} showFiles={!report.can.removeAttachments} />
        </Panel>
        {report.can.removeAttachments && (
          <Panel
            title="Files"
            description="As an Admin you can remove a file, for example one with private data. Give a reason."
            icon={Paperclip}
          >
            <AttachmentsEditor
              files={report.attachments.map((f) => ({
                ...f,
                href: reportFileUrl(report.id, f.id),
                canRemove: true,
                removeNeedsReason: true,
              }))}
              canAdd={false}
              max={5}
              onUpload={async () => {}}
              onRemove={async (file, reason) => {
                await removeReportFile(report.id, file.id, reason);
                setRemoved({ tone: 'success', message: `${file.name} removed. The reason is in the changes below.` });
                reload();
              }}
            />
          </Panel>
        )}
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
                    <Badge tone={rev.correction ? 'warning' : 'neutral'}>
                      {rev.correction ? `Correction ${rev.revisionNo}` : `Change ${rev.revisionNo}`}
                    </Badge>
                    <span className="text-small text-ink-muted">
                      {formatDateTime(rev.changedAt)} · {rev.actor}
                    </span>
                  </p>
                  <p className="mt-1 text-ink">Changed: {changedParts(rev.before, rev.after).join(', ') || '—'}</p>
                  {rev.changeReason && <p className="mt-0.5 text-small text-ink-muted">Reason: {rev.changeReason}</p>}
                  <details className="mt-2">
                    <summary className="cursor-pointer text-small font-medium text-primary">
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
