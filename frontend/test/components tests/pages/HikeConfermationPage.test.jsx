import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes } from 'react-router';
import HikeConfirmationPage from '../../../src/pages/HikeConfirmationPage.jsx';
import { completeHike, getHike } from '../../../src/api/hikes.js';
import { HIKE_REFRESH_MS } from '../../../src/utils/hikeStatus.js';

vi.mock('../../../src/api/hikes.js', () => ({
  getHike: vi.fn(),
  completeHike: vi.fn(),
}));

describe('HikeConfirmationPage Component Tests', () => {
  const sampleHike = {
    id: 42,
    destination: 'Viso Mozzo',
    departureLocation: 'Edelweiss Hut',
    departureDate: '2099-12-10',
    departureTime: '08:00',
    returnDate: '2099-12-10',
    returnTime: '15:00',
    routeDescription: 'North ridge path.',
    passages: [],
    status: 'planned',
  };

  beforeEach(() => {
    vi.clearAllMocks();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  function renderPage(hikeId = '42', registered = false) {
    return render(
      <MemoryRouter
        initialEntries={[
          { pathname: `/my-hikes/confirmation/${hikeId}`, state: { registered } },
        ]}
      >
        <Routes>
          <Route path="/my-hikes/confirmation/:hikeId" element={<HikeConfirmationPage />} />
        </Routes>
      </MemoryRouter>
    );
  }

  it('shows loading state and then renders confirmed hike details and navigation links', async () => {
    getHike.mockResolvedValueOnce(sampleHike);

    renderPage('42', true);

    expect(screen.getByRole('status')).toHaveTextContent('Loading your hike details…');

    await waitFor(() => expect(getHike).toHaveBeenCalledWith('42', expect.any(AbortSignal)));

    expect(
      screen.getByRole('heading', { level: 1, name: /your hike is registered!/i })
    ).toBeInTheDocument();
    expect(screen.getByText(/edelweiss hut · hike #42/i)).toBeInTheDocument();
    expect(screen.getByRole('heading', { level: 2, name: 'Viso Mozzo' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Cancel hike' })).not.toBeInTheDocument();
    const saved = screen.getByText('Registration saved.', { selector: 'strong' }).closest('p');
    expect(saved).toHaveTextContent('The hut has your planned route and expected return.');
    expect(saved.nextElementSibling).toHaveTextContent('Registration does not confirm trail conditions or safety.');

    expect(screen.getByRole('link', { name: /← back to my hikes/i })).toHaveAttribute(
      'href',
      '/my-hikes'
    );
    expect(screen.getByRole('link', { name: /register another hike/i })).toHaveAttribute(
      'href',
      '/my-hikes/new'
    );
    expect(screen.getByRole('link', { name: /back to home/i })).toHaveAttribute('href', '/');
  });

  it('refreshes hike details on the periodic interval and keeps existing details on error', async () => {
    vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval'] });
    getHike
      .mockResolvedValueOnce(sampleHike)
      .mockResolvedValueOnce({ ...sampleHike, destination: 'Viso Mozzo Updated' })
      .mockRejectedValueOnce(new Error('Background refresh failed'));

    renderPage('42');

    await waitFor(() =>
      expect(screen.getByRole('heading', { level: 2, name: 'Viso Mozzo' })).toBeInTheDocument()
    );

    await act(async () => {
      vi.advanceTimersByTime(HIKE_REFRESH_MS);
    });

    await waitFor(() =>
      expect(
        screen.getByRole('heading', { level: 2, name: 'Viso Mozzo Updated' })
      ).toBeInTheDocument()
    );

    await act(async () => {
      vi.advanceTimersByTime(HIKE_REFRESH_MS);
    });

    expect(
      screen.getByRole('heading', { level: 2, name: 'Viso Mozzo Updated' })
    ).toBeInTheDocument();
  });

  it('throws an error when returned hike id does not match route param', async () => {
    getHike.mockResolvedValueOnce({ ...sampleHike, id: 99 });

    renderPage('42');

    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent('Unexpected hike response.');
  });

  it('hides retry button on 403 and 404 errors, and allows retry on other errors', async () => {
    const err404 = Object.assign(new Error('Hike not found'), { status: 404 });
    getHike.mockRejectedValueOnce(err404);

    const { unmount } = renderPage('42');

    expect(await screen.findByRole('alert')).toHaveTextContent('Hike not found');
    expect(screen.queryByRole('button', { name: /try again/i })).not.toBeInTheDocument();
    unmount();

    const err403 = Object.assign(new Error('Forbidden'), { status: 403 });
    getHike.mockRejectedValueOnce(err403);

    const { unmount: unmount403 } = renderPage('42');
    expect(await screen.findByRole('alert')).toHaveTextContent('Forbidden');
    expect(screen.queryByRole('button', { name: /try again/i })).not.toBeInTheDocument();
    unmount403();

    const user = userEvent.setup();
    const err500 = Object.assign(new Error('Temporary server error'), { status: 500 });
    getHike.mockRejectedValueOnce(err500).mockResolvedValueOnce(sampleHike);

    renderPage('42');

    expect(await screen.findByRole('alert')).toHaveTextContent('Temporary server error');
    await user.click(screen.getByRole('button', { name: /try again/i }));

    expect(
      await screen.findByRole('heading', { level: 1, name: /hike details/i })
    ).toBeInTheDocument();
  });

  it('shows planned details without offering cancellation outside My Hikes', async () => {
    getHike.mockResolvedValueOnce(sampleHike);
    renderPage();
    expect(await screen.findByRole('heading', { name: 'Hike details' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Cancel hike' })).not.toBeInTheDocument();
    expect(screen.queryByText('Registration saved.', { selector: 'strong' })).not.toBeInTheDocument();
    expect(completeHike).not.toHaveBeenCalled();
  });

  it('shows the cancelled status and keeps the itinerary available without lifecycle actions', async () => {
    getHike.mockResolvedValueOnce({ ...sampleHike, status: 'cancelled', completedAt: '2026-12-04T12:00:00Z' });
    renderPage();
    expect(await screen.findByText('Hike cancelled')).toBeInTheDocument();
    expect(screen.getByText('Cancelled', { selector: '.eh-hike-lifecycle-badge' })).toHaveClass('is-cancelled');
    expect(screen.getByText('North ridge path.')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Cancel hike' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Confirm safe arrival' })).not.toBeInTheDocument();
  });

  it('continues to permit safe arrival from the active hike detail page', async () => {
    getHike.mockResolvedValueOnce({ ...sampleHike, status: 'active' });
    completeHike.mockResolvedValueOnce({ id: 42, status: 'completed', completedAt: '2026-12-04T12:00:00Z' });
    const user = userEvent.setup();
    renderPage();
    await user.click(await screen.findByRole('button', { name: 'Confirm safe arrival' }));
    await user.click(screen.getByRole('button', { name: 'Confirm arrival' }));
    expect(await screen.findByText('Safe arrival recorded')).toBeInTheDocument();
    expect(completeHike).toHaveBeenCalledExactlyOnceWith(42, expect.any(AbortSignal));
  });
});