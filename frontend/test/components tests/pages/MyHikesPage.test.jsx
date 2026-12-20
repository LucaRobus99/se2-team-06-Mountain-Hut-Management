import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, waitFor, act, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router';
import MyHikesPage from '../../../src/pages/MyHikesPage.jsx';
import { hikeDelayTone } from '../../../src/utils/hikeStatus.js';
import { listHikes, completeHike } from '../../../src/api/hikes.js';

vi.mock('../../../src/api/hikes.js', () => ({ listHikes: vi.fn(), completeHike: vi.fn() }));
vi.mock('../../../src/components/SavedHikeSummary.jsx', () => ({ SavedHikeSummary: ({ hike }) => <div data-testid="saved-hike-summary">Summary for {hike.destination}</div> }));

const planned = { id: 1, destination: 'Seceda', departureDate: '2026-12-10', departureTime: '08:00', returnDate: '2026-12-10', returnTime: '16:00', status: 'planned' };
const completed = { ...planned, id: 2, destination: 'Rifugio Odle', departureDate: '2026-11-20', returnDate: '2026-11-20', status: 'completed', completedAt: '2026-11-21T07:40:00Z' };
// Statuses are what the server projects for the fixed clock (2026-12-04 13:00 hut time).
const overdue = { ...planned, id: 3, destination: 'Alpe di Siusi', departureDate: '2026-12-01', returnDate: '2026-12-01', status: 'overdue' };
const cancelled = { ...planned, id: 4, destination: 'Sassolungo', status: 'cancelled', completedAt: '2026-12-03T15:30' };
const active = { ...planned, id: 5, destination: 'Col Raiser', departureDate: '2026-12-04', returnDate: '2026-12-04', status: 'active' };
const sampleHikes = [planned, completed, overdue, cancelled, active];
const tab = name => screen.getByRole('button', { name: new RegExp(`^${name}\\s*\\d*$`, 'i') });
const open = (user, id) => user.click(screen.getByRole('button', { name: new RegExp(`open hike #${id}:`, 'i') }));
const details = () => within(screen.getByRole('region', { name: 'Hike details' }));
function renderPage(state) { return render(<MemoryRouter initialEntries={[{ pathname: '/my-hikes', state }]}><MyHikesPage/></MemoryRouter>); }

