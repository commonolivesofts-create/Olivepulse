import {
  CalendarDays,
  ChartColumn,
  LayoutDashboard,
  Plane,
  Settings,
  SquareCheckBig,
  UserRound,
  Users,
  Wallet,
} from 'lucide-react';

/** One icon per top-level menu (sidebar.js MENUS). */
export const MENU_ICONS = {
  home: LayoutDashboard,
  mine: UserRound,
  work: SquareCheckBig,
  people: Users,
  time: CalendarDays,
  leave: Plane,
  payroll: Wallet,
  reports: ChartColumn,
  admin: Settings,
};
