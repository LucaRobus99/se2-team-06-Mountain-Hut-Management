import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import SlotMenuButton from '../../../src/components/SlotMenuButton.jsx';
import { getPublicSlotMenu } from '../../../src/api/menus.js';

vi.mock('../../../src/api/menus.js', () => ({
  getPublicSlotMenu: vi.fn(),
}));

vi.mock('../../../src/api/slots.js', () => ({
  mealLabel: vi.fn((meal) => (meal ? meal.charAt(0).toUpperCase() + meal.slice(1) : '')),
}));

const slot = {
  slotId: 7,
  date: '2099-12-19',
  meal: 'lunch',
  startTime: '12:00',
  endTime: '13:00',
  menus: [],
};

describe('SlotMenuButton and PublicSlotMenuDrawer', () => {
  beforeEach(() => {
    vi.clearAllMocks();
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
    vi.restoreAllMocks();
  });

  it('renders nothing when slotId is null or undefined', () => {
    const { container, rerender } = render(<SlotMenuButton slotId={null} />);
    expect(container.firstChild).toBeNull();

    rerender(<SlotMenuButton slotId={undefined} />);
    expect(container.firstChild).toBeNull();
  });

  it('supports custom label, disabled state, and contextLabel aria-label', async () => {
    const user = userEvent.setup();
    const { rerender } = render(
      <SlotMenuButton slotId={7} label="Open menu" disabled contextLabel="Dinner slot" />
    );

    const button = screen.getByRole('button', { name: 'Open menu for Dinner slot' });
    expect(button).toBeDisabled();
    expect(button).toHaveAttribute('aria-haspopup', 'dialog');

    await user.click(button);
    expect(getPublicSlotMenu).not.toHaveBeenCalled();

    rerender(
      <SlotMenuButton slotId={7} label="Open menu" disabled={false} contextLabel="Dinner slot" />
    );
    getPublicSlotMenu.mockResolvedValueOnce(slot);

    await user.click(screen.getByRole('button', { name: 'Open menu for Dinner slot' }));
    expect(await screen.findByRole('heading', { name: 'Menu coming soon' })).toBeInTheDocument();
  });

  it('loads on demand and fetches the latest menu after reopening', async () => {
    getPublicSlotMenu
      .mockResolvedValueOnce({
        ...slot,
        menus: [{ id: 1, name: 'Lunch', content: '<p>Polenta</p>' }],
      })
      .mockResolvedValueOnce({
        ...slot,
        menus: [
          { name: 'Second Course', content: '<p>Risotto</p>' },
          { id: 2, name: 'Dessert', content: '<p>Tiramisu</p>' },
        ],
      });

    const user = userEvent.setup();
    render(<SlotMenuButton slotId={7} />);

    expect(getPublicSlotMenu).not.toHaveBeenCalled();

    await user.click(screen.getByRole('button', { name: 'View menu' }));
    expect(await screen.findByText(/Polenta/)).toBeInTheDocument();
    expect(getPublicSlotMenu).toHaveBeenCalledWith(
      7,
      expect.objectContaining({ signal: expect.any(AbortSignal) })
    );

    const dialog = screen.getByRole('dialog');
    const closeBtn = within(dialog).getByRole('button', { name: /close/i });
    await user.click(closeBtn);

    await user.click(screen.getByRole('button', { name: 'View menu' }));
    expect(await screen.findByText(/Risotto/)).toBeInTheDocument();
    expect(screen.getByText(/Tiramisu/)).toBeInTheDocument();
    expect(screen.queryByText(/Polenta/)).not.toBeInTheDocument();
    expect(getPublicSlotMenu).toHaveBeenCalledTimes(2);
  });

  it('shows errors and retries without confusing them with a missing menu', async () => {
    getPublicSlotMenu
      .mockRejectedValueOnce(new Error('Network'))
      .mockResolvedValueOnce(slot);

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

  it('aborts the in-flight request when unmounted before resolution', async () => {
    let capturedSignal;
    let resolveRequest;

    getPublicSlotMenu.mockImplementationOnce((_slotId, { signal }) => {
      capturedSignal = signal;
      return new Promise((resolve) => {
        resolveRequest = resolve;
      });
    });

    const user = userEvent.setup();
    const { unmount } = render(<SlotMenuButton slotId={7} />);

    await user.click(screen.getByRole('button', { name: 'View menu' }));
    expect(screen.getByRole('status')).toHaveTextContent(/Loading menu/i);
    expect(capturedSignal.aborted).toBe(false);

    unmount();
    expect(capturedSignal.aborted).toBe(true);

    resolveRequest(slot);
  });
});