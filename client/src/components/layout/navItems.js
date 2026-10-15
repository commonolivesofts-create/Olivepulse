import { Activity, House, KeyRound, MonitorSmartphone, UserRound } from 'lucide-react';

/**
 * Sidebar navigation. Items with `permission` are shown only to users who have it.
 * Features are added here in the stage that builds them — no links to unbuilt pages (decision D-11).
 */
export const NAV_SECTIONS = [
  {
    label: null,
    items: [{ to: '/', label: 'Home', icon: House, end: true }],
  },
  {
    label: 'Administration',
    items: [{ to: '/system/status', label: 'System status', icon: Activity, permission: 'system.view_status' }],
  },
  {
    label: 'My account',
    items: [
      { to: '/me/profile', label: 'Profile', icon: UserRound },
      { to: '/me/password', label: 'Password', icon: KeyRound },
      { to: '/me/sessions', label: 'Sessions', icon: MonitorSmartphone, permission: 'sessions.view_own' },
    ],
  },
];

/** The sections and items this user may see; empty sections are dropped. */
export function visibleSections(hasPermission) {
  return NAV_SECTIONS.map((section) => ({
    ...section,
    items: section.items.filter((item) => !item.permission || hasPermission(item.permission)),
  })).filter((section) => section.items.length > 0);
}
