import { lazy } from 'react';

const RELOAD_FLAG = 'op_page_reload';

const readFlag = () => {
  try {
    return sessionStorage.getItem(RELOAD_FLAG) === '1';
  } catch {
    return false; // storage blocked: never loop, just show the error
  }
};
const writeFlag = (on) => {
  try {
    if (on) sessionStorage.setItem(RELOAD_FLAG, '1');
    else sessionStorage.removeItem(RELOAD_FLAG);
  } catch {
    // storage blocked: nothing to remember
  }
};

/**
 * A page that is downloaded only when it is first opened (code splitting, D-87), so the first download is
 * small. `name` is the page's named export. If the file cannot be loaded — usually because a new version was
 * deployed while the tab was open — the page reloads once to get the new files; a second failure is shown.
 * @param {() => Promise<Record<string, import('react').ComponentType>>} load  e.g. () => import('../features/x/XPage.jsx')
 * @param {string} name  e.g. 'XPage'
 */
export function lazyPage(load, name) {
  return lazy(async () => {
    try {
      const module = await load();
      writeFlag(false);
      return { default: module[name] };
    } catch (error) {
      if (!readFlag()) {
        writeFlag(true);
        window.location.reload();
        return new Promise(() => {}); // the reload takes over
      }
      throw error;
    }
  });
}
