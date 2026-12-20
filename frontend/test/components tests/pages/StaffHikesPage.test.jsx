import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { listStaffActiveHikes } from '../../../src/api/hikes.js';
import StaffHikesPage from '../../../src/pages/StaffHikesPage.jsx';

vi.mock('../../../src/api/hikes.js', () => ({ listStaffActiveHikes: vi.fn() }));

const hike = {
  id: 1,
  hikerName: 'Anna Rossi',
  destination: 'Lago Chiaretto',
  departureLocation: 'Edelweiss Hut',
  routeDescription: 'Follow the alpine trail.',
  departureDate: '2026-12-10',
  departureTime: '08:00',
  returnDate: '2026-12-10',
  returnTime: '12:30',
  status: 'overdue',
  hikerPhone: '+1 202 555 0101',
  emergencyContact: 'Emergency contact (demo): +1 202 555 0102',
  passages: [{ name: 'Colle del Viso' }, { name: 'Lago Grande' }],
};

const later = {
  ...hike,
  id: 2,
  hikerName: 'Marco Bianchi',
  destination: 'Viso Mozzo',
  returnTime: '16:00',
  status: 'active',
  hikerPhone: null,
  emergencyContact: null,
};

describe('MH-21 staff hike monitoring', () => {
  beforeEach(() => {
    vi.resetAllMocks();
    Object.defineProperty(window, 'matchMedia', {
      writable: true,
      configurable: true,
      value: vi.fn().mockImplementation((query) => ({
        matches: false,
        media: query,
        onchange: null,
        addListener: vi.fn(),
        removeListener: vi.fn(),
        addEventListener: vi.fn(),
        removeEventListener: vi.fn(),
        dispatchEvent: vi.fn(),
      })),
    });
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it('orders by return time, filters by server status and searches by hiker or destination', async () => {
    listStaffActiveHikes.mockResolvedValue([later, hike]);
    const user = userEvent.setup();
    render(<StaffHikesPage />);

    const cards = await screen.findAllByRole('button', { name: /view hike #/i });
    expect(screen.getByText(/last updated/i)).not.toHaveTextContent('hut time');
    expect(cards[0]).toHaveAccessibleName(/Anna Rossi/);
    expect(cards[1]).toHaveAccessibleName(/Marco Bianchi/);

    const filters = screen.getByRole('group', { name: /filter active hikes/i });
    await user.click(within(filters).getByRole('button', { name: /overdue/i }));
    expect(screen.queryByRole('button', { name: /Marco Bianchi/i })).not.toBeInTheDocument();

    await user.click(within(filters).getByRole('button', { name: /all hikes/i }));
    await user.type(screen.getByRole('searchbox'), 'Mozzo');
    expect(screen.queryByRole('button', { name: /Anna Rossi/i })).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Marco Bianchi/i })).toBeInTheDocument();

    await user.clear(screen.getByRole('searchbox'));
    await user.type(screen.getByRole('searchbox'), 'NonExistentPeak');
    expect(await screen.findByText('No matching hikes')).toBeInTheDocument();
  });

  it('uses the Hiker warning and late tones for the same overdue status in cards, details and summary', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2026-12-10T12:00:00Z')); // 13:00 at the hut, exactly 30 min late.
    listStaffActiveHikes.mockResolvedValue([hike, later]);
    const user = userEvent.setup();
    render(<StaffHikesPage />);

    const warning = await screen.findByRole('button', { name: /Anna Rossi/i });
    const active = screen.getByRole('button', { name: /Marco Bianchi/i });
    const summary = screen.getByLabelText('Hike monitoring summary').querySelector('.staff-hike-stat.is-overdue');
    expect(warning.closest('article')).toHaveClass('is-overdue', 'is-warning');
    expect(summary).toHaveClass('is-warning');
    expect(active.closest('article')).not.toHaveClass('is-warning');
    expect(active.closest('article')).not.toHaveClass('is-late');
    await user.click(warning);
    const details = within(await screen.findByRole('dialog')).getByRole('region');
    expect(details).toHaveClass('is-overdue', 'is-warning');
    expect(within(details).getByText('Overdue')).toBeInTheDocument();

    // Crossing the threshold changes visual urgency, not the backend status or filter.
    vi.setSystemTime(new Date('2026-12-10T12:01:00Z'));
    await act(async () => { window.dispatchEvent(new Event('focus')); });
    expect(warning.closest('article')).toHaveClass('is-overdue', 'is-late');
    expect(summary).toHaveClass('is-late');
    expect(details).toHaveClass('is-late');
    expect(within(details).getByText('Overdue')).toBeInTheDocument();
    expect(within(screen.getByRole('group', { name: /filter active hikes/i })).getByRole('button', { name: /overdue/i })).toHaveTextContent('1');
  });

  it('shows ordered route details ending at the destination, return time and overdue status in a side drawer with contact details', async () => {
    listStaffActiveHikes.mockResolvedValue([hike]);
    const user = userEvent.setup();
    render(<StaffHikesPage />);

    await user.click(await screen.findByRole('button', { name: /Anna Rossi/i }));
    const dialog = await screen.findByRole('dialog', { name: /Lago Chiaretto/i });
    expect(dialog).toHaveClass('offcanvas-end');
    expect(
      within(dialog).getByRole('region', { name: /hike route and return details/i })
    ).toBeInTheDocument();
    expect(within(dialog).getByRole('link', { name: '+1 202 555 0101' })).toHaveAttribute(
      'href',
      'tel:+12025550101'
    );
    expect(
      within(dialog).getByText('Emergency contact (demo): +1 202 555 0102')
    ).toBeInTheDocument();
    expect(
      within(dialog).getByText('The expected return time has passed.')
    ).toBeInTheDocument();
    expect(within(dialog).getByText('Follow the alpine trail.')).toBeInTheDocument();
    expect(within(dialog).getByText('Colle del Viso')).toBeInTheDocument();
    expect(within(dialog).getByText('Lago Grande')).toBeInTheDocument();
    expect(within(dialog).queryByText('Return location')).not.toBeInTheDocument();
    expect(within(dialog).getByText('Expected return')).toBeInTheDocument();
    const destination = dialog.querySelector('.eh-hike-recap-trail').lastElementChild;
    expect(destination).toHaveTextContent('Lago Chiaretto');
    expect(destination.querySelector('.eh-hike-recap-marker--endpoint')).toHaveTextContent('4');
    expect(
      within(dialog).queryByRole('button', { name: /complete|check.in|cancel hike/i })
    ).not.toBeInTheDocument();

    await user.click(within(dialog).getByRole('button', { name: /^close$/i }));
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
  });

  it('opens one side drawer at a time, closes with Escape, handles missing/non-dialable contacts, and shows active status copy', async () => {
    const nonDialableHike = {
      ...later,
      hikerPhone: 'Radio channel 4',
      emergencyContact: 'Hut warden',
    };
    listStaffActiveHikes.mockResolvedValue([hike, nonDialableHike]);
    const user = userEvent.setup();
    render(<StaffHikesPage />);

    await user.click(await screen.findByRole('button', { name: /Anna Rossi/i }));
    const first = await screen.findByRole('dialog', { name: /Lago Chiaretto/i });
    expect(within(first).getByText('The expected return time has passed.')).toBeInTheDocument();

    await user.click(within(first).getByRole('button', { name: /^close$/i }));
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());

    await user.click(screen.getByRole('button', { name: /Marco Bianchi/i }));
    const details = await screen.findByRole('dialog', { name: /Viso Mozzo/i });
    expect(within(details).getByText('Radio channel 4')).toBeInTheDocument();
    expect(within(details).getByText('Hut warden')).toBeInTheDocument();
    expect(within(details).queryByRole('link')).not.toBeInTheDocument();
    expect(
      within(details).queryByText('The hiker is within the planned return time.')
    ).not.toBeInTheDocument();
    expect(screen.getAllByRole('dialog')).toHaveLength(1);

    await user.keyboard('{Escape}');
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());

    await user.click(
      within(screen.getByRole('group', { name: /filter active hikes/i })).getByRole('button', {
        name: /on schedule/i,
      })
    );
    expect(screen.queryByRole('button', { name: /Anna Rossi/i })).not.toBeInTheDocument();
  });

  it('handles loading, empty, 404, and failed requests with retry', async () => {
    listStaffActiveHikes
      .mockRejectedValueOnce(new Error('offline'))
      .mockRejectedValueOnce(Object.assign(new Error('Not found'), { status: 404 }))
      .mockResolvedValueOnce([]);

    const user = userEvent.setup();
    render(<StaffHikesPage />);

    expect(screen.getByText('Loading active hikes…')).toBeInTheDocument();
    expect(await screen.findByRole('alert')).toHaveTextContent(
      'We could not refresh active hikes.'
    );

    await user.click(screen.getByRole('button', { name: /try again/i }));
    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Hike monitoring is not available yet. Please try again later.'
    );

    await user.click(screen.getByRole('button', { name: /try again/i }));
    expect(await screen.findByText('No active hikes')).toBeInTheDocument();
  });

  it('clears hikes and resets stats on 401/403 unauthorized errors', async () => {
    listStaffActiveHikes
      .mockResolvedValueOnce([hike])
      .mockRejectedValueOnce(Object.assign(new Error('Forbidden'), { status: 403 }));

    const user = userEvent.setup();
    render(<StaffHikesPage />);
    expect(await screen.findByText('Anna Rossi')).toBeInTheDocument();

    await act(async () => {
      window.dispatchEvent(new Event('focus'));
    });

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'You no longer have access to hike monitoring. Please sign in again.'
    );
    expect(screen.queryByText('Anna Rossi')).not.toBeInTheDocument();
    expect(screen.getAllByText('—')).toHaveLength(3);
  });

  it('refreshes on reconnect and visibility change, shows stale notice on error after data, and closes details if hike disappears', async () => {
    listStaffActiveHikes
      .mockResolvedValueOnce([hike])
      .mockRejectedValueOnce(new Error('Temporary glitch'))
      .mockResolvedValueOnce([]);

    const user = userEvent.setup();
    render(<StaffHikesPage />);

    await user.click(await screen.findByRole('button', { name: /Anna Rossi/i }));
    expect(await screen.findByRole('dialog', { name: /Lago Chiaretto/i })).toBeInTheDocument();

    await act(async () => {
      Object.defineProperty(document, 'visibilityState', {
        configurable: true,
        value: 'visible',
      });
      document.dispatchEvent(new Event('visibilitychange'));
    });

    expect(
      await screen.findByText(
        'Showing the last available list. Hike statuses may have changed.'
      )
    ).toBeInTheDocument();
    expect(
      within(screen.getByRole('dialog', { name: /Lago Chiaretto/i })).getByText(
        'Last available information. The latest status could not be verified.'
      )
    ).toBeInTheDocument();

    await act(async () => {
      window.dispatchEvent(new Event('online'));
    });

    expect(
      await screen.findByText('This hike is no longer in the active list.')
    ).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Anna Rossi/i })).not.toBeInTheDocument();
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
  });
});