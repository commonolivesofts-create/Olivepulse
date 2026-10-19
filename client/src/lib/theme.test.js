import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { createElement } from 'react';
import { ThemeToggle } from '../components/layout/ThemeToggle.jsx';
import { THEME_KEY, currentTheme, followThemeChanges, setTheme, storedTheme, systemTheme } from './theme.js';

// jsdom has no matchMedia: a fake system setting that tests can change.
let systemDark = false;
const mediaListeners = new Set();
function fakeMatchMedia() {
  return {
    get matches() {
      return systemDark;
    },
    addEventListener: (_type, listener) => mediaListeners.add(listener),
    removeEventListener: (_type, listener) => mediaListeners.delete(listener),
  };
}
const changeSystem = (dark) => {
  systemDark = dark;
  mediaListeners.forEach((listener) => listener());
};

beforeEach(() => {
  systemDark = false;
  window.matchMedia = vi.fn(fakeMatchMedia);
  window.localStorage.clear();
  document.documentElement.dataset.theme = 'light';
  // requestAnimationFrame runs at once, so the "switching" flag is removed within the test.
  vi.spyOn(window, 'requestAnimationFrame').mockImplementation((callback) => {
    callback();
    return 0;
  });
});

let stopFollowing;
beforeEach(() => {
  stopFollowing = followThemeChanges();
});

afterEach(() => {
  stopFollowing();
  vi.restoreAllMocks();
});

describe('theme', () => {
  it('has no saved choice at first and ignores unknown values', () => {
    expect(storedTheme()).toBeNull();
    window.localStorage.setItem(THEME_KEY, 'purple');
    expect(storedTheme()).toBeNull();
  });

  it('follows the system setting', () => {
    expect(systemTheme()).toBe('light');
    systemDark = true;
    expect(systemTheme()).toBe('dark');
  });

  it('shows and remembers the chosen theme', () => {
    setTheme('dark');
    expect(currentTheme()).toBe('dark');
    expect(document.documentElement.style.colorScheme).toBe('dark');
    expect(window.localStorage.getItem(THEME_KEY)).toBe('dark');
    expect(document.documentElement.dataset.themeSwitching).toBeUndefined();
  });

  it('still switches when storage is blocked', () => {
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new Error('blocked');
    });
    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
      throw new Error('blocked');
    });
    setTheme('dark');
    expect(currentTheme()).toBe('dark');
    expect(storedTheme()).toBeNull();
  });

  it('follows a system change only while the person has not chosen', () => {
    changeSystem(true);
    expect(currentTheme()).toBe('dark');
    setTheme('light');
    changeSystem(true);
    expect(currentTheme()).toBe('light');
    stopFollowing();
    expect(mediaListeners.size).toBe(0);
  });
});

describe('ThemeToggle', () => {
  it('switches the theme and its own label', async () => {
    render(createElement(ThemeToggle));
    await userEvent.click(screen.getByRole('button', { name: 'Switch to dark theme' }));
    expect(currentTheme()).toBe('dark');
    expect(screen.getByRole('button', { name: 'Switch to light theme' })).toBeInTheDocument();
  });

  it('updates when the system setting changes', () => {
    render(createElement(ThemeToggle));
    act(() => changeSystem(true));
    expect(screen.getByRole('button', { name: 'Switch to light theme' })).toBeInTheDocument();
  });
});
