import { describe, expect, it } from 'vitest';
import { render, screen } from '@testing-library/react';
import { FilterSelect } from './SelectField.jsx';

describe('FilterSelect (5D-2)', () => {
  it('is named by its label only, not by its options', () => {
    render(
      <FilterSelect
        label="Period"
        value="today"
        onChange={() => {}}
        options={[
          { value: 'today', label: 'Today' },
          { value: 'this_week', label: 'This week' },
        ]}
      />,
    );
    expect(screen.getByRole('combobox', { name: 'Period' })).toHaveValue('today');
  });
});
