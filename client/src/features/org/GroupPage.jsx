import { useCallback, useState } from 'react';
import { Link } from 'react-router';
import { Network, Pencil, Save } from '../../components/ui/symbols.jsx';
import { Alert } from '../../components/ui/Alert.jsx';
import { Badge } from '../../components/ui/Badge.jsx';
import { Button } from '../../components/ui/Button.jsx';
import { Dialog } from '../../components/ui/Dialog.jsx';
import { EmptyState } from '../../components/ui/EmptyState.jsx';
import { FormGrid } from '../../components/ui/FormGrid.jsx';
import { PageHeader } from '../../components/ui/PageHeader.jsx';
import { DetailList, Panel } from '../../components/ui/Panel.jsx';
import { SelectField } from '../../components/ui/SelectField.jsx';
import { Spinner } from '../../components/ui/Spinner.jsx';
import { StatGrid } from '../../components/ui/StatGrid.jsx';
import { CodeChip, Table, TableBody, TableHead, Td, Th, Tr } from '../../components/ui/Table.jsx';
import { TextField } from '../../components/ui/TextField.jsx';
import { useApiData } from '../../hooks/useApiData.js';
import { useDocumentTitle } from '../../hooks/useDocumentTitle.js';
import { formatMoney } from '../../utils/format.js';
import { useAuth } from '../auth/authContext.js';
import { fetchGroupOverview, fetchGroupProfile, saveGroupProfile } from './orgApi.js';

const show = (v) => v || <span className="text-ink-muted">—</span>;

/** /hrms/group — the group profile (row 7) and the overview per entity (row 12). */
export function GroupPage() {
  useDocumentTitle('Group');
  const { hasPermission } = useAuth();
  return (
    <>
      <PageHeader
        eyebrow="HRMS · Group"
        title="Group"
        description="The group both entities belong to, and today’s figures per entity."
      />
      <div className="flex flex-col gap-4">
        {hasPermission('entities.view') && <GroupProfilePanel canEdit={hasPermission('entities.manage')} />}
        {hasPermission('group_overview.view') && <OverviewPanel />}
      </div>
    </>
  );
}

function GroupProfilePanel({ canEdit }) {
  const load = useCallback((signal) => fetchGroupProfile(signal), []);
  const { data, error, loading, reload } = useApiData(load);
  const [editing, setEditing] = useState(false);
  const [flash, setFlash] = useState(null);
  return (
    <Panel
      title="Group profile"
      icon={Network}
      actions={
        canEdit &&
        !loading && (
          <Button variant="secondary" icon={Pencil} onClick={() => setEditing(true)}>
            {data ? 'Edit' : 'Set up'}
          </Button>
        )
      }
    >
      {flash && (
        <Alert tone="success" className="mb-3">
          {flash}
        </Alert>
      )}
      {error && <Alert tone="error">{error.message}</Alert>}
      {loading && !data && <Spinner />}
      {!loading && !error && !data && <p className="text-small text-ink-muted">The group profile is not set up yet.</p>}
      {data && (
        <DetailList
          items={[
            { label: 'Name', value: data.name },
            { label: 'Code', value: <CodeChip>{data.code}</CodeChip> },
            { label: 'Address', value: show(data.address) },
            { label: 'Email', value: show(data.email) },
            { label: 'Phone', value: show(data.phone) },
            {
              label: 'Status',
              value: (
                <Badge tone={data.status === 'ACTIVE' ? 'success' : 'neutral'}>
                  {data.status === 'ACTIVE' ? 'Active' : 'Inactive'}
                </Badge>
              ),
            },
          ]}
        />
      )}
      {editing && (
        <GroupDialog
          group={data}
          onClose={() => setEditing(false)}
          onDone={(message) => {
            setEditing(false);
            setFlash(message);
            reload();
          }}
        />
      )}
    </Panel>
  );
}

