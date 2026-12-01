import { useEffect, useMemo } from 'react';
import { useLocation } from 'react-router';
import { useAuth } from '../../features/auth/authContext.js';
import { activeItem, appOf, groupsOfApp, hasBothApps, visibleNav } from './navItems.js';
import { SECTION_OF, buildMenus, buildSidebar, menuOf, sectionOf } from './sidebar.js';
import { setAppPanel, useAppPanel } from './useAppPanel.js';

/**
 * The pages this person may open and the item of the current page.
 * Someone who oversees others (Admin, team task reports or team attendance) and has both Task management and the
 * HRMS works in one app at a time (`app`, switched in the header, Stage 18E): the sidebar shows only that app's pages
 * plus the shared ones. Everyone else sees all their pages (the unified user panel).
 * @returns {{ groups: object[], notifications: object | null, account: object[], all: object[],
 *             activePath: string | null, canSwitchApp: boolean, app: 'tasks' | 'hrms',
 *             sections: object[], sectionKey: string | null, menus: object[], menuKey: string | null }}
 *   `all` is every visible page of both apps, flat, each with its `section` name (the command palette searches
 *   all of them); `activePath` is the address of the menu item the current page belongs to; `sections` the sidebar
 *   sections (Stage 18B) and `sectionKey` the one holding the current page.
 */
export function useNav() {
  const { me, hasPermission } = useAuth();
  const { pathname } = useLocation();
  const app = useAppPanel();
  const nav = useMemo(() => {
    const visible = visibleNav(me, hasPermission);
    const all = [
      ...visible.groups.flatMap((group) =>
        group.items.map((item) => ({
          ...item,
          section: SECTION_OF.get(item.to) ?? group.label,
          app: appOf(group, item),
        })),
      ),
      ...(visible.notifications ? [{ ...visible.notifications, section: 'Notifications' }] : []),
      ...visible.account.map((item) => ({ ...item, section: 'My account' })),
    ];
    const oversees =
      me.role.code === 'ADMIN' ||
      hasPermission('attendance.view_team') ||
      (hasPermission('reports.view') && me.role.dataScope !== 'SELF');
    const canSwitchApp = oversees && hasBothApps(visible.groups);
    return { ...visible, all, canSwitchApp };
  }, [me, hasPermission]);
  const current = activeItem(pathname, nav.all);

  // Opening a page of the other app (a link on Home, the command palette) switches the sidebar to that app.
  useEffect(() => {
    if (nav.canSwitchApp && current?.app) setAppPanel(current.app);
  }, [nav.canSwitchApp, current?.app]);

  const groups = nav.canSwitchApp ? groupsOfApp(nav.groups, app) : nav.groups;
  const activePath = current?.to ?? null;
  const sections = useMemo(() => buildSidebar(groups), [groups]);
  const menus = useMemo(() => buildMenus(sections), [sections]);
  return {
    ...nav,
    groups,
    app,
    activePath,
    sections,
    sectionKey: sectionOf(sections, activePath),
    menus,
    menuKey: menuOf(menus, activePath),
  };
}
