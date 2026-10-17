import { describe, expect, it } from 'vitest';
import { render, screen, within } from '@testing-library/react';
import { Table, TableBody, TableHead, Td, Th, Tr } from './Table.jsx';

function People({ stack, showRole = true }) {
  return (
    <Table stack={stack}>
      <TableHead>
        <Th>Name</Th>
        {showRole && <Th>Role</Th>}
        <Th>Status</Th>
      </TableHead>
      <TableBody>
        <Tr>
          <Td>Ada</Td>
          {showRole && <Td>Manager</Td>}
          <Td>Active</Td>
        </Tr>
      </TableBody>
    </Table>
  );
}

describe('Table on phones (stack)', () => {
  it('labels every cell but the first with its column name, hidden from screen readers', () => {
    render(<People stack />);
    const [name, role, status] = screen.getAllByRole('cell');
    expect(name).toHaveTextContent(/^Ada$/);
    expect(within(role).getByText('Role')).toHaveAttribute('aria-hidden', 'true');
    expect(within(status).getByText('Status')).toHaveAttribute('aria-hidden', 'true');
  });

  it('keeps the labels right when a column is left out', () => {
    render(<People stack showRole={false} />);
    const [, status] = screen.getAllByRole('cell');
    expect(within(status).getByText('Status')).toBeInTheDocument();
    expect(screen.queryByText('Role')).not.toBeInTheDocument();
  });

  it('stays a table with headers for screen readers', () => {
    render(<People stack />);
    expect(screen.getByRole('table')).toBeInTheDocument();
    expect(screen.getAllByRole('columnheader').map((th) => th.textContent)).toEqual(['Name', 'Role', 'Status']);
  });

  it('adds nothing without stack', () => {
    render(<People />);
    expect(screen.getAllByText('Role')).toHaveLength(1);
  });
});
