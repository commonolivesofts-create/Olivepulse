/**
 * A list of messages that each open something when clicked (the notification inbox).
 * Unread items have a dot and bold titles; screen readers hear "(unread)".
 */
export function InboxList({ children }) {
  return <ul className="divide-y divide-line">{children}</ul>;
}

/**
 * @param {{ title: string, body?: string, meta?: string, unread?: boolean, onOpen: () => void }} props
 */
export function InboxItem({ title, body, meta, unread = false, onOpen }) {
  return (
    <li>
      <button
        type="button"
        onClick={onOpen}
        className={`flex w-full items-start gap-3 px-4 py-3 text-left transition-colors hover:bg-surface-alt focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-primary max-sm:min-h-touch ${unread ? 'bg-primary-soft/35' : ''}`}
      >
        <span
          aria-hidden="true"
          className={`mt-1.5 size-2 shrink-0 rounded-full ${unread ? 'bg-primary' : 'bg-transparent'}`}
        />
        <span className="min-w-0 flex-1">
          <span className={`block break-words text-ink ${unread ? 'font-semibold' : ''}`}>
            {title}
            {unread && <span className="sr-only"> (unread)</span>}
          </span>
          {body && <span className="mt-0.5 block break-words text-small text-ink-muted">{body}</span>}
          {meta && <span className="mt-1 block font-mono text-overline text-ink-muted">{meta}</span>}
        </span>
      </button>
    </li>
  );
}
