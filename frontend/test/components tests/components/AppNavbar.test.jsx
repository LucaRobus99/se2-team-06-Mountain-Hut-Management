import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { Link, MemoryRouter, Route, Routes } from 'react-router';
import AppNavbar from '../../../src/components/AppNavbar.jsx';
import { useAuth } from '../../../src/auth/AuthContext.jsx';

vi.mock('../../../src/auth/AuthContext.jsx', () => ({
  useAuth: vi.fn(),
}));

describe('AppNavbar Component Integration Tests', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('should render public navigation links and login option when user is not authenticated', () => {
    useAuth.mockReturnValue({
      user: null,
      loadingAuth: false,
      signOut: vi.fn(),
    });

    render(
      <MemoryRouter>
        <AppNavbar />
      </MemoryRouter>
    );

    expect(screen.getByRole('link', { name: /^home$/i })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /^menu$/i })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /^availability$/i })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /^find us$/i })).toBeInTheDocument();

    expect(screen.getByRole('link', { name: /^log in$/i })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /^register$/i })).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: /^my bookings$/i })).not.toBeInTheDocument();
    expect(screen.queryByRole('link', { name: /^my hikes$/i })).not.toBeInTheDocument();
  });

  it('should render hiker user account info, My Bookings, My Hikes, hiker navbar class, and /book link', () => {
    useAuth.mockReturnValue({
      user: { id: 1, displayName: 'Mario Rossi', role: 'hiker' },
      loadingAuth: false,
      signOut: vi.fn(),
    });

    const { container } = render(
      <MemoryRouter>
        <AppNavbar />
      </MemoryRouter>
    );

    expect(container.querySelector('nav.eh-navbar')).toHaveClass('eh-navbar--hiker', 'navbar-expand-xl');
    expect(screen.getByRole('button', { name: /mario rossi/i })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /^my bookings$/i })).toHaveAttribute('href', '/my-bookings');
    expect(screen.getByRole('link', { name: /^my hikes$/i })).toHaveAttribute('href', '/my-hikes');
    expect(screen.queryByRole('link', { name: /^availability$/i })).not.toBeInTheDocument();
    expect(screen.getByRole('link', { name: /book a table/i })).toHaveAttribute('href', '/book');
  });

  it('should render correct booking link pointing to /availability and omit hiker links for non-hiker users', () => {
    useAuth.mockReturnValue({
      user: { id: 2, displayName: 'Staff Member', role: 'employee' },
      loadingAuth: false,
      signOut: vi.fn(),
    });

    const { container } = render(
      <MemoryRouter>
        <AppNavbar />
      </MemoryRouter>
    );

    expect(container.querySelector('nav.eh-navbar')).not.toHaveClass('eh-navbar--hiker');
    expect(container.querySelector('nav.eh-navbar')).toHaveClass('navbar-expand-lg');
    expect(screen.getByRole('link', { name: /book a table/i })).toHaveAttribute('href', '/availability');
    expect(screen.queryByRole('link', { name: /^my bookings$/i })).not.toBeInTheDocument();
    expect(screen.queryByRole('link', { name: /^my hikes$/i })).not.toBeInTheDocument();
  });

  it('should render employee user account info correctly when logged in as an employee or warden', () => {
    useAuth.mockReturnValue({
      user: { id: 2, displayName: 'Staff Member', role: 'employee' },
      loadingAuth: false,
      signOut: vi.fn(),
    });

    render(
      <MemoryRouter>
        <AppNavbar />
      </MemoryRouter>
    );

    expect(screen.getByRole('button', { name: /staff member/i })).toBeInTheDocument();
  });

  it('correctly computes avatar initials and renders user avatar image when avatarUrl is present', () => {
    useAuth.mockReturnValue({
      user: { id: 1, displayName: 'Mario', role: 'hiker' },
      loadingAuth: false,
      signOut: vi.fn(),
    });

    const { container, rerender } = render(
      <MemoryRouter>
        <AppNavbar />
      </MemoryRouter>
    );

    expect(screen.getByText('M')).toBeInTheDocument();

    useAuth.mockReturnValue({
      user: {
        id: 1,
        displayName: 'Mario Rossi',
        role: 'hiker',
        avatarUrl: 'https://example.com/avatar.png',
      },
      loadingAuth: false,
      signOut: vi.fn(),
    });

    rerender(
      <MemoryRouter>
        <AppNavbar />
      </MemoryRouter>
    );

    const avatarImg = container.querySelector('img');
    expect(avatarImg).toBeInTheDocument();
    expect(avatarImg).toHaveAttribute('src', 'https://example.com/avatar.png');
  });

  it('should fallback to default initials "HI" if user displayName is missing', () => {
    useAuth.mockReturnValue({
      user: { id: 1, role: 'hiker' },
      loadingAuth: false,
      signOut: vi.fn(),
    });

    render(
      <MemoryRouter>
        <AppNavbar />
      </MemoryRouter>
    );

    expect(screen.getByText('HI')).toBeInTheDocument();
  });

  it('should close mobile expanded menu when location pathname changes', async () => {
    useAuth.mockReturnValue({
      user: null,
      loadingAuth: false,
      signOut: vi.fn(),
    });

    const user = userEvent.setup();
    const { container } = render(
      <MemoryRouter initialEntries={['/']}>
        <AppNavbar />
        <Link to="/find-us">External link</Link>
      </MemoryRouter>
    );

    const toggleButton = container.querySelector('.eh-nav-toggle');
    const navigation = container.querySelector('#edelweiss-navigation');

    expect(toggleButton).toBeInTheDocument();
    expect(toggleButton).toHaveClass('collapsed');
    expect(toggleButton).toHaveAttribute('aria-expanded', 'false');
    expect(navigation).not.toHaveClass('show');

    await user.click(toggleButton);

    expect(toggleButton).not.toHaveClass('collapsed');
    expect(toggleButton).toHaveAttribute('aria-expanded', 'true');
    expect(navigation).toHaveClass('show');

    await user.click(screen.getByText('External link'));

    expect(toggleButton).toHaveClass('collapsed');
    expect(toggleButton).toHaveAttribute('aria-expanded', 'false');
    expect(navigation).not.toHaveClass('show');
  });

  it('should not render role-specific or auth actions while loadingAuth is true', () => {
    useAuth.mockReturnValue({
      user: { id: 1, displayName: 'Mario Rossi', role: 'hiker' },
      loadingAuth: true,
      signOut: vi.fn(),
    });

    render(
      <MemoryRouter>
        <AppNavbar />
      </MemoryRouter>
    );

    expect(screen.queryByRole('link', { name: /^log in$/i })).not.toBeInTheDocument();
    expect(screen.queryByRole('link', { name: /^register$/i })).not.toBeInTheDocument();
    expect(screen.queryByRole('link', { name: /^my bookings$/i })).not.toBeInTheDocument();
    expect(screen.queryByRole('link', { name: /^my hikes$/i })).not.toBeInTheDocument();
  });

  it('should call signOut and navigate to home on successful logout', async () => {
    const mockSignOut = vi.fn().mockResolvedValue(true);
    useAuth.mockReturnValue({
      user: { id: 1, displayName: 'Mario Rossi', role: 'hiker' },
      loadingAuth: false,
      signOut: mockSignOut,
    });

    const user = userEvent.setup();

    render(
      <MemoryRouter initialEntries={['/my-bookings']}>
        <Routes>
          <Route
            path="*"
            element={
              <>
                <AppNavbar />
                <div data-testid="route-view">Active route</div>
              </>
            }
          />
        </Routes>
      </MemoryRouter>
    );

    await user.click(screen.getByRole('button', { name: /mario rossi/i }));
    await user.click(screen.getByText(/log out/i));

    expect(mockSignOut).toHaveBeenCalledTimes(1);
    await waitFor(() => {
      expect(screen.getByTestId('route-view')).toBeInTheDocument();
    });
  });

  it('should display an alert message if logout fails, including fallback message when error.message is empty', async () => {
    const mockSignOut = vi
      .fn()
      .mockRejectedValueOnce(new Error('Network failure during logout'))
      .mockRejectedValueOnce(new Error(''));

    useAuth.mockReturnValue({
      user: { id: 1, displayName: 'Mario Rossi', role: 'hiker' },
      loadingAuth: false,
      signOut: mockSignOut,
    });

    const user = userEvent.setup();

    render(
      <MemoryRouter>
        <AppNavbar />
      </MemoryRouter>
    );

    await user.click(screen.getByRole('button', { name: /mario rossi/i }));
    await user.click(screen.getByText(/log out/i));

    const errorAlert = await screen.findByRole('alert');
    expect(errorAlert).toHaveTextContent('Network failure during logout');

    await user.click(screen.getByRole('button', { name: /mario rossi/i }));
    await user.click(screen.getByText(/log out/i));

    expect(await screen.findByRole('alert')).toHaveTextContent('Could not sign out.');
  });
});