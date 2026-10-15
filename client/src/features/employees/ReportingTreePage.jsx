import { useMemo, useState } from 'react';
import { Link } from 'react-router';
import { ArrowLeft, ChevronDown, ChevronRight, Network } from 'lucide-react';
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

const loadTree = (signal) => fetchTree(signal);

/** Who reports to whom. Admins see the whole company; managers see their own team (ACC-04). */
export function ReportingTreePage() {
  useDocumentTitle('Reporting tree');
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
      <Link
        to="/employees"
        className="mb-3 inline-flex items-center gap-1.5 text-[13px] font-medium text-ink-muted hover:text-primary"
      >
        <ArrowLeft size={14} aria-hidden="true" />
        Employees
      </Link>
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
        className="flex items-center gap-1 rounded-md py-1 pr-2 hover:bg-surface-alt"
        style={{ paddingLeft: depth * 20 }}
      >
        {hasChildren ? (
          <button
            type="button"
            onClick={() => onToggle(node.id)}
            aria-label={`${isOpen ? 'Collapse' : 'Expand'} ${node.displayName}'s team`}
            className="flex size-7 shrink-0 items-center justify-center rounded-md text-ink-muted hover:bg-line/50"
          >
            {isOpen ? <ChevronDown size={16} aria-hidden="true" /> : <ChevronRight size={16} aria-hidden="true" />}
          </button>
        ) : (
          <span className="size-7 shrink-0" aria-hidden="true" />
        )}
        <Link
          to={`/employees/${node.id}`}
          className={`font-medium hover:text-primary hover:underline ${inactive ? 'text-ink-muted line-through' : 'text-ink'}`}
        >
          {node.displayName}
        </Link>
        <span className="truncate text-[13px] text-ink-muted">{node.jobTitle ? `· ${node.jobTitle}` : ''}</span>
        <span className="ml-auto flex shrink-0 items-center gap-1.5">
          {inactive && <Badge>Inactive</Badge>}
          {!inactive && node.accountStatus === 'INVITED' && <Badge tone="warning">Invited</Badge>}
          {hasChildren && (
            <span className="text-[12px] text-ink-muted tabular-nums">{countDescendants(node)} below</span>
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
