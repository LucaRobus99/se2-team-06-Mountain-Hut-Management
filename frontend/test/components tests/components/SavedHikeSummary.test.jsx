import { describe, it, expect } from 'vitest';
import { render, screen } from '@testing-library/react';
import { SavedHikeSummary } from '../../../src/components/SavedHikeSummary.jsx';

describe('SavedHikeSummary Component Tests', () => {
  it('renders departure/return times and dates, route description, passage points, and destination', () => {
    const hike = {
      departureLocation: 'Edelweiss Hut',
      departureDate: '2026-12-10',
      departureTime: '08:00',
      returnDate: '2026-12-10',
      returnTime: '16:30',
      routeDescription: 'Ascent via path A and return via ridge.',
      passages: [{ name: 'Colle del Lago' }, { name: 'Bivacco Alpino' }],
      destination: 'Viso Mozzo',
    };

    const { container } = render(<SavedHikeSummary hike={hike} />);

    expect(screen.getByText('Departure')).toBeInTheDocument();
    expect(screen.getByText('Expected return')).toBeInTheDocument();
    expect(screen.getByText('08:00')).toBeInTheDocument();
    expect(screen.getByText('16:30')).toBeInTheDocument();

    const formattedDates = screen.getAllByText('10 December 2026');
    expect(formattedDates).toHaveLength(2);

    expect(screen.getByRole('heading', { level: 3, name: 'Route description' })).toBeInTheDocument();
    expect(screen.getByText('Ascent via path A and return via ridge.')).toBeInTheDocument();

    expect(screen.getByRole('heading', { level: 3, name: 'Planned route' })).toBeInTheDocument();
    expect(screen.getByText('Departure location')).toBeInTheDocument();
    expect(screen.getByText('Edelweiss Hut')).toBeInTheDocument();
    expect(screen.getByText('Passage point 1')).toBeInTheDocument();
    expect(screen.getByText('Colle del Lago')).toBeInTheDocument();
    expect(screen.getByText('Passage point 2')).toBeInTheDocument();
    expect(screen.getByText('Bivacco Alpino')).toBeInTheDocument();
    expect(screen.getByText('Destination')).toBeInTheDocument();
    expect(screen.getByText('Viso Mozzo')).toBeInTheDocument();

    const endpoints = container.querySelectorAll('.eh-hike-recap-marker--endpoint');
    const points = container.querySelectorAll('.eh-hike-recap-marker--point');
    expect(endpoints).toHaveLength(2);
    expect(endpoints[0]).toHaveTextContent('1');
    expect(endpoints[1]).toHaveTextContent('4');
    expect(points).toHaveLength(2);
    expect(points[0]).toHaveTextContent('2');
    expect(points[1]).toHaveTextContent('3');
    expect(screen.getByText('Edelweiss Hut').closest('.eh-hike-recap-stop')).not.toHaveClass('eh-hike-recap-stop--passage');
    expect(screen.getByText('Colle del Lago').closest('.eh-hike-recap-stop')).toHaveClass('eh-hike-recap-stop--passage');
    expect(screen.getByText('Bivacco Alpino').closest('.eh-hike-recap-stop')).toHaveClass('eh-hike-recap-stop--passage');
    expect(screen.getByText('Viso Mozzo').closest('.eh-hike-recap-stop')).not.toHaveClass('eh-hike-recap-stop--passage');
  });

  it('ends the saved route at the destination without repeating the hut', () => {
    const hike = {
      departureLocation: 'Edelweiss Hut', departureDate: '2026-12-10', departureTime: '08:00',
      returnDate: '2026-12-10', returnTime: '16:30', routeDescription: 'Trail.',
      passages: [{ name: 'Lago Chiaretto' }], destination: 'Monviso summit',
    };
    const { container } = render(<SavedHikeSummary hike={hike} />);
    expect(screen.getAllByText('Edelweiss Hut')).toHaveLength(1);
    expect(screen.queryByText('Return location')).not.toBeInTheDocument();
    expect(screen.getByText('Expected return')).toBeInTheDocument();
    expect(screen.getByText('Edelweiss Hut').closest('.eh-hike-recap-stop')).not.toHaveClass('eh-hike-recap-stop--passage');
    expect(screen.getByText('Lago Chiaretto').closest('.eh-hike-recap-stop')).toHaveClass('eh-hike-recap-stop--passage');
    const destination = screen.getByText('Monviso summit').closest('.eh-hike-recap-stop');
    expect(destination).not.toHaveClass('eh-hike-recap-stop--passage');
    expect(destination.querySelector('.eh-hike-recap-marker--endpoint')).toHaveTextContent('3');
    expect(container.querySelector('.eh-hike-recap-trail').lastElementChild).toBe(destination);
  });

  it('falls back to "Not specified" when departureLocation is missing and handles undefined passages', () => {
    const hike = {
      departureLocation: '',
      departureDate: '2026-12-12',
      departureTime: '07:15',
      returnDate: '2026-12-12',
      returnTime: '14:00',
      routeDescription: 'Direct trail.',
      destination: 'Rifugio Vallanta',
    };

    const { container } = render(<SavedHikeSummary hike={hike} />);

    expect(screen.getByText('Not specified')).toBeInTheDocument();
    expect(screen.getByText('Rifugio Vallanta')).toBeInTheDocument();
    expect(container.querySelectorAll('.eh-hike-recap-stop')).toHaveLength(2);
    expect(container.querySelectorAll('.eh-hike-recap-marker--point')).toHaveLength(0);
  });
});