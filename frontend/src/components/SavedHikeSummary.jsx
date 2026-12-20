import { readableHikeDate } from '../utils/hikeValidation.js';

// The displayed itinerary ends at its destination in every view.
export function PlannedHikeRoute({ departureLocation, passages, destination }) {
  const stops = [
    { label: 'Departure location', name: departureLocation || 'Not specified' },
    ...(passages || []).map((p, i) => ({ label: `Passage point ${i + 1}`, name: p.name, isPassage: true })),
    { label: 'Destination', name: destination },
  ];
  return <div className="eh-hike-summary-route"><h3>Planned route</h3><div className="eh-hike-recap-trail">
    {stops.map((stop, i) => <div className={`eh-hike-recap-stop${stop.isPassage ? ' eh-hike-recap-stop--passage' : ''}`} key={i}>
      <span className={`eh-hike-recap-marker ${stop.isPassage ? 'eh-hike-recap-marker--point' : 'eh-hike-recap-marker--endpoint'}`}>{i + 1}</span>
      <div><small>{stop.label}</small><p>{stop.name}</p></div>
    </div>)}
  </div></div>;
}

export function SavedHikeSummary({ hike }) {
  return <>
    <div className="eh-hike-summary-dates">
      <div><span className="eh-hike-recap-date-label">Departure</span><strong>{hike.departureTime}</strong><small>{readableHikeDate(hike.departureDate)}</small></div>
      <div><span className="eh-hike-recap-date-label">Expected return</span><strong>{hike.returnTime}</strong><small>{readableHikeDate(hike.returnDate)}</small></div>
    </div>
    <div className="eh-hike-summary-route"><h3>Route description</h3><p>{hike.routeDescription}</p></div>
    <PlannedHikeRoute departureLocation={hike.departureLocation} passages={hike.passages} destination={hike.destination} />
  </>;
}
