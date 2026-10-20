import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { PersonPicker } from './PersonPicker.jsx';

const person = (id, name) => ({ value: String(id), label: name });
const members = [person(1, 'Zara Khan'), person(2, 'Omar Farooq')];
const others = Array.from({ length: 8 }, (_, i) => person(10 + i, `Person ${i + 1}`)).concat(
  person(30, 'Hina Siddiqui'),
);

describe('PersonPicker (D-93)', () => {
  it('shows "Team members" and "All employees" as groups of one labelled select', () => {
    render(
      <PersonPicker
        label="Assignee"
        value=""
        onChange={() => {}}
        groups={[
          { label: 'Team members', options: members },
          { label: 'All employees', options: others },
        ]}
      />,
    );
    const select = screen.getByRole('combobox', { name: 'Assignee' });
    expect(within(select).getByRole('group', { name: 'Team members' })).toBeInTheDocument();
    expect(within(select).getByRole('group', { name: 'All employees' })).toBeInTheDocument();
    expect(within(select).getAllByRole('option')).toHaveLength(1 + members.length + others.length);
  });

  it('narrows the list with the search box and keeps the chosen person', async () => {
    const onChange = vi.fn();
    render(
      <PersonPicker
        label="Assignee"
        value="1"
        onChange={onChange}
        groups={[
          { label: 'Team members', options: members },
          { label: 'All employees', options: others },
        ]}
      />,
    );
    fireEvent.change(screen.getByRole('searchbox', { name: 'Search Assignee' }), { target: { value: 'hina' } });
    const select = screen.getByRole('combobox', { name: 'Assignee' });
    await waitFor(() => expect(within(select).getAllByRole('option')).toHaveLength(3));
    const names = within(select)
      .getAllByRole('option')
      .map((o) => o.textContent);
    expect(names).toEqual(['Choose a person…', 'Zara Khan', 'Hina Siddiqui']);
    fireEvent.change(select, { target: { value: '30' } });
    expect(onChange).toHaveBeenCalledWith('30');
  });

  it('has no search box for a short list', () => {
    render(<PersonPicker label="Person" value="" onChange={() => {}} groups={[{ options: members }]} />);
    expect(screen.queryByRole('searchbox')).not.toBeInTheDocument();
  });
});
