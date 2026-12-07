import { useEffect, useState } from 'react';
import { Link, useLocation } from 'react-router';
import { NOTIFICATIONS_CHANGED, fetchUnreadCount } from '../../features/notifications/notificationsApi.js';
import { iconButton } from './shellStyles.js';
import { Icon } from '../ui/Icon.jsx';

const REFRESH_MS = 60000;

/**
 * Top-bar bell (Stage 20: 40px bordered button, red count badge) with the number of unread notifications (NOT-002). Refreshes every minute, on every page
 * change and as soon as notifications are read. The count is never more than a hint: the inbox is the source.
 */
export function NotificationBell({ active = false }) {
  const location = useLocation();
  const [unread, setUnread] = useState(0);
  const [version, setVersion] = useState(0);

  useEffect(() => {
    const bump = () => setVersion((v) => v + 1);
    const timer = setInterval(bump, REFRESH_MS);
    window.addEventListener(NOTIFICATIONS_CHANGED, bump);
    return () => {
      clearInterval(timer);
      window.removeEventListener(NOTIFICATIONS_CHANGED, bump);
    };
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    fetchUnreadCount(controller.signal).then(
      ({ data }) => setUnread(data.unread),
      () => {}, // a failed count is not worth an error message; the next refresh tries again
    );
    return () => controller.abort();
  }, [location.pathname, version]);

  const label = unread ? `Notifications, ${unread} unread` : 'Notifications';
  return (
    <Link
      to="/notifications"
      aria-label={label}
      title={label}
      aria-current={active ? 'page' : undefined}
      className={iconButton(active)}
    >
      <Icon name="notifications" size={20} />
      {unread > 0 && (
        <span
          aria-hidden="true"
          className="absolute -top-1 -right-1 flex h-4.5 min-w-4.5 items-center justify-center rounded-full bg-danger px-1 text-overline leading-none font-semibold text-on-danger tabular-nums shadow-[0_0_0_2px_var(--color-surface)]"
        >
          {unread > 99 ? '99+' : unread}
        </span>
      )}
    </Link>
  );
}
