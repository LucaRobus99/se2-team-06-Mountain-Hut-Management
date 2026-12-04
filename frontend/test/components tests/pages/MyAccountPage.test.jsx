import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, waitFor, fireEvent } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router';

vi.mock('../../../src/assets/edelweiss-my-account.jpg', () => ({ default: 'mocked-hero' }));
vi.mock('../../../src/assets/edelweiss-terrace.jpg', () => ({ default: 'mocked-avatar' }));

import MyAccountPage from '../../../src/pages/MyAccountPage.jsx';
import { useAuth } from '../../../src/auth/AuthContext.jsx';
import { updateMyProfile, changeMyPassword, uploadMyAvatar, removeMyAvatar } from '../../../src/api/auth.js';
import { prepareAvatar } from '../../../src/utils/avatar.js';

vi.mock('../../../src/auth/AuthContext.jsx', () => ({
  useAuth: vi.fn(),
}));

vi.mock('../../../src/api/auth.js', () => ({
  updateMyProfile: vi.fn(),
  changeMyPassword: vi.fn(),
  uploadMyAvatar: vi.fn(),
  removeMyAvatar: vi.fn(),
}));

vi.mock('../../../src/utils/avatar.js', () => ({
  prepareAvatar: vi.fn(),
}));

describe('MyAccountPage Component Integration & Coverage Tests', () => {
  const mockRefreshUser = vi.fn();
  const mockUser = {
    displayName: 'Mario Rossi',
    email: 'mario.rossi@example.com',
    phone: '+393331234567',
    notes: 'Some notes',
    emergencyContact: 'Emergency Contact Person',
    role: 'hiker',
    avatarUrl: null,
  };

  beforeEach(() => {
    vi.clearAllMocks();
    useAuth.mockReturnValue({
      user: mockUser,
      refreshUser: mockRefreshUser,
    });
  });

  it('renders personal information by default with user details', () => {
    render(
      <MemoryRouter>
        <MyAccountPage />
      </MemoryRouter>
    );

    expect(screen.getByRole('heading', { level: 1, name: /my account/i })).toBeInTheDocument();
    expect(screen.getByText('Mario Rossi')).toBeInTheDocument();
    expect(screen.getAllByText('mario.rossi@example.com')[0]).toBeInTheDocument();
    expect(screen.getByText('+393331234567')).toBeInTheDocument();
    expect(screen.getByText('Some notes')).toBeInTheDocument();
    expect(screen.getByText('Emergency Contact Person')).toBeInTheDocument();
  });

  it('allows switching between personal and security tabs', async () => {
    const user = userEvent.setup();
    render(
      <MemoryRouter>
        <MyAccountPage />
      </MemoryRouter>
    );

    await user.click(screen.getByRole('button', { name: /security/i }));
    expect(screen.getByRole('heading', { name: /change your password/i })).toBeInTheDocument();
    expect(screen.getByLabelText(/current password/i)).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: /personal information/i }));
    expect(screen.getAllByText('mario.rossi@example.com')[0]).toBeInTheDocument();
  });

  it('allows editing personal information, canceling edit mode, and successfully saving changes', async () => {
    updateMyProfile.mockResolvedValueOnce({ user: { ...mockUser, displayName: 'Mario Updated' } });
    const user = userEvent.setup();

    render(
      <MemoryRouter>
        <MyAccountPage />
      </MemoryRouter>
    );

    await user.click(screen.getByRole('button', { name: /edit personal information/i }));
    const nameInput = screen.getByLabelText(/^name/i);
    expect(nameInput).toHaveValue('Mario Rossi');

    await user.click(screen.getByRole('button', { name: /cancel/i }));
    expect(screen.queryByLabelText(/^name/i)).not.toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: /edit personal information/i }));
    const reopenedNameInput = screen.getByLabelText(/^name/i);
    await user.clear(reopenedNameInput);
    await user.type(reopenedNameInput, 'Mario Updated');

    await user.click(screen.getByRole('button', { name: /save changes/i }));

    await waitFor(() => {
      expect(updateMyProfile).toHaveBeenCalledWith({
        name: 'Mario Updated',
        phone: '+393331234567',
        notes: 'Some notes',
        emergencyContact: 'Emergency Contact Person',
      });
      expect(mockRefreshUser).toHaveBeenCalledTimes(1);
    });

    expect(await screen.findByText('Your personal information was updated.')).toBeInTheDocument();
  });

  it('validates profile inputs and shows error when name, phone, notes, or emergencyContact are invalid', async () => {
    render(
      <MemoryRouter>
        <MyAccountPage />
      </MemoryRouter>
    );

    fireEvent.click(screen.getByRole('button', { name: /edit personal information/i }));

    const nameInput = screen.getByLabelText(/^name/i);
    const phoneInput = screen.getByLabelText(/phone number/i);
    const notesInput = screen.getByLabelText(/^notes/i);
    const emergencyInput = screen.getByLabelText(/emergency contact/i);
    const form = nameInput.closest('form');

    fireEvent.change(nameInput, { target: { value: '   ' } });
    fireEvent.submit(form);
    expect(await screen.findByText('Please enter a name of up to 100 characters.')).toBeInTheDocument();

    fireEvent.change(nameInput, { target: { value: 'a'.repeat(101) } });
    fireEvent.submit(form);
    expect(await screen.findByText('Please enter a name of up to 100 characters.')).toBeInTheDocument();

    fireEvent.change(nameInput, { target: { value: 'Mario Rossi' } });
    fireEvent.change(phoneInput, { target: { value: '123' } });
    fireEvent.submit(form);
    expect(await screen.findByText('Enter a valid mobile number (at least 6 digits).')).toBeInTheDocument();

    fireEvent.change(phoneInput, { target: { value: '+39' + '1'.repeat(30) } });
    fireEvent.submit(form);
    expect(await screen.findByText('Enter a valid mobile number (at least 6 digits).')).toBeInTheDocument();

    fireEvent.change(phoneInput, { target: { value: '+393331234567' } });
    fireEvent.change(notesInput, { target: { value: 'n'.repeat(1001) } });
    fireEvent.submit(form);
    expect(
      await screen.findByText('Notes must be under 1000 characters and emergency contact under 200.')
    ).toBeInTheDocument();

    fireEvent.change(notesInput, { target: { value: 'Valid notes' } });
    fireEvent.change(emergencyInput, { target: { value: 'e'.repeat(201) } });
    fireEvent.submit(form);
    expect(
      await screen.findByText('Notes must be under 1000 characters and emergency contact under 200.')
    ).toBeInTheDocument();
  });

  it('handles API failure gracefully when updating profile (status 401 and default fallback)', async () => {
    updateMyProfile
      .mockRejectedValueOnce(Object.assign(new Error('Unauthorized'), { status: 401 }))
      .mockRejectedValueOnce({});

    render(
      <MemoryRouter>
        <MyAccountPage />
      </MemoryRouter>
    );

    fireEvent.click(screen.getByRole('button', { name: /edit personal information/i }));
    const form = screen.getByLabelText(/^name/i).closest('form');
    fireEvent.submit(form);

    expect(await screen.findByText('Your session has expired. Please log in again.')).toBeInTheDocument();

    fireEvent.submit(form);
    expect(await screen.findByText('Could not save your changes.')).toBeInTheDocument();
  });

  it('successfully changes password and resets form fields', async () => {
    changeMyPassword.mockResolvedValueOnce({});
    const user = userEvent.setup();

    render(
      <MemoryRouter>
        <MyAccountPage />
      </MemoryRouter>
    );

    await user.click(screen.getByRole('button', { name: /security/i }));

    const currentInput = screen.getByLabelText(/current password/i);
    const newInput = screen.getByLabelText(/^new password/i);
    const confirmInput = screen.getByLabelText(/confirm new password/i);

    await user.type(currentInput, 'OldPassword123');
    await user.type(newInput, 'NewPassword123!');
    await user.type(confirmInput, 'NewPassword123!');

    await user.click(screen.getByRole('button', { name: /^change password$/i }));

    await waitFor(() => {
      expect(changeMyPassword).toHaveBeenCalledWith({
        currentPassword: 'OldPassword123',
        newPassword: 'NewPassword123!',
      });
    });

    expect(await screen.findByText('Your password was changed.')).toBeInTheDocument();
    expect(currentInput).toHaveValue('');
    expect(newInput).toHaveValue('');
    expect(confirmInput).toHaveValue('');
  });

  it('shows validation errors for password length and mismatch or missing current password', async () => {
    render(
      <MemoryRouter>
        <MyAccountPage />
      </MemoryRouter>
    );

    fireEvent.click(screen.getByRole('button', { name: /security/i }));
    const currentInput = screen.getByLabelText(/current password/i);
    const newInput = screen.getByLabelText(/^new password/i);
    const confirmInput = screen.getByLabelText(/confirm new password/i);
    const form = currentInput.closest('form');

    fireEvent.submit(form);
    expect(await screen.findByText('Enter your current password.')).toBeInTheDocument();

    fireEvent.change(currentInput, { target: { value: 'OldPassword123' } });
    fireEvent.change(newInput, { target: { value: 'short' } });
    fireEvent.change(confirmInput, { target: { value: 'short' } });
    fireEvent.submit(form);
    expect(await screen.findByText('Your new password must be between 8 and 128 characters.')).toBeInTheDocument();

    const tooLong = 'a'.repeat(129);
    fireEvent.change(newInput, { target: { value: tooLong } });
    fireEvent.change(confirmInput, { target: { value: tooLong } });
    fireEvent.submit(form);
    expect(await screen.findByText('Your new password must be between 8 and 128 characters.')).toBeInTheDocument();

    fireEvent.change(newInput, { target: { value: 'ValidPassword123!' } });
    fireEvent.change(confirmInput, { target: { value: 'DifferentPassword123!' } });
    fireEvent.submit(form);
    expect(await screen.findByText('The new passwords do not match.')).toBeInTheDocument();
  });

  it('handles password change API failure', async () => {
    changeMyPassword.mockRejectedValueOnce(new Error('Incorrect current password'));
    const user = userEvent.setup();

    render(
      <MemoryRouter>
        <MyAccountPage />
      </MemoryRouter>
    );

    await user.click(screen.getByRole('button', { name: /security/i }));
    await user.type(screen.getByLabelText(/current password/i), 'WrongPass');
    await user.type(screen.getByLabelText(/^new password/i), 'NewPassword123!');
    await user.type(screen.getByLabelText(/confirm new password/i), 'NewPassword123!');

    await user.click(screen.getByRole('button', { name: /^change password$/i }));

    expect(await screen.findByText('Incorrect current password')).toBeInTheDocument();
  });

  it('allows uploading a new profile photo via the photo menu and triggers file input on Upload photo click', async () => {
    prepareAvatar.mockResolvedValueOnce('base64-image-data');
    uploadMyAvatar.mockResolvedValueOnce({});

    render(
      <MemoryRouter>
        <MyAccountPage />
      </MemoryRouter>
    );

    const fileInput = screen.getByLabelText(/choose profile photo/i);
    const clickSpy = vi.spyOn(fileInput, 'click');

    fireEvent.click(screen.getByRole('button', { name: /open profile photo options/i }));
    fireEvent.click(screen.getByRole('menuitem', { name: /upload photo/i }));
    expect(clickSpy).toHaveBeenCalledTimes(1);

    const file = new File(['dummy content'], 'avatar.png', { type: 'image/png' });
    fireEvent.change(fileInput, { target: { files: [file] } });

    await waitFor(() => {
      expect(prepareAvatar).toHaveBeenCalledWith(file);
      expect(uploadMyAvatar).toHaveBeenCalledWith('base64-image-data');
      expect(mockRefreshUser).toHaveBeenCalledTimes(1);
    });

    expect(await screen.findByText('Your profile photo was updated.')).toBeInTheDocument();
  });

  it('renders avatar image and allows removing profile photo when avatarUrl is present', async () => {
    useAuth.mockReturnValue({
      user: { ...mockUser, avatarUrl: 'https://example.com/avatar.png' },
      refreshUser: mockRefreshUser,
    });
    removeMyAvatar.mockResolvedValueOnce({});

    const { container } = render(
      <MemoryRouter>
        <MyAccountPage />
      </MemoryRouter>
    );

    const img = container.querySelector('.eh-account-portrait img');
    expect(img).toHaveAttribute('src', 'https://example.com/avatar.png');

    fireEvent.click(screen.getByRole('button', { name: /open profile photo options/i }));
    fireEvent.click(screen.getByRole('menuitem', { name: /change photo/i }));
    fireEvent.click(screen.getByRole('menuitem', { name: /remove photo/i }));

    await waitFor(() => {
      expect(removeMyAvatar).toHaveBeenCalledTimes(1);
      expect(mockRefreshUser).toHaveBeenCalledTimes(1);
    });

    expect(await screen.findByText('Your profile photo was removed.')).toBeInTheDocument();
  });

  it('should handle 404 or 405 error status when updating profile features', async () => {
    const error404 = Object.assign(new Error('Not Found'), { status: 404 });
    updateMyProfile.mockRejectedValueOnce(error404);

    render(
      <MemoryRouter>
        <MyAccountPage />
      </MemoryRouter>
    );

    fireEvent.click(screen.getByRole('button', { name: /edit personal information/i }));
    const form = screen.getByLabelText(/^name/i).closest('form');
    fireEvent.submit(form);

    expect(
      await screen.findByText(
        'Editing personal information is not available yet. The profile service still needs to be enabled.'
      )
    ).toBeInTheDocument();
  });

  it('should close the profile photo menu when pressing Escape or clicking outside', async () => {
    const user = userEvent.setup();
    render(
      <MemoryRouter>
        <MyAccountPage />
      </MemoryRouter>
    );

    const portraitBtn = screen.getByRole('button', { name: /open profile photo options/i });
    await user.click(portraitBtn);
    expect(screen.getByRole('menu', { name: /profile photo options/i })).toBeInTheDocument();

    await user.keyboard('{Escape}');
    expect(screen.queryByRole('menu', { name: /profile photo options/i })).not.toBeInTheDocument();
  });

  it('closes photo menu on outside mousedown and handles empty file input or avatar upload failure', async () => {
    uploadMyAvatar.mockRejectedValueOnce(Object.assign(new Error('Service off'), { status: 405 }));

    render(
      <MemoryRouter>
        <MyAccountPage />
      </MemoryRouter>
    );

    const portraitBtn = screen.getByRole('button', { name: /open profile photo options/i });
    fireEvent.click(portraitBtn);
    expect(screen.getByRole('menu', { name: /profile photo options/i })).toBeInTheDocument();

    fireEvent.mouseDown(document.body);
    expect(screen.queryByRole('menu', { name: /profile photo options/i })).not.toBeInTheDocument();

    const fileInput = screen.getByLabelText(/choose profile photo/i);
    fireEvent.change(fileInput, { target: { files: [] } });
    expect(prepareAvatar).not.toHaveBeenCalled();

    prepareAvatar.mockResolvedValueOnce('img-data');
    const file = new File(['x'], 'avatar.png', { type: 'image/png' });
    fireEvent.change(fileInput, { target: { files: [file] } });

    expect(
      await screen.findByText('Uploading your photo is not available yet. The profile service still needs to be enabled.')
    ).toBeInTheDocument();
  });

  it('validates blank optional fields send null and switches to security via card action button', async () => {
    updateMyProfile.mockResolvedValueOnce({});

    render(
      <MemoryRouter>
        <MyAccountPage />
      </MemoryRouter>
    );

    fireEvent.click(screen.getByRole('button', { name: /edit personal information/i }));
    const notesInput = screen.getByLabelText(/^notes/i);
    const emergencyInput = screen.getByLabelText(/emergency contact/i);
    const form = notesInput.closest('form');

    fireEvent.change(notesInput, { target: { value: '   ' } });
    fireEvent.change(emergencyInput, { target: { value: '' } });
    fireEvent.submit(form);

    await waitFor(() => {
      expect(updateMyProfile).toHaveBeenCalledWith({
        name: 'Mario Rossi',
        phone: '+393331234567',
        notes: null,
        emergencyContact: null,
      });
    });

    fireEvent.click(screen.getByRole('button', { name: /change password/i }));
    expect(screen.getByRole('heading', { name: /change your password/i })).toBeInTheDocument();
  });

  it('renders fallback values when user fields are missing and handles removePhoto failure', async () => {
    useAuth.mockReturnValue({
      user: { displayName: '', email: '', phone: '', notes: '', emergencyContact: '', avatarUrl: 'img.png' },
      refreshUser: mockRefreshUser,
    });
    removeMyAvatar.mockRejectedValueOnce(new Error('Remove failed'));

    render(
      <MemoryRouter>
        <MyAccountPage />
      </MemoryRouter>
    );

    expect(screen.getByText('Your account')).toBeInTheDocument();
    expect(screen.getAllByText('No email available').length).toBeGreaterThan(0);
    expect(screen.getAllByText('Not provided')).toHaveLength(4);

    fireEvent.click(screen.getByRole('button', { name: /open profile photo options/i }));
    fireEvent.click(screen.getByRole('menuitem', { name: /remove photo/i }));

    expect(await screen.findByText('Remove failed')).toBeInTheDocument();
  });
});