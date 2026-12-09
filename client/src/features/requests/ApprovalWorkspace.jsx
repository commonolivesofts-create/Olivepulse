import { useCallback, useState } from 'react';
import { Link } from 'react-router';
import { Alert } from '../../components/ui/Alert.jsx';
import { Button } from '../../components/ui/Button.jsx';
import { Dialog } from '../../components/ui/Dialog.jsx';
import {
  CoverageBars,
  DecisionBar,
  DetailEmpty,
  DetailHead,
  DetailNote,
  DetailSection,
  DetailStats,
  MasterDetail,
  MasterRow,
  MasterTabs,
} from '../../components/ui/MasterDetail.jsx';
import { Skeleton } from '../../components/ui/Skeleton.jsx';
import { TextAreaField } from '../../components/ui/TextAreaField.jsx';
import { useApiData } from '../../hooks/useApiData.js';
import { formatDate } from '../../utils/format.js';
import { useAuth } from '../auth/authContext.js';
import { fetchLeaveBalances, fetchLeaveRequest, listTeamLeaveRequests } from '../leave/leaveApi.js';
import { forgetCached } from '../home/overview/overviewData.js';
import { apiRequest } from '../../services/apiClient.js';
import { coverage, kindTabs } from './approvalData.js';
import { KIND_LABELS, describeDetails, period, requestLink } from './requestLabels.js';
import { bulkDecideRequests, fetchHrRequest, listMyApprovals } from './requestsApi.js';

/*
 * Stage 21C — the approvals workspace (mockup "Leave & approvals"): requests waiting for me on the left (tabs by
 * kind), the chosen one on the right with everything needed to decide, then Decline / Approve. Leave and HR
 * requests come from /my-approvals; one call (bulk-decide) decides either kind. Real data only.
 * @param {{ onlyKind?: 'LEAVE', entityId?: number|null }} props  onlyKind: the leave approvals page shows leave only
 */
const keyOf = (r) => `${r.source}:${r.id}`;
const skip = () => Promise.resolve({ data: null });

