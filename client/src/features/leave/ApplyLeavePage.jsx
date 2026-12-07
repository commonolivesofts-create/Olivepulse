import { useCallback, useState } from 'react';
import { useNavigate } from 'react-router';
import { Calculator, Send } from '../../components/ui/symbols.jsx';
import { Alert } from '../../components/ui/Alert.jsx';
import { BackLink } from '../../components/ui/BackLink.jsx';
import { Badge } from '../../components/ui/Badge.jsx';
import { Button } from '../../components/ui/Button.jsx';
import { FormGrid } from '../../components/ui/FormGrid.jsx';
import { PageHeader } from '../../components/ui/PageHeader.jsx';
import { Panel } from '../../components/ui/Panel.jsx';
import { SelectField } from '../../components/ui/SelectField.jsx';
import { TextAreaField } from '../../components/ui/TextAreaField.jsx';
import { TextField } from '../../components/ui/TextField.jsx';
import { useApiData } from '../../hooks/useApiData.js';
import { useDocumentTitle } from '../../hooks/useDocumentTitle.js';
import { formatDate } from '../../utils/format.js';
import { EntitySwitcher } from '../hrms/EntitySwitcher.jsx';
import { DAY_TYPES } from '../hrms/hrmsLabels.js';
import { useActiveEntity } from '../hrms/useActiveEntity.js';
import { applyLeave, listLeaveTypes, previewLeave } from './leaveApi.js';
import { PART_LABEL, days } from './leaveLabels.js';

const today = () => new Date().toISOString().slice(0, 10);

/** /hrms/leave/apply — apply for own leave (spreadsheet rows 117, 134). Files are added on the request page. */
export function ApplyLeavePage() {
  useDocumentTitle('Apply for leave');
  const { context, entityId, setEntityId, error } = useActiveEntity();
  return (
    <>
      <BackLink to="/hrms/my-leave">My leave</BackLink>
      <PageHeader
        eyebrow="HRMS · Leave"
        title="Apply for leave"
        description="Weekly offs and holidays inside the dates are not counted unless the leave type says so. Check the days before sending."
        actions={<EntitySwitcher context={context} entityId={entityId} onChange={setEntityId} />}
      />
      {error && <Alert tone="error">{error.message}</Alert>}
      {entityId && <ApplyForm key={entityId} entityId={entityId} />}
    </>
  );
}

