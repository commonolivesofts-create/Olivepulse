import { useState } from 'react';
import { CalendarCheck, RefreshCw, Search } from '../../components/ui/symbols.jsx';
import { Alert } from '../../components/ui/Alert.jsx';
import { Badge } from '../../components/ui/Badge.jsx';
import { Button } from '../../components/ui/Button.jsx';
import { PageHeader } from '../../components/ui/PageHeader.jsx';
import { DetailList, Panel } from '../../components/ui/Panel.jsx';
import { Spinner } from '../../components/ui/Spinner.jsx';
import { StatGrid } from '../../components/ui/StatGrid.jsx';
import { Table, TableBody, TableHead, Td, Th, Tr, CodeChip } from '../../components/ui/Table.jsx';
import { TextAreaField } from '../../components/ui/TextAreaField.jsx';
import { TextField } from '../../components/ui/TextField.jsx';
import { useApiData } from '../../hooks/useApiData.js';
import { useDocumentTitle } from '../../hooks/useDocumentTitle.js';
import { countLabel, formatDate, formatDateTime } from '../../utils/format.js';
import { useAuth } from '../auth/authContext.js';
import { ReauthCancelled } from '../auth/reauthStore.js';
import { useReauth } from '../auth/useReauth.jsx';
import { fetchAudit } from '../audit/auditApi.js';
import { LATEST, RecordHistory } from '../audit/RecordHistory.jsx';
import { dayStateLabel } from '../dailyReports/dailyReportLabels.js';
import { fetchSavedDays, previewRecalculation, recalculateDays } from '../dailyReports/dailyReportsApi.js';

const loadStatus = (signal) => fetchSavedDays(signal);
const loadHistory = (signal) =>
  fetchAudit({ resourceType: 'setting', resourceId: 'compliance_days', limit: LATEST }, signal);
const SOURCES = {
  AUTO: 'Saved after the deadline',
  BACKFILL: 'Saved later with the rules of that moment',
  LATE_REPORT: 'Changed by a late report',
  EXCUSE: 'Changed by an excuse',
  RECALCULATED: 'Recalculated by an Admin',
};

/**
 * /admin/finished-days — finished days are saved so past numbers never change (Stage 4E, risk R-21, D-70 … D-73).
 * The Admin can see what is saved and recalculate a range with today's rules (preview, reason, password).
 */
export function FinishedDaysPage() {
  useDocumentTitle('Finished days');
  const { hasPermission } = useAuth();
  const { data, error, loading, reload } = useApiData(loadStatus);
  const [historyVersion, setHistoryVersion] = useState(0);

  return (
    <>
      <PageHeader
        title="Finished days"
        description="Once a day's deadline has passed, each person's result for that day is saved. Later changes to the calendar, the reporting policy or someone's requirement do not change saved days."
      />
      {loading && !data && <Spinner />}
      {error && <Alert tone="error">{error.message}</Alert>}
      {data && !data.setup && (
        <Alert tone="info" title="Set up the work calendar first">
          Days are saved once daily reporting has started.
        </Alert>
      )}
      {data?.setup && (
        <div className="op-page">
          <SavedStatus status={data} />
          <Recalculate
            status={data}
            onDone={() => {
              reload();
              setHistoryVersion((v) => v + 1);
            }}
          />
          {hasPermission('audit.view') && (
            <RecordHistory
              key={historyVersion}
              load={loadHistory}
              fullHistoryTo="/admin/audit?resourceType=setting&resourceId=compliance_days"
            />
          )}
        </div>
      )}
    </>
  );
}

function lastRunLabel(lastRun) {
  if (!lastRun) return 'Never';
  const failed = lastRun.status === 'FAILED' ? ' — failed' : '';
  return `${formatDateTime(lastRun.finishedAt)}${failed}`;
}

/** The first day of the default range: the first saved day, but at most 366 days before the last one. */
function defaultFrom(status) {
  if (!status.savedFrom) return '';
  const limit = new Date(`${status.savedThrough}T00:00:00Z`);
  limit.setUTCDate(limit.getUTCDate() - 365);
  const earliest = limit.toISOString().slice(0, 10);
  return status.savedFrom > earliest ? status.savedFrom : earliest;
}

function SavedStatus({ status }) {
  const sources = Object.entries(status.bySource ?? {});
  return (
    <Panel title="What is saved" icon={CalendarCheck}>
      <div className="flex flex-col gap-4">
        {status.rows === 0 && (
          <Alert tone="warning" title="Nothing is saved yet">
            The background worker saves finished days. Start it in a terminal: cd server, then npm run worker (or npm
            run worker:once for one round).
          </Alert>
        )}
        <DetailList
          items={[
            {
              label: 'Saved days',
              value:
                status.rows === 0
                  ? '—'
                  : `${formatDate(status.savedFrom)} to ${formatDate(status.savedThrough)} (${countLabel(status.rows, 'person-day', 'person-days')})`,
            },
            { label: 'Reports expected from', value: formatDate(status.calendarStart) },
            {
              label: 'Last worker round',
              value: lastRunLabel(status.lastRun),
            },
            {
              label: 'Why days look the way they do',
              value: sources.length ? (
                <ul className="flex flex-col gap-1">
                  {sources.map(([source, count]) => (
                    <li key={source}>
                      {SOURCES[source] ?? source}: {count}
                    </li>
                  ))}
                </ul>
              ) : (
                '—'
              ),
            },
          ]}
        />
        <p className="text-small text-ink-muted">
          Today is never saved: it follows the current rules until its deadline has passed.
        </p>
      </div>
    </Panel>
  );
}

const stateBadge = (state) => {
  const { label, tone } = dayStateLabel(state);
  return <Badge tone={tone}>{label}</Badge>;
};

