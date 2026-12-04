import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { MemoryRouter, Routes, Route } from 'react-router';
import MainLayout from '../../../src/layouts/MainLayout.jsx';

vi.mock('../../../src/components/AppNavbar.jsx', () => ({
  default: () => <nav data-testid="app-navbar">Mocked Navbar</nav>,
}));

describe('MainLayout Component Integration Tests', () => {
  it('scrolls to the top when Directions is clicked again on Find us without modifier keys', () => {
    const scroll = vi.spyOn(window, 'scrollTo').mockImplementation(() => {});
    render(
      <MemoryRouter initialEntries={['/find-us#getting-here']}>
        <Routes>
          <Route element={<MainLayout />}>
            <Route path="/find-us" element={<p>Find us page</p>} />
          </Route>
        </Routes>
      </MemoryRouter>
    );

    fireEvent.click(screen.getByRole('link', { name: /directions/i }));
    expect(scroll).toHaveBeenCalledWith({ top: 0, left: 0, behavior: 'smooth' });

    scroll.mockClear();
    fireEvent.click(screen.getByRole('link', { name: /directions/i }), { ctrlKey: true });
    expect(scroll).not.toHaveBeenCalled();

    scroll.mockRestore();
  });

  it('does not call scrollTo when Directions is clicked from another route', () => {
    const scroll = vi.spyOn(window, 'scrollTo').mockImplementation(() => {});
    render(
      <MemoryRouter initialEntries={['/']}>
        <Routes>
          <Route element={<MainLayout />}>
            <Route path="/" element={<p>Home page</p>} />
            <Route path="/find-us" element={<p>Find us page</p>} />
          </Route>
        </Routes>
      </MemoryRouter>
    );

    fireEvent.click(screen.getByRole('link', { name: /directions/i }));
    expect(scroll).not.toHaveBeenCalled();
    scroll.mockRestore();
  });

  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('should render navbar, footer information, and full-width main section on home route', () => {
    render(
      <MemoryRouter initialEntries={['/']}>
        <Routes>
          <Route element={<MainLayout />}>
            <Route path="/" element={<div data-testid="child-outlet">Home Content</div>} />
          </Route>
        </Routes>
      </MemoryRouter>
    );

    expect(screen.getByTestId('app-navbar')).toBeInTheDocument();
    expect(screen.getByRole('contentinfo', { name: /site footer/i })).toBeInTheDocument();

    expect(screen.getByRole('heading', { level: 2, name: /find us/i })).toBeInTheDocument();
    expect(screen.getByRole('heading', { level: 2, name: /opening hours/i })).toBeInTheDocument();
    expect(screen.getByRole('heading', { level: 2, name: /contact/i })).toBeInTheDocument();
    expect(screen.getByText(/streda mastlè 64/i)).toBeInTheDocument();

    expect(screen.getByTestId('child-outlet')).toBeInTheDocument();

    const mainElement = screen.getByTestId('child-outlet').parentElement;
    expect(mainElement).toHaveClass('eh-home-main');
  });

  it('should render full-width layout correctly on /my-bookings route', () => {
    render(
      <MemoryRouter initialEntries={['/my-bookings']}>
        <Routes>
          <Route element={<MainLayout />}>
            <Route path="/my-bookings" element={<div data-testid="bookings-outlet">My Bookings Content</div>} />
          </Route>
        </Routes>
      </MemoryRouter>
    );

    expect(screen.getByTestId('bookings-outlet')).toBeInTheDocument();
    const mainElement = screen.getByTestId('bookings-outlet').parentElement;
    expect(mainElement).toHaveClass('eh-home-main');
  });

  it('should render full-width layout correctly on /my-account route', () => {
    render(
      <MemoryRouter initialEntries={['/my-account']}>
        <Routes>
          <Route element={<MainLayout />}>
            <Route path="/my-account" element={<div data-testid="account-outlet">Account Content</div>} />
          </Route>
        </Routes>
      </MemoryRouter>
    );

    expect(screen.getByTestId('account-outlet')).toBeInTheDocument();
    const mainElement = screen.getByTestId('account-outlet').parentElement;
    expect(mainElement).toHaveClass('eh-home-main');
  });

  it('should render full-width layout on /my-hikes and /my-hikes/:id routes', () => {
    render(
      <MemoryRouter initialEntries={['/my-hikes']}>
        <Routes>
          <Route element={<MainLayout />}>
            <Route path="/my-hikes" element={<div data-testid="hikes-outlet">Hikes Content</div>} />
          </Route>
        </Routes>
      </MemoryRouter>
    );

    expect(screen.getByTestId('hikes-outlet').parentElement).toHaveClass('eh-home-main');

    render(
      <MemoryRouter initialEntries={['/my-hikes/12']}>
        <Routes>
          <Route element={<MainLayout />}>
            <Route path="/my-hikes/:id" element={<div data-testid="hike-detail-outlet">Hike Detail</div>} />
          </Route>
        </Routes>
      </MemoryRouter>
    );

    expect(screen.getByTestId('hike-detail-outlet').parentElement).toHaveClass('eh-home-main');
  });

  it('should wrap outlet content in a container for non-full-width routes', () => {
    render(
      <MemoryRouter initialEntries={['/staff/dashboard']}>
        <Routes>
          <Route element={<MainLayout />}>
            <Route path="/staff/dashboard" element={<div data-testid="dashboard-outlet">Dashboard Content</div>} />
          </Route>
        </Routes>
      </MemoryRouter>
    );

    const outlet = screen.getByTestId('dashboard-outlet');
    expect(outlet).toBeInTheDocument();
    expect(outlet.parentElement).toHaveClass('container');

    const mainElement = outlet.parentElement.parentElement;
    expect(mainElement).toHaveClass('py-4', 'py-md-5');
    expect(mainElement).not.toHaveClass('eh-home-main');
  });

  it('should render full-width layout on dynamic /book/confirmation/:bookingId routes', () => {
    render(
      <MemoryRouter initialEntries={['/book/confirmation/42']}>
        <Routes>
          <Route element={<MainLayout />}>
            <Route
              path="/book/confirmation/:bookingId"
              element={<div data-testid="confirmation-outlet">Confirmation Content</div>}
            />
          </Route>
        </Routes>
      </MemoryRouter>
    );

    expect(screen.getByTestId('confirmation-outlet')).toBeInTheDocument();
    const mainElement = screen.getByTestId('confirmation-outlet').parentElement;
    expect(mainElement).toHaveClass('eh-home-main');
    expect(mainElement).not.toHaveClass('py-4');
  });

  it('should render correct footer links and current copyright year', () => {
    render(
      <MemoryRouter initialEntries={['/']}>
        <Routes>
          <Route element={<MainLayout />}>
            <Route path="/" element={<div>Home</div>} />
          </Route>
        </Routes>
      </MemoryRouter>
    );

    expect(screen.getByRole('link', { name: /directions/i })).toHaveAttribute('href', '/find-us#getting-here');
    expect(screen.getByRole('link', { name: /\+39 366 364 9009/i })).toHaveAttribute('href', 'tel:+393663649009');
    expect(screen.getByRole('link', { name: /info@edelweisshut\.example/i })).toHaveAttribute(
      'href',
      'mailto:info@edelweisshut.example'
    );

    const currentYear = new Date().getFullYear();
    expect(screen.getByText(new RegExp(`© ${currentYear} Edelweiss Hut`))).toBeInTheDocument();
  });
});