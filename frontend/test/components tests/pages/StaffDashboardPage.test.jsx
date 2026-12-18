import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, waitFor, within, fireEvent } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import userEvent from '@testing-library/user-event';
import StaffDashboardPage from '../../../src/pages/StaffDashboardPage.jsx';
import { listSlotMenus } from '../../../src/api/menus.js';
import { listStaffSlots, listStaffOccupancy } from '../../../src/api/slots.js';

vi.mock('../../../src/api/slots.js', () => ({
  listStaffSlots: vi.fn(),
  listStaffOccupancy: vi.fn(),
  mealLabel: vi.fn(meal => ({ breakfast: 'Breakfast', lunch: 'Lunch', aperitivo: 'Aperitif', dinner: 'Dinner' })[meal] || meal),
  todayInHut: vi.fn(() => '2026-11-15'),
}));
vi.mock('../../../src/api/menus.js', () => ({ listSlotMenus: vi.fn() }));

const slot = (id, meal, startTime, endTime, seats, freeSeats, status = 'available') => ({
  id, date: '2026-11-15', meal, startTime, endTime, status,
  tables: [{ tableId: id, tableIdentifier: `T${id}`, seats, freeSeats }],
});
const sample = () => [
  slot(1, 'lunch', '12:00', '13:00', 24, 6),
  slot(2, 'lunch', '13:00', '14:00', 24, 0),
  slot(3, 'dinner', '19:00', '20:00', 32, 32),
  slot(4, 'aperitivo', '17:00', '18:00', 20, 14),
];
function renderPage() { return render(<MemoryRouter><StaffDashboardPage /></MemoryRouter>); }
function stats(label) {
  const element = screen.getByText(label, { selector: '.staff-stat span' }).closest('.staff-stat');
  return element.querySelector('strong');
}
function dailyTableCount() { return screen.getByText('Tables booked across slots').parentElement.querySelector('strong'); }
function byTime(time) { return screen.findByRole('heading', { name: time, level: 3 }); }

