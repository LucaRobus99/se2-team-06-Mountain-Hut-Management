import { useEffect, useRef, useState } from 'react';
import { Link, useLocation } from 'react-router';
import { listHikes } from '../api/hikes.js';
import { hutDateTime, readableHikeDate, validDate } from '../utils/hikeValidation.js';
import { hikeStatus, hikeCategories, hikeDelayTone, useHikeClock, HIKE_REFRESH_MS } from '../utils/hikeStatus.js';
import HikeLifecycleDetails, { HikeStatusBadge } from '../components/HikeLifecycleDetails.jsx';
import { HikeError, HikeHero, HikeIcon } from '../components/HikeUI.jsx';
import '../styles/account-bookings.css';
import '../styles/edit-booking.css';
import '../styles/hike-lifecycle.css';

const filters = ['Upcoming', 'Active', 'Past', 'Cancelled'];
const descriptions = { Upcoming: 'Your planned itineraries will appear here.', Active: 'You have no hikes awaiting a safe arrival confirmation.', Past: 'Your safely completed itineraries will appear here.', Cancelled: 'Hikes cancelled before departure will appear here.' };
const dateKey = (hike, kind) => `${hike[`${kind}Date`]}T${hike[`${kind}Time`]}`;
function sortHikes(hikes, filter) {
  const field = filter === 'Active' ? 'return' : 'departure';
  const direction = ['Past', 'Cancelled'].includes(filter) ? -1 : 1;
  return [...hikes].sort((a, b) => direction * dateKey(a, field).localeCompare(dateKey(b, field)));
}
// A completion may be a hut-local timestamp or an ISO instant supplied by the server.
function closureDateTime(value) {
  if (typeof value !== 'string' || !value) return null;
  const local = /^(\d{4}-\d{2}-\d{2})T((?:[01]\d|2[0-3]):[0-5]\d)(?::[0-5]\d(?:\.\d+)?)?$/.exec(value);
  if (local) return validDate(local[1]) ? { date: local[1], time: local[2] } : null;
  if (!/(?:Z|[+-]\d{2}:?\d{2})$/i.test(value)) return null;
  const instant = new Date(value);
  if (Number.isNaN(instant.getTime())) return null;
  const [date, time] = hutDateTime(instant).split('T');
  return { date, time };
}
function cardSummary(hike, status) {
  if (status === 'completed' || status === 'cancelled') {
    const closed = closureDateTime(hike.completedAt);
    if (status === 'completed') return closed
      ? { ...closed, label: 'Actual return' }
      : { date: hike.departureDate, label: 'Safe arrival recorded' };
    return { date: hike.departureDate, label: closed ? `Cancelled on ${readableHikeDate(closed.date)}` : 'Cancelled before departure' };
  }
  if (status === 'active' || status === 'overdue') return { date: hike.returnDate, time: hike.returnTime.slice(0, 5), label: 'Expected return' };
  return { date: hike.departureDate, time: hike.departureTime.slice(0, 5), label: 'Expected departure' };
}
function HikeCard({ hike, status, tone, selected, toggle }) {
  const summary = cardSummary(hike, status);
  return <article className={`eh-manage-booking eh-my-hike-card${tone ? ` is-${tone}` : ''}${selected ? ' is-selected' : ''}`}>
    <span className="eh-manage-day"><strong>{summary.date.slice(8,10)}</strong><small>{new Intl.DateTimeFormat('en-GB', { month: 'short', timeZone: 'UTC' }).format(new Date(`${summary.date}T12:00:00Z`))}</small></span>
    <span className="eh-manage-card-text">
      <strong>{hike.destination}</strong>
      <span className="eh-my-hike-card-summary">
        <small>{summary.label}{summary.time && <>: <b className="eh-my-hike-card-time">{summary.time}</b></>}</small>
        {tone && !selected && <HikeStatusBadge status={status} tone={tone}/>}
      </span>
      {selected && <em>Details open</em>}
    </span>
    <span className="eh-my-hike-card-actions">
      <button type="button" className="eh-manage-arrow-button" aria-expanded={selected} aria-controls={selected ? 'eh-hike-active-panel' : undefined} aria-label={`${selected ? 'Close' : 'Open'} hike #${hike.id}: ${hike.destination}`} onClick={toggle}>
        <svg className={`eh-manage-card-arrow${selected ? ' is-open' : ''}`} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" focusable="false"><path d="m9 5 7 7-7 7"/></svg>
      </button>
    </span>
  </article>;
}
function HikeDetails({ hike, status, tone, onClosed }) {
  return <section className="eh-edit-panel eh-manage-details eh-my-hike-details" aria-label="Hike details">
    <header className="eh-my-hike-detail-header"><p className="eh-edit-eyebrow">HIKE #{hike.id}</p><div className="eh-edit-title-row"><h3>{hike.destination}</h3><HikeStatusBadge status={status} tone={tone}/></div></header>
    <HikeLifecycleDetails key={hike.id} hike={hike} status={status} tone={tone} onClosed={onClosed} detailLink={<Link to={`/my-hikes/confirmation/${hike.id}`} className="eh-edit-cancel">View full details</Link>}/>
  </section>;
}
export default function MyHikesPage() {
  const location = useLocation();
  const [hikes, setHikes] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [reload, setReload] = useState(0);
  const [chosenFilter, setChosenFilter] = useState(null);
  const [selectedId, setSelectedId] = useState(null);
  const [notice, setNotice] = useState('');
  const now = useHikeClock();
  const gridRef = useRef(null);
  function focusPanelOnSmallScreens() {
    if (window.matchMedia?.('(max-width: 920px)').matches) window.requestAnimationFrame(() => gridRef.current?.scrollIntoView?.({ behavior: 'smooth', block: 'start' }));
  }
  useEffect(() => {
    const controller = new AbortController();
    setLoading(true); setError('');
    void listHikes(controller.signal).then(data => { if (!controller.signal.aborted) setHikes(data); }).catch(err => { if (!controller.signal.aborted) setError(err.message); }).finally(() => { if (!controller.signal.aborted) setLoading(false); });
    return () => controller.abort();
  }, [reload]);
  // Quiet refresh: the server moves hikes planned → active → overdue over time.
  // A failed refresh keeps the last list; the next tick retries.
  useEffect(() => {
    let controller;
    const timer = setInterval(() => {
      controller?.abort();
      controller = new AbortController();
      const { signal } = controller;
      void listHikes(signal).then(data => { if (!signal.aborted) { setHikes(data); setError(''); } }).catch(() => { /* keep the last list */ });
    }, HIKE_REFRESH_MS);
    return () => { clearInterval(timer); controller?.abort(); };
  }, []);
  const category = hike => hikeCategories[hikeStatus(hike)];
  const groups = Object.fromEntries(filters.map(f => [f, sortHikes(hikes.filter(h => category(h) === f), f)]));
  const selected = hikes.find(h => h.id === selectedId);
  const filter = selected ? category(selected) : chosenFilter || (groups.Active.length ? 'Active' : 'Upcoming');
  const visible = groups[filter];
  function selectFilter(f) { setChosenFilter(f); setSelectedId(null); setNotice(''); }
  function closeDetails() { setChosenFilter(filter); setSelectedId(null); focusPanelOnSmallScreens(); }
  function toggleDetails(id) {
    if (selectedId === id) { closeDetails(); return; }
    setSelectedId(id); setNotice(''); focusPanelOnSmallScreens();
  }
  function onClosed(updated) {
    setHikes(old => old.map(hike => hike.id === updated.id ? updated : hike));
    setChosenFilter(hikeCategories[updated.status]);
    setSelectedId(updated.id);
    setNotice(updated.status === 'cancelled' ? 'Your hike has been cancelled.' : 'Safe arrival confirmed! Your hike has been marked as completed.');
  }
  return <div className="eh-hikes eh-my-bookings eh-my-hikes"><HikeHero title="My Hikes" subtitle="Plan your itineraries, follow your hikes and let the hut know when you return safely." />
    <section className="eh-wide-wrap eh-my-bookings-body" aria-labelledby="my-hikes-heading">
      <div className="eh-journey-toolbar eh-booking-toolbar"><div className="eh-journey-toolbar-copy"><div><h2 id="my-hikes-heading">Choose a hike</h2><p>Manage your planned hikes and confirm your safe return.</p></div></div><Link className="eh-button eh-button--green eh-bookings-new" to="/my-hikes/new">+ Register a hike</Link>
        <div className="eh-bookings-filters" role="group" aria-label="Filter hikes">{filters.map(f => <button key={f} type="button" className={`eh-bookings-filter ${filter === f ? 'is-active' : ''}`} aria-pressed={filter === f} onClick={() => selectFilter(f)}>{f}{!loading && !error && <span>{groups[f].length}</span>}</button>)}</div>
      </div>
      {(notice || location.state?.registered) && <p role="status" className="eh-hike-success-note"><HikeIcon name="check"/>{notice || 'Your hike has been registered.'}</p>}
      {loading ? <div className="eh-bookings-state" role="status">Loading your hikes…</div> : error ? <HikeError message={error.startsWith('No route for') ? 'Hike registrations are not available right now. Please try again later.' : error} retry={() => setReload(n => n + 1)}/> : !visible.length ? <div className="eh-bookings-state"><h3>No {filter.toLowerCase()} hikes</h3><p>{descriptions[filter]}</p>{filter === 'Upcoming' && <Link className="eh-button eh-button--green" to="/my-hikes/new">Register a hike</Link>}</div> : <div ref={gridRef} className={`eh-manage-grid ${selected ? 'has-selection' : 'is-list-only'}`}>
        <div className="eh-manage-list" aria-label={`${filter} hikes`}>{visible.map(hike => <HikeCard key={hike.id} hike={hike} status={hikeStatus(hike)} tone={hikeDelayTone(hike, now)} selected={selected?.id === hike.id} toggle={() => toggleDetails(hike.id)}/>)}</div>
        {selected && <div className="eh-manage-right" id="eh-hike-active-panel"><button type="button" className="eh-manage-mobile-back" onClick={closeDetails}>← Back to your hikes</button><HikeDetails hike={selected} status={hikeStatus(selected)} tone={hikeDelayTone(selected, now)} onClosed={onClosed}/></div>}
      </div>}
    </section></div>;
}