function ApplyForm({ entityId }) {
  const navigate = useNavigate();
  const loadTypes = useCallback((signal) => listLeaveTypes(entityId, signal), [entityId]);
  const { data: types } = useApiData(loadTypes);
  const active = (types ?? []).filter((t) => t.status === 'ACTIVE');
  const [v, setV] = useState({
    leaveTypeId: '',
    fromDate: today(),
    toDate: today(),
    fromPart: 'FULL',
    toPart: 'FULL',
    reason: '',
  });
  const [preview, setPreview] = useState(null);
  const [errors, setErrors] = useState({});
  const [formError, setFormError] = useState(null);
  const [busy, setBusy] = useState(null);
  const typeId = v.leaveTypeId || (active[0] ? String(active[0].id) : '');
  const type = active.find((t) => String(t.id) === typeId);
  const oneDay = v.fromDate === v.toDate;
  const set = (field) => (e) => {
    setPreview(null);
    setV((p) => ({ ...p, [field]: e.target.value }));
  };
  const body = () => ({
    entityId: Number(entityId),
    leaveTypeId: Number(typeId),
    fromDate: v.fromDate,
    toDate: v.toDate,
    fromPart: v.fromPart,
    toPart: v.toPart,
  });

  const check = async () => {
    setBusy('preview');
    setErrors({});
    setFormError(null);
    try {
      setPreview((await previewLeave(body())).data);
    } catch (err) {
      setErrors(err.fieldErrors ?? {});
      setFormError(err.message);
    }
    setBusy(null);
  };
  const submit = async () => {
    if (v.reason.trim().length < 3) {
      setErrors({ reason: 'Give the reason for the leave.' });
      return;
    }
    setBusy('apply');
    setErrors({});
    setFormError(null);
    try {
      const { data, message } = await applyLeave({ ...body(), reason: v.reason });
      navigate(`/hrms/leave/requests/${data.id}`, { state: { flash: { tone: 'success', message } } });
    } catch (err) {
      setErrors(err.fieldErrors ?? {});
      setFormError(err.message);
      setBusy(null);
    }
  };

  if (types && active.length === 0) {
    return <Alert tone="info">No leave types are set up for this entity yet. Ask HR.</Alert>;
  }
  return (
    <div className="grid grid-cols-1 gap-4 xl:grid-cols-[minmax(0,1fr)_minmax(0,26rem)]">
      <Panel title="Leave">
        <div className="flex flex-col gap-3">
          {formError && <Alert tone="error">{formError}</Alert>}
          <FormGrid>
            <SelectField
              label="Leave type"
              value={typeId}
              onChange={set('leaveTypeId')}
              options={active.map((t) => ({ value: String(t.id), label: `${t.name}${t.isPaid ? '' : ' (unpaid)'}` }))}
              error={errors.leaveTypeId}
            />
            <TextField
              label="First day"
              type="date"
              value={v.fromDate}
              onChange={set('fromDate')}
              error={errors.fromDate}
            />
            <TextField label="Last day" type="date" value={v.toDate} onChange={set('toDate')} error={errors.toDate} />
            {type?.allowsHalfDay && (
              <>
                <SelectField
                  label={oneDay ? 'Part of the day' : 'First day'}
                  value={oneDay ? (v.toPart === 'FIRST_HALF' ? 'FIRST_HALF' : v.fromPart) : v.fromPart}
                  onChange={(e) => {
                    setPreview(null);
                    const part = e.target.value;
                    setV((p) =>
                      oneDay
                        ? {
                            ...p,
                            fromPart: part === 'SECOND_HALF' ? 'SECOND_HALF' : 'FULL',
                            toPart: part === 'FIRST_HALF' ? 'FIRST_HALF' : 'FULL',
                          }
                        : { ...p, fromPart: part },
                    );
                  }}
                  options={[
                    { value: 'FULL', label: PART_LABEL.FULL },
                    ...(oneDay ? [{ value: 'FIRST_HALF', label: PART_LABEL.FIRST_HALF }] : []),
                    { value: 'SECOND_HALF', label: oneDay ? PART_LABEL.SECOND_HALF : 'From the second half' },
                  ]}
                  error={errors.fromPart}
                />
                {!oneDay && (
                  <SelectField
                    label="Last day"
                    value={v.toPart}
                    onChange={set('toPart')}
                    options={[
                      { value: 'FULL', label: PART_LABEL.FULL },
                      { value: 'FIRST_HALF', label: 'Until the first half' },
                    ]}
                    error={errors.toPart}
                  />
                )}
              </>
            )}
          </FormGrid>
          <TextAreaField
            label="Reason"
            value={v.reason}
            onChange={(e) => setV((p) => ({ ...p, reason: e.target.value }))}
            error={errors.reason}
            maxLength={1000}
          />
          <div className="flex flex-wrap gap-2">
            <Button
              variant="secondary"
              icon={Calculator}
              onClick={check}
              loading={busy === 'preview'}
              disabled={!typeId}
            >
              Check days
            </Button>
            <Button icon={Send} onClick={submit} loading={busy === 'apply'} disabled={!typeId}>
              Send for approval
            </Button>
          </div>
        </div>
      </Panel>
      <Panel title="Days and balance" description={preview ? undefined : 'Press "Check days" to see them.'}>
        {preview && (
          <div className="flex flex-col gap-3">
            {!preview.enough && (
              <Alert tone="warning">
                Not enough balance: {days(preview.units)} day(s) asked, {days(preview.available)} available.
              </Alert>
            )}
            <p className="text-ink">
              <span className="font-mono font-semibold tabular-nums">{days(preview.units)}</span> day(s) ·{' '}
              {preview.isPaid ? 'paid' : 'unpaid'}
            </p>
            <p className="text-small text-ink-muted">
              Balance {days(preview.balance)} · waiting for approval {days(preview.pending)} · available{' '}
              {days(preview.available)}
            </p>
            <ul className="divide-y divide-line">
              {preview.days.map((d) => (
                <li key={d.date} className="flex flex-wrap items-center justify-between gap-2 py-1.5">
                  <span className="text-ink">{formatDate(d.date)}</span>
                  <span className="flex items-center gap-2">
                    {d.units === 0 ? (
                      <Badge>{d.holiday ?? DAY_TYPES[d.dayType]?.label ?? 'Not counted'}</Badge>
                    ) : (
                      <span className="text-small text-ink-muted">{PART_LABEL[d.part]}</span>
                    )}
                    <span className="font-mono text-ink tabular-nums">{days(d.units)}</span>
                  </span>
                </li>
              ))}
            </ul>
          </div>
        )}
      </Panel>
    </div>
  );
}
