import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router';
import LoginPage from '../../../src/pages/LoginPage.jsx';
import { useAuth } from '../../../src/auth/AuthContext.jsx';
import { getPendingBooking } from '../../../src/utils/pendingBooking.js';

vi.mock('../../../src/auth/AuthContext.jsx', () => ({
  useAuth: vi.fn(),
}));

vi.mock('../../../src/utils/pendingBooking.js', () => ({
  getPendingBooking: vi.fn(() => null),
}));

function LocationStateProbe({ label }) {
  const location = useLocation();
  return (
    <div>
      <span>{label}</span>
      <pre data-testid="location-state">{JSON.stringify(location.state)}</pre>
    </div>
  );
}

describe('LoginPage Component Integration Tests', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    getPendingBooking.mockReturnValue(null);
  });

  it('should render login form inputs, forgot password link, and initial headings', () => {
    useAuth.mockReturnValue({ user: null, loadingAuth: false, signIn: vi.fn() });

    render(
      <MemoryRouter>
        <LoginPage />
      </MemoryRouter>
    );

    expect(screen.getByRole('heading', { level: 1, name: /welcome back/i })).toBeInTheDocument();
    expect(screen.getByLabelText(/email/i)).toBeInTheDocument();
    expect(screen.getByLabelText(/password/i, { selector: 'input' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /forgot your password\?/i })).toHaveAttribute(
      'href',
      '/forgot-password'
    );
    expect(screen.getByRole('button', { name: /^log in$/i })).toBeInTheDocument();
  });

  it('should show error messages if fields are left empty on submit', async () => {
    useAuth.mockReturnValue({ user: null, loadingAuth: false, signIn: vi.fn() });
    const user = userEvent.setup();

    render(
      <MemoryRouter>
        <LoginPage />
      </MemoryRouter>
    );

    await user.click(screen.getByRole('button', { name: /^log in$/i }));

    expect(await screen.findByText(/enter your email address/i)).toBeInTheDocument();
    expect(screen.getByText(/enter your password/i)).toBeInTheDocument();
  });

  it('should call signIn and handle successful authentication', async () => {
    const mockSignIn = vi.fn().mockResolvedValueOnce();
    useAuth.mockReturnValue({ user: null, loadingAuth: false, signIn: mockSignIn });
    const user = userEvent.setup();

    render(
      <MemoryRouter>
        <LoginPage />
      </MemoryRouter>
    );

    await user.type(screen.getByLabelText(/email/i), 'mario@hiker.com');
    await user.type(screen.getByLabelText(/password/i, { selector: 'input' }), 'password123');
    await user.click(screen.getByRole('button', { name: /^log in$/i }));

    expect(mockSignIn).toHaveBeenCalledWith({
      email: 'mario@hiker.com',
      password: 'password123',
    });
  });

  it('should display error message when signIn throws a general error', async () => {
    const mockSignIn = vi.fn().mockRejectedValueOnce(new Error('Unable to sign in. Please try again.'));
    useAuth.mockReturnValue({ user: null, loadingAuth: false, signIn: mockSignIn });
    const user = userEvent.setup();

    render(
      <MemoryRouter>
        <LoginPage />
      </MemoryRouter>
    );

    await user.type(screen.getByLabelText(/email/i), 'wrong@hiker.com');
    await user.type(screen.getByLabelText(/password/i, { selector: 'input' }), 'wrongpass');
    await user.click(screen.getByRole('button', { name: /^log in$/i }));

    const errorAlert = await screen.findByRole('alert');
    expect(errorAlert).toHaveTextContent(/unable to sign in/i);
  });

  it('returns to a confirmed receipt after login when the session has expired', async () => {
    const mockSignIn = vi.fn().mockResolvedValue({ id: 1, role: 'hiker' });
    useAuth.mockReturnValue({ user: null, loadingAuth: false, signIn: mockSignIn });
    const user = userEvent.setup();

    render(
      <MemoryRouter initialEntries={[{ pathname: '/login', state: { from: '/book/confirmation/281' } }]}>
        <Routes>
          <Route path="/login" element={<LoginPage />} />
          <Route path="/book/confirmation/:bookingId" element={<div>Confirmed receipt</div>} />
        </Routes>
      </MemoryRouter>
    );

    await user.type(screen.getByLabelText(/email/i), 'mario@hiker.com');
    await user.type(screen.getByLabelText(/password/i, { selector: 'input' }), 'password123');
    await user.click(screen.getByRole('button', { name: /^log in$/i }));

    expect(await screen.findByText('Confirmed receipt')).toBeInTheDocument();
  });

  it('validates invalid email format on blur and submit, and toggles password visibility', async () => {
    useAuth.mockReturnValue({ user: null, loadingAuth: false, signIn: vi.fn() });
    const user = userEvent.setup();

    render(
      <MemoryRouter>
        <LoginPage />
      </MemoryRouter>
    );

    const emailInput = screen.getByLabelText(/email/i);
    const passwordInput = screen.getByLabelText(/^password$/i);

    await user.type(emailInput, 'not-an-email');
    fireEvent.blur(emailInput);
    expect(await screen.findByText(/enter a valid email address/i)).toBeInTheDocument();

    await user.type(emailInput, '@example.com');
    expect(screen.queryByText(/enter a valid email address/i)).not.toBeInTheDocument();

    const toggleBtn = screen.getByRole('button', { name: /show password/i });
    expect(passwordInput).toHaveAttribute('type', 'password');
    await user.click(toggleBtn);
    expect(passwordInput).toHaveAttribute('type', 'text');
    expect(screen.getByRole('button', { name: /hide password/i })).toBeInTheDocument();
  });

  it('handles INVALID_CREDENTIALS and VALIDATION_ERROR details from signIn', async () => {
    const credError = new Error('Bad creds');
    credError.code = 'INVALID_CREDENTIALS';

    const fieldValError = new Error('Validation failed');
    fieldValError.code = 'VALIDATION_ERROR';
    fieldValError.details = [{ field: 'email', message: 'Email blocked' }];

    const genericValError = new Error('Server validation error');
    genericValError.code = 'VALIDATION_ERROR';
    genericValError.details = [{ field: 'other', message: 'Ignored' }];

    const mockSignIn = vi
      .fn()
      .mockRejectedValueOnce(credError)
      .mockRejectedValueOnce(fieldValError)
      .mockRejectedValueOnce(genericValError)
      .mockRejectedValueOnce({});

    useAuth.mockReturnValue({ user: null, loadingAuth: false, signIn: mockSignIn });
    const user = userEvent.setup();

    render(
      <MemoryRouter>
        <LoginPage />
      </MemoryRouter>
    );

    const emailInput = screen.getByLabelText(/email/i);
    const passwordInput = screen.getByLabelText(/^password$/i);
    const submitBtn = screen.getByRole('button', { name: /^log in$/i });

    await user.type(emailInput, 'mario@hiker.com');
    await user.type(passwordInput, 'wrong');
    await user.click(submitBtn);
    expect(await screen.findByText(/email or password is incorrect/i)).toBeInTheDocument();

    await user.click(submitBtn);
    expect(await screen.findByText(/email blocked/i)).toBeInTheDocument();

    await user.click(submitBtn);
    expect(await screen.findByRole('alert')).toHaveTextContent(/server validation error/i);

    await user.click(submitBtn);
    expect(await screen.findByRole('alert')).toHaveTextContent(/unable to sign in\. please try again\./i);
  });

  it('redirects staff to /staff, redirects passwordChangeRequired to /change-password, and shows notice', async () => {
    const mockSignIn = vi
      .fn()
      .mockResolvedValueOnce({ id: 9, role: 'warden' })
      .mockResolvedValueOnce({ id: 10, role: 'hiker', passwordChangeRequired: true });
    useAuth.mockReturnValue({ user: null, loadingAuth: false, signIn: mockSignIn });
    const user = userEvent.setup();

    render(
      <MemoryRouter
        initialEntries={[{ pathname: '/login', state: { from: '/book', notice: 'Custom notice' } }]}
      >
        <Routes>
          <Route path="/login" element={<LoginPage />} />
          <Route path="/staff" element={<div>Staff Dashboard</div>} />
          <Route path="/change-password" element={<div>Change Password Page</div>} />
        </Routes>
      </MemoryRouter>
    );

    expect(screen.getByText(/to book a table, please log in or create an account/i)).toBeInTheDocument();

    await user.type(screen.getByLabelText(/email/i), 'warden@hut.test');
    await user.type(screen.getByLabelText(/^password$/i), 'secret');
    await user.click(screen.getByRole('button', { name: /^log in$/i }));
    expect(await screen.findByText('Staff Dashboard')).toBeInTheDocument();

    render(
      <MemoryRouter initialEntries={[{ pathname: '/login', state: { notice: 'Session reset' } }]}>
        <Routes>
          <Route path="/login" element={<LoginPage />} />
          <Route path="/change-password" element={<div>Change Password Page</div>} />
        </Routes>
      </MemoryRouter>
    );

    expect(screen.getByRole('status')).toHaveTextContent('Session reset');
    await user.type(screen.getByLabelText(/email/i), 'user@hut.test');
    await user.type(screen.getByLabelText(/^password$/i), 'temp123');
    await user.click(screen.getByRole('button', { name: /^log in$/i }));
    expect(await screen.findByText('Change Password Page')).toBeInTheDocument();
  });

  it('preserves pending booking draft on login redirect and register link', async () => {
    const draft = { slotId: 5, guests: 2 };
    getPendingBooking.mockReturnValue(draft);
    const mockSignIn = vi.fn().mockResolvedValue({ id: 3, role: 'hiker' });
    useAuth.mockReturnValue({ user: null, loadingAuth: false, signIn: mockSignIn });
    const user = userEvent.setup();

    render(
      <MemoryRouter initialEntries={[{ pathname: '/login', state: { bookingDraft: draft } }]}>
        <Routes>
          <Route path="/login" element={<LoginPage />} />
          <Route path="/book" element={<LocationStateProbe label="Booking Page" />} />
          <Route path="/register" element={<LocationStateProbe label="Register Page" />} />
        </Routes>
      </MemoryRouter>
    );

    expect(screen.getByText(/to book a table, please log in or create an account/i)).toBeInTheDocument();

    await user.click(screen.getByRole('link', { name: /create an account/i }));
    expect(await screen.findByText('Register Page')).toBeInTheDocument();
    expect(screen.getByTestId('location-state')).toHaveTextContent(
      JSON.stringify({ bookingDraft: draft, from: '/book' })
    );
  });

  it('redirects already authenticated user and shows loading spinner while loadingAuth is true', async () => {
    const tree = () => (
      <MemoryRouter initialEntries={[{ pathname: '/login', state: { from: '/book' } }]}>
        <Routes>
          <Route path="/login" element={<LoginPage />} />
          <Route path="/availability" element={<div>Availability Route</div>} />
        </Routes>
      </MemoryRouter>
    );

    useAuth.mockReturnValue({ user: null, loadingAuth: true, signIn: vi.fn() });
    const { rerender } = render(tree());
    expect(screen.getByRole('button', { name: /signing in/i })).toBeDisabled();
    expect(screen.getByLabelText(/email/i)).toBeDisabled();
    expect(screen.getByLabelText(/^password$/i)).toBeDisabled();
    expect(screen.queryByText('Availability Route')).not.toBeInTheDocument();

    useAuth.mockReturnValue({ user: { id: 1, role: 'hiker' }, loadingAuth: false, signIn: vi.fn() });
    rerender(tree());
    expect(await screen.findByText('Availability Route')).toBeInTheDocument();
  });
});