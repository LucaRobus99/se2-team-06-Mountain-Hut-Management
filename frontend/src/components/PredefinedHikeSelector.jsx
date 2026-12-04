import { useEffect, useState } from 'react';
import { Offcanvas } from 'react-bootstrap';
import { listHikeCatalogue } from '../api/hikes.js';
import { HikeIcon, HikeError } from './HikeUI.jsx';
import { formatDuration } from '../utils/hikeValidation.js';

export default function PredefinedHikeSelector({ selected, onSelect, disabled }) {
  const [expanded, setExpanded] = useState(false);
  const [catalogue, setCatalogue] = useState([]);
  const [status, setStatus] = useState('idle');
  const [error, setError] = useState('');
  const [reload, setReload] = useState(0);
  const [query, setQuery] = useState('');
  useEffect(() => {
    if (!expanded) return;
    const controller = new AbortController();
    setStatus('loading');
    listHikeCatalogue(controller.signal).then(items => {
      if (!controller.signal.aborted) { setCatalogue(items); setStatus('ready'); }
    }).catch(err => {
      if (!controller.signal.aborted) { setError(err.message); setStatus('error'); }
    });
    return () => controller.abort();
  }, [expanded, reload]);
  const filtered = catalogue.filter(item => [item.destination, item.departureLocation, item.routeDescription, ...item.passages.map(p => p.name)].join(' ').toLowerCase().includes(query.trim().toLowerCase()));
  function choose(item) {
    onSelect(item);
    setExpanded(false);
  }
  return <>
    <div className="eh-hike-browse">
      <div>
        {selected ? <><small>SELECTED ITINERARY</small><h3>{selected.destination}</h3><p>Customize the route details below.</p></> : <><h3>Need some inspiration?</h3><p>Explore our suggested alpine routes.</p></>}
      </div>
      <div className="eh-hike-browse-actions">
        <button type="button" className="eh-hike-secondary" disabled={disabled} aria-haspopup="dialog" aria-expanded={expanded} onClick={() => { setQuery(''); setExpanded(true); }}>{selected ? 'Change itinerary' : 'Browse hikes'} <HikeIcon name="arrow" /></button>
        {selected && <button type="button" className="eh-hike-custom-link" disabled={disabled} onClick={() => choose(null)}>Return to custom route</button>}
      </div>
    </div>
    <Offcanvas show={expanded} placement="end" onHide={() => setExpanded(false)} className="eh-hike-drawer" aria-labelledby="hike-catalogue-title">
      <Offcanvas.Header closeButton><div><p className="eh-hike-drawer-eyebrow">YOUR ALPINE JOURNEY</p><Offcanvas.Title as="h2" id="hike-catalogue-title">Suggested hikes</Offcanvas.Title><p>Find an itinerary to use as your starting point.</p></div></Offcanvas.Header>
      <Offcanvas.Body>
        <label className="eh-hike-search-label" htmlFor="hike-catalogue-search">Search itineraries</label>
        <input id="hike-catalogue-search" className="eh-hike-search" type="search" value={query} onChange={e => setQuery(e.target.value)} placeholder="Search by destination or route…" />
        <div className="eh-hike-catalogue">
          {status === 'loading' || status === 'idle' ? <p role="status">Loading itineraries…</p> : status === 'error' ? <HikeError message={error} retry={() => setReload(n => n + 1)} /> : catalogue.length === 0 ? <p>No predefined hikes are available. You can still create a custom hike.</p> : filtered.length === 0 ? <p>No matching itineraries.</p> : filtered.map(item => <article key={item.id} className={`eh-hike-catalogue-card ${selected?.id === item.id ? 'is-selected' : ''}`}>
            <div>
              <div className="eh-hike-catalogue-heading"><h4>{item.destination}</h4></div>
              <dl className="eh-hike-catalogue-details">
                <div><dt>Departure</dt><dd>{item.departureLocation || 'To be specified'}</dd></div>
                <div><dt>Route description</dt><dd>{item.routeDescription}</dd></div>
                <div><dt>Passage points</dt><dd>{item.passages.length ? item.passages.map(point => point.name).join(' → ') : 'None'}</dd></div>
                <div><dt>Estimated round-trip duration</dt><dd className="eh-hike-catalogue-duration">{formatDuration(item.estimatedDurationMin) ? <>Approx. {formatDuration(item.estimatedDurationMin)}</> : 'Not available'}</dd></div>
              </dl>
            </div>
            <button type="button" className="eh-hike-secondary" disabled={disabled} onClick={() => choose(item)}>{selected?.id === item.id ? 'Selected' : 'Use itinerary'}</button>
          </article>)}
        </div>
        <p className="eh-hike-drawer-note">You can customize the suggested route before registering. Your changes are kept when switching itineraries. Routes and durations are illustrative demo data.</p>
      </Offcanvas.Body>
    </Offcanvas>
  </>;
}
