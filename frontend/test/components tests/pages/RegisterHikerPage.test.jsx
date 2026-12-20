import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes } from 'react-router';
import RegisterHikePage from '../../../src/pages/RegisterHikePage.jsx';
import { listHikes, registerHike } from '../../../src/api/hikes.js';

vi.mock('../../../src/api/hikes.js', () => ({
  listHikes: vi.fn(),
  registerHike: vi.fn(),
}));

vi.mock('../../../src/components/AlpineBookingFields.jsx', () => ({
  AlpineDatePicker: ({ id, value, onChange, label, disabled }) => (
    <input
      id={id}
      aria-label={label}
      value={value}
      disabled={disabled}
      onChange={(e) => onChange(e.target.value)}
    />
  ),
}));

vi.mock('../../../src/components/StaffTimePicker.jsx', () => ({
  default: ({ id, value, onChange, label, disabled }) => (
    <input
      id={id}
      aria-label={label}
      value={value}
      disabled={disabled}
      onChange={(e) => onChange(e.target.value)}
    />
  ),
}));

vi.mock('../../../src/components/PredefinedHikeSelector.jsx', () => ({
  default: ({ onSelect, disabled }) => (
    <div>
      <button
        type="button"
        disabled={disabled}
        onClick={() =>
          onSelect({
            id: 9,
            destination: 'Seceda',
            departureLocation: 'Ortisei',
            routeDescription: 'Sentiero 2',
            estimatedDurationMin: 150,
            passages: [{ key: 'p-1', name: 'Col Raiser' }],
          })
        }
      >
        Pick Seceda
      </button>
      <button type="button" disabled={disabled} onClick={() => onSelect(null)}>
        Clear Itinerary
      </button>
    </div>
  ),
}));

vi.mock('../../../src/components/PassagePointEditor.jsx', () => ({
  default: ({ points, onChange, disabled }) => (
    <div>
      <span>Passages count: {points.length}</span>
      <button
        type="button"
        disabled={disabled}
        onClick={() => onChange([...points, { key: 'p-2', name: 'Baita Odles' }])}
      >
        Add Passage
      </button>
    </div>
  ),
}));

