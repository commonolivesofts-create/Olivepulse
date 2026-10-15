import { describe, expect, it, vi } from 'vitest';
import { useState } from 'react';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { buildTree, countDescendants } from './buildTree.js';
import { ReportingPolicyField } from './ReportingPolicyField.jsx';

describe('buildTree', () => {
  const nodes = [
    { id: 3, managerId: 1, displayName: 'Zara' },
    { id: 1, managerId: null, displayName: 'Ada' },
    { id: 2, managerId: 1, displayName: 'Ben' },
    { id: 4, managerId: 2, displayName: 'Cy' },
    { id: 9, managerId: 77, displayName: 'Outside-scope boss' },
  ];

  it('nests people under their manager, sorted by name', () => {
    const roots = buildTree(nodes);
    expect(roots.map((n) => n.displayName)).toEqual(['Ada', 'Outside-scope boss']);
    expect(roots[0].children.map((n) => n.displayName)).toEqual(['Ben', 'Zara']);
    expect(roots[0].children[0].children[0].displayName).toBe('Cy');
  });

  it('counts everyone below a person', () => {
    expect(countDescendants(buildTree(nodes)[0])).toBe(3);
  });
});

describe('ReportingPolicyField', () => {
  function Harness({ companyDefault }) {
    const [value, setValue] = useState('INHERIT');
    return <ReportingPolicyField value={value} onChange={setValue} companyDefault={companyDefault} />;
  }

  it('explains the effective result for each choice', async () => {
    render(<Harness companyDefault />);
    expect(screen.getByText('Daily reports required (company default)')).toBeInTheDocument();

    await userEvent.click(screen.getByLabelText(/Exempt/));
    expect(screen.getByText('Daily reports not required (set for this employee)')).toBeInTheDocument();

    await userEvent.click(screen.getByLabelText(/Required/));
    expect(screen.getByText('Daily reports required (set for this employee)')).toBeInTheDocument();
  });

  it('follows the company default when inheriting', () => {
    render(<Harness companyDefault={false} />);
    expect(screen.getByText('Daily reports not required (company default)')).toBeInTheDocument();
  });

  it('cannot be changed when disabled', async () => {
    const onChange = vi.fn();
    render(<ReportingPolicyField value="INHERIT" onChange={onChange} companyDefault disabled />);
    await userEvent.click(screen.getByLabelText(/Exempt/));
    expect(onChange).not.toHaveBeenCalled();
  });
});
