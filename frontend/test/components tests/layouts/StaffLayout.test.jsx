import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Routes, Route } from 'react-router';
import StaffLayout from '../../../src/layouts/StaffLayout.jsx';
import { useAuth } from '../../../src/auth/AuthContext.jsx';

vi.mock('../../../src/auth/AuthContext.jsx', () => ({
  useAuth: vi.fn(),
}));

describe('StaffLayout Component Integration Tests', () => {
  const mockSignOut = vi.fn();

  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('should render staff sidebar navigation, user details, active link state, and outlet content', () => {
    useAuth.mockReturnValue({
      user: { displayName: 'Mario Rossi', role: 'warden' },
      signOut: mockSignOut,
    });

    render(
      <MemoryRouter initialEntries={['/staff']}>
        <Routes>
          <Route element={<StaffLayout />}>
            <Route path="/staff" element={<div data-testid="staff-outlet">Dashboard View</div>} />
          </Route>
        </Routes>
      </MemoryRouter>
    );

    const sidebarNav = screen.getByRole('navigation', { name: /operations/i });
    const overviewLink = within(sidebarNav).getByRole('link', { name: /overview/i });
    expect(overviewLink).toBeInTheDocument();
    expect(overviewLink).toHaveClass('active');
    expect(within(sidebarNav).getByRole('link', { name: /manage slots/i })).toBeInTheDocument();
    expect(within(sidebarNav).getByRole('link', { name: /reservations/i })).toBeInTheDocument();
    expect(within(sidebarNav).getByRole('link', { name: /manage menus/i })).toBeInTheDocument();
    expect(within(sidebarNav).getByRole('link', { name: /manage hikes/i })).toBeInTheDocument();
    expect(within(sidebarNav).queryByRole('link', { name: /my account/i })).not.toBeInTheDocument();
    expect(within(screen.getByRole('complementary', { name: /staff navigation/i })).getByRole('link', { name: /my account: mario rossi/i })).toBeInTheDocument();

    expect(screen.getByText('Mario Rossi', { selector: '.staff-user strong' })).toBeInTheDocument();
    expect(screen.getByText('Warden')).toBeInTheDocument();
    expect(screen.getByText('MR', { selector: '.staff-avatar' })).toBeInTheDocument();

    expect(screen.getByText(/welcome,/i)).toHaveTextContent('Mario Rossi');
    expect(screen.getByTestId('staff-outlet')).toBeInTheDocument();
  });

  it('should navigate to menus, reservations, and account views when clicking their links', async () => {
    useAuth.mockReturnValue({
      user: { displayName: 'Mario Rossi', role: 'warden' },
      signOut: mockSignOut,
    });
    const user = userEvent.setup();

    render(
      <MemoryRouter initialEntries={['/staff']}>
        <Routes>
          <Route element={<StaffLayout />}>
            <Route path="/staff" element={<div data-testid="staff-outlet">Dashboard View</div>} />
            <Route path="/staff/reservations" element={<div data-testid="reservations-outlet">Reservations View</div>} />
            <Route path="/staff/menus" element={<div data-testid="menus-outlet">Menus View</div>} />
            <Route path="/staff/account" element={<div data-testid="account-outlet">Account View</div>} />
            <Route path="/staff/hikes" element={<div data-testid="hikes-outlet">Hikes View</div>} />
          </Route>
        </Routes>
      </MemoryRouter>
    );

    const reservationsLink = screen.getByRole('link', { name: /reservations/i });
    await user.click(reservationsLink);
    expect(screen.getByTestId('reservations-outlet')).toBeInTheDocument();
    expect(reservationsLink).toHaveClass('active');

    await user.click(screen.getByRole('link', { name: /manage menus/i }));
    expect(screen.getByTestId('menus-outlet')).toBeInTheDocument();

    await user.click(screen.getByRole('link', { name: /manage hikes/i }));
    expect(screen.getByTestId('hikes-outlet')).toBeInTheDocument();
    const sidebar = screen.getByRole('complementary', { name: /staff navigation/i });
    await user.click(within(sidebar).getByRole('link', { name: /my account/i }));
    expect(screen.getByTestId('account-outlet')).toBeInTheDocument();
  });

  it('should disable sign out button and show loading text while signOut is pending', async () => {
    let resolveSignOut;
    const pendingSignOut = vi.fn(
      () =>
        new Promise((resolve) => {
          resolveSignOut = resolve;
        })
    );

    useAuth.mockReturnValue({
      user: { displayName: 'Giulia Bianchi', role: 'employee' },
      signOut: pendingSignOut,
    });
    const user = userEvent.setup();

    render(
      <MemoryRouter initialEntries={['/staff']}>
        <Routes>
          <Route path="/" element={<div data-testid="home-page">Home Page</div>} />
          <Route element={<StaffLayout />}>
            <Route path="/staff" element={<div data-testid="staff-outlet">Dashboard View</div>} />
          </Route>
        </Routes>
      </MemoryRouter>
    );

    const signOutButton = screen.getByRole('button', { name: /sign out/i });
    await user.click(signOutButton);

    expect(signOutButton).toBeDisabled();
    expect(signOutButton).toHaveTextContent(/signing out/i);

    resolveSignOut();

    await waitFor(() => {
      expect(screen.getByTestId('home-page')).toBeInTheDocument();
    });
  });

  it('should successfully call signOut and navigate home when clicking sign out', async () => {
    mockSignOut.mockResolvedValueOnce();
    useAuth.mockReturnValue({
      user: { displayName: 'Giulia Bianchi', role: 'employee' },
      signOut: mockSignOut,
    });
    const user = userEvent.setup();

    render(
      <MemoryRouter initialEntries={['/staff']}>
        <Routes>
          <Route path="/" element={<div data-testid="home-page">Home Page</div>} />
          <Route element={<StaffLayout />}>
            <Route path="/staff" element={<div data-testid="staff-outlet">Dashboard View</div>} />
          </Route>
        </Routes>
      </MemoryRouter>
    );

    const signOutButton = screen.getByRole('button', { name: /sign out/i });
    await user.click(signOutButton);

    await waitFor(() => {
      expect(mockSignOut).toHaveBeenCalledTimes(1);
      expect(screen.getByTestId('home-page')).toBeInTheDocument();
    });
  });

  it('should display error message if sign out fails', async () => {
    mockSignOut.mockRejectedValueOnce(new Error('Logout failed on server'));
    useAuth.mockReturnValue({
      user: { displayName: 'Luca Verdi', role: 'employee' },
      signOut: mockSignOut,
    });
    const user = userEvent.setup();

    render(
      <MemoryRouter initialEntries={['/staff']}>
        <Routes>
          <Route element={<StaffLayout />}>
            <Route path="/staff" element={<div data-testid="staff-outlet">Dashboard View</div>} />
          </Route>
        </Routes>
      </MemoryRouter>
    );

    const signOutButton = screen.getByRole('button', { name: /sign out/i });
    await user.click(signOutButton);

    const errorAlert = await screen.findByRole('alert');
    expect(errorAlert).toHaveTextContent(/logout failed on server/i);
    expect(signOutButton).not.toBeDisabled();
  });

  it('should toggle mobile menu navigation when hamburger button is clicked', async () => {
    useAuth.mockReturnValue({
      user: { displayName: 'Staff User', role: 'employee' },
      signOut: mockSignOut,
    });
    const user = userEvent.setup();

    render(
      <MemoryRouter initialEntries={['/staff']}>
        <Routes>
          <Route element={<StaffLayout />}>
            <Route path="/staff" element={<div data-testid="staff-outlet">Dashboard View</div>} />
          </Route>
        </Routes>
      </MemoryRouter>
    );

    const sidebar = screen.getByRole('complementary', { name: /staff navigation/i });
    const toggleButton = screen.getByRole('button', { name: /toggle staff navigation/i });
    expect(toggleButton).toHaveAttribute('aria-expanded', 'false');
    expect(sidebar).not.toHaveClass('staff-sidebar--open');

    await user.click(toggleButton);
    expect(toggleButton).toHaveAttribute('aria-expanded', 'true');
    expect(sidebar).toHaveClass('staff-sidebar--open');
  });

  it('should close mobile menu when clicking backdrop or a navigation link', async () => {
    useAuth.mockReturnValue({
      user: { displayName: 'Staff User', role: 'employee' },
      signOut: mockSignOut,
    });
    const user = userEvent.setup();

    render(
      <MemoryRouter initialEntries={['/staff']}>
        <Routes>
          <Route element={<StaffLayout />}>
            <Route path="/staff" element={<div data-testid="staff-outlet">Dashboard View</div>} />
            <Route path="/staff/slots" element={<div data-testid="slots-outlet">Slots View</div>} />
          </Route>
        </Routes>
      </MemoryRouter>
    );

    const sidebar = screen.getByRole('complementary', { name: /staff navigation/i });
    const toggleButton = screen.getByRole('button', { name: /toggle staff navigation/i });
    await user.click(toggleButton);
    expect(toggleButton).toHaveAttribute('aria-expanded', 'true');
    expect(sidebar).toHaveClass('staff-sidebar--open');

    await user.click(screen.getByRole('button', { name: /close navigation/i }));
    expect(toggleButton).toHaveAttribute('aria-expanded', 'false');
    expect(sidebar).not.toHaveClass('staff-sidebar--open');

    await user.click(toggleButton);
    expect(toggleButton).toHaveAttribute('aria-expanded', 'true');
    expect(sidebar).toHaveClass('staff-sidebar--open');

    await user.click(screen.getByRole('link', { name: /manage slots/i }));
    expect(toggleButton).toHaveAttribute('aria-expanded', 'false');
    expect(sidebar).not.toHaveClass('staff-sidebar--open');
    expect(screen.getByTestId('slots-outlet')).toBeInTheDocument();
  });

  it('should render fallback labels when user or displayName is missing and use default logout error message', async () => {
    mockSignOut.mockRejectedValueOnce({});
    useAuth.mockReturnValue({
      user: null,
      signOut: mockSignOut,
    });
    const user = userEvent.setup();

    render(
      <MemoryRouter initialEntries={['/staff']}>
        <Routes>
          <Route element={<StaffLayout />}>
            <Route path="/staff" element={<div data-testid="staff-outlet">Dashboard View</div>} />
          </Route>
        </Routes>
      </MemoryRouter>
    );

    expect(screen.getByText('Staff')).toBeInTheDocument();
    expect(screen.getByText('Employee')).toBeInTheDocument();
    expect(screen.getByText('ST', { selector: '.staff-avatar' })).toBeInTheDocument();
    expect(screen.getByText(/welcome,/i)).toHaveTextContent('Team member');

    await user.click(screen.getByRole('button', { name: /sign out/i }));
    const errorAlert = await screen.findByRole('alert');
    expect(errorAlert).toHaveTextContent('Could not log out.');
  });
});