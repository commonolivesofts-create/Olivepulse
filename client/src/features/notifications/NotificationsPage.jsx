import { useCallback, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router';
import { BellOff, CheckCheck } from '../../components/ui/symbols.jsx';
import { FilterBar } from '../../components/ui/FilterBar.jsx';
import { Alert } from '../../components/ui/Alert.jsx';
import { Button } from '../../components/ui/Button.jsx';
import { EmptyState } from '../../components/ui/EmptyState.jsx';
import { InboxItem, InboxList } from '../../components/ui/InboxList.jsx';
import { PageHeader } from '../../components/ui/PageHeader.jsx';
import { Pagination } from '../../components/ui/Pagination.jsx';
import { Panel } from '../../components/ui/Panel.jsx';
import { FilterSelect } from '../../components/ui/SelectField.jsx';
import { Spinner } from '../../components/ui/Spinner.jsx';
import { useApiData } from '../../hooks/useApiData.js';
import { useDocumentTitle } from '../../hooks/useDocumentTitle.js';
import { formatDateTime } from '../../utils/format.js';
import { announceNotificationsChanged, listNotifications, markAllRead, markRead } from './notificationsApi.js';

const PAGE_SIZE = 20;
const SHOW_OPTIONS = [
  { value: '', label: 'All notifications' },
  { value: 'true', label: 'Unread only' },
];

/** /notifications — your inbox (NOT-002): newest first; opening one marks it read and goes to the item. */
export function NotificationsPage() {
  useDocumentTitle('Notifications');
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const queryKey = searchParams.toString();
  const load = useCallback(
    (signal) => listNotifications({ ...Object.fromEntries(new URLSearchParams(queryKey)), limit: PAGE_SIZE }, signal),
    [queryKey],
  );
  const { data: rows, meta, error, loading, reload } = useApiData(load);
  const [flash, setFlash] = useState(null);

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

  const open = async (notification) => {
    if (!notification.readAt) {
      await markRead(notification.id).catch(() => {});
      announceNotificationsChanged();
    }
    if (notification.link) navigate(notification.link);
    else reload();
  };
  const readAll = async () => {
    try {
      const { message } = await markAllRead();
      setFlash({ tone: 'success', message });
      announceNotificationsChanged();
      reload();
    } catch (err) {
      setFlash({ tone: 'error', message: err.message });
    }
  };

  return (
    <>
      <PageHeader
        title="Notifications"
        description="Tasks given to you, changes to your tasks and daily-update reminders."
        actions={
          <Button variant="secondary" icon={CheckCheck} onClick={readAll}>
            Mark all as read
          </Button>
        }
      />
      {flash && (
        <Alert tone={flash.tone} className="mb-4">
          {flash.message}
        </Alert>
      )}
      <Panel bodyClassName="">
        <FilterBar>
          <FilterSelect
            label="Show"
            value={searchParams.get('unread') ?? ''}
            options={SHOW_OPTIONS}
            onChange={(unread) => update({ unread })}
          />
        </FilterBar>
        {error && (
          <Alert tone="error" className="m-3">
            {error.message}
          </Alert>
        )}
        {loading && !rows && <Spinner className="p-4" />}
        {rows?.length === 0 && (
          <EmptyState icon={BellOff} title={searchParams.get('unread') ? 'Nothing unread' : 'No notifications yet'}>
            You will see new tasks, comments and reminders here.
          </EmptyState>
        )}
        {rows?.length > 0 && (
          <>
            <InboxList>
              {rows.map((n) => (
                <InboxItem
                  key={n.id}
                  title={n.title}
                  body={n.body}
                  meta={formatDateTime(n.createdAt)}
                  unread={!n.readAt}
                  onOpen={() => open(n)}
                />
              ))}
            </InboxList>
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
