import { useStoredChoice } from '../../hooks/useStoredChoice.js';

const LAYOUTS = ['table', 'cards'];

/** Task lists as a table or as cards (Stage 5G), remembered in this browser. */
export function useTaskLayout() {
  return useStoredChoice('op_task_layout', LAYOUTS, 'table');
}
