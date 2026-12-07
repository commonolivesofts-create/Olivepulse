import { useCallback, useState } from 'react';
import { Check, CheckCheck, X } from '../../components/ui/symbols.jsx';
import { Button } from '../../components/ui/Button.jsx';
import { Dialog } from '../../components/ui/Dialog.jsx';
import { TextAreaField } from '../../components/ui/TextAreaField.jsx';
import { Alert } from '../../components/ui/Alert.jsx';
import { EmptyState } from '../../components/ui/EmptyState.jsx';
import { FilterBar } from '../../components/ui/FilterBar.jsx';
import { PageHeader } from '../../components/ui/PageHeader.jsx';
import { Panel } from '../../components/ui/Panel.jsx';
import { FilterSelect } from '../../components/ui/SelectField.jsx';
import { Spinner } from '../../components/ui/Spinner.jsx';
import { DensityToggle } from '../../components/ui/TableTools.jsx';
import { useApiData } from '../../hooks/useApiData.js';
import { useDocumentTitle } from '../../hooks/useDocumentTitle.js';
import { RequestTable } from './MyRequestsPage.jsx';
import { bulkDecideRequests, listMyApprovals } from './requestsApi.js';
import { KIND_LABELS } from './requestLabels.js';

/** /hrms/approvals — every pending request waiting for me, leave included (row 125). */
export function MyApprovalsPage() {
  useDocumentTitle('My approvals');
  const [kind, setKind] = useState('');
  const load = useCallback((signal) => listMyApprovals({ kind }, signal), [kind]);
  const { data, error, loading, reload } = useApiData(load);
  const [selected, setSelected] = useState(new Set());
  const [deciding, setDeciding] = useState(null);
  const [result, setResult] = useState(null);
  const toggle = (r) =>
    setSelected((prev) => {
      const next = new Set(prev);
      const k = `${r.source}-${r.id}`;
      if (next.has(k)) next.delete(k);
      else next.add(k);
      return next;
    });
  const chosen = (data ?? []).filter((r) => selected.has(`${r.source}-${r.id}`));
  return (
    <>
      <PageHeader
        eyebrow="HRMS · Requests"
        title="My approvals"
        description="Requests waiting for your decision, oldest first — including those of people who delegated their approvals to you."
      />
      {result && (
        <Alert tone={result.failed ? 'warning' : 'success'} className="mb-4">
          {result.message}
          {result.problems.length > 0 && (
            <ul className="mt-1 list-disc pl-5">
              {result.problems.map((p) => (
                <li key={p}>{p}</li>
              ))}
            </ul>
          )}
        </Alert>
      )}
      {/* Grove (Stage 16E): filters, the bar for the chosen requests and the list in one panel. */}
      <Panel bodyClassName="">
        <FilterBar>
          <FilterSelect
            label="Type"
            value={kind}
            onChange={setKind}
            options={[
              { value: '', label: 'All' },
              { value: 'LEAVE', label: 'Leave' },
              ...Object.entries(KIND_LABELS).map(([value, label]) => ({ value, label })),
            ]}
          />
          <div className="col-span-2 flex items-center gap-2 sm:ml-auto">
            {data && data.length > 0 && (
              <span className="text-small text-ink-muted">
                <strong className="font-mono text-ink">{data.length}</strong> waiting
              </span>
            )}
            <DensityToggle />
          </div>
        </FilterBar>
        {chosen.length > 0 && (
          <div
            role="region"
            aria-label="Chosen requests"
            className="flex flex-wrap items-center gap-2 border-b border-line bg-primary-soft px-3 py-2"
          >
            <span className="text-small font-semibold text-ink">{chosen.length} selected</span>
            <span className="grow" />
            <Button variant="secondary" icon={X} onClick={() => setDeciding('REJECT')}>
              Reject selected
            </Button>
            <Button icon={Check} onClick={() => setDeciding('APPROVE')}>
              Approve selected
            </Button>
          </div>
        )}
        {error && (
          <Alert tone="error" className="m-3">
            {error.message}
          </Alert>
        )}
        {loading && !data && <Spinner className="p-4" />}
        {data && data.length === 0 && (
          <EmptyState icon={CheckCheck} title="Nothing waiting">
            New requests appear here when they need your decision.
          </EmptyState>
        )}
        {data && data.length > 0 && <RequestTable rows={data} showEmployee selected={selected} onToggle={toggle} />}
      </Panel>
      {deciding && (
        <BulkDialog
          decision={deciding}
          items={chosen}
          onClose={() => setDeciding(null)}
          onDone={(outcome) => {
            setDeciding(null);
            setSelected(new Set());
            setResult(outcome);
            reload();
          }}
        />
      )}
    </>
  );
}

function BulkDialog({ decision, items, onClose, onDone }) {
  const [remark, setRemark] = useState('');
  const [errors, setErrors] = useState({});
  const [formError, setFormError] = useState(null);
  const [saving, setSaving] = useState(false);
  const save = async () => {
    setSaving(true);
    setErrors({});
    setFormError(null);
    try {
      const response = await bulkDecideRequests({
        decision,
        remark,
        items: items.map((r) => ({ source: r.source, id: r.id })),
      });
      const byKey = new Map(items.map((r) => [`${r.source}-${r.id}`, r]));
      onDone({
        message: response.message,
        failed: response.data.failed,
        problems: response.data.results
          .filter((r) => !r.ok)
          .map((r) => `${byKey.get(`${r.source}-${r.id}`)?.requestNo ?? r.id}: ${r.message}`),
      });
    } catch (err) {
      setErrors(err.fieldErrors ?? {});
      setFormError(err.message);
      setSaving(false);
    }
  };
  return (
    <Dialog
      open
      onClose={onClose}
      title={`${decision === 'APPROVE' ? 'Approve' : 'Reject'} ${items.length} request(s)?`}
      description="Each request is checked on its own; any that cannot be decided are listed afterwards."
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            Back
          </Button>
          <Button
            variant={decision === 'APPROVE' ? 'primary' : 'danger'}
            icon={decision === 'APPROVE' ? Check : X}
            onClick={save}
            loading={saving}
          >
            {decision === 'APPROVE' ? 'Approve' : 'Reject'}
          </Button>
        </>
      }
    >
      <div className="flex flex-col gap-3">
        {formError && <Alert tone="error">{formError}</Alert>}
        <TextAreaField
          label={decision === 'APPROVE' ? 'Remark (optional)' : 'Reason for rejecting'}
          value={remark}
          onChange={(e) => setRemark(e.target.value)}
          maxLength={1000}
          error={errors.remark}
        />
      </div>
    </Dialog>
  );
}
