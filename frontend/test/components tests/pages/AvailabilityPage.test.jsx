import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, waitFor, fireEvent, act } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Router, Route, Routes, useNavigate } from 'react-router';
import { useState } from 'react';
import AvailabilityPage from '../../../src/pages/AvailabilityPage.jsx';
import { useAuth } from '../../../src/auth/AuthContext.jsx';
import { getAvailableSlots, getSlotSeating, checkSlotBooking, getMyBookings } from '../../../src/api/booking.js';

// Mock AuthContext and API functions
vi.mock('../../../src/auth/AuthContext.jsx', () => ({
  useAuth: vi.fn(),
}));

vi.mock('../../../src/api/booking.js', () => ({
  getAvailableSlots: vi.fn(),
  getSlotSeating: vi.fn(),
  checkSlotBooking: vi.fn(),
  getMyBookings: vi.fn(),
}));

describe('AvailabilityPage Component Integration Tests', () => {
  beforeEach(() => {
    vi.resetAllMocks();
    getAvailableSlots.mockImplementation(async ({ date, meal, partySize }) => ({ date, meal, partySize, slots: [] }));
    checkSlotBooking.mockResolvedValue(false);
    getMyBookings.mockResolvedValue([]);
    vi.spyOn(window, 'confirm').mockImplementation(() => true);
  });

  it('should render the availability form inputs and initial headings', () => {
    useAuth.mockReturnValue({ user: null });

    render(
      <MemoryRouter>
        <AvailabilityPage />
      </MemoryRouter>
    );

    expect(screen.getByRole('heading', { level: 1, name: 'Check availability' })).toBeInTheDocument();

    expect(screen.getByLabelText(/date/i)).toBeInTheDocument();
    expect(document.getElementById('availability-meal')).toBeInTheDocument();
    expect(screen.getByLabelText(/guests/i)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /search/i })).toBeInTheDocument();
  });

  it('automatically fetches and displays available slots', async () => {
    useAuth.mockReturnValue({ user: null });
    const mockSlotsResponse = {
      date: '2026-11-15',
      meal: 'lunch',
      partySize: 2,
      slots: [
        { id: 101, startTime: '12:30', availableSeats: 6 },
        { id: 102, startTime: '13:15', availableSeats: 4 },
      ],
    };
    getAvailableSlots.mockResolvedValueOnce(mockSlotsResponse);

    const user = userEvent.setup();

    render(
      <MemoryRouter>
        <AvailabilityPage />
      </MemoryRouter>
    );

    const dateInput = screen.getByLabelText(/date/i);
    fireEvent.change(dateInput, { target: { value: '2026-11-15' } });



    const timeElement = await screen.findByText('12:30');
    expect(timeElement).toBeInTheDocument();
    expect(screen.getAllByText(/available for your group/i)[0]).toBeInTheDocument();
  });

  it('refreshes from the initial automatic search when the guest count changes, without selecting a slot', async () => {
    useAuth.mockReturnValue({ user: null });
    getAvailableSlots.mockImplementation(async ({ date, meal, partySize }) => ({
      date,
      meal,
      partySize,
      slots: [{ id: 101, startTime: '12:30', availableSeats: 8 }],
    }));
    const user = userEvent.setup();
    render(
      <MemoryRouter>
        <AvailabilityPage />
      </MemoryRouter>
    );

    await screen.findByRole('button', { name: /time slot.*12:30/i });
    expect(screen.getByRole('button', { name: /time slot.*12:30/i })).toHaveAttribute('aria-pressed', 'false');
    fireEvent.change(screen.getByLabelText(/guests/i), { target: { value: '4' } });
    await waitFor(() => expect(getAvailableSlots).toHaveBeenCalledTimes(2));
    expect(getAvailableSlots).toHaveBeenLastCalledWith(expect.objectContaining({ partySize: 4 }));
    expect(await screen.findByRole('button', { name: /time slot.*12:30/i })).toHaveAttribute('aria-pressed', 'false');
  });

  it('ignores a late response and does not search for an invalid guest count', async () => {
    useAuth.mockReturnValue({ user: null });
    let resolveOld;
    getAvailableSlots.mockImplementationOnce(() => new Promise(resolve => { resolveOld = resolve; }));
    getAvailableSlots.mockImplementation(async ({ date, meal, partySize }) => ({ date, meal, partySize, slots: [{ id: 2, startTime: '15:00' }] }));
    render(<MemoryRouter><AvailabilityPage /></MemoryRouter>);
    await waitFor(() => expect(resolveOld).toBeTypeOf('function'));
    fireEvent.change(screen.getByLabelText(/guests/i), { target: { value: '4' } });
    expect(await screen.findByRole('button', { name: /time slot.*15:00/i })).toBeInTheDocument();
    resolveOld({ date: '2026-11-15', meal: 'lunch', partySize: 2, slots: [{ id: 1, startTime: '12:00' }] });
    await waitFor(() => expect(screen.queryByRole('button', { name: /time slot.*12:00/i })).not.toBeInTheDocument());
    fireEvent.change(screen.getByLabelText(/guests/i), { target: { value: '0' } });
    expect(screen.getByRole('button', { name: /search/i })).toBeDisabled();
    expect(screen.queryByRole('button', { name: /time slot.*15:00/i })).not.toBeInTheDocument();
    expect(getAvailableSlots).toHaveBeenCalledTimes(2);
  });

  it('refreshes when meal changes after initial search and ignores re-clicking the already selected slot', async () => {
    useAuth.mockReturnValue({ user: { id: 1, role: 'hiker' } });
    getAvailableSlots.mockImplementation(async ({ date, meal, partySize }) => ({
      date,
      meal,
      partySize,
      slots: [{ id: 101, startTime: '12:30', availableSeats: 6 }],
    }));
    getSlotSeating.mockResolvedValue({
      fit: 'single_table',
      seatAssignments: [{ tableLabel: 'Table 4', seats: 2 }],
    });

    const user = userEvent.setup();
    render(
      <MemoryRouter initialEntries={['/availability?date=2026-11-15&meal=lunch&guests=2']}>
        <AvailabilityPage />
      </MemoryRouter>
    );

    const slotButton = await screen.findByRole('button', { name: /time slot.*12:30/i });
    await waitFor(() => expect(slotButton).toBeEnabled());
    await user.click(slotButton);
    await waitFor(() => expect(getSlotSeating).toHaveBeenCalledTimes(1));

    // Clicking the already selected slot should not re-fetch seating
    await user.click(slotButton);
    expect(getSlotSeating).toHaveBeenCalledTimes(1);

    // Changing meal after initial search should trigger a live search refresh
    const mealTrigger = document.getElementById('availability-meal');
    await user.click(mealTrigger);
    await user.click(await screen.findByRole('option', { name: /dinner/i }));

    await waitFor(() => expect(getAvailableSlots).toHaveBeenCalledTimes(2));
    expect(getAvailableSlots).toHaveBeenLastCalledWith(
      expect.objectContaining({ date: '2026-11-15', meal: 'dinner', partySize: 2 })
    );
  });

  it('re-runs search directly when submitting with identical URL query parameters', async () => {
    useAuth.mockReturnValue({ user: null });
    getAvailableSlots.mockResolvedValue({
      date: '2026-11-15',
      meal: 'lunch',
      partySize: 1,
      slots: [{ id: 101, startTime: '12:30', availableSeats: 4 }],
    });

    const user = userEvent.setup();
    render(
      <MemoryRouter initialEntries={['/availability?date=2026-11-15&meal=lunch&guests=1']}>
        <AvailabilityPage />
      </MemoryRouter>
    );

    await screen.findByRole('button', { name: /time slot.*12:30/i });
    expect(getAvailableSlots).toHaveBeenCalledTimes(1);

    await user.click(screen.getByRole('button', { name: /search/i }));
    await waitFor(() => expect(getAvailableSlots).toHaveBeenCalledTimes(2));
    expect(getAvailableSlots).toHaveBeenLastCalledWith({
      date: '2026-11-15',
      meal: 'lunch',
      partySize: 1,
    });
  });

  it('should handle slot selection and display seating details panel', async () => {
    useAuth.mockReturnValue({ user: { id: 1, role: 'hiker' } });
    const mockSlotsResponse = {
      date: '2026-11-15',
      meal: 'lunch',
      partySize: 2,
      slots: [{ id: 101, startTime: '12:30', availableSeats: 6 }],
    };
    const mockSeatingResponse = {
      fit: 'single_table',
      seatAssignments: [{ tableLabel: 'Table 4', seats: 2 }],
    };

    getAvailableSlots.mockResolvedValueOnce(mockSlotsResponse);
    getSlotSeating.mockResolvedValueOnce(mockSeatingResponse);

    const user = userEvent.setup();

    render(
      <MemoryRouter>
        <AvailabilityPage />
      </MemoryRouter>
    );

    const dateInput = screen.getByLabelText(/date/i);
    fireEvent.change(dateInput, { target: { value: '2026-11-15' } });



    await screen.findByText('12:30');

    const slotButton = screen.getByRole('button', { name: /time slot.*12:30/i });
    await waitFor(() => expect(slotButton).toBeEnabled());
    await user.click(slotButton);

    await waitFor(() => {
      expect(screen.getByText(/together at one table/i)).toBeInTheDocument();
    });

    expect(screen.getByRole('button', { name: /continue to booking/i })).toBeInTheDocument();
  });

  it('disables already booked slots before a click, but not cancelled reservations', async () => {
    useAuth.mockReturnValue({ user: { id: 1, role: 'hiker' } });
    getAvailableSlots.mockResolvedValue({ date: '2026-11-15', meal: 'lunch', partySize: 2,
      slots: [{ id: 101, startTime: '12:30' }, { id: 102, startTime: '13:30' }] });
    getMyBookings.mockResolvedValue([
      { status: 'confirmed', slot: { id: 101 } },
      { status: 'cancelled', slot: { id: 102 } },
    ]);
    render(<MemoryRouter initialEntries={['/availability?date=2026-11-15&meal=lunch&guests=2']}><AvailabilityPage /></MemoryRouter>);
    expect(await screen.findByRole('button', { name: /time slot.*12:30.*already booked by you/i })).toBeDisabled();
    expect(screen.getByRole('button', { name: /time slot.*13:30/i })).toBeEnabled();
    expect(checkSlotBooking).not.toHaveBeenCalled();
    expect(getSlotSeating).not.toHaveBeenCalled();
  });

  it('blocks a duplicate reservation on the availability page before review', async () => {
    useAuth.mockReturnValue({ user: { id: 1, role: 'hiker' } });
    const slots = {
      date: '2026-11-15',
      meal: 'lunch',
      partySize: 2,
      slots: [{ id: 101, startTime: '12:30', availableSeats: 6 }],
    };
    getAvailableSlots.mockResolvedValue(slots);
    checkSlotBooking.mockResolvedValue(true);
    const user = userEvent.setup();
    render(
      <MemoryRouter initialEntries={['/availability?date=2026-11-15&meal=lunch&guests=2']}>
        <AvailabilityPage />
      </MemoryRouter>
    );
    await waitFor(() => expect(screen.getByRole('button', { name: /time slot.*12:30/i })).toBeEnabled());
    await user.click(await screen.findByRole('button', { name: /time slot.*12:30/i }));
    expect(await screen.findByRole('alert')).toHaveTextContent('already have a confirmed reservation');
    expect(checkSlotBooking).toHaveBeenCalledWith(101);
    expect(getSlotSeating).not.toHaveBeenCalled();
    expect(screen.queryByRole('button', { name: /continue to booking/i })).not.toBeInTheDocument();
  });

  it('should display error message if search fails', async () => {
    useAuth.mockReturnValue({ user: null });
    getAvailableSlots.mockRejectedValueOnce(new Error('Database connection error'));

    const user = userEvent.setup();

    render(
      <MemoryRouter>
        <AvailabilityPage />
      </MemoryRouter>
    );

    const dateInput = screen.getByLabelText(/date/i);
    fireEvent.change(dateInput, { target: { value: '2026-11-15' } });



    const errorAlert = await screen.findByText(/database connection error/i);
    expect(errorAlert).toBeInTheDocument();
  });

  it('updates the form and searches again after internal URL navigation', async () => {
    useAuth.mockReturnValue({ user: { id: 1, role: 'hiker' } });
    getAvailableSlots.mockImplementation(async ({ date, meal, partySize }) => ({
      date,
      meal,
      partySize,
      slots: [],
    }));
    function ChangeQuery() {
      const navigate = useNavigate();
      return (
        <button onClick={() => navigate('/availability?date=2030-11-20&meal=dinner&guests=4')}>
          Change URL
        </button>
      );
    }
    const user = userEvent.setup();
    render(
      <MemoryRouter initialEntries={['/availability?date=2030-11-15&meal=lunch&guests=2']}>
        <ChangeQuery />
        <Routes>
          <Route path="/availability" element={<AvailabilityPage />} />
        </Routes>
      </MemoryRouter>
    );
    await waitFor(() => expect(getAvailableSlots).toHaveBeenCalledTimes(1));
    await user.click(screen.getByRole('button', { name: 'Change URL' }));
    await waitFor(() => expect(getAvailableSlots).toHaveBeenCalledTimes(2));
    expect(getAvailableSlots).toHaveBeenLastCalledWith({
      date: '2030-11-20',
      meal: 'dinner',
      partySize: 4,
    });
    expect(screen.getByLabelText(/guests/i)).toHaveValue(4);
  });

  it('preserves a newer meal choice when an older automatic search URL arrives late', async () => {
    useAuth.mockReturnValue({ user: null });
    let pendingNavigation;
    let commitNavigation;
    let navigationCount = 0;
    function DeferredRouter({ children }) {
      const [location, setLocation] = useState({
        pathname: '/availability', search: '?date=2030-11-15&meal=lunch&guests=2', key: 'initial',
      });
      commitNavigation = () => setLocation(pendingNavigation);
      const navigator = {
        createHref: to => typeof to === 'string' ? to : (to.pathname || '') + (to.search || ''),
        replace: (to, state) => {
          pendingNavigation = { ...to, state, key: String(++navigationCount) };
        },
      };
      return <Router location={location} navigationType="REPLACE" navigator={navigator}>{children}</Router>;
    }
    const user = userEvent.setup();
    render(<DeferredRouter><AvailabilityPage /></DeferredRouter>);
    await waitFor(() => expect(getAvailableSlots).toHaveBeenCalledTimes(1));

    // The automatic URL update is queued but BrowserRouter has not committed it yet.
    fireEvent.change(screen.getByLabelText(/guests/i), { target: { value: '3' } });
    await waitFor(() => expect(pendingNavigation?.search).toContain('meal=lunch&guests=3'));
    await user.click(document.getElementById('availability-meal'));
    await user.click(screen.getByRole('option', { name: 'Dinner' }));

    // Commit the older URL while the newer meal change is still debouncing.
    act(() => commitNavigation());
    expect(document.getElementById('availability-meal')).toHaveAccessibleName('Meal: Dinner');
    await waitFor(() => expect(pendingNavigation?.search).toContain('meal=dinner&guests=3'));

    fireEvent.change(screen.getByLabelText(/guests/i), { target: { value: '10' } });
    await waitFor(() => expect(pendingNavigation?.search).toContain('meal=dinner&guests=10'));
    act(() => commitNavigation());
    await waitFor(() => expect(getAvailableSlots).toHaveBeenLastCalledWith({
      date: '2030-11-15', meal: 'dinner', partySize: 10,
    }));
  });

  it('should handle split seating confirmation modal flow', async () => {
    useAuth.mockReturnValue({ user: { id: 1, role: 'hiker' } });
    const mockSlotsResponse = {
      date: '2026-11-15',
      meal: 'lunch',
      partySize: 6,
      slots: [{ id: 103, startTime: '13:00', availableSeats: 6 }],
    };
    const mockSeatingResponse = {
      requiresConfirmation: true,
      fit: 'split_table',
      seatAssignments: [
        { tableLabel: 'Table 1', seats: 4 },
        { tableLabel: 'Table 2', seats: 2 },
      ],
    };

    getAvailableSlots.mockResolvedValueOnce(mockSlotsResponse);
    getSlotSeating.mockResolvedValueOnce(mockSeatingResponse);

    const user = userEvent.setup();

    render(
      <MemoryRouter>
        <AvailabilityPage />
      </MemoryRouter>
    );

    const dateInput = screen.getByLabelText(/date/i);
    fireEvent.change(dateInput, { target: { value: '2026-11-15' } });


    await screen.findByText('13:00');
    await waitFor(() => expect(screen.getByRole('button', { name: /time slot.*13:00/i })).toBeEnabled());
    await user.click(screen.getByRole('button', { name: /time slot.*13:00/i }));

    await waitFor(() => {
      expect(screen.getByText(/seating details/i)).toBeInTheDocument();
      expect(screen.getByText(/seated across multiple tables/i)).toBeInTheDocument();
    });

    const continueSplitBtn = screen.getByRole('button', { name: /continue with split seating/i });
    await user.click(continueSplitBtn);

    const selectionSummary = await screen.findByText(/your selection/i);
    expect(selectionSummary).toBeInTheDocument();
    expect(screen.getAllByText(/seated across multiple tables/i).length).toBeGreaterThan(0);
    expect(screen.getByRole('button', { name: /continue to booking/i })).toBeInTheDocument();
  });

  it('shows a warning message if a non-hiker user tries to book', async () => {
    useAuth.mockReturnValue({ user: { id: 2, role: 'staff' } });
    const mockSlotsResponse = {
      date: '2026-11-15',
      meal: 'lunch',
      partySize: 2,
      slots: [{ id: 101, startTime: '12:30', availableSeats: 6 }],
    };
    const mockSeatingResponse = {
      fit: 'single_table',
      seatAssignments: [{ tableLabel: 'Table 4', seats: 2 }],
    };

    getAvailableSlots.mockResolvedValueOnce(mockSlotsResponse);
    getSlotSeating.mockResolvedValueOnce(mockSeatingResponse);

    const user = userEvent.setup();

    render(
      <MemoryRouter>
        <AvailabilityPage />
      </MemoryRouter>
    );

    const dateInput = screen.getByLabelText(/date/i);
    fireEvent.change(dateInput, { target: { value: '2026-11-15' } });


    await waitFor(() => expect(screen.getByRole('button', { name: /time slot.*12:30/i })).toBeEnabled());
    await user.click(await screen.findByRole('button', { name: /time slot.*12:30/i }));

    await waitFor(() => {
      expect(screen.getByText(/only hikers can make online bookings/i)).toBeInTheDocument();
    });
    expect(screen.queryByRole('button', { name: /continue to booking/i })).not.toBeInTheDocument();
  });

  it('redirects unauthenticated users to login when continuing to booking', async () => {
    useAuth.mockReturnValue({ user: null });
    const mockSlotsResponse = {
      date: '2026-11-15',
      meal: 'lunch',
      partySize: 2,
      slots: [{ id: 101, startTime: '12:30', availableSeats: 6 }],
    };
    const mockSeatingResponse = {
      fit: 'single_table',
      seatAssignments: [{ tableLabel: 'Table 4', seats: 2 }],
    };

    getAvailableSlots.mockResolvedValueOnce(mockSlotsResponse);
    getSlotSeating.mockResolvedValueOnce(mockSeatingResponse);

    const user = userEvent.setup();

    render(
      <MemoryRouter initialEntries={['/availability']}>
        <Routes>
          <Route path="/availability" element={<AvailabilityPage />} />
          <Route path="/login" element={<div>Login Page</div>} />
        </Routes>
      </MemoryRouter>
    );

    const dateInput = screen.getByLabelText(/date/i);
    fireEvent.change(dateInput, { target: { value: '2026-11-15' } });


    await waitFor(() => expect(screen.getByRole('button', { name: /time slot.*12:30/i })).toBeEnabled());
    await user.click(await screen.findByRole('button', { name: /time slot.*12:30/i }));

    const continueBtn = await screen.findByRole('button', { name: /continue to booking/i });
    await user.click(continueBtn);

    expect(screen.getByText('Login Page')).toBeInTheDocument();
  });

  it('renders empty state when no slots are available and resets results when a field changes', async () => {
    useAuth.mockReturnValue({ user: null });
    getAvailableSlots.mockResolvedValueOnce({
      date: '2026-11-15',
      meal: 'lunch',
      partySize: 1,
      slots: [],
    });

    const user = userEvent.setup();

    render(
      <MemoryRouter>
        <AvailabilityPage />
      </MemoryRouter>
    );



    expect(await screen.findByText(/no tables available for this search/i)).toBeInTheDocument();
    expect(screen.getByText(/1 guest/i)).toBeInTheDocument();

    const guestsInput = screen.getByLabelText(/guests/i);
    fireEvent.change(guestsInput, { target: { value: '3' } });

    expect(screen.queryByText(/no tables available for this search/i)).not.toBeInTheDocument();
    expect(screen.getByText(/updating availability/i)).toBeInTheDocument();
  });

  it('navigates to /book when a hiker clicks continue to booking', async () => {
    useAuth.mockReturnValue({ user: { id: 1, role: 'hiker' } });
    getAvailableSlots.mockResolvedValueOnce({
      date: '2026-11-15',
      meal: 'lunch',
      partySize: 2,
      slots: [{ id: 101, startTime: '12:30', availableSeats: 6 }],
    });
    getSlotSeating.mockResolvedValueOnce({
      fit: 'single_table',
      seatAssignments: [{ tableLabel: 'Table 4', seats: 2 }],
    });

    const user = userEvent.setup();

    render(
      <MemoryRouter initialEntries={['/availability']}>
        <Routes>
          <Route path="/availability" element={<AvailabilityPage />} />
          <Route path="/book" element={<div>Booking Page</div>} />
        </Routes>
      </MemoryRouter>
    );


    await waitFor(() => expect(screen.getByRole('button', { name: /time slot.*12:30/i })).toBeEnabled());
    await user.click(await screen.findByRole('button', { name: /time slot.*12:30/i }));
    await user.click(await screen.findByRole('button', { name: /continue to booking/i }));

    expect(screen.getByText('Booking Page')).toBeInTheDocument();
  });

  it('allows cancelling split seating modal without selecting the slot', async () => {
    useAuth.mockReturnValue({ user: { id: 1, role: 'hiker' } });
    getAvailableSlots.mockResolvedValueOnce({
      date: '2026-11-15',
      meal: 'lunch',
      partySize: 6,
      slots: [{ id: 103, startTime: '13:00', availableSeats: 6 }],
    });
    getSlotSeating.mockResolvedValueOnce({
      requiresConfirmation: true,
      fit: 'split_table',
      seatAssignments: [
        { tableLabel: 'Table 1', seats: 4 },
        { tableLabel: 'Table 2', seats: 2 },
      ],
    });

    const user = userEvent.setup();

    render(
      <MemoryRouter>
        <AvailabilityPage />
      </MemoryRouter>
    );


    await waitFor(() => expect(screen.getByRole('button', { name: /time slot.*13:00/i })).toBeEnabled());
    await user.click(await screen.findByRole('button', { name: /time slot.*13:00/i }));
    await screen.findByText(/seating details/i);

    await user.click(screen.getByRole('button', { name: /choose another time/i }));

    await waitFor(() => {
      expect(screen.queryByText(/seating details/i)).not.toBeInTheDocument();
    });
    expect(screen.queryByRole('button', { name: /continue to booking/i })).not.toBeInTheDocument();
  });

  it('displays an error alert when seating lookup fails and renders initial location bookingNotice', async () => {
    useAuth.mockReturnValue({ user: { id: 1, role: 'hiker' } });
    getAvailableSlots.mockResolvedValueOnce({
      date: '2026-11-15',
      meal: 'lunch',
      partySize: 2,
      slots: [{ id: 101, startTime: '12:30', availableSeats: 6 }],
    });
    getSlotSeating.mockRejectedValueOnce(new Error('Seating service unavailable'));

    const user = userEvent.setup();

    render(
      <MemoryRouter
        initialEntries={[
          {
            pathname: '/availability',
            state: { bookingNotice: 'Previous booking expired', bookingNoticeType: 'danger' },
          },
        ]}
      >
        <AvailabilityPage />
      </MemoryRouter>
    );

    expect(screen.getByText('Previous booking expired')).toBeInTheDocument();


    await waitFor(() => expect(screen.getByRole('button', { name: /time slot.*12:30/i })).toBeEnabled());
    await user.click(await screen.findByRole('button', { name: /time slot.*12:30/i }));

    expect(await screen.findByRole('alert')).toHaveTextContent(/seating service unavailable/i);
  });
});