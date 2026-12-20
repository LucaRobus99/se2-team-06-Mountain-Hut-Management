import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import StaffReservationsPage from '../../../src/pages/StaffReservationsPage.jsx';
import {
  searchStaffHikers,
  getStaffAvailability,
  getStaffSeating,
  createStaffBooking,
} from '../../../src/api/booking.js';

vi.mock('../../../src/api/booking.js', () => ({
  searchStaffHikers: vi.fn(),
  getStaffAvailability: vi.fn(),
  getStaffSeating: vi.fn(),
  createStaffBooking: vi.fn(),
}));

vi.mock('../../../src/components/AlpineBookingFields.jsx', () => ({
  AlpineDatePicker: ({ id, value, onChange }) => (
    <input id={id} type="date" value={value} onChange={e => onChange(e.target.value)} />
  ),
  AlpineMealSelect: ({ id, value, onChange }) => (
    <select id={id} value={value} onChange={e => onChange(e.target.value)}>
      <option value="lunch">Lunch</option>
      <option value="dinner">Dinner</option>
    </select>
  ),
}));

const slot = {
  id: 9,
  date: '2027-11-27',
  meal: 'lunch',
  startTime: '12:00',
  endTime: '13:00',
  tables: [{ freeSeats: 1 }, { freeSeats: 1 }],
};

beforeEach(() => {
  vi.resetAllMocks();
  window.scrollTo = vi.fn();
  getStaffAvailability.mockResolvedValue({ slots: [slot] });
  getStaffSeating.mockResolvedValue({
    fit: 'split',
    requiresConfirmation: true,
    seatAssignments: [{ seats: 1 }, { seats: 1 }],
  });
  createStaffBooking.mockResolvedValue({
    id: 3,
    contactName: 'Guest',
    slot,
    partySize: 2,
    requirements: [],
    split: true,
    confirmationEmail: { status: 'skipped' },
  });
});

