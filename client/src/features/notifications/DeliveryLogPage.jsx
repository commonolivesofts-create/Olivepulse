import { useCallback } from 'react';
import { useSearchParams } from 'react-router';
import { MailCheck } from '../../components/ui/symbols.jsx';
import { FilterBar } from '../../components/ui/FilterBar.jsx';
import { Alert } from '../../components/ui/Alert.jsx';
import { BackLink } from '../../components/ui/BackLink.jsx';
import { Badge } from '../../components/ui/Badge.jsx';
import { EmptyState } from '../../components/ui/EmptyState.jsx';
import { PageHeader } from '../../components/ui/PageHeader.jsx';
import { Pagination } from '../../components/ui/Pagination.jsx';
import { Panel } from '../../components/ui/Panel.jsx';
import { FilterSelect } from '../../components/ui/SelectField.jsx';
import { Spinner } from '../../components/ui/Spinner.jsx';
import { Table, TableBody, TableHead, Td, Th, Tr } from '../../components/ui/Table.jsx';
import { useApiData } from '../../hooks/useApiData.js';
import { useDocumentTitle } from '../../hooks/useDocumentTitle.js';
import { formatDateTime } from '../../utils/format.js';
import { DELIVERY_STATUS, RULE_TEXT, SKIP_REASONS } from './notificationLabels.js';
import { listDeliveries } from './notificationsApi.js';

const PAGE_SIZE = 25;
const STATUS_OPTIONS = [
  { value: '', label: 'All attempts' },
  ...Object.entries(DELIVERY_STATUS).map(([value, { label }]) => ({ value, label })),
];

/** /admin/notifications/deliveries — every email attempt (NOT-003): sent, failed and retried, or skipped. */
export function DeliveryLogPage() {
  useDocumentTitle('Email log');
  const [searchParams, setSearchParams] = useSearchParams();
  const queryKey = searchParams.toString();
  const load = useCallback(
    (signal) => listDeliveries({ ...Object.fromEntries(new URLSearchParams(queryKey)), limit: PAGE_SIZE }, signal),
    [queryKey],
  );
  const { data: rows, meta, error, loading } = useApiData(load);
  const update = (changes) =>
    setSearchParams((prev) => {
      const next = new URLSearchParams(prev);
      for (const [key, value] of Object.entries(changes)) {
        if (value === '' || value == null) next.delete(key);
        else next.set(key, String(value));
      }
      if (!('page' in changes)) next.delete('page');
      return next;
    });

  return (
    <>
      <BackLink to="/admin/email">Email</BackLink>
      <PageHeader
        title="Email log"
        description="Each try to send a notification email. Failed emails are tried again after 1, 5, 30 and 120 minutes."
      />
      <Panel bodyClassName="">
        <FilterBar>
          <FilterSelect
            label="Status"
            value={searchParams.get('status') ?? ''}
            options={STATUS_OPTIONS}
            onChange={(status) => update({ status })}
          />
        </FilterBar>
        {error && (
          <Alert tone="error" className="m-3">
            {error.message}
          </Alert>
        )}
        {loading && !rows && <Spinner className="p-4" />}
        {rows?.length === 0 && <EmptyState icon={MailCheck} title="No emails yet" />}
        {rows?.length > 0 && (
          <>
            <Table stack busy={loading}>
              <TableHead>
                <Th>When</Th>
                <Th>Notification</Th>
                <Th>To</Th>
                <Th>Try</Th>
                <Th>Result</Th>
              </TableHead>
              <TableBody>
                {rows.map((d) => (
                  <Tr key={d.id}>
                    <Td className="whitespace-nowrap text-ink-muted">{formatDateTime(d.attemptedAt)}</Td>
                    <Td>{RULE_TEXT[d.eventCode]?.title ?? d.eventCode}</Td>
                    <Td>{d.recipient ?? '—'}</Td>
                    <Td className="tabular-nums">{d.attemptNo}</Td>
                    <Td>
                      <Badge tone={DELIVERY_STATUS[d.status]?.tone ?? 'neutral'}>
                        {DELIVERY_STATUS[d.status]?.label ?? d.status}
                      </Badge>
                      {d.errorCode && (
                        <span className="mt-0.5 block text-caption text-ink-muted">
                          {SKIP_REASONS[d.errorCode] ?? d.errorCode}
                        </span>
                      )}
                    </Td>
                  </Tr>
                ))}
              </TableBody>
            </Table>
            <div className="border-t border-line">
              <Pagination
                page={meta.page}
                limit={meta.limit}
                total={meta.total}
                onPageChange={(page) => update({ page })}
              />
            </div>
          </>
        )}
      </Panel>
    </>
  );
}