describe('StaffDashboardPage Component Integration Tests', () => {
  beforeEach(() => {
    // 08:00 at the hut, before every sample slot. Only Date is faked; timers stay real.
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2026-11-15T07:00:00Z'));
    vi.clearAllMocks();
    listStaffSlots.mockReset();
    listStaffOccupancy.mockReset();
    listSlotMenus.mockReset();
    listStaffSlots.mockResolvedValue({ slots: sample() });
    listStaffOccupancy.mockRejectedValue(Object.assign(new Error('Not found'), { status: 404 }));
    listSlotMenus.mockResolvedValue({ menus: [{ id: 7, name: 'Mountain lunch' }], editable: true });
  });

  afterEach(() => { vi.useRealTimers(); });

  it('shows loading and five dash placeholders before slots resolve', async () => {
    let resolveSlots;
    listStaffSlots.mockReturnValueOnce(new Promise(resolve => { resolveSlots = resolve; }));
    renderPage();
    expect(screen.getByText(/loading slots…/i)).toBeInTheDocument();
    expect(screen.getAllByText('—')).toHaveLength(5);
    resolveSlots({ slots: [] });
    expect(await screen.findByText(/no slots configured/i)).toBeInTheDocument();
    expect(stats('Booked seats')).toHaveTextContent('0');
    expect(screen.getByRole('link', { name: /create a slot/i })).toHaveAttribute('href', '/staff/slots');
  });

  it('renders the existing overview, total and per-slot counts including full and empty slots', async () => {
    renderPage();
    expect(screen.getByRole('heading', { level: 1, name: /overview/i })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /manage slots/i })).toHaveAttribute('href', '/staff/slots');
    const card = (await byTime('12:00 – 13:00')).closest('article');
    expect(stats('Scheduled slots')).toHaveTextContent('4');
    expect(stats('Configured seats')).toHaveTextContent('100');
    expect(stats('Booked seats')).toHaveTextContent('48');
    expect(stats('Remaining seats')).toHaveTextContent('52');
    expect(stats('Daily occupancy')).toHaveTextContent('48%');
    expect(dailyTableCount()).toHaveTextContent('3/4');
    expect(screen.getByRole('progressbar', { name: 'Daily occupancy percentage' })).toHaveAttribute('value', '48');
    expect(within(card).getByText('18/24')).toBeInTheDocument();
    expect(within(card).getByText('1/1 tables booked')).toBeInTheDocument();
    expect(within(card).getByText('18', { selector: 'strong' })).toBeInTheDocument();
    expect(within(card).getByText('6', { selector: 'strong' })).toBeInTheDocument();
    expect(within(card).getByRole('progressbar')).toHaveAttribute('value', '75');
    expect(screen.getByText('Full')).toBeInTheDocument();
    expect(screen.getByText('0 of 32 seats booked')).toBeInTheDocument();
    expect(await within(card).findByText('Mountain lunch')).toBeInTheDocument();
    expect(listSlotMenus).toHaveBeenCalledWith(1);
  });

  it('keeps daily totals when filtering and switches to the table with expandable details', async () => {
    const user = userEvent.setup();
    renderPage();
    await byTime('12:00 – 13:00');
    await user.click(screen.getByRole('button', { name: 'Lunch', exact: true }));
    expect(screen.getAllByRole('article')).toHaveLength(2);
    expect(stats('Booked seats')).toHaveTextContent('48');
    expect(stats('Daily occupancy')).toHaveTextContent('48%');
    await user.click(screen.getByRole('button', { name: 'Table', exact: true }));
    const table = screen.getByRole('table');
    expect(within(table).getAllByRole('row')).toHaveLength(3);
    expect(within(table).getByText('Full')).toBeInTheDocument();
    await user.click(within(table).getByRole('button', { name: 'Show details for Lunch 12:00' }));
    expect(await within(table).findByText('Mountain lunch')).toBeInTheDocument();
    expect(within(table).getByText('T1')).toBeInTheDocument();
    expect(within(table).getByText('18/24')).toBeInTheDocument();
    await user.click(within(table).getByRole('button', { name: 'Hide details for Lunch 12:00' }));
    expect(within(table).queryByText('T1')).not.toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Breakfast', exact: true }));
    expect(screen.getByText('No matching slots')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Aperitif', exact: true }));
    expect(within(screen.getByRole('table')).getByText('Aperitif')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Cards', exact: true }));
    expect(await byTime('17:00 – 18:00')).toBeInTheDocument();
  });

  it('distinguishes free, partially booked and full tables and counts only tables with bookings', async () => {
    listStaffSlots.mockResolvedValue({ slots: [{ ...slot(1, 'lunch', '12:00', '13:00', 24, 6), tables: [
      { tableId: 1, tableIdentifier: 'T1', seats: 4, freeSeats: 4 },
      { tableId: 2, tableIdentifier: 'T2', seats: 6, freeSeats: 3 },
      { tableId: 3, tableIdentifier: 'T3', seats: 8, freeSeats: 0 },
    ] }] });
    renderPage();
    const card = (await byTime('12:00 – 13:00')).closest('article');
    expect(stats('Daily occupancy')).toHaveTextContent('61%');
    expect(dailyTableCount()).toHaveTextContent('2/3');
    expect(within(card).getByText('2/3 tables booked')).toBeInTheDocument();
    expect(within(card).getByText('0/4').closest('.occupancy-table-chip')).toHaveClass('is-free');
    expect(within(card).getByText('3/6').closest('.occupancy-table-chip')).toHaveClass('is-partial');
    expect(within(card).getByText('8/8').closest('.occupancy-table-chip')).toHaveClass('is-full');
  });

  it('keeps unknown table occupancy distinct from zero bookings', async () => {
    listStaffSlots.mockResolvedValue({ slots: [slot(1, 'lunch', '12:00', '13:00', 6, undefined)] });
    renderPage();
    const card = (await byTime('12:00 – 13:00')).closest('article');
    expect(stats('Daily occupancy')).toHaveTextContent('—');
    expect(dailyTableCount()).toHaveTextContent('—/1');
    expect(within(card).getByText('—/6').closest('.occupancy-table-chip')).toHaveClass('is-unknown');
  });

  it('marks an explicitly non-bookable slot without excluding its capacity', async () => {
    listStaffSlots.mockResolvedValue({ slots: [slot(1, 'lunch', '12:00', '13:00', 6, 2, 'off')] });
    renderPage();
    expect(await screen.findByText('Not bookable')).toBeInTheDocument();
    expect(stats('Configured seats')).toHaveTextContent('6');
    expect(stats('Booked seats')).toHaveTextContent('4');
  });

  it('labels a slot without tables as "No tables", not as full or unavailable', async () => {
    const user = userEvent.setup();
    listStaffSlots.mockResolvedValue({ slots: [{ ...slot(1, 'lunch', '12:00', '13:00', 6, 6), tables: [] }] });
    renderPage();
    expect(await screen.findByText('No tables')).toHaveClass('staff-status--off');
    expect(screen.getByText('No seats to book')).toBeInTheDocument();
    expect(screen.queryByText('Full')).not.toBeInTheDocument();
    expect(screen.queryByText('Occupancy unavailable')).not.toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Table', exact: true }));
    expect(within(screen.getByRole('table')).getByText('No tables')).toBeInTheDocument();
  });

  // Hut time is UTC+1 in November.
  it.each([
    ['one minute before the start', '2026-11-15T10:59:00Z', 'Available'],
    ['at the start', '2026-11-15T11:00:00Z', 'In progress'],
    ['one minute before the end', '2026-11-15T11:59:00Z', 'In progress'],
    ['at the end', '2026-11-15T12:00:00Z', 'Ended'],
    ['on a later day', '2026-11-16T07:00:00Z', 'Ended'],
  ])('shows the status of a 12:00-13:00 slot %s and keeps its seat counts', async (_when, time, status) => {
    vi.setSystemTime(new Date(time));
    listStaffSlots.mockResolvedValue({ slots: [slot(1, 'lunch', '12:00', '13:00', 24, 6)] });
    renderPage();
    const card = (await byTime('12:00 – 13:00')).closest('article');
    expect(card.querySelector('.staff-status')).toHaveTextContent(status);
    expect(within(card).getByText('18 of 24 seats booked')).toBeInTheDocument();
  });

  it('shows "Ended" instead of "Full" for a past slot that was full', async () => {
    vi.setSystemTime(new Date('2026-11-16T07:00:00Z'));
    listStaffSlots.mockResolvedValue({ slots: [slot(1, 'lunch', '12:00', '13:00', 24, 0)] });
    renderPage();
    expect(await screen.findByText('Ended')).toBeInTheDocument();
    expect(screen.queryByText('Full')).not.toBeInTheDocument();
    expect(screen.getByText('24 of 24 seats booked')).toBeInTheDocument();
  });

  it('shows an error rather than false zero totals when the schedule request fails', async () => {
    listStaffSlots.mockRejectedValue(new Error('Failed to load slots database'));
    renderPage();
    expect(await screen.findByRole('alert')).toHaveTextContent('Failed to load slots database');
    expect(screen.getAllByText('—')).toHaveLength(5);
    expect(screen.queryByText('No slots configured')).not.toBeInTheDocument();
  });

  it('re-fetches on date change and retains the selected view and filter', async () => {
    const user = userEvent.setup();
    listStaffSlots.mockResolvedValueOnce({ slots: sample() }).mockResolvedValueOnce({ slots: [] });
    renderPage();
    await byTime('12:00 – 13:00');
    await user.click(screen.getByRole('button', { name: 'Lunch', exact: true }));
    await user.click(screen.getByRole('button', { name: 'Table', exact: true }));
    await user.click(screen.getByRole('button', { name: /choose schedule date/i }));
    await user.click(screen.getByRole('button', { name: '20 Nov 2026' }));
    await waitFor(() => expect(listStaffSlots).toHaveBeenLastCalledWith('2026-11-20'));
    expect(await screen.findByText('No slots configured')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Table', exact: true })).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByRole('button', { name: 'Lunch', exact: true })).toHaveAttribute('aria-pressed', 'true');
  });

  it('refreshes booked and remaining values on focus without changing the date', async () => {
    listStaffSlots.mockResolvedValueOnce({ slots: sample() }).mockResolvedValue({ slots: [slot(1, 'lunch', '12:00', '13:00', 24, 12)] });
    renderPage();
    await byTime('12:00 – 13:00');
    fireEvent(window, new Event('focus'));
    await waitFor(() => expect(stats('Booked seats')).toHaveTextContent('12'));
    expect(stats('Remaining seats')).toHaveTextContent('12');
    expect(listStaffSlots).toHaveBeenLastCalledWith('2026-11-15');
  });
});
