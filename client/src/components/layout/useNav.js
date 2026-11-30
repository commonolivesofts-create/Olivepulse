import { useEffect, useMemo } from 'react';
import { useLocation } from 'react-router';
import { useAuth } from '../../features/auth/authContext.js';
import { buildModules, moduleOf } from './modules.js';
import { activeItem, groupsOfApp, hasBothApps, visibleNav } from './navItems.js';
import { setAppPanel, useAppPanel } from './useAppPanel.js';

/**
 * The pages this person may open (grouped as in the top bar) and the item of the current page.
 * An Admin who has both Task management and the HRMS works in one app at a time (`app`, switched in the top bar):
 * the bar and phone menu show that app's groups plus the shared ones. Everyone else sees all their groups.
 * @returns {{ groups: object[], notifications: object | null, account: object[], all: object[],
 *             activePath: string | null, canSwitchApp: boolean, app: 'tasks' | 'hrms',
 *             modules: object[], module: object }}
 *   `all` is every visible page of both apps, flat, each with its `section` name (the command palette searches
 *   all of them); `activePath` is the address of the menu item the current page belongs to; `modules` the modules of
 *   the rail (Stage 16B) and `module` the one whose sub-menu is shown (the account module on account pages, Home when
 *   the page is in no module).
 */
export function useNav() {
  const { me, hasPermission } = useAuth();
  const { pathname } = useLocation();
  const app = useAppPanel();
  const nav = useMemo(() => {
    const visible = visibleNav(me, hasPermission);
    const all = [
      ...visible.groups.flatMap((group) =>
        group.items.map((item) => ({ ...item, section: group.label, app: group.app })),
      ),
      ...(visible.notifications ? [{ ...visible.notifications, section: 'Notifications' }] : []),
      ...visible.account.map((item) => ({ ...item, section: 'My account' })),
    ];
    const canSwitchApp = me.role.code === 'ADMIN' && hasBothApps(visible.groups);
    return { ...visible, all, canSwitchApp };
  }, [me, hasPermission]);
  const current = activeItem(pathname, nav.all);

  // Opening a page of the other app (a link on Home, the command palette) switches the bar to that app.
  useEffect(() => {
    if (nav.canSwitchApp && current?.app) setAppPanel(current.app);
  }, [nav.canSwitchApp, current?.app]);

  const groups = nav.canSwitchApp ? groupsOfApp(nav.groups, app) : nav.groups;
  const activePath = current?.to ?? null;
  const { rail, account } = useMemo(
    () => buildModules(groups, nav.account, nav.notifications),
    [groups, nav.account, nav.notifications],
  );
  const module = moduleOf(rail, activePath) ?? moduleOf([account], activePath) ?? rail[0];
  return { ...nav, groups, app, activePath, modules: rail, module };
}
