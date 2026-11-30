import { describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes } from 'react-router';
import { ApiError } from '../../services/apiClient.js';
import { AuthContext } from './authContext.js';
import { LoginPage } from './LoginPage.jsx';

function renderLogin(authOverrides = {}, initialPath = '/login') {
  const auth = {
    status: 'anonymous',
    me: null,
    sessionExpired: false,
    error: null,
    login: vi.fn(),
    logout: vi.fn(),
    refresh: vi.fn(),
    hasPermission: () => false,
    ...authOverrides,
  };
  render(
    <AuthContext.Provider value={auth}>
      <MemoryRouter initialEntries={[initialPath]}>
        <Routes>
          <Route path="/login" element={<LoginPage />} />
          <Route path="/" element={<p>Home page</p>} />
          <Route path="/choose-app" element={<p>App chooser</p>} />
          <Route path="/me/profile" element={<p>Profile page</p>} />
        </Routes>
      </MemoryRouter>
    </AuthContext.Provider>,
  );
  return auth;
}

describe('LoginPage', () => {
  it('asks for both fields before calling the API', async () => {
    const auth = renderLogin();
    await userEvent.click(screen.getByRole('button', { name: 'Sign in' }));

    expect(screen.getByText('Enter your email address.')).toBeInTheDocument();
    expect(screen.getByText('Enter your password.')).toBeInTheDocument();
    expect(screen.getByLabelText('Email')).toHaveAttribute('aria-invalid', 'true');
    expect(auth.login).not.toHaveBeenCalled();
  });

  it('sends the email and password and shows the server error', async () => {
    const login = vi
      .fn()
      .mockRejectedValue(
        new ApiError({ status: 401, code: 'INVALID_CREDENTIALS', message: 'Email or password is incorrect.' }),
      );
    renderLogin({ login });

    await userEvent.type(screen.getByLabelText('Email'), '  sam@example.com ');
    await userEvent.type(screen.getByLabelText('Password'), 'not-right');
    await userEvent.click(screen.getByRole('button', { name: 'Sign in' }));

    expect(login).toHaveBeenCalledWith('sam@example.com', 'not-right');
    expect(await screen.findByRole('alert')).toHaveTextContent('Email or password is incorrect.');
    expect(screen.getByLabelText('Password')).toHaveValue('');
  });

  it('tells the user when their session has ended', () => {
    renderLogin({ sessionExpired: true });
    expect(screen.getByText('Your session has ended. Please sign in again.')).toBeInTheDocument();
  });

  it('sends a signed-in user to the page they asked for, but never to another site', () => {
    renderLogin({ status: 'authenticated' }, '/login?next=%2Fme%2Fprofile');
    expect(screen.getByText('Profile page')).toBeInTheDocument();
  });

  it('ignores an unsafe redirect target (goes to the app chooser, as with no target)', () => {
    renderLogin({ status: 'authenticated' }, '/login?next=%2F%2Fevil.example');
    expect(screen.getByText('App chooser')).toBeInTheDocument();
  });
});