describe('My Hikes — MH-22', () => {
  beforeEach(() => {
    vi.resetAllMocks();
    vi.useFakeTimers({ toFake: ['Date', 'setInterval', 'clearInterval'] });
    vi.setSystemTime(new Date('2026-12-04T12:00:00Z'));
    listHikes.mockResolvedValue(sampleHikes);
  });
  afterEach(() => vi.useRealTimers());

  it('prioritizes active and overdue hikes without treating an elapsed return as completion', async () => {
    renderPage();
    expect(screen.getByRole('status')).toHaveTextContent('Loading your hikes');
    await screen.findByRole('button', { name: /open hike #3:/i });
    expect(tab('Active')).toHaveAttribute('aria-pressed', 'true');
    expect(tab('Active')).toHaveTextContent('2');
    expect(tab('Upcoming')).toHaveTextContent('1');
    expect(tab('Past')).toHaveTextContent('1');
    expect(tab('Cancelled')).toHaveTextContent('1');
    const user = userEvent.setup();
    const overdueCard = screen.getByRole('button', { name: /open hike #3:/i }).closest('article');
    expect(within(overdueCard).getByText('Overdue')).toBeInTheDocument();
    expect(overdueCard.querySelector('.eh-manage-card-text > strong')).toHaveTextContent(/^Alpe di Siusi$/);
    expect(overdueCard.querySelector('.eh-manage-card-text small')).toHaveTextContent('Expected return: 16:00');
    expect(overdueCard.querySelector('.eh-my-hike-card-summary')).toHaveTextContent('Expected return: 16:00');
    expect(within(overdueCard.querySelector('.eh-my-hike-card-summary')).getByText('Overdue')).toBeInTheDocument();
    expect(overdueCard.querySelector('.eh-my-hike-card-actions')).not.toHaveTextContent('Overdue');
    expect(within(overdueCard).queryByText(/Hike #3/i)).not.toBeInTheDocument();
    await open(user, 3);
    expect(within(overdueCard).queryByText('Overdue')).not.toBeInTheDocument();
    expect(details().getByText('Overdue')).toBeInTheDocument();
    expect(details().getByRole('button', { name: 'Confirm safe arrival' })).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: /close hike #3:/i }));
    expect(screen.queryByRole('region', { name: 'Hike details' })).not.toBeInTheDocument();
    await user.click(tab('Upcoming'));
    await open(user, 1);
    expect(details().getByText('Planned')).toBeInTheDocument();
    expect(details().getByRole('button', { name: 'Cancel hike' })).toBeInTheDocument();
    expect(details().getByRole('link', { name: 'View full details' })).toHaveAttribute('href', '/my-hikes/confirmation/1');
  });

  it('shows only destination and relevant time or cancellation date on each card', async () => {
    const user = userEvent.setup();
    const overnight = { ...active, returnDate: '2026-12-05', returnTime: '07:30' };
    listHikes.mockResolvedValueOnce([planned, completed, overdue, cancelled, overnight]);
    renderPage();
    await screen.findByRole('button', { name: /open hike #5:/i });
    function checkCard(id, destination, summary, day) {
      const card = screen.getByRole('button', { name: new RegExp(`open hike #${id}:`, 'i') }).closest('article');
      expect(card.querySelector('.eh-manage-card-text > strong')).toHaveTextContent(destination);
      expect(card.querySelector('.eh-manage-card-text small')).toHaveTextContent(summary);
      expect(card.querySelector('.eh-manage-day strong')).toHaveTextContent(day);
      expect(within(card).queryByText(/Hike #/i)).not.toBeInTheDocument();
    }
    checkCard(5, 'Col Raiser', 'Expected return: 07:30', '05');
    await user.click(tab('Upcoming'));
    checkCard(1, 'Seceda', 'Expected departure: 08:00', '10');
    await user.click(tab('Past'));
    checkCard(2, 'Rifugio Odle', 'Actual return: 08:40', '21');
    await user.click(tab('Cancelled'));
    checkCard(4, 'Sassolungo', 'Cancelled on 3 December 2026', '10');
    await open(user, 4);
    expect(details().getByText('HIKE #4')).toBeInTheDocument();
  });

  it('does not invent a completion time or cancellation date for legacy terminal hikes', async () => {
    listHikes.mockResolvedValueOnce([{ ...completed, completedAt: null }, { ...cancelled, completedAt: null }]);
    const user = userEvent.setup();
    renderPage();
    await screen.findByRole('heading', { name: 'No upcoming hikes' });
    await user.click(tab('Past'));
    expect(screen.getByText('Safe arrival recorded')).toBeInTheDocument();
    await user.click(tab('Cancelled'));
    expect(screen.getByText('Cancelled before departure')).toBeInTheDocument();
  });

  it('dismisses the confirmation without an API request and only moves a hike after success', async () => {
    const user = userEvent.setup();
    renderPage();
    await screen.findByRole('button', { name: /open hike #5:/i });
    await open(user, 5);
    await user.click(details().getByRole('button', { name: 'Confirm safe arrival' }));
    expect(within(screen.getByRole('dialog')).getByText('Expected return')).toBeInTheDocument();
    await user.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Go back' }));
    expect(completeHike).not.toHaveBeenCalled();
    let resolve;
    completeHike.mockImplementationOnce(() => new Promise(r => { resolve = r; }));
    await user.click(details().getByRole('button', { name: 'Confirm safe arrival' }));
    await user.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Confirm arrival' }));
    expect(within(screen.getByRole('dialog')).getByRole('button', { name: 'Saving…' })).toBeDisabled();
    expect(completeHike).toHaveBeenCalledWith(5, expect.any(AbortSignal));
    expect(completeHike).toHaveBeenCalledTimes(1);
    await act(async () => resolve({ id: 5, status: 'completed', completedAt: '2026-12-04T12:00:00Z' }));
    expect(tab('Past')).toHaveAttribute('aria-pressed', 'true');
    expect(details().getByText('Completed')).toBeInTheDocument();
    const recorded = details().getByText('Safe arrival recorded');
    const summary = details().getByTestId('saved-hike-summary');
    expect(recorded).toBeInTheDocument();
    expect(recorded.closest('.eh-hike-closure')).toHaveTextContent('4 December 2026');
    expect(recorded.closest('.eh-hike-closure')).not.toHaveTextContent('hut time');
    expect(summary).not.toHaveTextContent('Safe arrival recorded');
    expect(recorded.compareDocumentPosition(summary) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(details().queryByRole('button', { name: 'Confirm safe arrival' })).not.toBeInTheDocument();
    expect(details().getByTestId('saved-hike-summary')).toHaveTextContent('Col Raiser');
  });

  it('cancels a future hike and uses the returned terminal status', async () => {
    const user = userEvent.setup();
    completeHike.mockResolvedValueOnce({ id: 1, status: 'cancelled', completedAt: '2026-12-04T12:00:00Z' });
    renderPage();
    await screen.findByRole('button', { name: /open hike #5:/i });
    await user.click(tab('Upcoming'));
    await open(user, 1);
    await user.click(details().getByRole('button', { name: 'Cancel hike' }));
    await user.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Confirm cancellation' }));
    await waitFor(() => expect(tab('Cancelled')).toHaveAttribute('aria-pressed', 'true'));
    expect(details().getByText('Hike cancelled')).toBeInTheDocument();
    expect(details().getByText('Cancelled')).toHaveClass('is-cancelled');
    expect(screen.getByText('Your hike has been cancelled.')).toHaveClass('eh-hike-success-note');
    expect(details().queryByRole('button', { name: 'Cancel hike' })).not.toBeInTheDocument();
  });

  it('preserves the open hike on request failure and permits retry', async () => {
    const user = userEvent.setup();
    completeHike.mockRejectedValueOnce(new Error('Server unavailable')).mockResolvedValueOnce({ id: 3, status: 'completed' });
    renderPage();
    await screen.findByRole('button', { name: /open hike #3:/i });
    await open(user, 3);
    await user.click(details().getByRole('button', { name: 'Confirm safe arrival' }));
    await user.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Confirm arrival' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Server unavailable');
    await user.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Confirm arrival' }));
    await waitFor(() => expect(tab('Past')).toHaveAttribute('aria-pressed', 'true'));
  });

  it('shows the server status after a refresh and measures lateness with hut time', async () => {
    const elapsing = { ...active, returnTime: '13:01' };
    listHikes.mockResolvedValueOnce([elapsing]).mockResolvedValue([{ ...elapsing, status: 'overdue' }]);
    const user = userEvent.setup();
    renderPage();
    await screen.findByRole('button', { name: /open hike #5:/i });
    await open(user, 5);
    expect(details().getByText('On schedule')).toBeInTheDocument();
    await act(async () => { await vi.advanceTimersByTimeAsync(120000); });
    expect(details().getByText('Overdue')).toHaveClass('is-warning');
    expect(screen.getByRole('button', { name: /close hike #5:/i }).closest('article')).toHaveClass('is-warning');
    await act(async () => { await vi.advanceTimersByTimeAsync(30 * 60000); });
    expect(details().getByText('Overdue')).toHaveClass('is-late');
    expect(tab('Active')).toHaveTextContent('1');
    expect(tab('Past')).toHaveTextContent('0');
  });

  it('asks for a fresh confirmation if departure passes while cancelling', async () => {
    const departing = { ...active, departureTime: '13:01' };
    listHikes.mockResolvedValueOnce([{ ...departing, status: 'planned' }]).mockResolvedValue([departing]);
    const user = userEvent.setup();
    renderPage();
    await screen.findByRole('button', { name: /open hike #5:/i });
    await open(user, 5);
    await user.click(details().getByRole('button', { name: 'Cancel hike' }));
    await act(async () => { await vi.advanceTimersByTimeAsync(60000); });
    await user.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Confirm cancellation' }));
    expect(completeHike).not.toHaveBeenCalled();
    expect(screen.getByRole('alert')).toHaveTextContent('The hike status has changed');
    expect(within(screen.getByRole('dialog')).getByRole('button', { name: 'Confirm arrival' })).toBeInTheDocument();
  });

  it('keeps the warning threshold visual only, including a return on the previous day', () => {
    const hike = { ...active, returnTime: '23:50', status: 'overdue' };
    expect(hikeDelayTone({ ...hike, status: 'active' }, '2026-12-05T00:20')).toBe('');
    expect(hikeDelayTone(hike, '2026-12-05T00:20')).toBe('warning');
    expect(hikeDelayTone(hike, '2026-12-05T00:21')).toBe('late');
    expect(hikeDelayTone({ ...hike, status: 'completed' }, '2026-12-05T00:21')).toBe('');
  });

  it('handles empty lists, registered notice and retry', async () => {
    listHikes.mockRejectedValueOnce(new Error('No route for GET /api/hikes')).mockResolvedValueOnce([]);
    const user = userEvent.setup();
    renderPage({ registered: true });
    expect(await screen.findByRole('alert')).toHaveTextContent('Hike registrations are not available');
    await user.click(screen.getByRole('button', { name: 'Try again' }));
    expect(await screen.findByRole('heading', { name: 'No upcoming hikes' })).toBeInTheDocument();
    expect(screen.getByText('Your hike has been registered.')).toBeInTheDocument();
    await user.click(tab('Cancelled'));
    expect(screen.getByRole('heading', { name: 'No cancelled hikes' })).toBeInTheDocument();
  });
});
