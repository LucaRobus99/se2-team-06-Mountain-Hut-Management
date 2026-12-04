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