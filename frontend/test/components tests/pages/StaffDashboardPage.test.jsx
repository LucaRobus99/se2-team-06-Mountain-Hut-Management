import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, waitFor, within, fireEvent } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import userEvent from '@testing-library/user-event';
import StaffDashboardPage from '../../../src/pages/StaffDashboardPage.jsx';
import { hutNowKey } from '../../../src/utils/bookingList.js';

vi.mock('../../../src/utils/bookingList.js', async importOriginal => ({ ...(await importOriginal()), hutNowKey: vi.fn(() => '2026-11-15T08:00') }));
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
  id, meal, startTime, endTime, status,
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
    vi.clearAllMocks();
    hutNowKey.mockReturnValue('2026-11-15T08:00');
    listStaffSlots.mockReset();
    listStaffOccupancy.mockReset();
    listSlotMenus.mockReset();
    listStaffSlots.mockResolvedValue({ slots: sample() });
    listStaffOccupancy.mockRejectedValue(Object.assign(new Error('Not found'), { status: 404 }));
    listSlotMenus.mockResolvedValue({ menus: [{ id: 7, name: 'Mountain lunch' }], editable: true });
  });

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
    expect(within(table).getAllByRole('columnheader')).toHaveLength(7);
    expect(table.querySelectorAll('.occupancy-mobile-label')).toHaveLength(8);
    expect(table.querySelector('.occupancy-mobile-label')).toHaveAttribute('aria-hidden', 'true');
    expect(within(table).getByText('Full')).toBeInTheDocument();
    await user.click(within(table).getByRole('button', { name: 'Show details for Lunch 12:00' }));
    expect(await within(table).findByText('Mountain lunch')).toBeInTheDocument();
    expect(within(table).getByRole('button', { name: 'Hide details for Lunch 12:00' }).closest('tr')).toHaveClass('is-expanded');
    expect(table.querySelectorAll('.occupancy-data-row.is-expanded')).toHaveLength(1);
    expect(within(table).getByText('T1')).toBeInTheDocument();
    expect(within(table).getByText('18/24')).toBeInTheDocument();
    await user.click(within(table).getByRole('button', { name: 'Hide details for Lunch 12:00' }));
    expect(within(table).queryByText('T1')).not.toBeInTheDocument();
    expect(table.querySelector('.occupancy-data-row.is-expanded')).toBeNull();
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

  it('distinguishes elapsed, ongoing and upcoming slots in cards and table without changing occupancy', async () => {
    hutNowKey.mockReturnValue('2026-11-15T13:30');
    listStaffSlots.mockResolvedValue({ slots: [
      slot(1, 'lunch', '12:00', '13:00', 24, 6),
      slot(2, 'lunch', '13:00', '14:00', 24, 0),
      slot(3, 'dinner', '19:00', '20:00', 32, 32),
      slot(4, 'dinner', '20:00', '21:00', 16, 16, 'off'),
    ] });
    renderPage();
    const card = (await byTime('12:00 – 13:00')).closest('article');
    expect(within(card).getByText('Past')).toBeInTheDocument();
    expect(card.querySelector(':scope > p')).toBeNull();
    expect(card.querySelector('.occupancy-tables-hint')).toBeNull();
    expect(screen.getByText('In progress')).toBeInTheDocument();
    expect(screen.getByText('Available')).toBeInTheDocument();
    expect(screen.getByText('Not bookable')).toBeInTheDocument();
    expect(stats('Booked seats')).toHaveTextContent('42');
    await userEvent.click(screen.getByRole('button', { name: 'Table', exact: true }));
    const table = screen.getByRole('table');
    for (const status of ['Past', 'In progress', 'Available', 'Not bookable']) {
      expect(within(table).getByText(status)).toBeInTheDocument();
    }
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
