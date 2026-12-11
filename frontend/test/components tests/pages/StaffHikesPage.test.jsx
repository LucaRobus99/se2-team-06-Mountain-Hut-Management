import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { listStaffActiveHikes } from '../../../src/api/hikes.js';
import StaffHikesPage from '../../../src/pages/StaffHikesPage.jsx';

vi.mock('../../../src/api/hikes.js', () => ({ listStaffActiveHikes: vi.fn() }));
const hike = { id: 1, hikerName: 'Anna Rossi', destination: 'Lago Chiaretto', departureLocation: 'Edelweiss Hut', routeDescription: 'Follow the alpine trail.', departureDate: '2026-12-10', departureTime: '08:00', returnDate: '2026-12-10', returnTime: '12:30', status: 'overdue', hikerPhone: '+1 202 555 0101', emergencyContact: 'Emergency contact (demo): +1 202 555 0102', passages: [{ name: 'Colle del Viso' }, { name: 'Lago Grande' }] };
const later = { ...hike, id: 2, hikerName: 'Marco Bianchi', destination: 'Viso Mozzo', returnTime: '16:00', status: 'active', hikerPhone: null, emergencyContact: null };

describe('MH-21 staff hike monitoring', () => {
  beforeEach(() => { vi.resetAllMocks(); });
  afterEach(() => { vi.useRealTimers(); });

  it('orders by return time, filters by server status and searches by hiker or destination', async () => {
    listStaffActiveHikes.mockResolvedValue([later, hike]);
    const user = userEvent.setup();
    render(<StaffHikesPage/>);
    const cards = await screen.findAllByRole('button', { name: /view hike #/i });
    expect(cards[0]).toHaveAccessibleName(/Anna Rossi/);
    expect(cards[1]).toHaveAccessibleName(/Marco Bianchi/);
    const filters = screen.getByRole('group', { name: /filter active hikes/i });
    await user.click(within(filters).getByRole('button', { name: /overdue/i }));
    expect(screen.queryByRole('button', { name: /Marco Bianchi/i })).not.toBeInTheDocument();
    await user.click(within(filters).getByRole('button', { name: /all hikes/i }));
    await user.type(screen.getByRole('searchbox'), 'Mozzo');
    expect(screen.queryByRole('button', { name: /Anna Rossi/i })).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Marco Bianchi/i })).toBeInTheDocument();
  });

  it('shows ordered route details, return location and overdue status in a side drawer with contact details', async () => {
    listStaffActiveHikes.mockResolvedValue([hike]);
    const user = userEvent.setup();
    render(<StaffHikesPage/>);
    await user.click(await screen.findByRole('button', { name: /Anna Rossi/i }));
    const dialog = await screen.findByRole('dialog', { name: /Lago Chiaretto/i });
    expect(dialog).toHaveClass('offcanvas-end');
    expect(within(dialog).getByRole('region', { name: /hike route and return details/i })).toBeInTheDocument();
    expect(within(dialog).getByRole('link', { name: '+1 202 555 0101' })).toHaveAttribute('href', 'tel:+12025550101');
    expect(within(dialog).getByText('Emergency contact (demo): +1 202 555 0102')).toBeInTheDocument();
    expect(within(dialog).getByText('The expected return time has passed.')).toBeInTheDocument();
    expect(within(dialog).getByText('Follow the alpine trail.')).toBeInTheDocument();
    expect(within(dialog).getByText('Colle del Viso')).toBeInTheDocument();
    expect(within(dialog).getByText('Lago Grande')).toBeInTheDocument();
    expect(within(dialog).getByText('Return location')).toBeInTheDocument();
    expect(within(dialog).queryByRole('button', { name: /complete|check.in|cancel hike/i })).not.toBeInTheDocument();
    await user.click(within(dialog).getByRole('button', { name: /^close$/i }));
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
  });

  it('opens one side drawer at a time, closes with Escape and handles missing contacts', async () => {
    listStaffActiveHikes.mockResolvedValue([hike, later]);
    const user = userEvent.setup();
    render(<StaffHikesPage/>);
    await user.click(await screen.findByRole('button', { name: /Anna Rossi/i }));
    const first = await screen.findByRole('dialog', { name: /Lago Chiaretto/i });
    expect(within(first).getByText('The expected return time has passed.')).toBeInTheDocument();
    await user.click(within(first).getByRole('button', { name: /^close$/i }));
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    await user.click(screen.getByRole('button', { name: /Marco Bianchi/i }));
    const details = await screen.findByRole('dialog', { name: /Viso Mozzo/i });
    expect(within(details).getAllByText('Not available')).toHaveLength(2);
    expect(within(details).queryByRole('link')).not.toBeInTheDocument();
    expect(screen.getAllByRole('dialog')).toHaveLength(1);
    await user.keyboard('{Escape}');
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    await user.click(within(screen.getByRole('group', { name: /filter active hikes/i })).getByRole('button', { name: /on schedule/i }));
    expect(screen.queryByRole('button', { name: /Anna Rossi/i })).not.toBeInTheDocument();
  });

  it('handles loading, empty and failed requests with retry', async () => {
    listStaffActiveHikes.mockRejectedValueOnce(new Error('offline')).mockResolvedValueOnce([]);
    const user = userEvent.setup();
    render(<StaffHikesPage/>);
    expect(screen.getByText('Loading active hikes…')).toBeInTheDocument();
    expect(await screen.findByRole('alert')).toHaveTextContent('We could not refresh active hikes.');
    await user.click(screen.getByRole('button', { name: /try again/i }));
    expect(await screen.findByText('No active hikes')).toBeInTheDocument();
  });

  it('refreshes on reconnect and closes details if the hike is no longer active', async () => {
    listStaffActiveHikes.mockResolvedValueOnce([hike]).mockResolvedValueOnce([]);
    const user = userEvent.setup();
    render(<StaffHikesPage/>);
    await user.click(await screen.findByRole('button', { name: /Anna Rossi/i }));
    expect(await screen.findByRole('dialog', { name: /Lago Chiaretto/i })).toBeInTheDocument();
    act(() => window.dispatchEvent(new Event('online')));
    expect(await screen.findByText('This hike is no longer in the active list.')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Anna Rossi/i })).not.toBeInTheDocument();
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
  });
});
