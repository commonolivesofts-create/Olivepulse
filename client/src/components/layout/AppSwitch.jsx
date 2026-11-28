import { useNavigate } from 'react-router';
import { Blocks, ListChecks } from 'lucide-react';
import { Segmented } from '../ui/Segmented.jsx';
import { APPS } from './navItems.js';
import { setAppPanel } from './useAppPanel.js';

const ICONS = { tasks: ListChecks, hrms: Blocks };

/**
 * Tasks | HRMS switch for Admins who have both apps. Switching changes the menu and opens that app's start page.
 * @param {{ app: 'tasks' | 'hrms', all: object[] }} props  `all` the pages this person may open (from useNav)
 */
export function AppSwitch({ app, all, onSwitched }) {
  const navigate = useNavigate();
  const startOf = { tasks: '/tasks', hrms: '/hrms' };
  return (
    <Segmented
      label="App"
      value={app}
      options={APPS.map((option) => ({ ...option, icon: ICONS[option.value] }))}
      onChange={(next) => {
        if (next === app) return;
        setAppPanel(next);
        const start = all.some((item) => item.to === startOf[next]) ? startOf[next] : '/';
        navigate(start);
        onSwitched?.();
      }}
    />
  );
}
