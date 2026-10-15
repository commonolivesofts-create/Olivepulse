import { Link } from 'react-router';
import { Avatar } from './Avatar.jsx';

/**
 * Compact list of people: initials, linked name and a short detail on the right.
 * @param {{ people: { id: number, name: string, to: string, detail?: string, inactive?: boolean }[] }} props
 */
export function PersonList({ people }) {
  return (
    <ul className="divide-y divide-line">
      {people.map((person) => (
        <li key={person.id} className="flex items-center gap-2.5 py-2 first:pt-0 last:pb-0">
          <Avatar name={person.name} muted={person.inactive} />
          <Link to={person.to} className="min-w-0 truncate font-medium text-ink hover:text-primary hover:underline">
            {person.name}
          </Link>
          {person.detail && <span className="ml-auto shrink-0 text-[13px] text-ink-muted">{person.detail}</span>}
        </li>
      ))}
    </ul>
  );
}