describe('RegisterHikePage Component Tests', () => {
  const validDraft = {
    departureLocation: 'Edelweiss Hut',
    destination: 'Viso Mozzo',
    routeDescription: 'Ascent via path A and return via ridge.',
    departureDate: '2026-12-10',
    departureTime: '08:00',
    returnDate: '2026-12-10',
    returnTime: '15:00',
  };

  beforeEach(() => {
    vi.clearAllMocks();
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2026-12-04T10:00:00Z'));
    listHikes.mockResolvedValue([]);
    registerHike.mockResolvedValue({ id: 42 });
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  async function fillValidForm(user, overrides = {}) {
    const data = { ...validDraft, ...overrides };
    expect(screen.queryByLabelText(/departure location/i)).not.toBeInTheDocument();
    await user.type(screen.getByLabelText(/^destination/i), data.destination);
    await user.type(screen.getByLabelText(/route description/i), data.routeDescription);
    await user.type(screen.getByLabelText(/^departure date$/i), data.departureDate);
    await user.type(screen.getByLabelText(/^departure time$/i), data.departureTime);
    await user.type(screen.getByLabelText(/^return date$/i), data.returnDate);
    await user.type(screen.getByLabelText(/^return time$/i), data.returnTime);
  }

  it('shows availability check status, handles listHikes error with retry, and renders live recap', async () => {
    listHikes.mockRejectedValueOnce(new Error('Fetch failed')).mockResolvedValueOnce([]);
    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });

    render(
      <MemoryRouter>
        <RegisterHikePage />
      </MemoryRouter>
    );

    expect(screen.getByText(/checking your existing hikes…/i)).toBeInTheDocument();
    expect(
      await screen.findByText(/unable to check your existing hikes\. please try again before registering\./i)
    ).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: /try again/i }));
    await waitFor(() => expect(listHikes).toHaveBeenCalledTimes(2));

    await user.type(screen.getByLabelText(/^destination/i), 'Monte Rosa');
    expect(screen.getByRole('heading', { level: 2, name: 'Monte Rosa' })).toBeInTheDocument();
  });

  it('populates fields from a predefined itinerary, shows duration hint, and adds passage points', async () => {
    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });

    render(
      <MemoryRouter>
        <RegisterHikePage />
      </MemoryRouter>
    );

    await waitFor(() => expect(listHikes).toHaveBeenCalled());

    await user.click(screen.getByRole('button', { name: /pick seceda/i }));

    expect(screen.queryByLabelText(/departure location/i)).not.toBeInTheDocument();
    expect(screen.getByText('Edelweiss Hut', { exact: true })).toBeInTheDocument();
    expect(screen.getByLabelText(/^destination/i)).toHaveValue('Seceda');
    expect(screen.getByLabelText(/route description/i)).toHaveValue('Sentiero 2');
    expect(screen.getByText(/the estimated duration of your selected itinerary is/i)).toBeInTheDocument();
    expect(screen.getByText('Passages count: 1')).toBeInTheDocument();
    expect(screen.getByText('Col Raiser').closest('.eh-hike-recap-stop')).toHaveClass('eh-hike-recap-stop--passage');
    expect(screen.getByText('Edelweiss Hut').closest('.eh-hike-recap-stop')).not.toHaveClass('eh-hike-recap-stop--passage');
    expect(screen.queryByText('Return location')).not.toBeInTheDocument();
    const lastStop = document.querySelector('.eh-hike-recap-trail').lastElementChild;
    expect(lastStop).toHaveTextContent('Seceda');
    expect(lastStop.querySelector('.eh-hike-recap-marker--endpoint')).toHaveTextContent('3');
    expect(screen.queryByText(/all times refer to the hut/i)).not.toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: /add passage/i }));
    expect(screen.getByText('Passages count: 2')).toBeInTheDocument();
    expect(screen.getByText(/since you have customized the route/i)).toBeInTheDocument();
  });

  it('shows busy state during submission, submits a valid hike, and navigates to confirmation page', async () => {
    let resolveRegister;
    registerHike.mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          resolveRegister = resolve;
        })
    );

    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });

    render(
      <MemoryRouter initialEntries={['/my-hikes/new']}>
        <Routes>
          <Route path="/my-hikes/new" element={<RegisterHikePage />} />
          <Route
            path="/my-hikes/confirmation/:id"
            element={<div data-testid="confirmation-page">Confirmed Hike</div>}
          />
        </Routes>
      </MemoryRouter>
    );

    await waitFor(() => expect(listHikes).toHaveBeenCalled());
    await fillValidForm(user);

    const submitBtn = screen.getByRole('button', { name: /register hike/i });
    expect(submitBtn).not.toBeDisabled();

    await user.click(submitBtn);

    expect(screen.getByRole('button', { name: /registering…/i })).toBeDisabled();
    expect(screen.getByRole('link', { name: /cancel/i })).toHaveAttribute('aria-disabled', 'true');

    resolveRegister({ id: 42 });

    await waitFor(() => {
      expect(registerHike).toHaveBeenCalledWith(
        expect.objectContaining({
          departureLocation: 'Edelweiss Hut',
          destination: 'Viso Mozzo',
          routeDescription: 'Ascent via path A and return via ridge.',
          departureAt: '2026-12-10T08:00',
          expectedReturnAt: '2026-12-10T15:00',
          passagePoints: [],
        })
      );
      expect(screen.getByTestId('confirmation-page')).toBeInTheDocument();
    });
  });

  it('navigates to /my-hikes with registered state if saved response has no valid numeric id', async () => {
    registerHike.mockResolvedValueOnce({ ok: true });
    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });

    render(
      <MemoryRouter initialEntries={['/my-hikes/new']}>
        <Routes>
          <Route path="/my-hikes/new" element={<RegisterHikePage />} />
          <Route path="/my-hikes" element={<div data-testid="my-hikes-list">My Hikes List</div>} />
        </Routes>
      </MemoryRouter>
    );

    await waitFor(() => expect(listHikes).toHaveBeenCalled());
    await fillValidForm(user);
    await user.click(screen.getByRole('button', { name: /register hike/i }));

    expect(await screen.findByTestId('my-hikes-list')).toBeInTheDocument();
  });

  it('detects overlapping hikes and disables submission', async () => {
    listHikes.mockResolvedValueOnce([
      {
        id: 7,
        destination: 'Rifugio Quintino Sella',
        departureDate: '2026-12-10',
        departureTime: '07:00',
        returnDate: '2026-12-10',
        returnTime: '16:00',
        status: 'planned',
      },
    ]);

    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });

    render(
      <MemoryRouter>
        <RegisterHikePage />
      </MemoryRouter>
    );

    await waitFor(() => expect(listHikes).toHaveBeenCalled());
    await fillValidForm(user);

    const alerts = await screen.findAllByRole('alert');
    expect(alerts.some((el) => el.textContent?.includes('Rifugio Quintino Sella'))).toBe(true);
    expect(screen.queryByText('Choose dates and times that do not overlap an existing hike.')).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: /register hike/i })).toBeDisabled();
  });

  it('shows field errors without a duplicate prompt, preserves server errors and clears them on edit', async () => {
    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });

    render(
      <MemoryRouter>
        <RegisterHikePage />
      </MemoryRouter>
    );

    await waitFor(() => expect(listHikes).toHaveBeenCalledTimes(1));

    const form = document.querySelector('form');
    form.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));

    expect(await screen.findAllByText('This field is required.')).toHaveLength(2);
    expect(screen.queryByText('Please correct the highlighted fields.')).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: /register hike/i })).toBeDisabled();

    const conflictErr = new Error('Hike time conflict');
    conflictErr.status = 409;
    conflictErr.details = [{ field: 'destination', message: 'Destination already booked' }];
    registerHike.mockRejectedValueOnce(conflictErr);

    await fillValidForm(user);
    await user.click(screen.getByRole('button', { name: /register hike/i }));

    const alerts = await screen.findAllByRole('alert');
    expect(alerts.some((el) => el.textContent?.includes('Hike time conflict') && el.classList.contains('eh-field-error'))).toBe(true);
    expect(alerts.some((el) => el.textContent?.includes('Destination already booked'))).toBe(true);

    await waitFor(() => expect(listHikes).toHaveBeenCalledTimes(2));

    await user.type(screen.getByLabelText(/^destination/i), ' Updated');
    expect(screen.queryByText('Destination already booked')).not.toBeInTheDocument();
  });
});