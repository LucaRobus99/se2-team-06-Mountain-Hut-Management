import { beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes } from 'react-router';
import PasswordRecoveryPage from '../../../src/pages/PasswordRecoveryPage.jsx';
import { useAuth } from '../../../src/auth/AuthContext.jsx';
import { changeMyPassword, requestPasswordReset, resetPassword } from '../../../src/api/auth.js';

vi.mock('../../../src/auth/AuthContext.jsx', () => ({ useAuth: vi.fn() }));
vi.mock('../../../src/api/auth.js', () => ({
  changeMyPassword: vi.fn(),
  requestPasswordReset: vi.fn(),
  resetPassword: vi.fn(),
}));

const refreshUser = vi.fn();
const signOut = vi.fn();

beforeEach(() => {
  vi.resetAllMocks();
  refreshUser.mockResolvedValue(undefined);
  signOut.mockResolvedValue(undefined);
  useAuth.mockReturnValue({ user: null, loadingAuth: false, refreshUser, signOut });
});

function show(mode, path) {
  return render(
    <MemoryRouter initialEntries={[path]}>
      <Routes>
        <Route path="/forgot-password" element={<PasswordRecoveryPage mode={mode} />} />
        <Route path="/reset-password" element={<PasswordRecoveryPage mode={mode} />} />
        <Route path="/change-password" element={<PasswordRecoveryPage mode={mode} />} />
        <Route path="/login" element={<h1>Login destination</h1>} />
        <Route path="/my-bookings" element={<h1>My bookings destination</h1>} />
        <Route path="/staff" element={<h1>Staff destination</h1>} />
      </Routes>
    </MemoryRouter>
  );
}

