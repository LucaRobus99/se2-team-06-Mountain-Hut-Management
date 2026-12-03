import { readableHikeDate } from '../utils/hikeValidation.js';

// The current API stores the optional legacy origin prefix in the route text.
export function SavedHikeSummary({ hike }) {
  const match = /^Departure location: ([^\n]+)\n\n([\s\S]*)$/.exec(hike.routeDescription || '');
  const stops = [
    { label: 'Departure location', name: match?.[1] || 'Not specified' },
    ...(hike.passages || []).map((p, i) => ({ label: `Passage point ${i + 1}`, name: p.name })),
    { label: 'Destination', name: hike.destination },
  ];
  return <>
    <div className="eh-hike-summary-dates">
      <div><span className="eh-hike-recap-date-label">Departure</span><strong>{hike.departureTime}</strong><small>{readableHikeDate(hike.departureDate)}</small></div>
      <div><span className="eh-hike-recap-date-label">Expected return</span><strong>{hike.returnTime}</strong><small>{readableHikeDate(hike.returnDate)}</small></div>
    </div>
    <div className="eh-hike-summary-route"><h3>Route description</h3><p>{match ? match[2] : hike.routeDescription}</p></div>
    <div className="eh-hike-summary-route"><h3>Planned route</h3><div className="eh-hike-recap-trail">
      {stops.map((stop, i) => <div className="eh-hike-recap-stop" key={i}><span className={`eh-hike-recap-marker ${i === 0 || i === stops.length - 1 ? 'eh-hike-recap-marker--endpoint' : 'eh-hike-recap-marker--point'}`}>{i + 1}</span><div><small>{stop.label}</small><p>{stop.name}</p></div></div>)}
    </div></div>
  </>;
}
