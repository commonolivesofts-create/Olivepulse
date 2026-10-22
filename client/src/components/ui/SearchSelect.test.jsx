import { useState } from 'react';
import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, within } from '@testing-library/react';
import { SearchSelect } from './SearchSelect.jsx';

const person = (id, label, description) => ({ value: String(id), label, description });
const GROUPS = [
  {
    label: 'Team members',
    options: [person(1, 'Zara Khan', 'Frontend Developer'), person(2, 'Omar Farooq', 'Backend')],
  },
  {
    label: 'All employees',
    options: [person(3, 'Hina Siddiqui', 'Design Lead'), person(4, 'Zoë Brooks', 'QA'), person(5, 'Mei Lin', 'UI')],
  },
];

/** A controlled SearchSelect, like the forms use it. */
function Harness({ multiple = false, initial = multiple ? [] : '', onChange = () => {}, ...props }) {
  const [value, setValue] = useState(initial);
  return (
    <SearchSelect
      label="Assignee"
      groups={GROUPS}
      multiple={multiple}
      value={value}
      onChange={(next) => {
        setValue(next);
        onChange(next);
      }}
      placeholder="Choose a person…"
      {...props}
    />
  );
}
const field = () => screen.getByRole('combobox', { name: /Assignee/ });
const searchBox = () => screen.getByRole('searchbox', { name: 'Search Assignee' });
const optionNames = () =>
  within(screen.getByRole('listbox'))
    .queryAllByRole('option')
    .map((o) => o.textContent);

