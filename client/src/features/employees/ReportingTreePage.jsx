import { useCallback, useMemo, useState } from 'react';
import { Link } from 'react-router';
import { ChevronDown, ChevronRight, Network } from '../../components/ui/symbols.jsx';
import { BackLink } from '../../components/ui/BackLink.jsx';
import { Alert } from '../../components/ui/Alert.jsx';
import { Badge } from '../../components/ui/Badge.jsx';
import { Button } from '../../components/ui/Button.jsx';
import { EmptyState } from '../../components/ui/EmptyState.jsx';
import { PageHeader } from '../../components/ui/PageHeader.jsx';
import { Panel } from '../../components/ui/Panel.jsx';
import { Spinner } from '../../components/ui/Spinner.jsx';
import { useApiData } from '../../hooks/useApiData.js';
import { useDocumentTitle } from '../../hooks/useDocumentTitle.js';
import { buildTree, countDescendants } from './buildTree.js';
import { fetchTree } from './employeesApi.js';
import { usePeopleFilter } from './usePeopleFilter.js';

// Until the workspace's entity is known nothing is shown (the request waits).
const waiting = () => new Promise(() => {});

/** Who reports to whom. Admins see the whole company; managers see their own team (ACC-04). */
export function ReportingTreePage() {
  useDocumentTitle('Reporting tree');
  // Follows the workspace: Task Operations people, or the entity chosen in Attendance & HR (2026-12-02).
  const { filter, ready } = usePeopleFilter();
  const filterKey = JSON.stringify(filter);
  const loadTree = useCallback(
    (signal) => (ready ? fetchTree(signal, JSON.parse(filterKey)) : waiting()),
    [ready, filterKey],
  );
  const { data, error, loading } = useApiData(loadTree);
  const roots = useMemo(() => (data ? buildTree(data) : []), [data]);
  const [collapsed, setCollapsed] = useState(() => new Set());

  const toggle = (id) =>
    setCollapsed((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });

  return (
    <>
      <BackLink to="/employees">Employees</BackLink>
      <PageHeader
        title="Reporting tree"
        description="Who reports to whom."
        actions={
          data &&
          data.length > 1 && (
            <>
              <Button variant="secondary" onClick={() => setCollapsed(new Set())}>
                Expand all
              </Button>
              <Button variant="secondary" onClick={() => setCollapsed(new Set(data.map((n) => n.id)))}>
                Collapse all
              </Button>
            </>
          )
        }
      />
      {loading && !data && <Spinner />}
      {error && <Alert tone="error">{error.message}</Alert>}
      {data && data.length === 0 && <EmptyState icon={Network} title="Nobody to show yet" />}
      {roots.length > 0 && (
        <Panel bodyClassName="p-2">
          <ul role="tree" aria-label="Reporting tree">
            {roots.map((node) => (
              <TreeNode key={node.id} node={node} depth={0} collapsed={collapsed} onToggle={toggle} />
            ))}
          </ul>
        </Panel>
      )}
    </>
  );
}

function TreeNode({ node, depth, collapsed, onToggle }) {
  const hasChildren = node.children.length > 0;
  const isOpen = hasChildren && !collapsed.has(node.id);
  const inactive = node.status === 'INACTIVE';

  return (
    <li role="treeitem" aria-expanded={hasChildren ? isOpen : undefined}>
      <div
        className="flex items-center gap-1 rounded-full py-0.5 pr-3 hover:bg-surface-alt"
        style={{ paddingLeft: depth * 20 }}
      >
        {hasChildren ? (
          <Button
            variant="ghost"
            iconOnly
            icon={isOpen ? ChevronDown : ChevronRight}
            label={`${isOpen ? 'Collapse' : 'Expand'} ${node.displayName}'s team`}
            onClick={() => onToggle(node.id)}
          />
        ) : (
          <span className="size-control shrink-0 max-sm:size-touch" aria-hidden="true" />
        )}
        <Link
          to={`/employees/${node.id}`}
          className={`font-medium hover:text-primary hover:underline ${inactive ? 'text-ink-muted line-through' : 'text-ink'}`}
        >
          {node.displayName}
        </Link>
        <span className="truncate text-small text-ink-muted">{node.jobTitle ? `· ${node.jobTitle}` : ''}</span>
        <span className="ml-auto flex shrink-0 items-center gap-1.5">
          {inactive && <Badge>Inactive</Badge>}
          {!inactive && node.accountStatus === 'INVITED' && <Badge tone="warning">Invited</Badge>}
          {hasChildren && (
            <span className="text-caption text-ink-muted tabular-nums">{countDescendants(node)} below</span>
          )}
        </span>
      </div>
      {isOpen && (
        <ul role="group">
          {node.children.map((child) => (
            <TreeNode key={child.id} node={child} depth={depth + 1} collapsed={collapsed} onToggle={onToggle} />
          ))}
        </ul>
      )}
    </li>
  );
}
