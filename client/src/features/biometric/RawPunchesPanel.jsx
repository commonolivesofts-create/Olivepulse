import { useCallback, useState } from 'react';
import { ListRestart, ScrollText } from '../../components/ui/symbols.jsx';
import { Alert } from '../../components/ui/Alert.jsx';
import { Badge } from '../../components/ui/Badge.jsx';
import { Button } from '../../components/ui/Button.jsx';
import { EmptyState } from '../../components/ui/EmptyState.jsx';
import { FilterBar } from '../../components/ui/FilterBar.jsx';
import { Pagination } from '../../components/ui/Pagination.jsx';
import { Panel } from '../../components/ui/Panel.jsx';
import { FilterSelect } from '../../components/ui/SelectField.jsx';
import { Spinner } from '../../components/ui/Spinner.jsx';
import { CodeChip, Table, TableBody, TableHead, Td, Th, Tr } from '../../components/ui/Table.jsx';
import { TextField } from '../../components/ui/TextField.jsx';
import { useApiData } from '../../hooks/useApiData.js';
import { formatDateTime } from '../../utils/format.js';
import { localToday } from '../hrms/hrmsLabels.js';
import { listRawPunches, reprocessRawPunches } from './biometricApi.js';

const RAW_RESULT = {
  MAPPED: { label: 'Used', tone: 'success' },
  UNMAPPED: { label: 'Not mapped', tone: 'warning' },
  BEFORE_GO_LIVE: { label: 'Before go-live', tone: 'neutral' },
  REPEAT: { label: 'Repeat scan', tone: 'neutral' },
  CONFLICT: { label: 'Kept only', tone: 'info' },
  INVALID: { label: 'Invalid', tone: 'danger' },
};
const RESULT_OPTIONS = [
  { value: '', label: 'All results' },
  ...Object.entries(RAW_RESULT).map(([value, r]) => ({ value, label: r.label })),
];
const monthStart = () => `${localToday().slice(0, 7)}-01`;

/** The raw punch register (rows 73, 76, 84): every observation as the device sent it, with what was done with it. */
export function RawPunchesPanel({ entityId, canManage }) {
  const [result, setResult] = useState('');
  const [from, setFrom] = useState(monthStart());
  const [to, setTo] = useState(localToday());
  const [page, setPage] = useState(1);
  const [version, setVersion] = useState(0);
  const [flash, setFlash] = useState(null);
  const [busy, setBusy] = useState(false);
  const load = useCallback(
    (signal) => listRawPunches({ entityId, result, from, to, page, limit: 50 }, signal),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [entityId, result, from, to, page, version],
  );
  const { data: rows, meta, error, loading } = useApiData(load);

  const reprocess = async () => {
    setBusy(true);
    setFlash(null);
    try {
      const { message } = await reprocessRawPunches({ entityId: Number(entityId) });
      setFlash({ tone: 'success', message });
      setVersion((v) => v + 1);
    } catch (err) {
      setFlash({ tone: 'error', message: err.message });
    }
    setBusy(false);
  };

  return (
    <Panel
      title="Raw punches"
      description="Every scan exactly as the device sent it. Not mapped and before-go-live scans are kept and can be used later."
      icon={ScrollText}
      bodyClassName=""
      actions={
        canManage && (
          <Button variant="secondary" icon={ListRestart} onClick={reprocess} loading={busy}>
            Re-process waiting scans
          </Button>
        )
      }
    >
      <FilterBar>
        <FilterSelect
          label="Result"
          value={result}
          options={RESULT_OPTIONS}
          onChange={(value) => {
            setPage(1);
            setResult(value);
          }}
        />
        <TextField
          label="From"
          hideLabel
          type="date"
          value={from}
          onChange={(e) => e.target.value && setFrom(e.target.value)}
        />
        <TextField
          label="To"
          hideLabel
          type="date"
          value={to}
          onChange={(e) => e.target.value && setTo(e.target.value)}
        />
      </FilterBar>
      {(flash || error) && (
        <Alert tone={flash?.tone ?? 'error'} className="m-3">
          {flash?.message ?? error.message}
        </Alert>
      )}
      {loading && !rows && <Spinner className="p-4" />}
      {rows && rows.length === 0 && <EmptyState icon={ScrollText} title="No scans in this period" />}
      {rows && rows.length > 0 && (
        <>
          <Table stack busy={loading}>
            <TableHead>
              <Th>Device time</Th>
              <Th>Device</Th>
              <Th>User ID</Th>
              <Th>Person</Th>
              <Th>Result</Th>
              <Th>Note</Th>
              <Th>Received</Th>
            </TableHead>
            <TableBody>
              {rows.map((r) => (
                <Tr key={r.id}>
                  <Td className="font-mono whitespace-nowrap text-ink tabular-nums">{r.deviceTime}</Td>
                  <Td>
                    <CodeChip>{r.device.code}</CodeChip>
                  </Td>
                  <Td className="font-mono text-ink">{r.deviceUserId}</Td>
                  <Td className="text-ink">{r.employee?.displayName ?? '—'}</Td>
                  <Td>
                    <Badge tone={RAW_RESULT[r.result]?.tone ?? 'neutral'}>
                      {RAW_RESULT[r.result]?.label ?? r.result}
                    </Badge>
                  </Td>
                  <Td className="text-small text-ink-muted">{r.note ?? '—'}</Td>
                  <Td className="whitespace-nowrap text-ink-muted">{formatDateTime(r.receivedAt)}</Td>
                </Tr>
              ))}
            </TableBody>
          </Table>
          <div className="border-t border-line">
            <Pagination page={meta.page} limit={meta.limit} total={meta.total} onPageChange={setPage} />
          </div>
        </>
      )}
    </Panel>
  );
}
