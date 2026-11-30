/**
 * The app chooser's "Open my last choice next time" (Stage 17B), remembered in this browser only. Storage can be
 * blocked (private window): then nothing is remembered and the chooser simply shows again.
 */
const KEY = 'olivepulse.appRemembered';

/** @returns {'tasks' | 'hrms' | null} the app to open without asking, if the person ticked the box */
export function rememberedApp() {
  try {
    const value = window.localStorage.getItem(KEY);
    return value === 'tasks' || value === 'hrms' ? value : null;
  } catch {
    return null;
  }
}

/** @param {'tasks' | 'hrms' | null} app  null forgets the choice */
export function setRememberedApp(app) {
  try {
    if (app) window.localStorage.setItem(KEY, app);
    else window.localStorage.removeItem(KEY);
  } catch {
    // Not remembered in this browser; the chooser shows again next time.
  }
}

/** Where each app starts. Tasks starts on Home (its work boards); HRMS on its home page. */
export const APP_START = { tasks: '/', hrms: '/hrms' };