describe('SearchSelect (D-113)', () => {
  it('is a closed combobox named by its label until it is opened', () => {
    render(<Harness hint="Members first." />);
    expect(field()).toHaveAttribute('aria-expanded', 'false');
    expect(field()).toHaveAttribute('aria-haspopup', 'listbox');
    expect(field()).toHaveAccessibleName('Assignee Choose a person…');
    expect(field()).toHaveAccessibleDescription('Members first.');
    expect(screen.queryByRole('listbox')).not.toBeInTheDocument();
  });

  it('opens with the search box inside it, focused, and the options in their groups', () => {
    render(<Harness />);
    fireEvent.click(field());
    expect(field()).toHaveAttribute('aria-expanded', 'true');
    expect(searchBox()).toHaveFocus();
    const list = screen.getByRole('listbox', { name: 'Assignee' });
    expect(within(list).getByRole('group', { name: 'Team members' })).toBeInTheDocument();
    expect(within(list).getByRole('group', { name: 'All employees' })).toBeInTheDocument();
    expect(optionNames()).toHaveLength(5);
  });

  it('typing filters at once (also without accents and across words), keeping the groups', () => {
    render(<Harness />);
    fireEvent.click(field());
    fireEvent.change(searchBox(), { target: { value: 'zoe' } });
    expect(optionNames()).toEqual(['Zoë BrooksQA']);
    expect(screen.getByRole('group', { name: 'All employees' })).toBeInTheDocument();
    expect(screen.queryByRole('group', { name: 'Team members' })).not.toBeInTheDocument();
    expect(screen.getByRole('status')).toHaveTextContent('1 of 5 results');
    fireEvent.change(searchBox(), { target: { value: 'z design' } });
    expect(optionNames()).toEqual([]);
    expect(screen.getByText('Nobody matches the search.')).toBeInTheDocument();
    fireEvent.change(searchBox(), { target: { value: 'lead' } });
    expect(optionNames()).toEqual(['Hina SiddiquiDesign Lead']);
  });

  it('chooses with the arrow keys and Enter, then closes and gives the focus back', () => {
    const onChange = vi.fn();
    render(<Harness onChange={onChange} />);
    field().focus();
    fireEvent.keyDown(field(), { key: 'ArrowDown' });
    const options = () => within(screen.getByRole('listbox')).getAllByRole('option');
    expect(searchBox()).toHaveAttribute('aria-activedescendant', options()[0].id);
    fireEvent.keyDown(searchBox(), { key: 'ArrowDown' });
    fireEvent.keyDown(searchBox(), { key: 'ArrowDown' });
    expect(searchBox()).toHaveAttribute('aria-activedescendant', options()[2].id);
    fireEvent.keyDown(searchBox(), { key: 'ArrowUp' });
    fireEvent.keyDown(searchBox(), { key: 'Enter' });
    expect(onChange).toHaveBeenCalledWith('2');
    expect(screen.queryByRole('listbox')).not.toBeInTheDocument();
    expect(field()).toHaveFocus();
    expect(field()).toHaveAccessibleName('Assignee Omar Farooq');
  });

  it('marks the chosen option and starts on it when opened again; End and Home jump', () => {
    render(<Harness initial="4" />);
    fireEvent.click(field());
    const options = within(screen.getByRole('listbox')).getAllByRole('option');
    expect(options[3]).toHaveAttribute('aria-selected', 'true');
    expect(options[0]).toHaveAttribute('aria-selected', 'false');
    expect(searchBox()).toHaveAttribute('aria-activedescendant', options[3].id);
    fireEvent.keyDown(searchBox(), { key: 'Home' });
    expect(searchBox()).toHaveAttribute('aria-activedescendant', options[0].id);
    fireEvent.keyDown(searchBox(), { key: 'End' });
    expect(searchBox()).toHaveAttribute('aria-activedescendant', options[4].id);
  });

  it('Escape closes without choosing; typing a letter on the closed field opens a search with it', () => {
    const onChange = vi.fn();
    render(<Harness onChange={onChange} />);
    fireEvent.keyDown(field(), { key: 'm' });
    expect(searchBox()).toHaveValue('m');
    expect(optionNames()).toEqual(['Omar FarooqBackend', 'Mei LinUI']);
    fireEvent.keyDown(searchBox(), { key: 'Escape' });
    expect(screen.queryByRole('listbox')).not.toBeInTheDocument();
    expect(field()).toHaveFocus();
    expect(onChange).not.toHaveBeenCalled();
  });

  it('a click on an option chooses it', () => {
    const onChange = vi.fn();
    render(<Harness onChange={onChange} />);
    fireEvent.click(field());
    fireEvent.mouseDown(screen.getByRole('option', { name: /Mei Lin/ }));
    expect(onChange).toHaveBeenCalledWith('5');
  });

  it('several values: the list stays open, chosen ones become pills that can be removed', () => {
    const onChange = vi.fn();
    render(<Harness multiple onChange={onChange} />);
    expect(screen.queryByRole('listbox')).not.toBeInTheDocument();
    fireEvent.click(field());
    expect(screen.getByRole('listbox')).toHaveAttribute('aria-multiselectable', 'true');
    fireEvent.keyDown(searchBox(), { key: 'Enter' });
    fireEvent.mouseDown(screen.getByRole('option', { name: /Hina Siddiqui/ }));
    expect(onChange).toHaveBeenLastCalledWith(['1', '3']);
    expect(screen.getByRole('listbox')).toBeInTheDocument();
    expect(field()).toHaveAccessibleName('Assignee 2 chosen — add more…');
    const chosen = screen.getByRole('list', { name: 'Assignee: chosen' });
    expect(
      within(chosen)
        .getAllByRole('listitem')
        .map((li) => li.textContent),
    ).toEqual(['Zara Khan', 'Hina Siddiqui']);
    // Enter on a chosen one takes it out again.
    fireEvent.keyDown(searchBox(), { key: 'Enter' });
    expect(onChange).toHaveBeenLastCalledWith(['3']);
    fireEvent.click(screen.getByRole('button', { name: 'Remove Hina Siddiqui' }));
    expect(onChange).toHaveBeenLastCalledWith([]);
  });

  it('shows an error tied to the field, and cannot be opened while disabled', () => {
    const { rerender } = render(<Harness error="Choose who will do this task." />);
    expect(field()).toHaveAttribute('aria-invalid', 'true');
    expect(field()).toHaveAccessibleDescription('Choose who will do this task.');
    rerender(<Harness disabled />);
    expect(field()).toBeDisabled();
    fireEvent.click(field());
    expect(screen.queryByRole('listbox')).not.toBeInTheDocument();
  });
});
