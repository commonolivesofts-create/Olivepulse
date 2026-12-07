import { useState } from 'react';
import { Cog, History, Save } from '../../components/ui/symbols.jsx';
import { Alert } from '../../components/ui/Alert.jsx';
import { Badge } from '../../components/ui/Badge.jsx';
import { Button } from '../../components/ui/Button.jsx';
import { Checkbox } from '../../components/ui/Checkbox.jsx';
import { EmptyState } from '../../components/ui/EmptyState.jsx';
import { PageHeader } from '../../components/ui/PageHeader.jsx';
import { Panel } from '../../components/ui/Panel.jsx';
import { Spinner } from '../../components/ui/Spinner.jsx';
import { Table, TableBody, TableHead, Td, Th, Tr } from '../../components/ui/Table.jsx';
import { useApiData } from '../../hooks/useApiData.js';
import { useDocumentTitle } from '../../hooks/useDocumentTitle.js';
import { formatDateTime } from '../../utils/format.js';
import { fetchProcessing, saveProcessing } from './hrmsApi.js';

const load = (signal) => fetchProcessing(signal);
const RUN_STATUS = { SUCCEEDED: 'success', FAILED: 'danger', RUNNING: 'warning' };

/** /hrms/attendance/processing — the nightly calculation switch and its history (spreadsheet row 99). */
export function ProcessingPage() {
  useDocumentTitle('Attendance processing');
  const { data, error, loading, setData } = useApiData(load);
  return (
    <>
      <PageHeader
        eyebrow="HRMS"
        title="Attendance processing"
        description="The automatic nightly calculation and what it did. Manual runs are on the Attendance page (Calculate)."
      />
      {loading && !data && <Spinner />}
      {error && <Alert tone="error">{error.message}</Alert>}
      {data && (
        <div className="op-page">
          <NightlySwitch key={String(data.nightlyEnabled)} data={data} onSaved={setData} />
          <Runs runs={data.runs} />
        </div>
      )}
    </>
  );
}

function NightlySwitch({ data, onSaved }) {
  const [on, setOn] = useState(data.nightlyEnabled);
  const [flash, setFlash] = useState(null);
  const [saving, setSaving] = useState(false);
  const save = async () => {
    setSaving(true);
    setFlash(null);
    try {
      const { data: next, message } = await saveProcessing(on);
      onSaved(next);
      setFlash({ tone: 'success', message });
    } catch (err) {
      setFlash({ tone: 'error', message: err.message });
      setSaving(false);
    }
  };
  return (
    <Panel title="Nightly calculation" icon={Cog}>
      <div className="flex flex-col gap-3">
        {flash && <Alert tone={flash.tone}>{flash.message}</Alert>}
        <Checkbox
          label="Calculate the last two finished days of every entity each night"
          checked={on}
          onChange={setOn}
          changed={on !== data.nightlyEnabled}
        />
        <Alert tone="warning">
          Days without punches become Absent. Switch this on only when attendance is entered or collected every day (for
          example once the biometric devices are connected); until then use Calculate for the days you entered.
        </Alert>
        <div>
          <Button icon={Save} onClick={save} loading={saving} disabled={on === data.nightlyEnabled}>
            Save
          </Button>
        </div>
      </div>
    </Panel>
  );
}

function Runs({ runs }) {
  return (
    <Panel
      title="Recent runs"
      description="The worker runs once a day, shortly after midnight UTC."
      icon={History}
      bodyClassName=""
    >
      {runs.length === 0 ? (
        <EmptyState icon={History} title="No runs yet">
          Runs appear here once the worker has run (npm run worker).
        </EmptyState>
      ) : (
        <Table stack>
          <TableHead>
            <Th>Started</Th>
            <Th>Result</Th>
            <Th>What it did</Th>
          </TableHead>
          <TableBody>
            {runs.map((run) => (
              <Tr key={run.id}>
                <Td className="whitespace-nowrap text-ink">{formatDateTime(run.startedAt)}</Td>
                <Td>
                  <Badge tone={RUN_STATUS[run.status] ?? 'neutral'}>{run.status}</Badge>
                </Td>
                <Td className="text-ink-muted">
                  {run.detail?.error
                    ? run.detail.error
                    : run.detail?.enabled === false
                      ? 'Switched off: nothing calculated.'
                      : (run.detail?.entities ?? [])
                          .map(
                            (e) =>
                              `${e.code} ${e.from}–${e.to}: ${e.calculated} calculated, ${e.changed} changed${e.skipped ? `, ${e.skipped} skipped` : ''}${e.failed ? `, ${e.failed} failed` : ''}`,
                          )
                          .join(' · ') || '—'}
                </Td>
              </Tr>
            ))}
          </TableBody>
        </Table>
      )}
    </Panel>
  );
}
