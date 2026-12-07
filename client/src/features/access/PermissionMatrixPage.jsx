import { Fragment, useMemo, useState } from 'react';
import { RotateCcw, Save, ShieldCheck } from '../../components/ui/symbols.jsx';
import { Alert } from '../../components/ui/Alert.jsx';
import { Badge } from '../../components/ui/Badge.jsx';
import { Button } from '../../components/ui/Button.jsx';
import { Checkbox } from '../../components/ui/Checkbox.jsx';
import { PageHeader } from '../../components/ui/PageHeader.jsx';
import { Panel } from '../../components/ui/Panel.jsx';
import { Spinner } from '../../components/ui/Spinner.jsx';
import { Table, TableBody, TableGroupRow, TableHead, Td, Th, Tr } from '../../components/ui/Table.jsx';
import { useApiData } from '../../hooks/useApiData.js';
import { useDocumentTitle } from '../../hooks/useDocumentTitle.js';
import { countLabel } from '../../utils/format.js';
import { useAuth } from '../auth/authContext.js';
import { ReauthCancelled } from '../auth/reauthStore.js';
import { useReauth } from '../auth/useReauth.jsx';
import { fetchPermissionMatrix, saveRolePermissions } from './accessApi.js';

const loadMatrix = (signal) => fetchPermissionMatrix(signal);
const SCOPE_LABELS = { ALL: 'Everyone', SELF_AND_DESCENDANTS: 'Own team', SELF: 'Only themselves' };

/** Why a matrix cell cannot be changed (shown as a tooltip and to screen readers). */
function lockReason(canEdit, role) {
  if (!canEdit) return 'View only';
  return role.code === 'ADMIN' ? 'Always on for Admins' : 'Admin only';
}

/**
 * Roles × permissions (Section 3.2). Locked cells cannot change: Admin-only permissions for other roles,
 * and the Admin permissions that keep the matrix usable. Saving asks for the password (D-15).
 */
export function PermissionMatrixPage() {
  useDocumentTitle('Permissions');
  const { hasPermission, refresh } = useAuth();
  const canEdit = hasPermission('access.configure');
  const { data: matrix, error, loading, reload } = useApiData(loadMatrix);
  const { run, dialog } = useReauth();
  const [draft, setDraft] = useState({}); // roleId → Set of keys
  const [result, setResult] = useState(null);
  const [saving, setSaving] = useState(false);

  const original = useMemo(
    () => Object.fromEntries((matrix?.roles ?? []).map((role) => [role.id, new Set(role.permissionKeys)])),
    [matrix],
  );
  const granted = (role, key) => (draft[role.id] ?? original[role.id]).has(key);
  const isChanged = (role, key) => granted(role, key) !== original[role.id].has(key);

  const changes = useMemo(() => {
    if (!matrix) return [];
    return matrix.roles.flatMap((role) => {
      const next = draft[role.id];
      if (!next) return [];
      const before = original[role.id];
      const added = [...next].filter((key) => !before.has(key));
      const removed = [...before].filter((key) => !next.has(key));
      return added.length || removed.length ? [{ role, added, removed, keys: [...next] }] : [];
    });
  }, [draft, matrix, original]);
  const changeCount = changes.reduce((sum, c) => sum + c.added.length + c.removed.length, 0);

  const toggle = (role, key, checked) => {
    setResult(null);
    setDraft((prev) => {
      const next = new Set(prev[role.id] ?? original[role.id]);
      if (checked) next.add(key);
      else next.delete(key);
      return { ...prev, [role.id]: next };
    });
  };

  const save = async () => {
    setSaving(true);
    setResult(null);
    try {
      await run(async (token) => {
        for (const change of changes) {
          // One role at a time; each save is its own audited change.
          await saveRolePermissions(change.role.id, change.keys, token);
        }
      });
      setDraft({});
      setResult({ tone: 'success', message: `Saved ${countLabel(changeCount, 'change', 'changes')}.` });
      reload();
      await refresh(); // your own menu may change
    } catch (err) {
      if (!(err instanceof ReauthCancelled)) setResult({ tone: 'error', message: err.message });
    } finally {
      setSaving(false);
    }
  };

  return (
    <>
      <PageHeader
        title="Permissions"
        description="What each role may do. Whose records they see is set by the role's scope."
        actions={
          canEdit &&
          changeCount > 0 && (
            <>
              <Button variant="secondary" icon={RotateCcw} onClick={() => setDraft({})} disabled={saving}>
                Discard
              </Button>
              <Button icon={Save} onClick={save} loading={saving}>
                Save {countLabel(changeCount, 'change', 'changes')}
              </Button>
            </>
          )
        }
      />

      {result && (
        <Alert tone={result.tone} className="mb-4">
          {result.message}
        </Alert>
      )}
      {!canEdit && (
        <Alert tone="info" className="mb-4">
          You can view permissions but not change them.
        </Alert>
      )}
      {loading && !matrix && <Spinner />}
      {error && <Alert tone="error">{error.message}</Alert>}

      {matrix && (
        <Panel
          title="Role permissions"
          description="Locked cells are Admin-only, or keep the Admin able to manage access."
          icon={ShieldCheck}
          bodyClassName=""
        >
          <Table busy={loading}>
            <TableHead>
              <Th>Permission</Th>
              {matrix.roles.map((role) => (
                <Th key={role.id} className="text-center">
                  <span className="block">{role.name}</span>
                  <span className="block font-normal tracking-normal normal-case">
                    {SCOPE_LABELS[role.dataScope]} · {countLabel(role.userCount, 'person', 'people')}
                  </span>
                </Th>
              ))}
            </TableHead>
            <TableBody>
              {matrix.modules.map((module) => (
                <Fragment key={module.code}>
                  <TableGroupRow colSpan={matrix.roles.length + 1}>{module.title}</TableGroupRow>
                  {module.resources.flatMap((resource) =>
                    resource.permissions.map((permission) => (
                      <Tr key={permission.key}>
                        <Td>
                          <span className="block text-ink">{permission.description}</span>
                          <span className="block text-caption text-ink-muted">
                            {resource.label} · <code>{permission.key}</code>
                          </span>
                        </Td>
                        {matrix.roles.map((role) => {
                          const editable = canEdit && role.editableKeys.includes(permission.key);
                          const checked = granted(role, permission.key);
                          return (
                            <Td key={role.id} className="text-center">
                              <Checkbox
                                checked={checked}
                                onChange={(value) => toggle(role, permission.key, value)}
                                label={`${role.name}: ${permission.description}`}
                                hideLabel
                                locked={!editable}
                                lockedReason={lockReason(canEdit, role)}
                                changed={isChanged(role, permission.key)}
                              />
                            </Td>
                          );
                        })}
                      </Tr>
                    )),
                  )}
                </Fragment>
              ))}
            </TableBody>
          </Table>
          {changeCount > 0 && (
            <div className="flex flex-wrap items-center gap-2 border-t border-line px-4 py-3 text-small text-ink-muted">
              <Badge tone="warning">Not saved</Badge>
              {changes.map((c) => (
                <span key={c.role.id}>
                  {c.role.name}: {c.added.length > 0 && `+${c.added.length}`}{' '}
                  {c.removed.length > 0 && `−${c.removed.length}`}
                </span>
              ))}
            </div>
          )}
        </Panel>
      )}
      {dialog}
    </>
  );
}
