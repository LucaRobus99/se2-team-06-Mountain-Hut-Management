import { beforeEach, afterEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import EditBookingForm from '../../../src/components/EditBookingForm.jsx';
import { getModificationSlots, updateBooking } from '../../../src/api/booking.js';
import { getPublicSlotMenu } from '../../../src/api/menus.js';

vi.mock('../../../src/api/menus.js', () => ({ getPublicSlotMenu: vi.fn() }));

vi.mock('../../../src/api/booking.js', () => ({
  getModificationSlots: vi.fn(),
  updateBooking: vi.fn(),
  bookingErrorMessage: (error) => error.message,
}));

vi.mock('../../../src/components/AlpineBookingFields.jsx', () => ({
  AlpineDatePicker: ({ id, value, onChange, disabled }) => (
    <input
      id={id}
      type="date"
      value={value}
      disabled={disabled}
      onChange={(event) => onChange(event.target.value)}
    />
  ),
  AlpineMealSelect: ({ id, value, onChange, disabled }) => (
    <select
      id={id}
      value={value}
      disabled={disabled}
      onChange={(event) => onChange(event.target.value)}
    >
      <option value="lunch">Lunch</option>
      <option value="dinner">Dinner</option>
    </select>
  ),
}));

const booking = {
  id: 8,
  status: 'confirmed',
  partySize: 2,
  requirements: [],
  slot: { id: 3, date: '2027-11-20', meal: 'lunch', startTime: '12:00', endTime: '13:00' },
};
const original = { ...booking.slot, fit: 'single_table', tables: [{ freeSeats: 2 }] };
const alternative = {
  id: 4,
  meal: 'lunch',
  startTime: '13:00',
  endTime: '14:00',
  fit: 'single_table',
  tables: [{ freeSeats: 4 }, { freeSeats: 4 }, { freeSeats: 4 }],
};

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
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date('2026-11-19T10:00:00Z'));
  getModificationSlots.mockImplementation(async (_, { date, meal, partySize }) => ({
    slots:
      date === original.date && meal === original.meal && partySize <= 2
        ? [original, alternative]
        : [{ ...alternative, meal }],
  }));
  updateBooking.mockResolvedValue({
    ...booking,
    slot: { ...booking.slot, id: 4, startTime: '13:00' },
  });
});

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe('Edit booking — photographic availability slots', () => {
  it('shows the original time and new available slots, without a time dropdown', async () => {
    render(<EditBookingForm booking={booking} onCancel={vi.fn()} onSaved={vi.fn()} />);
    expect(
      await screen.findByRole('button', { name: /13:00.*3 tables available/i })
    ).toBeInTheDocument();
    expect(
      screen
        .getByRole('button', { name: /13:00.*3 tables available/i })
        .querySelector('.eh-status-dot--green')
    ).toBeInTheDocument();
    expect(
      screen
        .getByRole('button', { name: /12:00.*1 table available/i })
        .querySelector('.eh-status-dot--yellow')
    ).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /time slot.*12:00/i })).toHaveAttribute(
      'aria-pressed',
      'true'
    );
    expect(screen.queryByText('Current time')).not.toBeInTheDocument();
    expect(screen.queryByText('Available times')).not.toBeInTheDocument();
    expect(screen.queryByText(/Choose one of the available slots/i)).not.toBeInTheDocument();
    expect(screen.queryByText(/Selected:/i)).not.toBeInTheDocument();
    expect(screen.queryByLabelText('Time')).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: /save changes/i })).toBeDisabled();
  });

  it('ignores search changes when date, meal, or guests match the current value', async () => {
    render(<EditBookingForm booking={booking} onCancel={vi.fn()} onSaved={vi.fn()} />);
    await screen.findByRole('button', { name: /time slot.*12:00/i });

    fireEvent.change(screen.getByLabelText('Date'), { target: { value: booking.slot.date } });
    fireEvent.change(screen.getByLabelText('Meal'), { target: { value: booking.slot.meal } });
    fireEvent.change(screen.getByLabelText('Guests'), {
      target: { value: String(booking.partySize) },
    });

    expect(screen.getByRole('button', { name: /time slot.*12:00/i })).toHaveAttribute(
      'aria-pressed',
      'true'
    );
    expect(getModificationSlots).toHaveBeenCalledTimes(1);
  });

  it('renders singular guest label when partySize is 1 and triggers onCancel on Discard changes', async () => {
    const user = userEvent.setup();
    const onCancel = vi.fn();
    const singleBooking = { ...booking, partySize: 1 };

    render(<EditBookingForm booking={singleBooking} onCancel={onCancel} onSaved={vi.fn()} />);
    expect(screen.getByText(/1 guest$/)).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: /discard changes/i }));
    expect(onCancel).toHaveBeenCalledTimes(1);
  });

  it('shows validation message when guests count is invalid', async () => {
    render(<EditBookingForm booking={booking} onCancel={vi.fn()} onSaved={vi.fn()} />);
    await screen.findByRole('button', { name: /time slot.*12:00/i });

    fireEvent.change(screen.getByLabelText('Guests'), { target: { value: '0' } });
    expect(
      await screen.findByText('Enter a positive whole number of guests.')
    ).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /save changes/i })).toBeDisabled();
  });

  it('shows non-editable notice when booking cannot be modified', async () => {
    const expiredBooking = {
      ...booking,
      slot: { ...booking.slot, date: '2026-11-20' },
    };

    render(<EditBookingForm booking={expiredBooking} onCancel={vi.fn()} onSaved={vi.fn()} />);
    expect(
      await screen.findByText('This booking can no longer be modified.')
    ).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /save changes/i })).toBeDisabled();
  });

  it('opens the menu for an alternative time without selecting it or saving', async () => {
    const user = userEvent.setup();
    getPublicSlotMenu.mockResolvedValue({
      ...alternative,
      date: booking.slot.date,
      menus: [{ id: 7, name: 'Alpine lunch', content: 'Polenta' }],
    });
    render(<EditBookingForm booking={booking} onCancel={vi.fn()} onSaved={vi.fn()} />);
    await user.click(await screen.findByRole('button', { name: 'View menu for 13:00' }));
    expect(await screen.findByText('Polenta')).toBeInTheDocument();
    expect(getPublicSlotMenu).toHaveBeenCalledWith(4, expect.anything());
    await user.click(screen.getByRole('button', { name: /close/i }));
    expect(screen.getByRole('button', { name: /time slot.*12:00/i })).toHaveAttribute(
      'aria-pressed',
      'true'
    );
    expect(screen.getByRole('button', { name: /time slot.*13:00/i })).toHaveAttribute(
      'aria-pressed',
      'false'
    );
    expect(updateBooking).not.toHaveBeenCalled();
  });

  it('shows missing dietary descriptions next to the relevant field', async () => {
    const user = userEvent.setup();
    render(<EditBookingForm booking={booking} onCancel={vi.fn()} onSaved={vi.fn()} />);
    await screen.findByRole('button', { name: /time slot.*12:00/i });
    await user.click(screen.getByRole('button', { name: /add dietary requirement/i }));
    const field = screen.getByRole('textbox', { name: 'Requirement 1 Description' });
    expect(field).toHaveAttribute('aria-invalid', 'true');
    expect(field).toHaveAccessibleDescription('Enter a description or remove this entry.');
    expect(screen.getByRole('button', { name: /save changes/i })).toBeDisabled();
    await user.type(field, 'Vegetarian guest');
    expect(field).toHaveAttribute('aria-invalid', 'false');
    expect(screen.getByRole('button', { name: /save changes/i })).toBeEnabled();
  });

  it('rechecks times when date, meal or guests change, then saves only the chosen slot', async () => {
    const user = userEvent.setup();
    const saved = vi.fn();
    render(<EditBookingForm booking={booking} onCancel={vi.fn()} onSaved={saved} />);
    await screen.findByRole('button', { name: /13:00.*3 tables available/i });
    fireEvent.change(screen.getByLabelText('Date'), { target: { value: '2027-11-21' } });
    fireEvent.change(screen.getByLabelText('Meal'), { target: { value: 'dinner' } });
    fireEvent.change(screen.getByLabelText('Guests'), { target: { value: '3' } });
    await waitFor(() =>
      expect(getModificationSlots).toHaveBeenLastCalledWith(8, {
        date: '2027-11-21',
        meal: 'dinner',
        partySize: 3,
      })
    );
    expect(screen.getByRole('button', { name: /save changes/i })).toBeDisabled();
    await user.click(await screen.findByRole('button', { name: /13:00.*3 tables available/i }));
    await user.click(screen.getByRole('button', { name: /save changes/i }));
    await user.click(await screen.findByRole('button', { name: 'Confirm changes' }));
    await waitFor(() =>
      expect(updateBooking).toHaveBeenCalledWith(8, {
        slotId: 4,
        partySize: 3,
        expectedSeating: 'single_table',
      })
    );
    expect(saved).toHaveBeenCalledTimes(1);
  });

  it('asks for confirmation before saving and keeps editing when the hiker goes back', async () => {
    const user = userEvent.setup();
    const saved = vi.fn();
    render(<EditBookingForm booking={booking} onCancel={vi.fn()} onSaved={saved} />);
    await user.click(await screen.findByRole('button', { name: /13:00.*3 tables available/i }));
    await user.click(screen.getByRole('button', { name: /save changes/i }));

    const dialog = await screen.findByRole('dialog', { name: 'Save these changes?' });
    expect(dialog).toHaveTextContent(/Current.*12:00–13:00 · 2 guests/);
    expect(dialog).toHaveTextContent(/New.*13:00–14:00 · 2 guests/);
    expect(dialog).not.toHaveTextContent('Dietary requirements');
    expect(updateBooking).not.toHaveBeenCalled();

    await user.click(screen.getByRole('button', { name: 'Keep editing' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    expect(updateBooking).not.toHaveBeenCalled();
    expect(
      screen.getByRole('button', { name: /13:00.*3 tables available/i })
    ).toHaveAttribute('aria-pressed', 'true');

    await user.click(screen.getByRole('button', { name: /save changes/i }));
    await user.click(await screen.findByRole('button', { name: 'Confirm changes' }));
    await waitFor(() =>
      expect(updateBooking).toHaveBeenCalledExactlyOnceWith(8, {
        slotId: 4,
        expectedSeating: 'single_table',
      })
    );
    expect(saved).toHaveBeenCalledTimes(1);
  });

  it('shows the split and requires explicit confirmation before changing the reservation', async () => {
    const user = userEvent.setup();
    const saved = vi.fn();
    getModificationSlots.mockResolvedValue({
      slots: [
        original,
        {
          ...alternative,
          fit: 'split',
          tables: [{ freeSeats: 1 }, { freeSeats: 1 }],
          seatAssignments: [{ seats: 1 }, { seats: 1 }],
        },
      ],
    });
    render(<EditBookingForm booking={booking} onCancel={vi.fn()} onSaved={saved} />);
    const split = await screen.findByRole('button', {
      name: /13:00.*Multiple-table seating available/i,
    });
    expect(split.querySelector('.eh-status-dot--orange')).toBeInTheDocument();
    expect(screen.queryByText(/Table split:/i)).not.toBeInTheDocument();
    await user.click(split);
    expect(await screen.findByRole('dialog', { name: 'Seating Details' })).toBeInTheDocument();
    expect(screen.getByText('Table split: 1 guest + 1 guest')).toBeInTheDocument();
    expect(updateBooking).not.toHaveBeenCalled();
    await user.click(screen.getByRole('button', { name: 'Choose another time' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    expect(updateBooking).not.toHaveBeenCalled();
    expect(screen.getByRole('button', { name: /time slot.*12:00/i })).toHaveAttribute(
      'aria-pressed',
      'true'
    );
    await user.click(split);
    await user.click(await screen.findByRole('button', { name: 'Continue with split seating' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    expect(split).toHaveAttribute('aria-pressed', 'true');
    expect(split.querySelector('.eh-slot-selected-mark')).toBeInTheDocument();
    expect(split.querySelector('.eh-slot-arrow')).not.toBeInTheDocument();
    await user.click(split);
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(screen.queryByText(/Table split:/i)).not.toBeInTheDocument();
    expect(updateBooking).not.toHaveBeenCalled();
    await user.click(screen.getByRole('button', { name: /save changes/i }));
    await user.click(await screen.findByRole('button', { name: 'Confirm changes' }));
    await waitFor(() =>
      expect(updateBooking).toHaveBeenCalledExactlyOnceWith(8, {
        slotId: 4,
        expectedSeating: 'split',
      })
    );
    expect(saved).toHaveBeenCalledTimes(1);
  });


  it('asks for split confirmation when the selected original slot becomes split after increasing guests', async () => {
    const user = userEvent.setup();
    getModificationSlots.mockImplementation(async (_, { partySize }) => ({
      slots:
        partySize === 2
          ? [original]
          : [
              {
                ...original,
                fit: 'split',
                tables: [{ freeSeats: 2 }, { freeSeats: 1 }],
                seatAssignments: [{ seats: 2 }, { seats: 1 }],
              },
            ],
    }));
    render(<EditBookingForm booking={booking} onCancel={vi.fn()} onSaved={vi.fn()} />);
    await screen.findByRole('button', { name: /time slot.*12:00/i });
    fireEvent.change(screen.getByLabelText('Guests'), { target: { value: '3' } });
    await waitFor(() => expect(getModificationSlots).toHaveBeenCalledTimes(2));
    await screen.findByRole('button', { name: /12:00.*Multiple-table seating available/i });
    expect(screen.getByRole('button', { name: /save changes/i })).toBeDisabled();
    await user.click(
      screen.getByRole('button', { name: /12:00.*Multiple-table seating available/i })
    );
    expect(await screen.findByText('Table split: 2 guests + 1 guest')).toBeInTheDocument();
    expect(updateBooking).not.toHaveBeenCalled();
    await user.click(screen.getByRole('button', { name: 'Continue with split seating' }));
    await user.click(screen.getByRole('button', { name: /save changes/i }));
    await user.click(await screen.findByRole('button', { name: 'Confirm changes' }));
    await waitFor(() =>
      expect(updateBooking).toHaveBeenCalledExactlyOnceWith(8, {
        partySize: 3,
        expectedSeating: 'split',
      })
    );
  });

  it('removes the original time if the increased group does not fit', async () => {
    render(<EditBookingForm booking={booking} onCancel={vi.fn()} onSaved={vi.fn()} />);
    const current = await screen.findByRole('button', { name: /time slot.*12:00/i });
    expect(current).toHaveAttribute('aria-pressed', 'true');
    fireEvent.change(screen.getByLabelText('Guests'), { target: { value: '3' } });
    const guidance = await screen.findByText(/your original time is unavailable/i);
    expect(guidance).toHaveClass('eh-field-error');
    expect(guidance).not.toHaveClass('eh-slot-search-pending');
    expect(screen.getByRole('button', { name: /save changes/i })).toHaveAttribute('aria-describedby', guidance.id);
    expect(screen.queryByRole('button', { name: /time slot.*12:00/i })).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: /save changes/i })).toBeDisabled();
    expect(updateBooking).not.toHaveBeenCalled();
  });

  it('shows one red availability notice when no times fit', async () => {
    getModificationSlots.mockResolvedValue({ slots: [] });
    render(<EditBookingForm booking={booking} onCancel={vi.fn()} onSaved={vi.fn()} />);
    const notice = await screen.findByText('No tables available for this search.');
    expect(notice.parentElement).toHaveClass('eh-empty-results');
    expect(screen.queryByText(/your original time is unavailable/i)).not.toBeInTheDocument();
  });

  it('blocks saving on a failed availability request and retries', async () => {
    getModificationSlots.mockRejectedValueOnce(new Error('Could not check available times.'));
    const user = userEvent.setup();
    render(<EditBookingForm booking={booking} onCancel={vi.fn()} onSaved={vi.fn()} />);
    expect(await screen.findByText('Could not check available times.')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /save changes/i })).toBeDisabled();
    expect(screen.queryByRole('button', { name: /time slot.*12:00/i })).not.toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: /try again/i }));
    expect(await screen.findByRole('button', { name: /time slot.*12:00/i })).toHaveAttribute(
      'aria-pressed',
      'true'
    );
  });

  it('refreshes availability after a conflicting save while preserving the draft', async () => {
    const user = userEvent.setup();
    const saved = vi.fn();
    updateBooking.mockRejectedValueOnce(
      Object.assign(new Error('Not enough seats.'), { status: 409 })
    );
    render(<EditBookingForm booking={booking} onCancel={vi.fn()} onSaved={saved} />);
    await user.click(await screen.findByRole('button', { name: /13:00.*3 tables available/i }));
    await user.click(screen.getByRole('button', { name: /add dietary requirement/i }));
    await user.type(screen.getByLabelText('Requirement 1 Description'), 'Vegetarian');
    getModificationSlots.mockResolvedValueOnce({ slots: [original] });
    await user.click(screen.getByRole('button', { name: /save changes/i }));
    await user.click(await screen.findByRole('button', { name: 'Confirm changes' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Not enough seats.');
    await waitFor(() => expect(getModificationSlots).toHaveBeenCalledTimes(2));
    expect(await screen.findByRole('button', { name: /time slot.*12:00/i })).toHaveAttribute(
      'aria-pressed',
      'false'
    );
    expect(screen.getByLabelText('Requirement 1 Description')).toHaveValue('Vegetarian');
    expect(screen.getByRole('button', { name: /save changes/i })).toBeDisabled();
    expect(saved).not.toHaveBeenCalled();
  });

  it('shows error alert on non-409 save failure while keeping selected slot', async () => {
    const user = userEvent.setup();
    const saved = vi.fn();
    updateBooking.mockRejectedValueOnce(new Error('Server timeout'));

    render(<EditBookingForm booking={booking} onCancel={vi.fn()} onSaved={saved} />);
    await user.click(await screen.findByRole('button', { name: /13:00.*3 tables available/i }));
    await user.click(screen.getByRole('button', { name: /save changes/i }));
    await user.click(await screen.findByRole('button', { name: 'Confirm changes' }));

    expect(await screen.findByRole('alert')).toHaveTextContent('Server timeout');
    expect(
      screen.getByRole('button', { name: /13:00.*3 tables available/i })
    ).toHaveAttribute('aria-pressed', 'true');
    expect(saved).not.toHaveBeenCalled();
  });

  it('edits and removes dietary entries and saves the allergy flag without changing the time', async () => {
    const user = userEvent.setup();
    const saved = vi.fn();
    render(<EditBookingForm booking={booking} onCancel={vi.fn()} onSaved={saved} />);
    await user.click(await screen.findByRole('button', { name: /time slot.*12:00/i }));
    await user.click(screen.getByRole('button', { name: /add dietary requirement/i }));
    await user.click(screen.getByRole('button', { name: /add dietary requirement/i }));
    expect(screen.getAllByRole('alert')).toHaveLength(2);
    screen.getAllByRole('alert').forEach(alert => expect(alert).toHaveTextContent('Enter a description or remove this entry.'));
    expect(screen.getByRole('button', { name: /save changes/i })).toBeDisabled();
    await user.type(screen.getByLabelText('Requirement 1 Description'), '1 guest allergic to peanuts');
    await user.click(screen.getAllByRole('checkbox', { name: 'Contains an allergy' })[0]);
    expect(screen.getAllByRole('checkbox', { name: 'Contains an allergy' })[0]).toBeChecked();
    await user.click(screen.getByRole('button', { name: 'Remove requirement 2' }));
    expect(screen.queryByLabelText('Requirement 2 Description')).not.toBeInTheDocument();
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: /save changes/i }));
    expect(await screen.findByRole('dialog', { name: 'Save these changes?' })).toHaveTextContent(
      'Dietary requirements1 requirement, 1 with an allergy'
    );
    await user.click(await screen.findByRole('button', { name: 'Confirm changes' }));
    await waitFor(() =>
      expect(updateBooking).toHaveBeenCalledWith(8, {
        requirements: [{ description: '1 guest allergic to peanuts', allergies: true }],
        expectedSeating: 'single_table',
      })
    );
    expect(saved).toHaveBeenCalledTimes(1);
  });
});