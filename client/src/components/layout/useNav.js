import { useMemo } from 'react';
import { useLocation } from 'react-router';
import { useAuth } from '../../features/auth/authContext.js';
import { activeItem, visibleNav } from './navItems.js';

/**
 * The pages this person may open (grouped as in the top bar) and the item of the current page.
 * @returns {{ groups: object[], notifications: object | null, account: object[], all: object[],
 *             activePath: string | null }}  `all` is every visible page, flat, each with its `section` name;
 *   `activePath` is the address of the menu item the current page belongs to.
 */
export function useNav() {
  const { me, hasPermission } = useAuth();
  const { pathname } = useLocation();
  const nav = useMemo(() => {
    const visible = visibleNav(me, hasPermission);
    const all = [
      ...visible.groups.flatMap((group) => group.items.map((item) => ({ ...item, section: group.label }))),
      ...(visible.notifications ? [{ ...visible.notifications, section: 'Notifications' }] : []),
      ...visible.account.map((item) => ({ ...item, section: 'My account' })),
    ];
    return { ...visible, all };
  }, [me, hasPermission]);
  const activePath = activeItem(pathname, nav.all)?.to ?? null;
  return { ...nav, activePath };
}
