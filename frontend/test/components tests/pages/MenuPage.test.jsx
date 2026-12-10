import { describe, it, expect, vi, beforeEach } from 'vitest';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router';
import MenuPage from '../../../src/pages/MenuPage.jsx';
import { getPublicMenus } from '../../../src/api/menus.js';

vi.mock('../../../src/api/menus.js', () => ({ getPublicMenus: vi.fn() }));
const lunch = { slotId: 1, startTime: '12:00', endTime: '13:00', menus: [{ name: 'Mountain lunch', content: '<p>Polenta €18</p>' }] };
const empty = { slotId: 2, startTime: '13:00', endTime: '14:00', menus: [] };
const show = () => render(<MemoryRouter><MenuPage /></MemoryRouter>);

describe('MenuPage Component Tests', () => {
  beforeEach(() => { getPublicMenus.mockReset(); getPublicMenus.mockResolvedValue([]); });

  it('renders the banner, meal filters and availability link', async () => {
    show();
    expect(screen.getByText(/food & drinks/i)).toBeInTheDocument();
    expect(screen.getByRole('heading', { level: 1, name: /our menu/i })).toBeInTheDocument();
    expect(screen.getByText(/discover what is being served/i)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Lunch' })).toHaveAttribute('aria-pressed', 'true');
    expect(await screen.findByRole('heading', { name: /no services scheduled/i })).toBeInTheDocument();
    const link = screen.getByRole('link', { name: /check availability/i });
    expect(link.getAttribute('href')).toMatch(/^\/availability\?date=\d{4}-\d{2}-\d{2}&meal=lunch$/);
  });

  it('shows the single assigned menu immediately and closes it with the service', async () => {
    getPublicMenus.mockResolvedValue([lunch, empty]);
    const user = userEvent.setup();
    show();
    const service = await screen.findByRole('button', { name: /12:00.*13:00.*Mountain lunch/i });
    expect(service).toHaveAttribute('aria-expanded', 'false');
    await user.click(service);
    expect(service).toHaveAttribute('aria-expanded', 'true');
    expect(screen.getByText('Polenta €18')).toBeInTheDocument();
    expect(screen.queryByRole('group', { name: /choose a menu/i })).not.toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: /close service/i }));
    expect(screen.queryByText('Polenta €18')).not.toBeInTheDocument();
    expect(service).toHaveAttribute('aria-expanded', 'false');
  });

  it('preserves date, meal, guests and service from a contextual link', async () => {
    getPublicMenus.mockResolvedValue([lunch, empty]);
    render(<MemoryRouter initialEntries={['/menu?date=2099-12-19&meal=lunch&guests=4&slot=1']}><MenuPage /></MemoryRouter>);
    expect(await screen.findByText('Polenta €18')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /check availability/i })).toHaveAttribute('href', '/availability?date=2099-12-19&meal=lunch&guests=4&slot=1');
    expect(getPublicMenus).toHaveBeenCalledWith(expect.objectContaining({ date: '2099-12-19', meal: 'lunch' }));
  });

  it('keeps distinct legacy menu copies selectable without showing another slot menu', async () => {
    getPublicMenus.mockResolvedValue([{ ...lunch, menus: [...lunch.menus, { name: 'Vegetarian lunch', content: '<p>Risotto</p>' }] }, empty]);
    const user = userEvent.setup();
    show();
    await user.click(await screen.findByRole('button', { name: /12:00.*13:00/ }));
    await user.click(within(screen.getByRole('group', { name: /choose a menu/i })).getByRole('button', { name: /vegetarian lunch/i }));
    expect(screen.getByText('Risotto')).toBeInTheDocument();
    expect(screen.queryByText('Polenta €18')).not.toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: /13:00.*14:00/ }));
    expect(screen.queryByText('Risotto')).not.toBeInTheDocument();
  });

  it('shows coming soon only for the selected empty service and resets when the meal changes', async () => {
    getPublicMenus.mockResolvedValueOnce([lunch, empty]);
    const user = userEvent.setup();
    show();

    await user.click(await screen.findByRole('button', { name: /13:00.*14:00/ }));
    expect(screen.getByRole('heading', { name: /menu coming soon/i })).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Breakfast' }));
    expect(await screen.findByRole('heading', { name: /no services scheduled/i })).toBeInTheDocument();
    expect(screen.queryByRole('heading', { name: /menu coming soon/i })).not.toBeInTheDocument();
    expect(getPublicMenus).toHaveBeenLastCalledWith(expect.objectContaining({ meal: 'breakfast' }));
  });

  it('updates fetched date and availability CTA for past vs future dates', async () => {
    const user = userEvent.setup();
    show();

    const dateInput = screen.getByLabelText(/choose your visit date/i);
    await user.click(dateInput);
    const dialog = await screen.findByRole('dialog');
    const dayButtons = within(dialog).getAllByRole('button').filter(btn => /^\d+$/.test(btn.textContent?.trim() || ''));
    const targetDay = dayButtons.find(btn => btn.textContent.trim() === '1') || dayButtons[0];
    await user.click(targetDay);

    await waitFor(() => {
      expect(getPublicMenus).toHaveBeenCalledTimes(2);
    });

    const calledDate = getPublicMenus.mock.calls.at(-1)[0].date;
    const todayIso = new Intl.DateTimeFormat('sv-SE', {
      timeZone: 'Europe/Rome',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    }).format(new Date());

    const availabilityLink = screen.getByRole('link', { name: /check (upcoming )?availability/i });
    if (calledDate < todayIso) {
      expect(screen.getByText(/explore upcoming services and plan your next visit\./i)).toBeInTheDocument();
      expect(availabilityLink.getAttribute('href')).toBe(`/availability?date=${todayIso}&meal=lunch`);
    } else {
      expect(availabilityLink.getAttribute('href')).toBe(`/availability?date=${calledDate}&meal=lunch`);
    }

    fireEvent.change(dateInput, { target: { value: calledDate } });
    expect(getPublicMenus).toHaveBeenCalledTimes(2);
  });

  it('reports real API errors, uses fallback error message, and retries successfully', async () => {
    getPublicMenus.mockRejectedValueOnce(new Error('Network unavailable')).mockRejectedValueOnce({});
    const user = userEvent.setup();
    show();

    expect(await screen.findByRole('alert')).toHaveTextContent('Network unavailable');
    await user.click(screen.getByRole('button', { name: /try again/i }));

    expect(await screen.findByRole('alert')).toHaveTextContent('Unable to load menus.');

    getPublicMenus.mockResolvedValueOnce([]);
    await user.click(screen.getByRole('button', { name: /try again/i }));
    expect(await screen.findByRole('heading', { name: /no services scheduled/i })).toBeInTheDocument();
    expect(getPublicMenus).toHaveBeenCalledTimes(3);
  });
});
