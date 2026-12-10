import { beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import SlotMenuButton from '../../../src/components/SlotMenuButton.jsx';
import { getPublicSlotMenu } from '../../../src/api/menus.js';

vi.mock('../../../src/api/menus.js', () => ({ getPublicSlotMenu: vi.fn() }));
const slot = { slotId: 7, date: '2099-12-19', meal: 'lunch', startTime: '12:00', endTime: '13:00', menus: [] };

describe('public slot menu drawer', () => {
  beforeEach(() => getPublicSlotMenu.mockReset());
  it('loads on demand and fetches the latest menu after reopening', async () => {
    getPublicSlotMenu.mockResolvedValueOnce({ ...slot, menus: [{ id: 1, name: 'Lunch', content: '<p>Polenta</p>' }] })
      .mockResolvedValueOnce({ ...slot, menus: [{ id: 1, name: 'Lunch', content: '<p>Risotto</p>' }] });
    const user = userEvent.setup();
    render(<SlotMenuButton slotId={7} />);
    expect(getPublicSlotMenu).not.toHaveBeenCalled();
    await user.click(screen.getByRole('button', { name: 'View menu' }));
    expect(await screen.findByText('Polenta')).toBeInTheDocument();
    expect(getPublicSlotMenu).toHaveBeenCalledWith(7, expect.objectContaining({ signal: expect.anything() }));
    await user.click(within(screen.getByRole('dialog')).getByRole('button', { name: /close/i }));
    await user.click(screen.getByRole('button', { name: 'View menu' }));
    expect(await screen.findByText('Risotto')).toBeInTheDocument();
    expect(screen.queryByText('Polenta')).not.toBeInTheDocument();
    expect(getPublicSlotMenu).toHaveBeenCalledTimes(2);
  });
  it('shows errors and retries without confusing them with a missing menu', async () => {
    getPublicSlotMenu.mockRejectedValueOnce(new Error('Network')).mockResolvedValueOnce(slot);
    const user = userEvent.setup();
    render(<SlotMenuButton slotId={7} />);
    await user.click(screen.getByRole('button', { name: 'View menu' }));
    expect(await screen.findByRole('alert')).toHaveTextContent("We couldn't load the menu");
    await user.click(screen.getByRole('button', { name: 'Try again' }));
    expect(await screen.findByRole('heading', { name: 'Menu coming soon' })).toBeInTheDocument();
  });
  it('handles a service that is no longer published', async () => {
    getPublicSlotMenu.mockResolvedValueOnce(null);
    const user = userEvent.setup();
    render(<SlotMenuButton slotId={7} />);
    await user.click(screen.getByRole('button', { name: 'View menu' }));
    expect(await screen.findByRole('heading', { name: 'Service unavailable' })).toBeInTheDocument();
  });
});
