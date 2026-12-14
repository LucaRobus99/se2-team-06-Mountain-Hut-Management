import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import ConfirmBookingChangesModal from '../../../src/components/ConfirmBookingChangesModal.jsx';

vi.mock('../../../src/utils/bookingList.js', () => ({
  readableBookingDate: vi.fn((date) => `DATE(${date})`),
  readableMeal: vi.fn((meal) => `MEAL(${meal})`),
}));

const baseBooking = {
  id: 42,
  partySize: 1,
  slot: {
    date: '2026-08-15',
    meal: 'lunch',
    startTime: '12:00:00',
    endTime: '14:00:00',
  },
};

const baseNext = {
  partySize: 2,
  requirementsChanged: false,
  requirements: [],
  split: false,
  slot: {
    date: '2026-08-16',
    meal: 'dinner',
    startTime: '19:30',
    endTime: '21:30',
  },
};

describe('ConfirmBookingChangesModal', () => {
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

  it('renders nothing when booking or next is missing', () => {
    const { container: c1 } = render(
      <ConfirmBookingChangesModal
        show={true}
        booking={null}
        next={baseNext}
        onCancel={vi.fn()}
        onConfirm={vi.fn()}
      />
    );
    expect(c1.firstChild).toBeNull();

    const { container: c2 } = render(
      <ConfirmBookingChangesModal
        show={true}
        booking={baseBooking}
        next={null}
        onCancel={vi.fn()}
        onConfirm={vi.fn()}
      />
    );
    expect(c2.firstChild).toBeNull();
  });

  it('renders current and new booking summaries with singular and plural labels', () => {
    render(
      <ConfirmBookingChangesModal
        show={true}
        booking={baseBooking}
        next={baseNext}
        onCancel={vi.fn()}
        onConfirm={vi.fn()}
      />
    );

    expect(screen.getByText('Booking #42')).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Save these changes?' })).toBeInTheDocument();
    expect(
      screen.getByText('DATE(2026-08-15) · MEAL(lunch) · 12:00–14:00 · 1 guest')
    ).toBeInTheDocument();
    expect(
      screen.getByText('DATE(2026-08-16) · MEAL(dinner) · 19:30–21:30 · 2 guests')
    ).toBeInTheDocument();
    expect(screen.queryByText('Dietary requirements')).not.toBeInTheDocument();
    expect(
      screen.queryByText('You will be seated across multiple tables.')
    ).not.toBeInTheDocument();
  });

  it('renders dietary requirements summary across 0, 1, and multiple items with allergies', () => {
    const { rerender } = render(
      <ConfirmBookingChangesModal
        show={true}
        booking={baseBooking}
        next={{
          ...baseNext,
          requirementsChanged: true,
          requirements: [],
        }}
        onCancel={vi.fn()}
        onConfirm={vi.fn()}
      />
    );
    expect(screen.getByText('Dietary requirements')).toBeInTheDocument();
    expect(screen.getByText('No dietary requirements')).toBeInTheDocument();

    rerender(
      <ConfirmBookingChangesModal
        show={true}
        booking={baseBooking}
        next={{
          ...baseNext,
          requirementsChanged: true,
          requirements: [{ description: 'Vegetarian', allergies: false }],
        }}
        onCancel={vi.fn()}
        onConfirm={vi.fn()}
      />
    );
    expect(screen.getByText('1 requirement')).toBeInTheDocument();

    rerender(
      <ConfirmBookingChangesModal
        show={true}
        booking={baseBooking}
        next={{
          ...baseNext,
          requirementsChanged: true,
          requirements: [
            { description: 'Peanuts', allergies: true },
            { description: 'Lactose', allergies: true },
            { description: 'No onions', allergies: false },
          ],
        }}
        onCancel={vi.fn()}
        onConfirm={vi.fn()}
      />
    );
    expect(screen.getByText('3 requirements, 2 with an allergy')).toBeInTheDocument();
  });

  it('shows split-table note when next.split is true', () => {
    render(
      <ConfirmBookingChangesModal
        show={true}
        booking={baseBooking}
        next={{ ...baseNext, split: true }}
        onCancel={vi.fn()}
        onConfirm={vi.fn()}
      />
    );

    expect(screen.getByText('You will be seated across multiple tables.')).toBeInTheDocument();
  });

  it('invokes onCancel and onConfirm when buttons or Escape are used when not busy', async () => {
    const user = userEvent.setup();
    const onCancel = vi.fn();
    const onConfirm = vi.fn();

    render(
      <ConfirmBookingChangesModal
        show={true}
        booking={baseBooking}
        next={baseNext}
        onCancel={onCancel}
        onConfirm={onConfirm}
      />
    );

    await user.keyboard('{Escape}');
    await waitFor(() => expect(onCancel).toHaveBeenCalledTimes(1));

    await user.click(screen.getByRole('button', { name: 'Keep editing' }));
    expect(onCancel).toHaveBeenCalledTimes(2);

    await user.click(screen.getByRole('button', { name: 'Confirm changes' }));
    expect(onConfirm).toHaveBeenCalledTimes(1);
  });

  it('disables actions, shows Saving… label, hides close button, and blocks onHide when busy is true', async () => {
    const user = userEvent.setup();
    const onCancel = vi.fn();

    render(
      <ConfirmBookingChangesModal
        show={true}
        booking={baseBooking}
        next={baseNext}
        onCancel={onCancel}
        onConfirm={vi.fn()}
        busy={true}
      />
    );

    expect(screen.getByRole('button', { name: 'Keep editing' })).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Saving…' })).toBeDisabled();
    expect(screen.queryByRole('button', { name: /close/i })).not.toBeInTheDocument();

    await user.keyboard('{Escape}');
    expect(onCancel).not.toHaveBeenCalled();
  });
});