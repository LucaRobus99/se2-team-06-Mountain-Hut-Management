import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router';
import MyBookingsPage from '../../../src/pages/MyBookingsPage.jsx';
import {
  getMyBookings,
  getBooking,
  cancelBooking,
  bookingErrorMessage,
} from '../../../src/api/booking.js';

vi.mock('../../../src/api/booking.js', () => ({
  getMyBookings: vi.fn(),
  getBooking: vi.fn(),
  cancelBooking: vi.fn(),
  bookingErrorMessage: vi.fn((err) => err?.message || 'Booking action failed.'),
}));

vi.mock('../../../src/components/EditBookingForm.jsx', () => ({
  default: ({ booking, onCancel, onSaved }) => (
    <div data-testid="edit-booking-form">
      <span>Editing #{booking.id}</span>
      <button type="button" onClick={onCancel}>
        Cancel Form Edit
      </button>
      <button
        type="button"
        onClick={() =>
          onSaved({
            ...booking,
            partySize: 3,
            confirmationEmail: { status: 'sent' },
          })
        }
      >
        Save Form Update
      </button>
      <button
        type="button"
        onClick={() =>
          onSaved({
            ...booking,
            partySize: 5,
            confirmationEmail: { status: 'failed' },
          })
        }
      >
        Save Form Update Email Failed
      </button>
    </div>
  ),
}));

