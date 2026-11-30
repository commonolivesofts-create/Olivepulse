import { useState } from 'react';
import { describe, expect, it } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { FilterSelect, SelectField } from './SelectField.jsx';

const OPTIONS = [
  { value: 'today', label: 'Today' },
  { value: 'this_week', label: 'This week' },
];

describe('FilterSelect (5D-2, Stage 18G dropdown)', () => {
  it('is named by its label only, not by its options, and shows the chosen option', () => {
    render(<FilterSelect label="Period" value="today" onChange={() => {}} options={OPTIONS} />);
    const box = screen.getByRole('combobox', { name: 'Period' });
    expect(box).toHaveTextContent('Today');
  });

  it('opens a list and reports the chosen value', async () => {
    function Harness() {
      const [value, setValue] = useState('today');
      return <FilterSelect label="Period" value={value} onChange={setValue} options={OPTIONS} />;
    }
    render(<Harness />);
    await userEvent.click(screen.getByRole('combobox', { name: 'Period' }));
    await userEvent.click(screen.getByRole('option', { name: 'This week' }));
    expect(screen.getByRole('combobox', { name: 'Period' })).toHaveTextContent('This week');
    await waitFor(() => expect(screen.queryByRole('listbox')).not.toBeInTheDocument());
  });

  it('works with the keyboard', async () => {
    const seen = [];
    render(<FilterSelect label="Period" value="today" onChange={(v) => seen.push(v)} options={OPTIONS} />);
    screen.getByRole('combobox', { name: 'Period' }).focus();
    await userEvent.keyboard('{ArrowDown}{ArrowDown}{Enter}');
    expect(seen).toEqual(['this_week']);
  });
});

describe('SelectField keeps forms working', () => {
  it('submits the chosen value under its name (FormData)', async () => {
    let sent = null;
    render(
      <form
        onSubmit={(e) => {
          e.preventDefault();
          sent = Object.fromEntries(new FormData(e.currentTarget));
        }}
      >
        <SelectField label="Kind" name="kind" defaultValue="" placeholder="Choose…" options={OPTIONS} />
        <button type="submit">Save</button>
      </form>,
    );
    await userEvent.click(screen.getByRole('combobox', { name: 'Kind' }));
    await userEvent.click(screen.getByRole('option', { name: 'Today' }));
    await userEvent.click(screen.getByRole('button', { name: 'Save' }));
    expect(sent).toEqual({ kind: 'today' });
  });
});