describe('MH-07 staff reservations', { timeout: 20_000 }, () => {
  it('allows a one-letter manual lookup and prevents duplicate reservations for the selected hiker', async () => {
    const user = userEvent.setup();
    searchStaffHikers.mockResolvedValue({ hikers: [
      { id: 7, name: 'Gaia Example', email: 'gaia@example.test' },
      { id: 8, name: 'Giorgio Example', email: 'giorgio@example.test' },
    ] });
    getStaffAvailability.mockImplementation(async ({ hikerId }) => ({ slots: [
      { ...slot, alreadyBooked: hikerId === 7 },
      { ...slot, id: 10, startTime: '13:00', endTime: '14:00', alreadyBooked: false },
    ] }));
    getStaffSeating.mockResolvedValue({ fit: 'single_table', requiresConfirmation: false });
    render(<StaffReservationsPage />);
    await user.type(screen.getByLabelText('Find a hiker'), 'G');
    await user.click(screen.getByRole('button', { name: 'Search' }));
    expect(searchStaffHikers).toHaveBeenCalledWith('G');
    await user.click(await screen.findByRole('button', { name: /Gaia Example/ }));
    const booked = await screen.findByRole('button', { name: /12:00.*Already booked by this hiker/i });
    expect(booked).toBeDisabled();
    await user.click(booked);
    expect(getStaffSeating).not.toHaveBeenCalled();
    expect(screen.getByRole('button', { name: /confirm reservation/i })).toBeDisabled();
    await user.click(screen.getByRole('button', { name: /13:00/ }));
    await waitFor(() => expect(screen.getByRole('button', { name: /confirm reservation/i })).toBeEnabled());
    await user.click(screen.getByRole('button', { name: /Giorgio Example/ }));
    expect(screen.getByRole('button', { name: /confirm reservation/i })).toBeDisabled();
    await waitFor(() => expect(getStaffAvailability).toHaveBeenLastCalledWith(expect.objectContaining({ hikerId: 8 })));
    expect(await screen.findByRole('button', { name: /12:00/ })).toBeEnabled();
    expect(screen.getByRole('button', { name: /13:00/ })).toHaveAttribute('aria-pressed', 'false');
  });

  it('shows required guest errors once beside the fields and updates them while typing', async () => {
    const user = userEvent.setup();
    render(<StaffReservationsPage />);
    await user.click(screen.getByRole('button', { name: /new hiker/i }));
    expect(screen.getByText('Enter the guest’s full name.')).toHaveAttribute('id', 'sr-name-error');
    expect(screen.getByLabelText(/full name/i)).toHaveAttribute('aria-describedby', 'sr-name-error');
    expect(screen.queryByText('Complete the reservation')).not.toBeInTheDocument();
    expect(screen.getByText('Enter the guest’s email address.')).toBeInTheDocument();
    expect(screen.getByText('Enter the guest’s mobile number.')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /confirm reservation/i })).toBeDisabled();
    await user.type(screen.getByLabelText(/full name/i), 'Guest Example');
    expect(screen.queryByText('Enter the guest’s full name.')).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: /confirm reservation/i })).toBeDisabled();
  });

  it('searches automatically from opening, then refreshes live with no selected slot; supports canceling split modal', async () => {
    const user = userEvent.setup();
    render(<StaffReservationsPage />);
    await waitFor(() => expect(getStaffAvailability).toHaveBeenCalled());

    await user.click(screen.getByRole('button', { name: /temporary guest/i }));
    await user.type(screen.getByLabelText(/full name/i), 'Guest');


    const card = await screen.findByRole('button', { name: /12:00.*multiple-table/i });
    expect(screen.queryByText('Available times')).not.toBeInTheDocument();
    expect(screen.queryByText(/Choose one of the available slots/i)).not.toBeInTheDocument();
    expect(card).toHaveAttribute('aria-pressed', 'false');
    expect(screen.getByRole('button', { name: /confirm reservation/i })).toBeDisabled();
    const guidance = screen.getByText('Select an available time slot.');
    expect(guidance).toHaveClass('eh-field-error');
    expect(guidance.closest('[aria-label="Available meal slots"]')).not.toBeNull();
    expect(screen.getByRole('button', { name: /confirm reservation/i })).toHaveAttribute('aria-describedby', guidance.id);

    // Cancel split seating modal leaves slot unselected
    await user.click(card);
    expect(await screen.findByText('Table split: 1 guest + 1 guest')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Choose another time' }));
    expect(card).toHaveAttribute('aria-pressed', 'false');

    // Re-open split seating modal, confirm once, and verify clicking already-selected slot does not re-check
    await user.click(card);
    await user.click(screen.getByRole('button', { name: 'Continue with split seating' }));
    await waitFor(() => expect(card).toHaveAttribute('aria-pressed', 'true'));
    expect(screen.queryByText('Select an available time slot.')).not.toBeInTheDocument();
    const seatingCallsAfterConfirm = getStaffSeating.mock.calls.length;
    await user.click(card);
    expect(getStaffSeating).toHaveBeenCalledTimes(seatingCallsAfterConfirm);

    getStaffAvailability.mockResolvedValue({
      slots: [{ ...slot, tables: [{ freeSeats: 2 }, { freeSeats: 1 }] }],
    });
    fireEvent.change(screen.getByLabelText('Guests'), { target: { value: '3' } });
    await waitFor(() =>
      expect(getStaffAvailability).toHaveBeenLastCalledWith(expect.objectContaining({ partySize: 3 }))
    );
    expect(await screen.findByRole('button', { name: /12:00.*multiple-table/i })).toHaveAttribute(
      'aria-pressed',
      'false'
    );
    expect(screen.getByRole('button', { name: /confirm reservation/i })).toBeDisabled();
  });

  it('shows the same unavailable state as public availability and does not allow submission', async () => {
    getStaffAvailability.mockResolvedValue({ slots: [] });
    const user = userEvent.setup();
    render(<StaffReservationsPage />);


    expect((await screen.findByText('No tables available for this search.')).parentElement).toHaveClass(
      'eh-empty-results'
    );
    expect(screen.queryByText(/No time slots are available\. Change the reservation details/)).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: /confirm reservation/i })).toBeDisabled();
  });

  it('creates a reservation for an explicitly selected existing hiker and handles failed email status', async () => {
    const user = userEvent.setup();
    searchStaffHikers.mockResolvedValue({
      hikers: [{ id: 7, name: 'Alex Hiker', email: 'alex@example.test', phone: '+39012345678' }],
    });
    getStaffSeating.mockResolvedValue({
      fit: 'single_table',
      requiresConfirmation: false,
      seatAssignments: [{ seats: 2 }],
    });
    createStaffBooking.mockResolvedValueOnce({
      id: 14,
      contactName: 'Alex Hiker',
      slot,
      partySize: 2,
      requirements: [{ id: 1, description: 'Peanut allergy', allergies: true }],
      split: false,
      confirmationEmail: { status: 'failed' },
    });

    render(<StaffReservationsPage />);
    await user.type(screen.getByLabelText('Find a hiker'), '  Alex  Hiker  ');
    await user.click(await screen.findByRole('button', { name: /Alex Hiker/ }));
    expect(searchStaffHikers).toHaveBeenCalledWith('Alex Hiker');

    await user.click(await screen.findByRole('button', { name: /12:00/ }));

    await user.click(screen.getByRole('button', { name: /add dietary requirement/i }));
    expect(screen.getByText('Enter a description or remove this entry.')).toBeInTheDocument();
    expect(screen.queryByText(/Please describe dietary requirement 1/i)).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: /confirm reservation/i })).toBeDisabled();
    await user.type(screen.getByLabelText('Requirement 1 Description'), 'Peanut allergy');
    await user.click(screen.getByRole('checkbox', { name: 'Contains an allergy' }));

    await user.click(screen.getByRole('button', { name: /add dietary requirement/i }));
    await user.click(screen.getByRole('button', { name: 'Remove requirement 2' }));
    expect(screen.queryByLabelText('Requirement 2 Description')).not.toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: /confirm reservation/i }));
    await waitFor(() =>
      expect(createStaffBooking).toHaveBeenCalledWith(
        expect.objectContaining({
          mode: 'existingHiker',
          hikerId: 7,
          slotId: 9,
          expectedSeating: 'single_table',
          requirements: [expect.objectContaining({ description: 'Peanut allergy', allergies: true })],
        })
      )
    );
    expect(await screen.findByRole('region', { name: 'Reservation confirmed' })).toBeInTheDocument();
    expect(
      screen.getByText(/The confirmation email could not be sent\. Give the guest booking reference #14\./)
    ).toBeInTheDocument();
  });

  it('creates an account with a one-time password, supports hide/copy, and validates contact limits', async () => {
    const user = userEvent.setup();
    const writeText = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, 'clipboard', {
      value: { writeText },
      configurable: true,
    });

    getStaffSeating.mockResolvedValue({ fit: 'single_table', requiresConfirmation: false });
    createStaffBooking.mockResolvedValue({
      id: 3,
      slot,
      partySize: 2,
      contactName: 'New Guest',
      account: { email: 'new@example.test' },
      initialPassword: 'temporary-example',
      confirmationEmail: { status: 'sent' },
    });

    render(<StaffReservationsPage />);
    await user.click(screen.getByRole('button', { name: /temporary guest/i }));
    await user.type(screen.getByLabelText(/full name/i), 'Old guest');
    await user.click(screen.getByRole('button', { name: /new hiker/i }));

    expect(screen.getByLabelText(/full name/i)).toHaveValue('');
    expect(screen.getByPlaceholderText('+39 345 123 4567')).toBeInTheDocument();
    expect(screen.getByPlaceholderText('Name and mobile number')).toBeInTheDocument();
    expect(screen.getByPlaceholderText(/e.g. mountain guide/)).toBeInTheDocument();

    // Required name, email, phone in newHiker mode + max length checks
    const nameInput = screen.getByLabelText(/full name/i);
    await user.click(nameInput);
    await user.tab();
    expect(screen.getByText('Enter the guest’s full name.')).toBeInTheDocument();

    fireEvent.change(nameInput, { target: { value: 'a'.repeat(101) } });
    fireEvent.blur(nameInput);
    expect(screen.getByText('Use 100 characters or fewer.')).toBeInTheDocument();

    await user.type(screen.getByLabelText(/mobile number/i), '123');
    await user.tab();
    expect(screen.getByText('Enter a valid number with at least 6 digits.')).toBeInTheDocument();

    await user.type(screen.getByLabelText(/email/i), 'invalid-email');
    await user.tab();
    expect(screen.getByText('Enter a valid email address.')).toBeInTheDocument();

    const emergencyInput = screen.getByLabelText(/emergency contact/i);
    fireEvent.change(emergencyInput, { target: { value: 'e'.repeat(201) } });
    fireEvent.blur(emergencyInput);
    expect(screen.getByText('Use 200 characters or fewer.')).toBeInTheDocument();

    const notesInput = screen.getByLabelText(/^notes/i);
    fireEvent.change(notesInput, { target: { value: 'n'.repeat(1001) } });
    fireEvent.blur(notesInput);
    expect(screen.getByText('Use 1000 characters or fewer.')).toBeInTheDocument();

    fireEvent.change(nameInput, { target: { value: 'New Guest' } });
    fireEvent.change(emergencyInput, { target: { value: 'Alex +39012345678' } });
    fireEvent.change(notesInput, { target: { value: 'Mountain guide' } });
    await user.clear(screen.getByLabelText(/mobile number/i));
    await user.type(screen.getByLabelText(/mobile number/i), '+39012345678');
    await user.clear(screen.getByLabelText(/email/i));
    await user.type(screen.getByLabelText(/email/i), 'new@example.test');


    await user.click(await screen.findByRole('button', { name: /12:00/ }));
    await user.click(screen.getByRole('button', { name: /confirm reservation/i }));

    expect(await screen.findByText('New hiker account')).toBeInTheDocument();
    expect(screen.getByText('Confirmation email sent to the guest.')).toBeInTheDocument();
    expect(screen.queryByText('temporary-example')).not.toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Show password' }));
    expect(screen.getByText('temporary-example')).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Copy' }));
    expect(writeText).toHaveBeenCalledWith('temporary-example');
    expect(screen.getByRole('button', { name: 'Copied' })).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Hide' }));
    expect(screen.queryByText('temporary-example')).not.toBeInTheDocument();

    expect(createStaffBooking.mock.calls[0][0]).toMatchObject({
      mode: 'newHiker',
      name: 'New Guest',
      email: 'new@example.test',
      phone: '+39012345678',
      emergencyContact: 'Alex +39012345678',
      notes: 'Mountain guide',
    });
    expect(createStaffBooking.mock.calls[0][0]).not.toHaveProperty('contactName');

    await user.click(screen.getByRole('button', { name: /create another reservation/i }));
    expect(screen.queryByText('temporary-example')).not.toBeInTheDocument();
  });

  it('confirms a temporary guest reservation after accepting split seating with optional phone and email', async () => {
    const user = userEvent.setup();
    render(<StaffReservationsPage />);

    await user.click(screen.getByRole('button', { name: /temporary guest/i }));
    await user.type(screen.getByLabelText(/full name/i), 'Guest');
    await user.type(screen.getByLabelText(/mobile number/i), '+393401112233');
    await user.type(screen.getByLabelText(/email/i), 'guest@example.test');

    await user.click(await screen.findByRole('button', { name: /12:00/ }));
    await user.click(await screen.findByRole('button', { name: 'Continue with split seating' }));
    await user.click(screen.getByRole('button', { name: /confirm reservation/i }));

    expect(await screen.findByRole('heading', { name: 'Reservation confirmed' })).toBeInTheDocument();
    expect(createStaffBooking).toHaveBeenCalledWith(
      expect.objectContaining({
        mode: 'guest',
        contactName: 'Guest',
        contactNumber: '+393401112233',
        email: 'guest@example.test',
        expectedSeating: 'split',
        slotId: 9,
      })
    );
    expect(screen.getByText(/Give the guest booking reference #3/)).toBeInTheDocument();
  });

  it('handles hiker lookup errors/empty results, seating/availability errors, and booking conflict errors', async () => {
    const user = userEvent.setup();
    // Typing also starts a debounced lookup, so answer by query rather than by
    // call order: a slow run may search before the button is clicked.
    searchStaffHikers.mockImplementation(async (query) => {
      if (query === 'Error') throw new Error('Directory offline');
      if (query === 'Mario') return { hikers: [{ id: 1, name: 'Mario Rossi', email: 'mario@example.test' }] };
      return { hikers: [] };
    });
    render(<StaffReservationsPage />);
    const lookupField = screen.getByLabelText('Find a hiker');

    await user.type(lookupField, 'Nobody');
    await user.click(screen.getByRole('button', { name: 'Search' }));
    expect(await screen.findByText(/No matching hikers/i)).toBeInTheDocument();

    await user.clear(lookupField);
    await user.type(lookupField, 'Error');
    await user.click(screen.getByRole('button', { name: 'Search' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Directory offline');

    await user.clear(lookupField);
    await user.type(lookupField, 'Mario');
    await user.click(screen.getByRole('button', { name: 'Search' }));
    await user.click(await screen.findByRole('button', { name: /Mario Rossi/ }));

    // Seating check failure
    getStaffSeating.mockRejectedValueOnce(new Error('Seating engine error'));

    await user.click(await screen.findByRole('button', { name: /12:00/ }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Seating engine error');

    // Retry seating check succeeding, then SEATING_CHANGED on submit
    getStaffSeating.mockResolvedValueOnce({ fit: 'single_table', requiresConfirmation: false });
    await user.click(screen.getByRole('button', { name: /12:00/ }));

    const conflictErr = new Error('Seating changed');
    conflictErr.code = 'SEATING_CHANGED';
    createStaffBooking.mockRejectedValueOnce(conflictErr);

    await user.click(screen.getByRole('button', { name: /confirm reservation/i }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Seating changed');
    expect(screen.getByRole('button', { name: /confirm reservation/i })).toBeDisabled();

    // Wait for post-conflict refresh to finish, then trigger availability error
    const findBtn = await screen.findByRole('button', { name: /find availability/i });
    await waitFor(() => expect(findBtn).toBeEnabled());
    getStaffAvailability.mockRejectedValueOnce(new Error('Availability service down'));
    await user.click(findBtn);
    expect(await screen.findByText('Availability service down')).toBeInTheDocument();
  });
});