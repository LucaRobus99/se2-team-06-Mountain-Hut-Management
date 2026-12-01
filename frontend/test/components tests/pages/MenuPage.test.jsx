import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, within } from '@testing-library/react';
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

  it('opens and closes service and menu independently, without automatically displaying menus', async () => {
    getPublicMenus.mockResolvedValue([lunch, empty]);
    const user = userEvent.setup(); show();
    const service = await screen.findByRole('button', { name: /12:00.*13:00/ });
    expect(service).toHaveAttribute('aria-expanded', 'false');
    expect(screen.queryByRole('group', { name: /choose a menu/i })).not.toBeInTheDocument();
    await user.click(service);
    expect(service).toHaveAttribute('aria-expanded', 'true');
    const menu = within(screen.getByRole('group', { name: /choose a menu/i })).getByRole('button', { name: /mountain lunch/i });
    expect(screen.queryByText('Polenta €18')).not.toBeInTheDocument();
    await user.click(menu);
    expect(menu).toHaveAttribute('aria-expanded', 'true');
    expect(screen.getByText('Polenta €18')).toBeInTheDocument();
    await user.click(menu);
    expect(screen.queryByText('Polenta €18')).not.toBeInTheDocument();
    await user.click(service);
    expect(screen.queryByRole('group', { name: /choose a menu/i })).not.toBeInTheDocument();
  });

  it('shows coming soon only for the selected empty service and resets when the meal changes', async () => {
    getPublicMenus.mockResolvedValueOnce([lunch, empty]);
    const user = userEvent.setup(); show();
    await user.click(await screen.findByRole('button', { name: /13:00.*14:00/ }));
    expect(screen.getByRole('heading', { name: /menu coming soon/i })).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Breakfast' }));
    expect(await screen.findByRole('heading', { name: /no services scheduled/i })).toBeInTheDocument();
    expect(screen.queryByRole('heading', { name: /menu coming soon/i })).not.toBeInTheDocument();
    expect(getPublicMenus).toHaveBeenLastCalledWith(expect.objectContaining({ meal: 'breakfast' }));
  });

  it('reports real API errors and retries successfully', async () => {
    getPublicMenus.mockRejectedValueOnce(new Error('Network unavailable'));
    const user = userEvent.setup(); show();
    expect(await screen.findByRole('alert')).toHaveTextContent('Network unavailable');
    await user.click(screen.getByRole('button', { name: /try again/i }));
    expect(await screen.findByRole('heading', { name: /no services scheduled/i })).toBeInTheDocument();
    expect(getPublicMenus).toHaveBeenCalledTimes(2);
  });
});
