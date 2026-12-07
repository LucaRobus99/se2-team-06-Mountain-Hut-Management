import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import PredefinedHikeSelector from '../../../src/components/PredefinedHikeSelector.jsx';
import { listHikeCatalogue } from '../../../src/api/hikes.js';

vi.mock('../../../src/api/hikes.js', () => ({
  listHikeCatalogue: vi.fn(),
}));

const sampleHikes = [
  {
    id: 1,
    destination: 'Rifugio Chabod',
    departureLocation: 'Pravatch',
    routeDescription: 'Steady climb through larch forest',
    passages: [{ name: 'Colle del Nivolet' }, { name: 'Alpe Lavassey' }],
    estimatedDurationMin: 240,
  },
  {
    id: 2,
    destination: 'Bivacco Giordano',
    departureLocation: '',
    routeDescription: 'Glacier approach',
    passages: [],
    estimatedDurationMin: null,
  },
];

function createDeferred() {
  let resolve;
  let reject;
  const promise = new Promise((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

describe('PredefinedHikeSelector', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    Object.defineProperty(window, 'matchMedia', {
      writable: true,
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

  it('renders prompt state when no itinerary is selected and opens drawer to load items', async () => {
    const deferred = createDeferred();
    listHikeCatalogue.mockReturnValueOnce(deferred.promise);
    const onSelect = vi.fn();

    render(<PredefinedHikeSelector selected={null} onSelect={onSelect} disabled={false} />);

    expect(screen.getByText('Need some inspiration?')).toBeInTheDocument();
    expect(screen.getByText('Explore our suggested alpine routes.')).toBeInTheDocument();
    expect(screen.queryByText('Return to custom route')).not.toBeInTheDocument();

    const browseBtn = screen.getByRole('button', { name: /Browse hikes/i });
    expect(browseBtn).toHaveAttribute('aria-expanded', 'false');

    await userEvent.click(browseBtn);

    expect(browseBtn).toHaveAttribute('aria-expanded', 'true');
    expect(screen.getByRole('status')).toHaveTextContent('Loading itineraries…');

    deferred.resolve(sampleHikes);

    await waitFor(() => {
      expect(screen.getByText('Rifugio Chabod')).toBeInTheDocument();
      expect(screen.getByText('Bivacco Giordano')).toBeInTheDocument();
    });

    expect(screen.getByText('All suggested hikes start and end at Edelweiss Hut.')).toBeInTheDocument();
    expect(screen.queryByText('Pravatch')).not.toBeInTheDocument();
    expect(screen.getByText('Colle del Nivolet → Alpe Lavassey')).toBeInTheDocument();
    expect(screen.getByText(/Approx\./)).toBeInTheDocument();

    expect(screen.getByText('None')).toBeInTheDocument();
    expect(screen.getByText('Not available')).toBeInTheDocument();
  });

  it('filters itineraries by destination, description, or passage point', async () => {
    listHikeCatalogue.mockResolvedValueOnce(sampleHikes);

    render(<PredefinedHikeSelector selected={null} onSelect={vi.fn()} />);
    await userEvent.click(screen.getByRole('button', { name: /Browse hikes/i }));

    await waitFor(() => {
      expect(screen.getByText('Rifugio Chabod')).toBeInTheDocument();
    });

    const searchInput = screen.getByLabelText('Search itineraries');
    await userEvent.type(searchInput, 'nivolet');

    expect(screen.getByText('Rifugio Chabod')).toBeInTheDocument();
    expect(screen.queryByText('Bivacco Giordano')).not.toBeInTheDocument();

    await userEvent.clear(searchInput);
    await userEvent.type(searchInput, 'non-existent-peak');

    expect(screen.getByText('No matching itineraries.')).toBeInTheDocument();
  });

  it('calls onSelect and closes drawer when an itinerary is chosen', async () => {
    listHikeCatalogue.mockResolvedValueOnce(sampleHikes);
    const onSelect = vi.fn();

    render(<PredefinedHikeSelector selected={null} onSelect={onSelect} />);
    await userEvent.click(screen.getByRole('button', { name: /Browse hikes/i }));

    await waitFor(() => {
      expect(screen.getByText('Rifugio Chabod')).toBeInTheDocument();
    });

    const useButtons = screen.getAllByRole('button', { name: 'Use itinerary' });
    await userEvent.click(useButtons[0]);

    expect(onSelect).toHaveBeenCalledTimes(1);
    expect(onSelect).toHaveBeenCalledWith({ ...sampleHikes[0], departureLocation: 'Edelweiss Hut' });
  });

  it('renders selected itinerary summary, highlights selected card, and supports returning to custom route', async () => {
    listHikeCatalogue.mockResolvedValueOnce(sampleHikes);
    const onSelect = vi.fn();

    render(
      <PredefinedHikeSelector selected={sampleHikes[0]} onSelect={onSelect} disabled={false} />
    );

    expect(screen.getByText('SELECTED ITINERARY')).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Rifugio Chabod' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Change itinerary/i })).toBeInTheDocument();

    const customBtn = screen.getByRole('button', { name: 'Return to custom route' });
    await userEvent.click(customBtn);
    expect(onSelect).toHaveBeenCalledWith(null);

    await userEvent.click(screen.getByRole('button', { name: /Change itinerary/i }));
    await waitFor(() => {
      expect(screen.getByRole('button', { name: 'Selected' })).toBeInTheDocument();
    });
  });

  it('shows empty catalogue message when API returns no hikes', async () => {
    listHikeCatalogue.mockResolvedValueOnce([]);

    render(<PredefinedHikeSelector selected={null} onSelect={vi.fn()} />);
    await userEvent.click(screen.getByRole('button', { name: /Browse hikes/i }));

    await waitFor(() => {
      expect(
        screen.getByText('No predefined hikes are available. You can still create a custom hike.')
      ).toBeInTheDocument();
    });
  });

  it('shows error message and retries loading when catalogue fetch fails', async () => {
    listHikeCatalogue
      .mockRejectedValueOnce(new Error('Catalogue unreachable'))
      .mockResolvedValueOnce(sampleHikes);

    render(<PredefinedHikeSelector selected={null} onSelect={vi.fn()} />);
    await userEvent.click(screen.getByRole('button', { name: /Browse hikes/i }));

    await waitFor(() => {
      expect(screen.getByText('Catalogue unreachable')).toBeInTheDocument();
    });

    const retryBtn = screen.getByRole('button', { name: /retry|try again/i });
    fireEvent.click(retryBtn);

    await waitFor(() => {
      expect(screen.getByText('Rifugio Chabod')).toBeInTheDocument();
    });
    expect(listHikeCatalogue).toHaveBeenCalledTimes(2);
  });

  it('disables action buttons when disabled prop is true', () => {
    render(<PredefinedHikeSelector selected={sampleHikes[0]} onSelect={vi.fn()} disabled={true} />);

    expect(screen.getByRole('button', { name: /Change itinerary/i })).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Return to custom route' })).toBeDisabled();
  });
});