function GroupDialog({ group, onClose, onDone }) {
  const [v, setV] = useState({
    code: group?.code ?? '',
    name: group?.name ?? '',
    address: group?.address ?? '',
    email: group?.email ?? '',
    phone: group?.phone ?? '',
    status: group?.status ?? 'ACTIVE',
  });
  const [errors, setErrors] = useState({});
  const [formError, setFormError] = useState(null);
  const [saving, setSaving] = useState(false);
  const set = (field) => (e) => setV((p) => ({ ...p, [field]: e.target.value }));
  const save = async () => {
    setSaving(true);
    setErrors({});
    setFormError(null);
    try {
      onDone((await saveGroupProfile(v)).message);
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
      title="Group profile"
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          <Button icon={Save} onClick={save} loading={saving}>
            Save
          </Button>
        </>
      }
    >
      <div className="flex flex-col gap-3">
        {formError && <Alert tone="error">{formError}</Alert>}
        <FormGrid>
          <TextField label="Code" value={v.code} onChange={set('code')} maxLength={20} error={errors.code} />
          <TextField label="Name" value={v.name} onChange={set('name')} maxLength={150} error={errors.name} />
          <TextField
            label="Address"
            value={v.address}
            onChange={set('address')}
            maxLength={500}
            error={errors.address}
          />
          <TextField label="Email" type="email" value={v.email} onChange={set('email')} error={errors.email} />
          <TextField
            label="Phone"
            type="tel"
            value={v.phone}
            onChange={set('phone')}
            maxLength={30}
            error={errors.phone}
          />
          <SelectField
            label="Status"
            value={v.status}
            onChange={set('status')}
            options={[
              { value: 'ACTIVE', label: 'Active' },
              { value: 'INACTIVE', label: 'Inactive' },
            ]}
            error={errors.status}
          />
        </FormGrid>
      </div>
    </Dialog>
  );
}

function OverviewPanel() {
  const load = useCallback((signal) => fetchGroupOverview(signal), []);
  const { data, error, loading } = useApiData(load);
  return (
    <Panel
      title="Today per entity"
      description="Headcount of active people assigned today; present and on leave today."
      bodyClassName=""
    >
      {error && <Alert tone="error">{error.message}</Alert>}
      {loading && !data && <Spinner className="p-4" />}
      {data && data.entities.length === 0 && <EmptyState icon={Network} title="No entities you may open" />}
      {data && data.entities.length > 0 && (
        <>
          <div className="p-4">
            <StatGrid
              columns={3}
              items={[
                { label: 'Headcount', value: data.totals.headcount },
                { label: 'Present today', value: data.totals.present, tone: 'success' },
                { label: 'On leave today', value: data.totals.onLeave },
              ]}
            />
          </div>
          <Table stack>
            <TableHead>
              <Th>Entity</Th>
              <Th>Headcount</Th>
              <Th>Present</Th>
              <Th>On leave</Th>
              {data.showsPayroll && <Th>Last locked payroll</Th>}
            </TableHead>
            <TableBody>
              {data.entities.map((e) => (
                <Tr key={e.entity.id}>
                  <Td>
                    <Link
                      to={`/hrms/entities/${e.entity.id}/edit`}
                      className="font-medium text-primary hover:underline"
                    >
                      {e.entity.name}
                    </Link>{' '}
                    <CodeChip>{e.entity.code}</CodeChip>
                  </Td>
                  <Td className="font-mono">{e.headcount}</Td>
                  <Td className="font-mono">{e.present}</Td>
                  <Td className="font-mono">{e.onLeave}</Td>
                  {data.showsPayroll && (
                    <Td className="text-ink-muted">
                      {e.payroll ? (
                        <>
                          <span className="font-mono text-ink">{e.payroll.periodMonth}</span> · {e.payroll.people}{' '}
                          people
                          <span className="block text-caption">
                            Gross {formatMoney(e.payroll.gross)} · Net {formatMoney(e.payroll.netPay)}
                          </span>
                        </>
                      ) : (
                        'None yet'
                      )}
                    </Td>
                  )}
                </Tr>
              ))}
            </TableBody>
          </Table>
        </>
      )}
    </Panel>
  );
}
