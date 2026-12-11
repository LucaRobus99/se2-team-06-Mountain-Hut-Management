import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, waitFor, act, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router';
import MyHikesPage from '../../../src/pages/MyHikesPage.jsx';
import { listHikes } from '../../../src/api/hikes.js';

vi.mock('../../../src/api/hikes.js', () => ({
  listHikes: vi.fn(),
}));

vi.mock('../../../src/components/SavedHikeSummary.jsx', () => ({
  SavedHikeSummary: ({ hike }) => (
    <div data-testid="saved-hike-summary">
      Summary for {hike.destination} ({hike.departureDate})
    </div>
  ),
}));

describe('MyHikesPage Component Tests', () => {
  const sampleHikes = [
    {
      id: 1,
      destination: 'Seceda',
      departureDate: '2026-12-10',
      departureTime: '08:00',
      returnDate: '2026-12-10',
      returnTime: '16:00',
      status: 'planned',
    },
    {
      id: 2,
      destination: 'Rifugio Odle',
      departureDate: '2026-11-20',
      departureTime: '07:30',
      returnDate: '2026-11-20',
      returnTime: '15:00',
      status: 'completed',
    },
    {
      id: 3,
      destination: 'Alpe di Siusi',
      departureDate: '2026-12-01',
      departureTime: '09:00',
      returnDate: '2026-12-01',
      returnTime: '17:00',
      status: 'overdue',
    },
    {
      id: 4,
      destination: 'Sassolungo',
      departureDate: '2026-12-15',
      departureTime: '08:30',
      returnDate: '2026-12-15',
      returnTime: '16:30',
      status: 'cancelled',
    },
  ];

  beforeEach(() => {
    vi.clearAllMocks();
    vi.useFakeTimers({ toFake: ['Date', 'setInterval', 'clearInterval'] });
    vi.setSystemTime(new Date('2026-12-04T12:00:00Z'));
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('shows loading state, categorizes hikes into Upcoming/Past/Cancelled, and opens/closes details', async () => {
    listHikes.mockResolvedValueOnce(sampleHikes);
    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });

    render(
      <MemoryRouter>
        <MyHikesPage />
      </MemoryRouter>
    );

    expect(screen.getByRole('status')).toHaveTextContent('Loading your hikes…');

    await waitFor(() => expect(listHikes).toHaveBeenCalledTimes(1));

    expect(screen.getByRole('heading', { level: 1, name: 'My Hikes' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /\+ register a hike/i })).toHaveAttribute(
      'href',
      '/my-hikes/new'
    );

    // Tabs follow the server status: Upcoming = Seceda (planned); Past = Rifugio Odle (completed) + Alpe di Siusi (overdue)
    expect(screen.getByRole('button', { name: /upcoming/i })).toHaveTextContent('1');
    expect(screen.getByRole('button', { name: /past/i })).toHaveTextContent('2');
    expect(screen.getByRole('button', { name: /cancelled/i })).toHaveTextContent('1');

    const openBtn = screen.getByRole('button', { name: /open hike #1: seceda/i });
    await user.click(openBtn);

    expect(screen.getByRole('region', { name: 'Hike details' })).toBeInTheDocument();
    expect(screen.getByText('Planned')).toBeInTheDocument();
    expect(screen.getByTestId('saved-hike-summary')).toHaveTextContent('Summary for Seceda');
    expect(screen.getByRole('link', { name: /view full details/i })).toHaveAttribute(
      'href',
      '/my-hikes/confirmation/1'
    );

    // Close via mobile back button
    await user.click(screen.getByRole('button', { name: /← back to your hikes/i }));
    expect(screen.queryByRole('region', { name: 'Hike details' })).not.toBeInTheDocument();

    // Open and close by toggling the card button again
    await user.click(screen.getByRole('button', { name: /open hike #1: seceda/i }));
    expect(screen.getByRole('region', { name: 'Hike details' })).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: /close hike #1: seceda/i }));
    expect(screen.queryByRole('region', { name: 'Hike details' })).not.toBeInTheDocument();
  });

  it('switches to Past and Cancelled tabs, showing Completed, Return unconfirmed, and Cancelled badges', async () => {
    listHikes.mockResolvedValueOnce(sampleHikes);
    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });

    render(
      <MemoryRouter>
        <MyHikesPage />
      </MemoryRouter>
    );

    await screen.findByText(/seceda · 08:00/i);

    await user.click(screen.getByRole('button', { name: /past/i }));
    await user.click(screen.getByRole('button', { name: /open hike #2: rifugio odle/i }));
    expect(screen.getByText('Completed')).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: /open hike #3: alpe di siusi/i }));
    expect(screen.getByText('Return unconfirmed')).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: /cancelled/i }));
    await user.click(screen.getByRole('button', { name: /open hike #4: sassolungo/i }));
    const detailsSection = screen.getByRole('region', { name: 'Hike details' });
    expect(detailsSection.querySelector('.eh-edit-status')).toHaveTextContent('Cancelled');
  });

  it('moves a hike between tabs when the periodic refresh returns a new server status', async () => {
    const hike = {
      id: 10,
      destination: 'Cima Coppi',
      departureDate: '2026-12-04',
      departureTime: '08:00',
      returnDate: '2026-12-04',
      returnTime: '13:01',
      status: 'active',
    };
    listHikes.mockResolvedValueOnce([hike]).mockResolvedValue([{ ...hike, status: 'overdue' }]);

    render(
      <MemoryRouter>
        <MyHikesPage />
      </MemoryRouter>
    );

    expect(await screen.findByText(/cima coppi · 08:00/i)).toBeInTheDocument();
    const upcomingBtn = screen.getByRole('button', { name: /upcoming/i });
    const pastBtn = screen.getByRole('button', { name: /past/i });
    expect(within(upcomingBtn).getByText('1')).toBeInTheDocument();

    await act(async () => {
      await vi.advanceTimersByTimeAsync(60000);
    });

    expect(within(upcomingBtn).getByText('0')).toBeInTheDocument();
    expect(within(pastBtn).getByText('1')).toBeInTheDocument();
  });

  it('displays confirmation note when navigated with registered state and handles empty tabs', async () => {
    listHikes.mockResolvedValueOnce([]);
    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });

    render(
      <MemoryRouter
        initialEntries={[{ pathname: '/my-hikes', state: { registered: true } }]}
      >
        <MyHikesPage />
      </MemoryRouter>
    );

    expect(await screen.findByText('Your hike has been registered.')).toBeInTheDocument();
    expect(await screen.findByRole('heading', { name: /no upcoming hikes/i })).toBeInTheDocument();
    expect(screen.getByText('Your planned itineraries will appear here.')).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: /past/i }));
    expect(screen.getByRole('heading', { name: /no past hikes/i })).toBeInTheDocument();
    expect(screen.getByText('Your past itineraries will appear here.')).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: /cancelled/i }));
    expect(screen.getByRole('heading', { name: /no cancelled hikes/i })).toBeInTheDocument();
    expect(
      screen.getByText('Cancelled hikes will appear here when cancellation is supported.')
    ).toBeInTheDocument();
  });

  it('handles route-not-found error message and retries on error', async () => {
    listHikes
      .mockRejectedValueOnce(new Error('No route for GET /api/hikes'))
      .mockRejectedValueOnce(new Error('Server unavailable'))
      .mockResolvedValueOnce([sampleHikes[0]]);

    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });

    render(
      <MemoryRouter>
        <MyHikesPage />
      </MemoryRouter>
    );

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Hike registrations are not available right now. Please try again later.'
    );

    await user.click(screen.getByRole('button', { name: /try again/i }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Server unavailable');

    await user.click(screen.getByRole('button', { name: /try again/i }));
    expect(await screen.findByText(/seceda · 08:00/i)).toBeInTheDocument();
    expect(listHikes).toHaveBeenCalledTimes(3);
  });
});