function Recalculate({ status, onDone }) {
  const { run, dialog } = useReauth();
  const [range, setRange] = useState({ from: defaultFrom(status), to: status.savedThrough ?? '' });
  const [reason, setReason] = useState('');
  const [preview, setPreview] = useState(null);
  const [errors, setErrors] = useState({});
  const [flash, setFlash] = useState(null);
  const [busy, setBusy] = useState(null);
  const setDate = (field) => (e) => {
    setRange((prev) => ({ ...prev, [field]: e.target.value }));
    setPreview(null); // a preview is only valid for the range it was made for
  };

  const showPreview = async (event) => {
    event.preventDefault();
    setBusy('preview');
    setErrors({});
    setFlash(null);
    try {
      const { data } = await previewRecalculation(range);
      setPreview(data);
    } catch (err) {
      setErrors(err.fieldErrors ?? {});
      setFlash({ tone: 'error', message: err.message });
    }
    setBusy(null);
  };

  const apply = async (event) => {
    event.preventDefault();
    setFlash(null);
    // Checked here too, so the password is not asked for a request that would be refused.
    if (!reason.trim()) {
      setErrors({ reason: 'Say why these days are recalculated.' });
      return;
    }
    setBusy('apply');
    setErrors({});
    try {
      const { message } = await run((token) => recalculateDays({ ...range, reason }, token));
      setFlash({ tone: 'success', message });
      setPreview(null);
      setReason('');
      onDone();
    } catch (err) {
      if (!(err instanceof ReauthCancelled)) {
        setErrors(err.fieldErrors ?? {});
        setFlash({ tone: 'error', message: err.message });
      }
    }
    setBusy(null);
  };

  const nothing = preview?.changedDays === 0 && preview?.rulesOnly === 0;
  return (
    <>
      <Panel title="Recalculate these dates" icon={RefreshCw}>
        <div className="flex flex-col gap-4">
          <p className="text-ink-muted">
            Use this only to correct a mistake — for example a holiday that was added too late, or someone who should
            have been exempt. The saved days in the range are judged again with today&apos;s calendar, policy and
            requirements. Reports and excuses are kept.
          </p>
          {flash && <Alert tone={flash.tone}>{flash.message}</Alert>}
          <form onSubmit={showPreview} noValidate className="flex flex-col gap-4">
            <div className="op-fields grid grid-cols-1 gap-x-4 gap-y-3 @lg:grid-cols-2 @3xl:grid-cols-3 @5xl:grid-cols-4">
              <TextField
                label="First day"
                type="date"
                value={range.from}
                onChange={setDate('from')}
                error={errors.from}
              />
              <TextField
                label="Last day"
                type="date"
                value={range.to}
                onChange={setDate('to')}
                error={errors.to}
                hint="At most 366 days, and only finished days (before today)."
              />
            </div>
            <div>
              <Button type="submit" variant="secondary" icon={Search} loading={busy === 'preview'}>
                Show what would change
              </Button>
            </div>
          </form>

          {preview && (
            <div className="flex flex-col gap-4 border-t border-line pt-4">
              <StatGrid
                columns={3}
                items={[
                  { label: 'Days that change', value: preview.changedDays, tone: 'warning' },
                  { label: 'People affected', value: preview.people },
                  { label: 'Same result, rules updated', value: preview.rulesOnly },
                ]}
              />
              {nothing ? (
                <Alert tone="info">Nothing would change: these days already match today&apos;s rules.</Alert>
              ) : (
                <>
                  {preview.transitions.length > 0 && (
                    <Table minWidth="min-w-96">
                      <TableHead>
                        <Th>Saved as</Th>
                        <Th>Becomes</Th>
                        <Th className="text-right">Days</Th>
                      </TableHead>
                      <TableBody>
                        {preview.transitions.map((t) => (
                          <Tr key={`${t.from}-${t.to}`}>
                            <Td>{stateBadge(t.from)}</Td>
                            <Td>{stateBadge(t.to)}</Td>
                            <Td className="text-right tabular-nums">{t.count}</Td>
                          </Tr>
                        ))}
                      </TableBody>
                    </Table>
                  )}
                  {preview.examples.length > 0 && (
                    <div>
                      <h3 className="mb-2 font-medium text-ink">Examples</h3>
                      <ul className="flex flex-col gap-2">
                        {preview.examples.map((ex) => (
                          <li key={`${ex.employee.id}-${ex.date}`} className="flex flex-wrap items-center gap-2">
                            <span className="text-ink">{ex.employee.displayName}</span>
                            <CodeChip>{ex.employee.employeeCode}</CodeChip>
                            <span className="text-ink-muted">{formatDate(ex.date)}:</span>
                            {stateBadge(ex.from)}
                            <span className="text-ink-muted">→</span>
                            {stateBadge(ex.to)}
                          </li>
                        ))}
                      </ul>
                    </div>
                  )}
                  <form onSubmit={apply} noValidate className="flex flex-col gap-4">
                    <TextAreaField
                      label="Reason"
                      rows={3}
                      value={reason}
                      onChange={(e) => setReason(e.target.value)}
                      error={errors.reason}
                      hint="Shown in the audit log with the dates and the number of changed days."
                    />
                    <p className="text-small text-ink-muted">
                      Recalculating asks for your password (valid for 15 minutes, like role changes).
                    </p>
                    <div>
                      <Button type="submit" icon={RefreshCw} loading={busy === 'apply'}>
                        {`Recalculate ${countLabel(preview.changedDays + preview.rulesOnly, 'day', 'days')}`}
                      </Button>
                    </div>
                  </form>
                </>
              )}
            </div>
          )}
        </div>
      </Panel>
      {/* Outside the forms: the password dialog has a form of its own. */}
      {dialog}
    </>
  );
}
