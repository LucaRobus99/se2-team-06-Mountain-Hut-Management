import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Link } from 'react-router';
import HikeLifecycleDetails, { HikeStatusBadge } from '../../../src/components/HikeLifecycleDetails.jsx';
import { completeHike } from '../../../src/api/hikes.js';
import { hikeStatus } from '../../../src/utils/hikeStatus.js';

vi.mock('../../../src/api/hikes.js', () => ({
  completeHike: vi.fn(),
}));

vi.mock('../../../src/utils/hikeStatus.js', async (importOriginal) => ({
  ...(await importOriginal()),
  hikeStatus: vi.fn(),
}));

describe('HikeLifecycleDetails Component Tests', () => {
  const baseHike = {
    id: 12,
    destination: 'Rifugio Torino',
    departureDate: '2026-11-15',
    departureTime: '08:00:00',
    returnDate: '2026-11-15',
    returnTime: '16:30:00',
    completedAt: null,
  };

  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(hikeStatus).mockReturnValue('active');
  });

  it('renders HikeStatusBadge with optional tone class', () => {
    render(<HikeStatusBadge status="overdue" tone="alert" />);
    const badge = screen.getByText(/overdue/i);
    expect(badge).toHaveClass('eh-hike-lifecycle-badge', 'is-overdue', 'is-alert');
  });

  it('renders planned state with detail link and opens/cancels cancellation modal', async () => {
    vi.mocked(hikeStatus).mockReturnValue('planned');
    const onClosed = vi.fn();
    const user = userEvent.setup();

    render(
      <MemoryRouter>
        <HikeLifecycleDetails
          hike={baseHike}
          status="planned"
          onClosed={onClosed}
          detailLink={<Link to="/hikes/12">View details</Link>}
          allowCancellation
        />
      </MemoryRouter>
    );

    expect(screen.getByRole('link', { name: /view details/i })).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: /cancel hike/i }));

    const dialog = await screen.findByRole('dialog', { name: /cancel your hike\?/i });
    expect(within(dialog).getByText(/no longer planning to go on this hike/i)).toBeInTheDocument();

    await user.click(within(dialog).getByRole('button', { name: /keep my hike/i }));
    await waitFor(() => {
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    });
    expect(completeHike).not.toHaveBeenCalled();
  });

  it('confirms arrival for an active hike and calls onClosed with updated data', async () => {
    const onClosed = vi.fn();
    completeHike.mockResolvedValueOnce({ completedAt: '2026-11-15T15:45:00Z' });
    const user = userEvent.setup();

    render(<HikeLifecycleDetails hike={baseHike} status="active" onClosed={onClosed} />);

    expect(screen.getByText(/let the hut know you have safely returned/i)).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: /confirm safe arrival/i }));

    const dialog = await screen.findByRole('dialog', { name: /confirm safe arrival/i });
    await user.click(within(dialog).getByRole('button', { name: /confirm arrival/i }));

    await waitFor(() => {
      expect(completeHike).toHaveBeenCalledWith(12, expect.any(AbortSignal));
      expect(onClosed).toHaveBeenCalledWith(
        expect.objectContaining({
          id: 12,
          destination: 'Rifugio Torino',
          completedAt: '2026-11-15T15:45:00Z',
        })
      );
    });
  });

  it('shows overdue prompt and handles 404 or generic errors during submission', async () => {
    completeHike.mockRejectedValueOnce(Object.assign(new Error('Not found'), { status: 404 }));
    const user = userEvent.setup();

    render(<HikeLifecycleDetails hike={baseHike} status="overdue" onClosed={vi.fn()} />);

    expect(screen.getByText(/expected return time has passed/i)).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: /confirm safe arrival/i }));
    const dialog = await screen.findByRole('dialog', { name: /confirm safe arrival/i });

    await user.click(within(dialog).getByRole('button', { name: /confirm arrival/i }));
    expect(
      await within(dialog).findByText(/hike completion is not available or this hike could not be found/i)
    ).toBeInTheDocument();

    completeHike.mockRejectedValueOnce(new Error('Network failure'));
    await user.click(within(dialog).getByRole('button', { name: /confirm arrival/i }));
    expect(await within(dialog).findByText('Network failure')).toBeInTheDocument();
  });

  it('detects status change before submitting and closes modal if already completed', async () => {
    vi.mocked(hikeStatus)
      .mockReturnValueOnce('active')
      .mockReturnValueOnce('completed');
    const user = userEvent.setup();

    const { rerender } = render(
      <HikeLifecycleDetails hike={baseHike} status="planned" onClosed={vi.fn()} allowCancellation />
    );

    await user.click(screen.getByRole('button', { name: /cancel hike/i }));
    const dialog = await screen.findByRole('dialog', { name: /cancel your hike\?/i });

    rerender(
      <HikeLifecycleDetails
        hike={{ ...baseHike, status: 'active' }}
        status="active"
        onClosed={vi.fn()}
      />
    );

    await user.click(within(dialog).getByRole('button', { name: /confirm cancellation/i }));
    expect(
      await within(dialog).findByText(/the hike status has changed\. please review this confirmation/i)
    ).toBeInTheDocument();
    expect(completeHike).not.toHaveBeenCalled();

    await user.click(within(dialog).getByRole('button', { name: /confirm arrival/i }));
    await waitFor(() => {
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    });
  });

  it('renders closure states for completed and cancelled hikes', () => {
    const { rerender } = render(
      <HikeLifecycleDetails
        hike={{ ...baseHike, completedAt: '2026-11-15T16:00:00Z' }}
        status="completed"
        onClosed={vi.fn()}
      />
    );
    expect(screen.getByRole('heading', { name: /safe arrival recorded/i })).toBeInTheDocument();

    rerender(<HikeLifecycleDetails hike={baseHike} status="cancelled" onClosed={vi.fn()} />);
    expect(screen.getByRole('heading', { name: /hike cancelled/i })).toBeInTheDocument();
    expect(screen.getByText(/cancelled before departure/i)).toBeInTheDocument();
  });

  it('aborts an in-flight request when unmounted', async () => {
    let capturedSignal;
    completeHike.mockImplementation(
      (_id, signal) =>
        new Promise((_resolve, reject) => {
          capturedSignal = signal;
          signal.addEventListener('abort', () => reject(new Error('Aborted')));
        })
    );
    const user = userEvent.setup();

    const { unmount } = render(
      <HikeLifecycleDetails hike={baseHike} status="active" onClosed={vi.fn()} />
    );

    await user.click(screen.getByRole('button', { name: /confirm safe arrival/i }));
    const dialog = await screen.findByRole('dialog', { name: /confirm safe arrival/i });
    await user.click(within(dialog).getByRole('button', { name: /confirm arrival/i }));

    await waitFor(() => expect(capturedSignal).toBeDefined());
    unmount();
    expect(capturedSignal.aborted).toBe(true);
  });
});
