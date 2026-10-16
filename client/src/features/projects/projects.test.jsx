import { describe, expect, it } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState } from 'react';
import { TextAreaField } from '../../components/ui/TextAreaField.jsx';
import { PriorityBadge, ProjectStatusBadge } from './ProjectBadges.jsx';
import { memberRoleLabel, priority, projectStatus } from './projectLabels.js';

describe('project labels (D-23, D-24, D-26)', () => {
  it('names statuses, priorities and member roles', () => {
    expect(projectStatus('ON_HOLD')).toMatchObject({ label: 'On hold', tone: 'warning' });
    expect(priority('CRITICAL')).toMatchObject({ label: 'Critical', tone: 'danger' });
    expect(memberRoleLabel('LEAD')).toBe('Lead');
    expect(projectStatus('UNKNOWN').label).toBe('UNKNOWN');
  });

  it('shows "Archived" instead of the status for archived projects', () => {
    render(
      <>
        <ProjectStatusBadge status="ACTIVE" archived />
        <PriorityBadge value="HIGH" />
      </>,
    );
    expect(screen.getByText('Archived')).toBeInTheDocument();
    expect(screen.queryByText('Active')).not.toBeInTheDocument();
    expect(screen.getByText('High')).toBeInTheDocument();
  });
});

describe('TextAreaField', () => {
  it('is labelled, typeable and shows its error', async () => {
    function Harness() {
      const [value, setValue] = useState('');
      return (
        <TextAreaField label="Description" value={value} onChange={(e) => setValue(e.target.value)} error="Too long" />
      );
    }
    render(<Harness />);
    const box = screen.getByLabelText('Description');
    expect(box.tagName).toBe('TEXTAREA');
    expect(box).toHaveAttribute('aria-invalid', 'true');
    await userEvent.type(box, 'Line one');
    expect(box).toHaveValue('Line one');
    expect(screen.getByText('Too long')).toBeInTheDocument();
  });
});