export function ApprovalWorkspace({ onlyKind, entityId = null }) {
  const load = useCallback(
    (signal) => listMyApprovals({ ...(onlyKind ? { kind: onlyKind } : {}), ...(entityId ? { entityId } : {}) }, signal),
    [onlyKind, entityId],
  );
  const { data, error, loading, reload } = useApiData(load);
  const [tab, setTab] = useState('');
  const [chosenKey, setChosenKey] = useState(null);
  const [decided, setDecided] = useState({}); // key → 'APPROVE' | 'REJECT'
  const [busy, setBusy] = useState(null);
  const [declining, setDeclining] = useState(null);
  const [remark, setRemark] = useState('');
  const [problem, setProblem] = useState(null);

  const rows = data ?? [];
  const visible = rows.filter((r) => !tab || r.type?.kind === tab);
  const waiting = visible.filter((r) => !decided[keyOf(r)]);
  const chosen = visible.find((r) => keyOf(r) === chosenKey) ?? waiting[0] ?? visible[0] ?? null;

  const decide = async (items, decision, why) => {
    setBusy(items.length > 1 ? 'all' : keyOf(items[0]));
    setProblem(null);
    try {
      const res = await bulkDecideRequests({
        items: items.map((r) => ({ source: r.source, id: r.id })),
        decision,
        ...(why ? { remark: why } : {}),
      });
      const failures = (res.data?.results ?? []).filter((x) => !x.ok);
      const failedKeys = new Set(failures.map((f) => `${f.source}:${f.id}`));
      setDecided((prev) => ({
        ...prev,
        ...Object.fromEntries(items.filter((r) => !failedKeys.has(keyOf(r))).map((r) => [keyOf(r), decision])),
      }));
      if (failures.length) setProblem(failures.map((f) => f.message).join(' '));
      forgetCached('/hrms/dashboard');
      // Move on to the next request still waiting.
      const next = waiting.find((r) => !items.some((i) => keyOf(i) === keyOf(r)));
      if (items.length === 1 && next) setChosenKey(keyOf(next));
      return true;
    } catch (e) {
      setProblem(e.message);
      return false;
    } finally {
      setBusy(null);
    }
  };

  const list = (
    <>
      {!onlyKind && (
        <MasterTabs
          label="Request type"
          tabs={kindTabs(rows, KIND_LABELS)}
          value={tab}
          onChange={setTab}
          actions={
            waiting.length > 1 && (
              <Button variant="ghost" loading={busy === 'all'} onClick={() => decide(waiting, 'APPROVE')}>
                Approve all {waiting.length}
              </Button>
            )
          }
        />
      )}
      {onlyKind && waiting.length > 1 && (
        <div className="flex justify-end border-b border-line px-3 py-2">
          <Button variant="ghost" loading={busy === 'all'} onClick={() => decide(waiting, 'APPROVE')}>
            Approve all {waiting.length}
          </Button>
        </div>
      )}
      {error && (
        <Alert tone="error" className="m-3">
          {error.message}
        </Alert>
      )}
      {loading && !data ? (
        <div className="flex flex-col gap-2 p-3">
          {[0, 1, 2, 3].map((i) => (
            <Skeleton key={i} className="h-14 w-full rounded-xl" />
          ))}
        </div>
      ) : visible.length === 0 ? (
        <p className="px-4 py-10 text-center text-small text-ink-muted">Nothing waits for your decision.</p>
      ) : (
        <ul className="divide-y divide-line">
          {visible.map((r, i) => {
            const state = decided[keyOf(r)];
            return (
              <MasterRow
                key={keyOf(r)}
                index={i}
                name={r.employee?.displayName ?? '—'}
                line={`${r.type?.name ?? 'Request'} · ${period(r)}`}
                status={state ? (state === 'APPROVE' ? 'Approved' : 'Declined') : 'Waiting'}
                statusTone={state ? (state === 'APPROVE' ? 'success' : 'danger') : 'warning'}
                selected={chosen && keyOf(chosen) === keyOf(r)}
                onSelect={() => setChosenKey(keyOf(r))}
              />
            );
          })}
        </ul>
      )}
    </>
  );

  const detail = !chosen ? (
    <DetailEmpty title="Nothing to decide">New requests appear here when they need your decision.</DetailEmpty>
  ) : (
    <div key={keyOf(chosen)}>
      {chosen.source === 'LEAVE' ? <LeaveDetail item={chosen} /> : <HrDetail item={chosen} />}
      <div className="flex flex-col gap-3 border-t border-line px-[22px] py-4">
        {problem && (
          <p role="alert" className="text-small text-danger-text">
            {problem}
          </p>
        )}
        <DecisionBar
          decided={decided[keyOf(chosen)]}
          busy={busy === keyOf(chosen)}
          onApprove={() => decide([chosen], 'APPROVE')}
          onDecline={() => {
            setRemark('');
            setDeclining(chosen);
          }}
        />
      </div>
    </div>
  );

  return (
    <>
      <MasterDetail list={list} detail={detail} />
      <Dialog
        open={declining !== null}
        onClose={() => setDeclining(null)}
        title="Decline request"
        description={declining ? `${declining.employee?.displayName} · ${declining.type?.name ?? 'Request'}` : ''}
        footer={
          <>
            <Button variant="secondary" onClick={() => setDeclining(null)}>
              Cancel
            </Button>
            <Button
              variant="danger"
              loading={busy !== null}
              disabled={remark.trim().length < 3}
              onClick={async () => {
                if (await decide([declining], 'REJECT', remark.trim())) setDeclining(null);
              }}
            >
              Decline
            </Button>
          </>
        }
      >
        <TextAreaField
          label="Reason"
          hint="At least 3 characters; the employee sees it."
          value={remark}
          onChange={(e) => setRemark(e.target.value)}
          rows={3}
          data-autofocus
        />
      </Dialog>
      {Object.keys(decided).length > 0 && (
        <div className="mt-3 text-right">
          <Button
            variant="ghost"
            icon="refresh"
            onClick={() => {
              setDecided({});
              setChosenKey(null);
              reload();
            }}
          >
            Refresh the list
          </Button>
        </div>
      )}
    </>
  );
}

/* ---------------- Leave ---------------- */