describe('MyBookingsPage Component Integration Tests', () => {
  const mockBookingsList = [
    {
      id: 101,
      status: 'confirmed',
      partySize: 2,
      split: false,
      requirements: [],
      slot: { date: '2026-12-01', startTime: '12:00', endTime: '13:30', meal: 'lunch' },
    },
    {
      id: 102,
      status: 'confirmed',
      partySize: 4,
      split: true,
      requirements: [],
      slot: { date: '2025-01-01', startTime: '19:00', endTime: '20:30', meal: 'dinner' },
    },
    {
      id: 103,
      status: 'cancelled',
      partySize: 1,
      split: false,
      requirements: [],
      slot: { date: '2026-12-05', startTime: '12:00', meal: 'lunch' },
    },
  ];

  beforeEach(() => {
    vi.clearAllMocks();
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2026-11-19T10:00:00Z'));
    getBooking.mockResolvedValue({
      ...mockBookingsList[0],
    });
    cancelBooking.mockResolvedValue({
      ...mockBookingsList[0],
      status: 'cancelled',
      cancellationEmail: { status: 'sent' },
    });
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('renders loading state initially and then displays bookings grouped by filters', async () => {
    getMyBookings.mockResolvedValueOnce(mockBookingsList);
    const user = userEvent.setup();

    render(
      <MemoryRouter>
        <MyBookingsPage />
      </MemoryRouter>
    );

    expect(screen.getByRole('status')).toHaveTextContent('Loading your bookings…');

    await waitFor(() => {
      expect(getMyBookings).toHaveBeenCalledTimes(1);
    });

    expect(screen.getByRole('heading', { name: 'My Bookings' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /upcoming/i })).toHaveTextContent('Upcoming');
    expect(screen.getByRole('button', { name: /cancelled/i })).toHaveTextContent('Cancelled');

    const card = await screen.findByRole('button', { name: /open booking #101/i });
    expect(screen.getByText('Lunch · 12:00')).toBeInTheDocument();
    expect(screen.getByText('2 guests · Booking #101')).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: /view full details/i })).not.toBeInTheDocument();

    await user.click(card);
    expect(screen.getByRole('link', { name: /view full details/i })).toHaveAttribute(
      'href',
      '/book/confirmation/101'
    );
    expect(screen.getByText('Seated together')).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: /back to your bookings/i }));
    expect(screen.queryByRole('link', { name: /view full details/i })).not.toBeInTheDocument();
  });

  it('supports initial tab query parameter and receiptUnavailable notice dismissal', async () => {
    getMyBookings.mockResolvedValueOnce(mockBookingsList);
    const user = userEvent.setup();

    render(
      <MemoryRouter
        initialEntries={[
          {
            pathname: '/my-bookings',
            search: '?tab=past',
            state: { receiptUnavailable: true },
          },
        ]}
      >
        <MyBookingsPage />
      </MemoryRouter>
    );

    const notice = await screen.findByText(/reservation link unavailable/i);
    expect(notice).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: /dismiss reservation notice/i }));
    expect(screen.queryByText(/reservation link unavailable/i)).not.toBeInTheDocument();

    await user.click(await screen.findByRole('button', { name: /open booking #102/i }));
    expect(screen.getByText('Seated across multiple tables')).toBeInTheDocument();
    expect(
      screen.getByText(/past reservations cannot be changed, but they can be cancelled\./i)
    ).toBeInTheDocument();
  });

  it('allows switching between filters and displays empty state when no bookings exist in a category', async () => {
    getMyBookings.mockResolvedValueOnce([mockBookingsList[0]]);
    const user = userEvent.setup();

    render(
      <MemoryRouter>
        <MyBookingsPage />
      </MemoryRouter>
    );

    await waitFor(() => {
      expect(screen.getByRole('button', { name: /open booking #101/i })).toBeInTheDocument();
    });

    await user.click(screen.getByRole('button', { name: /cancelled/i }));

    expect(screen.getByText('Nothing here yet')).toBeInTheDocument();
    expect(screen.getByText('You have no cancelled bookings.')).toBeInTheDocument();
  });

  it('handles cancellation modal, keep action, cancellation error, alreadyCancelled, and confirmed cancellation', async () => {
    getMyBookings.mockResolvedValueOnce(mockBookingsList);
    cancelBooking
      .mockRejectedValueOnce(new Error('Cancel failed'))
      .mockResolvedValueOnce({
        ...mockBookingsList[0],
        status: 'cancelled',
        alreadyCancelled: true,
      });

    const user = userEvent.setup();

    render(
      <MemoryRouter>
        <MyBookingsPage />
      </MemoryRouter>
    );

    await user.click(await screen.findByRole('button', { name: /open booking #101/i }));
    await user.click(screen.getByRole('button', { name: /cancel booking/i }));

    const dialog = screen.getByRole('dialog');
    expect(within(dialog).getByText(/cancel this booking\?/i)).toBeInTheDocument();

    await user.click(within(dialog).getByRole('button', { name: /keep booking/i }));
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: /cancel booking/i }));
    const openDialog = screen.getByRole('dialog');
    await user.click(within(openDialog).getByRole('button', { name: /confirm cancellation/i }));

    expect(await within(openDialog).findByRole('alert')).toHaveTextContent('Cancel failed');

    await user.click(within(openDialog).getByRole('button', { name: /confirm cancellation/i }));

    await waitFor(() => {
      expect(cancelBooking).toHaveBeenCalledWith(101);
      expect(screen.getByText(/this booking was already cancelled\./i)).toBeInTheDocument();
    });
    expect(
      screen.getByText(/this reservation is cancelled and remains in your history\./i)
    ).toBeInTheDocument();
  });

  it('supports editing an upcoming booking, reload fallback, edit load error, and 48-hour cutoff', async () => {
    getMyBookings
      .mockResolvedValueOnce(mockBookingsList)
      .mockResolvedValueOnce([
        { ...mockBookingsList[0], partySize: 3 },
        mockBookingsList[1],
        mockBookingsList[2],
      ])
      .mockRejectedValueOnce(new Error('Refresh failed'));

    const user = userEvent.setup();

    render(
      <MemoryRouter>
        <MyBookingsPage />
      </MemoryRouter>
    );

    await user.click(await screen.findByRole('button', { name: /open booking #101/i }));
    await user.click(screen.getByRole('button', { name: /change booking/i }));

    expect(await screen.findByTestId('edit-booking-form')).toHaveTextContent('Editing #101');
    await user.click(screen.getByRole('button', { name: /cancel form edit/i }));
    expect(screen.queryByTestId('edit-booking-form')).not.toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: /change booking/i }));
    await user.click(await screen.findByRole('button', { name: /save form update$/i }));

    expect(
      await screen.findByText(/booking updated successfully\. confirmation email sent\./i)
    ).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: /change booking/i }));
    await user.click(await screen.findByRole('button', { name: /save form update email failed/i }));
    expect(
      await screen.findByText(/booking updated successfully, but the confirmation email could not be sent\./i)
    ).toBeInTheDocument();

    getBooking.mockRejectedValueOnce(new Error('Could not load booking details'));
    await user.click(screen.getByRole('button', { name: /change booking/i }));
    expect(await screen.findByText('Could not load booking details')).toBeInTheDocument();

    getBooking.mockResolvedValueOnce({
      ...mockBookingsList[0],
      slot: { date: '2026-11-20', startTime: '12:00', endTime: '13:30', meal: 'lunch' },
    });

    await user.click(screen.getByRole('button', { name: /change booking/i }));

    expect(
      await screen.findByText(/this reservation can no longer be changed \(48-hour cutoff\)\./i)
    ).toBeInTheDocument();
  });

  it('handles API error correctly and allows retrying via Try again button', async () => {
    getMyBookings
      .mockRejectedValueOnce(new Error('Network failure'))
      .mockResolvedValueOnce(mockBookingsList);

    const user = userEvent.setup();

    render(
      <MemoryRouter>
        <MyBookingsPage />
      </MemoryRouter>
    );

    expect(await screen.findByRole('alert')).toBeInTheDocument();
    expect(screen.getByText("We couldn't load your bookings")).toBeInTheDocument();
    expect(screen.getByText('Network failure')).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: /try again/i }));

    await waitFor(() => {
      expect(screen.getByRole('button', { name: /open booking #101/i })).toBeInTheDocument();
    });
    expect(getMyBookings).toHaveBeenCalledTimes(2);
  });

  it('displays a specific fallback message when booking history service is disabled (404/405)', async () => {
    const error404 = new Error('Not found');
    error404.status = 404;
    getMyBookings.mockRejectedValueOnce(error404);

    render(
      <MemoryRouter>
        <MyBookingsPage />
      </MemoryRouter>
    );

    expect(await screen.findByRole('alert')).toBeInTheDocument();
    expect(
      screen.getByText(
        'Your bookings are not available yet. The booking history service has not been enabled.'
      )
    ).toBeInTheDocument();
  });

  it('displays empty state for upcoming bookings with a prompt to book a table', async () => {
    getMyBookings.mockResolvedValueOnce([]);

    render(
      <MemoryRouter>
        <MyBookingsPage />
      </MemoryRouter>
    );

    expect(await screen.findByText('You have no upcoming table bookings.')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /book a table/i })).toHaveAttribute(
      'href',
      '/availability'
    );
  });
});
