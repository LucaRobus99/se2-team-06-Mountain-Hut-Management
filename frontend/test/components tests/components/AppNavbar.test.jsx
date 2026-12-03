import { describe, it, expect, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { Link, MemoryRouter } from 'react-router';
import AppNavbar from '../../../src/components/AppNavbar.jsx';
import { useAuth } from '../../../src/auth/AuthContext.jsx';

// Mock the useAuth hook to control user authentication state and actions
vi.mock('../../../src/auth/AuthContext.jsx', () => ({
  useAuth: vi.fn(),
}));

describe('AppNavbar Component Integration Tests', () => {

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

    // Verify public navigation items are present
    expect(screen.getByRole('link', { name: /^home$/i })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /^menu$/i })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /^availability$/i })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /^find us$/i })).toBeInTheDocument();

    // Verify Log in and Register links are visible, and account dropdown is not
    expect(screen.getByRole('link', { name: /^log in$/i })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /^register$/i })).toBeInTheDocument();
  });

  it('should render hiker user account info and correct booking link when logged in as a hiker', () => {
    useAuth.mockReturnValue({
      user: { id: 1, displayName: 'Mario Rossi', role: 'hiker' },
      loadingAuth: false,
      signOut: vi.fn(),
    });

    render(
      <MemoryRouter>
        <AppNavbar />
      </MemoryRouter>
    );

    // Verify user display name appears in the dropdown toggle title
    expect(screen.getByRole('button', { name: /mario rossi/i })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /^my bookings$/i })).toHaveAttribute('href', '/my-bookings');
    expect(screen.getByRole('link', { name: /book a table/i })).toHaveAttribute('href', '/book');
  });

  it('should render correct booking link pointing to /availability for non-hiker users', () => {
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

    expect(screen.getByRole('link', { name: /book a table/i })).toHaveAttribute('href', '/availability');
  });

  it('should render "My Bookings" in the main navigation bar exclusively for authenticated hikers', () => {
    useAuth.mockReturnValue({
      user: { id: 1, displayName: 'Mario Rossi', role: 'hiker' },
      loadingAuth: false,
      signOut: vi.fn(),
    });

    const { rerender } = render(
      <MemoryRouter>
        <AppNavbar />
      </MemoryRouter>
    );

    const myBookingsLink = screen.getByRole('link', { name: /^my bookings$/i });
    expect(myBookingsLink).toBeInTheDocument();
    expect(myBookingsLink).toHaveAttribute('href', '/my-bookings');

    useAuth.mockReturnValue({
      user: { id: 2, displayName: 'Staff Member', role: 'employee' },
      loadingAuth: false,
      signOut: vi.fn(),
    });

    rerender(
      <MemoryRouter>
        <AppNavbar />
      </MemoryRouter>
    );

    expect(screen.queryByRole('link', { name: /^my bookings$/i })).not.toBeInTheDocument();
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

    // Verify staff user display name appears in the dropdown toggle title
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

    // Test with avatarUrl provided
    useAuth.mockReturnValue({
      user: { id: 1, displayName: 'Mario Rossi', role: 'hiker', avatarUrl: 'https://example.com/avatar.png' },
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
      user: { id: 1, role: 'hiker' }, // No displayName provided
      loadingAuth: false,
      signOut: vi.fn(),
    });

    render(
      <MemoryRouter>
        <AppNavbar />
      </MemoryRouter>
    );

    // Verify that the fallback initials 'HI' are rendered correctly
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
        {/* Navigates from outside the navbar, so only the route-change effect can collapse it. */}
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
      user: null,
      loadingAuth: true,
      signOut: vi.fn(),
    });

    render(
      <MemoryRouter>
        <AppNavbar />
      </MemoryRouter>
    );

    // During loading, neither login/register nor user dropdown should be rendered in the actions area
    expect(screen.queryByRole('link', { name: /^log in$/i })).not.toBeInTheDocument();
    expect(screen.queryByRole('link', { name: /^register$/i })).not.toBeInTheDocument();
  });

  it('should call signOut and handle successful logout flow', async () => {
    const mockSignOut = vi.fn().mockResolvedValue(true);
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

    // Open the user account dropdown menu
    const dropdownToggle = screen.getByRole('button', { name: /mario rossi/i });
    await user.click(dropdownToggle);

    // Click on the Log out option
    const logoutItem = screen.getByText(/log out/i);
    await user.click(logoutItem);

    // Verify signOut was triggered
    expect(mockSignOut).toHaveBeenCalledTimes(1);
  });

  it('should display an alert message if logout fails', async () => {
    const mockSignOut = vi.fn().mockRejectedValue(new Error('Network failure during logout'));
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

    // Open dropdown and click log out
    await user.click(screen.getByRole('button', { name: /mario rossi/i }));
    await user.click(screen.getByText(/log out/i));

    // Wait for the error alert to appear in the document
    const errorAlert = await screen.findByRole('alert');
    expect(errorAlert).toHaveTextContent('Network failure during logout');
  });

});