function LeaveDetail({ item }) {
  const { hasPermission } = useAuth();
  const canBalances = hasPermission('leave_balances.view_team');
  const canTeam = hasPermission('leave_requests.view_team') || hasPermission('leave_requests.approve_all');
  const canPeople = hasPermission('attendance.view_team');
  const loadRequest = useCallback((signal) => fetchLeaveRequest(item.id, signal), [item.id]);
  const request = useApiData(loadRequest);
  const r = request.data;
  const entityId = r?.entityId ?? item.entity?.id ?? null;
  const loadBalance = useCallback(
    (signal) =>
      canBalances && r
        ? fetchLeaveBalances({ entityId, employeeId: r.employee.id, year: Number(r.fromDate.slice(0, 4)) }, signal)
        : skip(),
    [canBalances, r, entityId],
  );
  const balance = useApiData(loadBalance);
  const loadTeam = useCallback(
    (signal) =>
      canTeam && canPeople && r
        ? Promise.all([
            listTeamLeaveRequests({ entityId, from: r.fromDate, to: r.toDate }, signal),
            apiRequest(`/hrms/dashboard?entityId=${entityId}`, { signal }),
          ]).then(([leave, hr]) => ({ data: { leave: leave.data, active: hr.data.people.active } }))
        : skip(),
    [canTeam, canPeople, r, entityId],
  );
  const team = useApiData(loadTeam);

  if (request.error)
    return (
      <Alert tone="error" className="m-4">
        {request.error.message}
      </Alert>
    );
  if (!r) return <DetailSkeleton />;
  const typeBalance = balance.data?.rows?.find((b) => b.leaveType.id === r.leaveType?.id);
  const cov = team.data ? coverage(r.days, team.data.leave, r.id, team.data.active) : null;
  return (
    <>
      <DetailHead
        avatarName={r.employee.displayName}
        title={r.employee.displayName}
        line={`${r.employee.employeeCode} · ${r.requestNo}`}
        pill={r.leaveType?.name ?? 'Leave'}
      />
      <div className="flex flex-col gap-4 px-[22px] py-4">
        <DetailStats
          items={[
            { label: 'Dates', value: period(r) },
            { label: 'Days', value: r.units },
            { label: 'Paid', value: r.isPaid ? 'Yes' : 'No' },
            {
              label: 'Left after',
              value: typeBalance
                ? `${typeBalance.available} day${Number(typeBalance.available) === 1 ? '' : 's'}`
                : '—',
            },
          ]}
        />
        <DetailSection label="Reason">
          <p className="text-[13.5px] whitespace-pre-line text-ink">{r.reason || 'No reason given.'}</p>
        </DetailSection>
        {cov && cov.days.length > 0 && (
          <DetailSection label="Team in if approved">
            <CoverageBars days={cov.days.map((d) => ({ label: formatDate(d.date), pct: d.pct }))} />
          </DetailSection>
        )}
        {cov && cov.others.length > 0 && (
          <DetailNote tone="warning">
            Also away on these days: {cov.others.slice(0, 4).join(', ')}
            {cov.others.length > 4 ? ` and ${cov.others.length - 4} more` : ''}.
          </DetailNote>
        )}
        {r.attachments?.length > 0 && (
          <DetailNote>
            {r.attachments.length} file{r.attachments.length === 1 ? '' : 's'} attached —{' '}
            <Link to={requestLink(item)} className="font-semibold underline">
              open the request
            </Link>
            .
          </DetailNote>
        )}
        <Link to={requestLink(item)} className="text-small font-medium text-primary hover:underline">
          Open the full request <span aria-hidden="true">→</span>
        </Link>
      </div>
    </>
  );
}

/* ---------------- HR request ---------------- */

function HrDetail({ item }) {
  const load = useCallback((signal) => fetchHrRequest(item.id, signal), [item.id]);
  const { data: r, error } = useApiData(load);
  if (error)
    return (
      <Alert tone="error" className="m-4">
        {error.message}
      </Alert>
    );
  if (!r) return <DetailSkeleton />;
  const what = describeDetails(r.type.kind, r.details, r.shift?.name);
  return (
    <>
      <DetailHead
        avatarName={r.employee?.displayName}
        title={r.employee?.displayName}
        line={`${r.employee?.employeeCode ?? ''} · ${r.requestNo}`}
        pill={r.type.name}
      />
      <div className="flex flex-col gap-4 px-[22px] py-4">
        <DetailStats
          items={[
            { label: 'Dates', value: period(r) },
            { label: 'Details', value: what || '—' },
            { label: 'Step', value: r.steps?.current ? `${r.steps.current} of ${r.steps.total}` : '—' },
            { label: 'Asked on', value: formatDate(r.createdAt.slice(0, 10)) },
          ]}
        />
        <DetailSection label="Reason">
          <p className="text-[13.5px] whitespace-pre-line text-ink">{r.reason || 'No reason given.'}</p>
        </DetailSection>
        {r.onBehalfOf && (
          <DetailNote>You are deciding for {r.onBehalfOf}, who delegated their approvals to you.</DetailNote>
        )}
        {r.attachments?.length > 0 && (
          <DetailNote>
            {r.attachments.length} file{r.attachments.length === 1 ? '' : 's'} attached —{' '}
            <Link to={requestLink(item)} className="font-semibold underline">
              open the request
            </Link>
            .
          </DetailNote>
        )}
        <Link to={requestLink(item)} className="text-small font-medium text-primary hover:underline">
          Open the full request <span aria-hidden="true">→</span>
        </Link>
      </div>
    </>
  );
}

function DetailSkeleton() {
  return (
    <div className="flex flex-col gap-3 p-[22px]">
      <Skeleton className="h-12 w-2/3 rounded-xl" />
      <Skeleton className="h-16 w-full rounded-xl" />
      <Skeleton className="h-24 w-full rounded-xl" />
    </div>
  );
}
