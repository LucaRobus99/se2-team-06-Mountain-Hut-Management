import { beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import StaffAccountPage from '../../../src/pages/StaffAccountPage.jsx';
import { useAuth } from '../../../src/auth/AuthContext.jsx';
import { changeMyPassword } from '../../../src/api/auth.js';

vi.mock('../../../src/auth/AuthContext.jsx', () => ({
  useAuth: vi.fn(),
}));

vi.mock('../../../src/api/auth.js', () => ({
  changeMyPassword: vi.fn(),
}));

const refreshUser = vi.fn();

beforeEach(() => {
  vi.resetAllMocks();
  refreshUser.mockResolvedValue(undefined);
  changeMyPassword.mockResolvedValue(undefined);
  useAuth.mockReturnValue({
    user: {
      displayName: 'Giulia Bianchi',
      email: 'giulia@edelweiss.test',
      role: 'warden',
    },
    refreshUser,
  });
});

describe('StaffAccountPage component tests', () => {
  it('renders staff profile details, initials, and warden role', () => {
    render(<StaffAccountPage />);

    expect(screen.getByRole('heading', { level: 1, name: /my account/i })).toBeInTheDocument();
    expect(screen.getByRole('heading', { level: 2, name: 'Giulia Bianchi' })).toBeInTheDocument();
    expect(screen.getByText('GB')).toBeInTheDocument();
    expect(screen.getByText('giulia@edelweiss.test')).toBeInTheDocument();

    const identity = screen.getByRole('region', { name: /account information/i });
    expect(identity).toHaveTextContent('Warden');
    expect(screen.getByLabelText('Current password')).toBeInTheDocument();
    expect(screen.getByLabelText('New password')).toBeInTheDocument();
    expect(screen.getByLabelText('Confirm new password')).toBeInTheDocument();
  });

  it('renders employee role and fallbacks when user fields are missing', () => {
    useAuth.mockReturnValue({
      user: { displayName: 'Marco', role: 'employee' },
      refreshUser,
    });

    const { unmount } = render(<StaffAccountPage />);
    expect(screen.getByRole('heading', { level: 2, name: 'Marco' })).toBeInTheDocument();
    expect(screen.getByText('M')).toBeInTheDocument();
    expect(screen.getByText('—')).toBeInTheDocument();
    expect(screen.getByRole('region', { name: /account information/i })).toHaveTextContent('Employee');
    unmount();

    useAuth.mockReturnValue({ user: null, refreshUser });
    render(<StaffAccountPage />);
    expect(screen.getByRole('heading', { level: 2, name: 'Staff member' })).toBeInTheDocument();
    expect(screen.getByText('ST')).toBeInTheDocument();
  });

  it('validates empty current password, password length, same password, and mismatch', async () => {
    const user = userEvent.setup();
    render(<StaffAccountPage />);

    const currentInput = screen.getByLabelText('Current password');
    const newInput = screen.getByLabelText('New password');
    const confirmInput = screen.getByLabelText('Confirm new password');
    const submitBtn = screen.getByRole('button', { name: 'Change password' });

    // Empty current password
    await user.click(submitBtn);
    expect(screen.getByRole('alert')).toHaveTextContent('Enter your current password.');
    expect(currentInput).toHaveAttribute('aria-describedby', 'staff-current-password-error');
    expect(currentInput).toHaveAttribute('aria-invalid', 'true');

    // New password too short
    await user.type(currentInput, 'OldPass123');
    await user.type(newInput, 'short7');
    await user.type(confirmInput, 'short7');
    await user.click(submitBtn);
    expect(screen.getByRole('alert')).toHaveTextContent('Use between 8 and 128 characters.');

    // New password identical to current
    await user.clear(newInput);
    await user.clear(confirmInput);
    await user.type(newInput, 'OldPass123');
    await user.type(confirmInput, 'OldPass123');
    await user.click(submitBtn);
    expect(screen.getByRole('alert')).toHaveTextContent('Choose a different new password.');

    // Passwords do not match
    await user.clear(newInput);
    await user.clear(confirmInput);
    await user.type(newInput, 'NewPass123');
    await user.type(confirmInput, 'OtherPass123');
    await user.click(submitBtn);
    expect(screen.getByRole('alert')).toHaveTextContent('The new passwords do not match.');

    expect(changeMyPassword).not.toHaveBeenCalled();
  });

  it('changes password, resets fields, refreshes user, and ignores refreshUser errors', async () => {
    refreshUser.mockRejectedValueOnce(new Error('Refresh failed'));
    const user = userEvent.setup();
    render(<StaffAccountPage />);

    const currentInput = screen.getByLabelText('Current password');
    const newInput = screen.getByLabelText('New password');
    const confirmInput = screen.getByLabelText('Confirm new password');

    await user.type(currentInput, 'OldPass123');
    await user.type(newInput, 'NewPass123');
    await user.type(confirmInput, 'NewPass123');
    await user.click(screen.getByRole('button', { name: 'Change password' }));

    expect(await screen.findByRole('status')).toHaveTextContent(
      'Your password was changed successfully.'
    );
    expect(changeMyPassword).toHaveBeenCalledWith({
      currentPassword: 'OldPass123',
      newPassword: 'NewPass123',
    });
    await waitFor(() => expect(refreshUser).toHaveBeenCalledOnce());

    expect(currentInput).toHaveValue('');
    expect(newInput).toHaveValue('');
    expect(confirmInput).toHaveValue('');
  });

  it('handles API errors and clears inputs with the Clear button', async () => {
    changeMyPassword
      .mockRejectedValueOnce(new Error('Current password is incorrect'))
      .mockRejectedValueOnce({});

    const user = userEvent.setup();
    render(<StaffAccountPage />);

    const currentInput = screen.getByLabelText('Current password');
    const newInput = screen.getByLabelText('New password');
    const confirmInput = screen.getByLabelText('Confirm new password');

    await user.type(currentInput, 'WrongPass123');
    await user.type(newInput, 'NewPass123');
    await user.type(confirmInput, 'NewPass123');
    await user.click(screen.getByRole('button', { name: 'Change password' }));

    expect(await screen.findByRole('alert')).toHaveTextContent('Current password is incorrect');

    // Fallback error message when error has no message
    await user.click(screen.getByRole('button', { name: 'Change password' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Unable to change your password.');

    // Clear button resets fields and hides alert
    await user.click(screen.getByRole('button', { name: 'Clear' }));
    expect(currentInput).toHaveValue('');
    expect(newInput).toHaveValue('');
    expect(confirmInput).toHaveValue('');
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });
});