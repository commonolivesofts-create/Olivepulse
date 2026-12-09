import { PageHeader } from '../../components/ui/PageHeader.jsx';
import { useDocumentTitle } from '../../hooks/useDocumentTitle.js';
import { ApprovalWorkspace } from './ApprovalWorkspace.jsx';

/**
 * /hrms/approvals — every pending request waiting for me, leave included (row 125). Stage 21C: the master-detail
 * workspace of the v2 mockup (list with tabs by kind, the chosen request on the right, Decline / Approve).
 */
export function MyApprovalsPage() {
  useDocumentTitle('My approvals');
  return (
    <>
      <PageHeader
        eyebrow="HRMS · Requests"
        title="My approvals"
        description="Requests waiting for your decision, oldest first — including those of people who delegated their approvals to you."
      />
      <ApprovalWorkspace />
    </>
  );
}
