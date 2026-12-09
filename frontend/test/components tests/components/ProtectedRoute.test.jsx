import { describe, it, expect, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import { MemoryRouter, Routes, Route } from 'react-router';
import ProtectedRoute from '../../../src/components/ProtectedRoute.jsx';
import { useAuth } from '../../../src/auth/AuthContext.jsx';

// Mock the useAuth hook to control user state and loading status in tests
vi.mock('../../../src/auth/AuthContext.jsx', () => ({
  useAuth: vi.fn(),
}));

const HIKER = { id: 1, role: 'hiker' };
const EMPLOYEE = { id: 2, role: 'employee' };

/**
 * Mounts ProtectedRoute around /guarded, next to every page it can redirect
 * to (/login, /, /staff), and opens /guarded as the given user.
 */
function renderGuarded(user, guardProps = {}) {
  useAuth.mockReturnValue({ user, loadingAuth: false });
  render(
    <MemoryRouter initialEntries={['/guarded']}>
      <Routes>
        <Route path="/login" element={<div>Login Page</div>} />
        <Route path="/" element={<div>Home Page</div>} />
        <Route path="/staff" element={<div>Staff Dashboard</div>} />
        <Route element={<ProtectedRoute {...guardProps} />}>
          <Route path="/guarded" element={<div>Protected Content</div>} />
        </Route>
      </Routes>
    </MemoryRouter>
  );
}

describe('ProtectedRoute Component Integration Tests', () => {
  it('should render loading status element while authentication is loading', () => {
    useAuth.mockReturnValue({ user: null, loadingAuth: true });

    render(
      <MemoryRouter>
        <ProtectedRoute />
      </MemoryRouter>
    );

    const loadingElement = screen.getByRole('status');
    expect(loadingElement).toBeInTheDocument();
    expect(loadingElement).toHaveTextContent('Loading…');
  });

  it.each([
    ['redirect to /login when user is not authenticated', null, {}, 'Login Page'],
    ['render outlet content for an authenticated user when staffOnly is false', HIKER, {}, 'Protected Content'],
    ['redirect to home (/) when a non-staff user tries to access a staff-only route', HIKER, { staffOnly: true }, 'Home Page'],
    ['allow an employee or warden to access a staff-only route', EMPLOYEE, { staffOnly: true }, 'Protected Content'],
    ['redirect staff to /staff when they try to access a hiker-only route', EMPLOYEE, { hikerOnly: true }, 'Staff Dashboard'],
  ])('should %s', (_name, user, guardProps, expectedPage) => {
    renderGuarded(user, guardProps);
    expect(screen.getByText(expectedPage)).toBeInTheDocument();
  });
});