describe('MH-07 password pages', () => {
  it('shows loading status while loadingAuth is true and redirects unauthenticated first-mode users', () => {
    useAuth.mockReturnValue({ user: null, loadingAuth: true, refreshUser, signOut });
    const { unmount } = show('first', '/change-password');
    expect(screen.getByRole('status')).toHaveTextContent('Loading…');
    unmount();

    useAuth.mockReturnValue({ user: null, loadingAuth: false, refreshUser, signOut });
    show('first', '/change-password');
    expect(screen.getByRole('heading', { name: 'Login destination' })).toBeInTheDocument();
  });

  it('redirects already-updated users away from first mode to role destination', () => {
    useAuth.mockReturnValue({
      user: { role: 'hiker', passwordChangeRequired: false },
      loadingAuth: false,
      refreshUser,
      signOut,
    });
    const { unmount } = show('first', '/change-password');
    expect(screen.getByRole('heading', { name: 'My bookings destination' })).toBeInTheDocument();
    unmount();

    useAuth.mockReturnValue({
      user: { role: 'warden', passwordChangeRequired: false },
      loadingAuth: false,
      refreshUser,
      signOut,
    });
    show('first', '/change-password');
    expect(screen.getByRole('heading', { name: 'Staff destination' })).toBeInTheDocument();
  });

  it('requests a recovery email, validates invalid email, and handles request errors', async () => {
    requestPasswordReset
      .mockRejectedValueOnce(new Error('Mail service down'))
      .mockRejectedValueOnce({})
      .mockResolvedValueOnce(undefined);

    const user = userEvent.setup();
    show('forgot', '/forgot-password');

    await user.type(screen.getByLabelText('Email'), 'invalid-email');
    await user.click(screen.getByRole('button', { name: 'Send reset link' }));
    expect(screen.getByRole('alert')).toHaveTextContent('Enter a valid email address.');
    expect(requestPasswordReset).not.toHaveBeenCalled();

    await user.clear(screen.getByLabelText('Email'));
    await user.type(screen.getByLabelText('Email'), 'guest@example.test');
    await user.click(screen.getByRole('button', { name: 'Send reset link' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Mail service down');

    await user.click(screen.getByRole('button', { name: 'Send reset link' }));
    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Unable to complete the request. Please try again.'
    );

    await user.click(screen.getByRole('button', { name: 'Send reset link' }));
    expect(await screen.findByRole('status')).toHaveTextContent('If an account exists');
    expect(requestPasswordReset).toHaveBeenLastCalledWith('guest@example.test');
  });

  it('handles missing reset token, password length/mismatch errors, and reset API errors', async () => {
    const user = userEvent.setup();
    const { unmount } = show('reset', '/reset-password');
    expect(screen.getByRole('alert')).toHaveTextContent(
      'This reset link is missing or invalid. Request a new one.'
    );
    expect(screen.getByRole('link', { name: 'Request a new link' })).toHaveAttribute(
      'href',
      '/forgot-password'
    );
    unmount();

    resetPassword.mockRejectedValueOnce(new Error('Token expired')).mockResolvedValueOnce(undefined);
    show('reset', '/reset-password?token=example-token');

    await user.type(screen.getByLabelText('New password', { exact: true }), 'short');
    await user.type(screen.getByLabelText('Confirm new password'), 'short');
    await user.click(screen.getByRole('button', { name: 'Set new password' }));
    expect(screen.getByRole('alert')).toHaveTextContent(/8–128 characters/i);

    await user.clear(screen.getByLabelText('New password', { exact: true }));
    await user.clear(screen.getByLabelText('Confirm new password'));
    await user.type(screen.getByLabelText('New password', { exact: true }), 'NewPassword123');
    await user.type(screen.getByLabelText('Confirm new password'), 'DifferentPassword');
    await user.click(screen.getByRole('button', { name: 'Set new password' }));
    expect(screen.getByRole('alert')).toHaveTextContent(/passwords match/i);
    expect(resetPassword).not.toHaveBeenCalled();

    await user.clear(screen.getByLabelText('Confirm new password'));
    await user.type(screen.getByLabelText('Confirm new password'), 'NewPassword123');
    await user.click(screen.getByRole('button', { name: 'Set new password' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Token expired');

    await user.click(screen.getByRole('button', { name: 'Set new password' }));
    expect(await screen.findByText('Login destination')).toBeInTheDocument();
    expect(resetPassword).toHaveBeenLastCalledWith('example-token', 'NewPassword123');
  });

  it('replaces an initial password for hiker and staff, validates temporary password, and handles sign out', async () => {
    const user = userEvent.setup();
    useAuth.mockReturnValue({
      user: { role: 'hiker', passwordChangeRequired: true },
      loadingAuth: false,
      refreshUser,
      signOut,
    });
    changeMyPassword.mockResolvedValueOnce(undefined);

    const { unmount } = show('first', '/change-password');

    // Same password as temporary triggers validation error
    await user.type(screen.getByLabelText('Temporary password'), 'NewPassword123');
    await user.type(screen.getByLabelText('New password', { exact: true }), 'NewPassword123');
    await user.type(screen.getByLabelText('Confirm new password'), 'NewPassword123');
    await user.click(screen.getByRole('button', { name: 'Set new password' }));
    expect(screen.getByRole('alert')).toHaveTextContent(
      'Enter your temporary password and choose a different new password.'
    );
    expect(changeMyPassword).not.toHaveBeenCalled();

    await user.clear(screen.getByLabelText('Temporary password'));
    await user.type(screen.getByLabelText('Temporary password'), 'temporary-test');
    await user.click(screen.getByRole('button', { name: 'Set new password' }));
    expect(await screen.findByText('My bookings destination')).toBeInTheDocument();
    expect(changeMyPassword).toHaveBeenCalledWith({
      currentPassword: 'temporary-test',
      newPassword: 'NewPassword123',
    });
    await waitFor(() => expect(refreshUser).toHaveBeenCalledOnce());
    unmount();

    // Staff user redirects to /staff and sign out button works or reports error
    signOut.mockRejectedValueOnce(new Error('Sign out failed')).mockResolvedValueOnce(undefined);
    useAuth.mockReturnValue({
      user: { role: 'employee', passwordChangeRequired: true },
      loadingAuth: false,
      refreshUser,
      signOut,
    });
    changeMyPassword.mockResolvedValueOnce(undefined);
    show('first', '/change-password');

    await user.click(screen.getByRole('button', { name: 'Sign out' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Sign out failed');

    await user.click(screen.getByRole('button', { name: 'Sign out' }));
    expect(await screen.findByText('Login destination')).toBeInTheDocument();
  });
});
