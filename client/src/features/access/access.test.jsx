import { afterEach, describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { Checkbox } from '../../components/ui/Checkbox.jsx';
import { actionLabel, actionTone, describeChanges } from '../audit/auditFormat.js';
import { clearReauthToken, confirmPassword, getValidReauthToken } from '../auth/reauthStore.js';

describe('Checkbox', () => {
  it('toggles and announces a locked reason', async () => {
    const onChange = vi.fn();
    render(
      <>
        <Checkbox checked={false} onChange={onChange} label="Manager: create employees" hideLabel />
        <Checkbox checked locked lockedReason="Admin only" label="Manager: view audit log" hideLabel />
      </>,
    );
    await userEvent.click(screen.getByRole('checkbox', { name: 'Manager: create employees' }));
    expect(onChange).toHaveBeenCalledWith(true);

    const locked = screen.getByRole('checkbox', { name: /view audit log \(on, Admin only\)/ });
    expect(locked).toBeDisabled();
  });
});

describe('audit formatting', () => {
  it('names actions and colours failures and security changes', () => {
    expect(actionLabel('ROLE_CHANGED')).toBe('Role changed');
    expect(actionLabel('SOMETHING_NEW')).toBe('Something new');
    expect(actionTone('LOGIN_FAILED')).toBe('danger');
    expect(actionTone('ROLE_PERMISSIONS_CHANGED')).toBe('warning');
    expect(actionTone('LOGIN_SUCCEEDED')).toBe('neutral');
  });

  it('lists changed fields with old and new values', () => {
    expect(
      describeChanges({
        oldValue: { jobTitle: 'Analyst', phone: null },
        newValue: { jobTitle: 'Lead', phone: '+92 1' },
      }),
    ).toEqual([
      { field: 'Job title', from: 'Analyst', to: 'Lead' },
      { field: 'Phone', from: '—', to: '+92 1' },
    ]);
    expect(describeChanges({ oldValue: null, newValue: { reason: 'WRONG_PASSWORD' } })).toEqual([
      { field: 'Reason', from: null, to: 'WRONG_PASSWORD' },
    ]);
  });
});

describe('password confirmation token (D-15)', () => {
  afterEach(() => {
    clearReauthToken();
    vi.unstubAllGlobals();
  });

  const respond = (data) =>
    vi.fn(async () => ({
      status: 200,
      headers: new Headers({ 'content-type': 'application/json' }),
      json: async () => ({ success: true, data }),
    }));

  it('keeps the token in memory until shortly before it expires', async () => {
    document.cookie = 'op_csrf=test-token';
    vi.stubGlobal('fetch', respond({ reauthToken: 'abc', expiresAt: new Date(Date.now() + 15 * 60000).toISOString() }));
    await confirmPassword('secret');
    expect(getValidReauthToken()).toBe('abc');
    clearReauthToken();
    expect(getValidReauthToken()).toBeNull();
  });

  it('treats an almost-expired token as missing', async () => {
    vi.stubGlobal('fetch', respond({ reauthToken: 'old', expiresAt: new Date(Date.now() + 10000).toISOString() }));
    await confirmPassword('secret');
    expect(getValidReauthToken()).toBeNull();
  });
});
