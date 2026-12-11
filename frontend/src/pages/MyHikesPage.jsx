import { useEffect, useState } from 'react';
import { Link, useLocation } from 'react-router';
import { SavedHikeSummary } from '../components/SavedHikeSummary.jsx';
import { listHikes } from '../api/hikes.js';
import { HikeError, HikeHero } from '../components/HikeUI.jsx';
import '../styles/edit-booking.css';

const filters = ['Upcoming', 'Past', 'Cancelled'];
// The server projects the lifecycle status (backend services/hikeStatus.js);
// the page only maps it to a tab and a badge, never using the browser clock.
const STATUS_VIEW = {
  planned: { tab: 'Upcoming', label: 'Planned' },
  active: { tab: 'Upcoming', label: 'On the trail' },
  overdue: { tab: 'Past', label: 'Return unconfirmed' },
  completed: { tab: 'Past', label: 'Completed' },
  cancelled: { tab: 'Cancelled', label: 'Cancelled' },
};
// A hike the server could not classify (no status) stays visible in Upcoming.
const UNKNOWN_STATUS = { tab: 'Upcoming', label: 'Status unavailable' };
// Status changes with time (planned → active → overdue), so refresh quietly.
const REFRESH_MS = 60_000;
function statusView(hike) { return STATUS_VIEW[hike.status] ?? UNKNOWN_STATUS; }
function HikeDetails({ hike, close }) {
  return <section className="eh-edit-panel eh-manage-details eh-hike-saved-details" aria-label="Hike details">
    <p className="eh-edit-eyebrow">HIKE #{hike.id}</p>
    <div className="eh-edit-title-row"><h3>{hike.destination}</h3><span className="eh-edit-status">{statusView(hike).label}</span></div>
    <SavedHikeSummary hike={hike} />
    <div className="eh-edit-actions"><Link className="eh-hike-secondary" to={`/my-hikes/confirmation/${hike.id}`}>View full details</Link><button type="button" className="eh-edit-cancel" onClick={close}>Close details</button></div>
  </section>;
}
export default function MyHikesPage() {
  const location = useLocation();
  const [hikes, setHikes] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [reload, setReload] = useState(0);
  const [filter, setFilter] = useState('Upcoming');
  const [selectedId, setSelectedId] = useState(null);
  useEffect(() => {
    const controller = new AbortController();
    setLoading(true); setError('');
    listHikes(controller.signal).then(data => { if (!controller.signal.aborted) setHikes(data); }).catch(err => { if (!controller.signal.aborted) setError(err.message); }).finally(() => { if (!controller.signal.aborted) setLoading(false); });
    return () => controller.abort();
  }, [reload]);
  // Background refresh: keeps the last list on failure, the next tick retries.
  useEffect(() => {
    let controller;
    const timer = setInterval(() => {
      controller?.abort();
      controller = new AbortController();
      const { signal } = controller;
      void listHikes(signal).then(data => { if (!signal.aborted) { setHikes(data); setError(''); } }).catch(() => { /* keep the last list */ });
    }, REFRESH_MS);
    return () => { clearInterval(timer); controller?.abort(); };
  }, []);
  const groups = Object.fromEntries(filters.map(f=>[f,hikes.filter(h=>statusView(h).tab===f)]));
  const visible = groups[filter];
  const selected = visible.find(h=>h.id===selectedId);
  function selectFilter(f){setFilter(f);setSelectedId(null);}
  return <div className="eh-hikes"><HikeHero title="My Hikes" subtitle="Keep your planned itineraries together and let us know where you are heading." />
    <section className="eh-wide-wrap eh-my-bookings-body eh-hike-body" aria-labelledby="my-hikes-heading">
      <div className="eh-journey-toolbar eh-booking-toolbar"><div className="eh-journey-toolbar-copy"><div><h2 id="my-hikes-heading">Plan your next adventure</h2><p>Register your route and expected return before you depart.</p></div></div><Link className="eh-button eh-button--green eh-bookings-new" to="/my-hikes/new">+ Register a hike</Link>
        <div className="eh-bookings-filters" role="group" aria-label="Filter hikes">{filters.map(f=><button key={f} type="button" className={`eh-bookings-filter ${filter===f?'is-active':''}`} aria-pressed={filter===f} onClick={()=>selectFilter(f)}>{f}{!loading&&!error&&<span>{groups[f].length}</span>}</button>)}</div>
      </div>
      {location.state?.registered && <p role="status" className="eh-hike-success-note">Your hike has been registered.</p>}
      {loading ? <div className="eh-bookings-state" role="status">Loading your hikes…</div> : error ? <HikeError message={error.startsWith('No route for')?'Hike registrations are not available right now. Please try again later.':error} retry={()=>setReload(n=>n+1)} /> : !visible.length ? <div className="eh-bookings-state"><h3>No {filter.toLowerCase()} hikes</h3><p>{filter==='Upcoming'?'Your planned itineraries will appear here.':filter==='Cancelled'?'Cancelled hikes will appear here when cancellation is supported.':'Your past itineraries will appear here.'}</p>{filter==='Upcoming'&&<Link className="eh-button eh-button--green" to="/my-hikes/new">Register a hike</Link>}</div> : <div className={`eh-manage-grid ${selected?'has-selection':'is-list-only'}`}>
        <div className="eh-manage-list" aria-label={`${filter} hikes`}>{visible.map(hike=><article key={hike.id} className={`eh-manage-booking${selected?.id===hike.id?' is-selected':''}`}><span className="eh-manage-day"><strong>{hike.departureDate.slice(8,10)}</strong><small>{new Intl.DateTimeFormat('en-GB',{month:'short',timeZone:'UTC'}).format(new Date(`${hike.departureDate}T12:00:00Z`))}</small></span><span className="eh-manage-card-text"><strong>{hike.destination} · {hike.departureTime}</strong><small>Hike #{hike.id}</small>{selected?.id===hike.id&&<em>Details open</em>}</span><button type="button" className="eh-manage-arrow-button" aria-expanded={selected?.id===hike.id} aria-controls={selected?.id===hike.id?'eh-hike-active-panel':undefined} aria-label={`${selected?.id===hike.id?'Close':'Open'} hike #${hike.id}: ${hike.destination}`} onClick={()=>setSelectedId(id=>id===hike.id?null:hike.id)}><svg className={`eh-manage-card-arrow${selected?.id===hike.id?' is-open':''}`} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="m9 5 7 7-7 7"/></svg></button></article>)}</div>
        {selected&&<div className="eh-manage-right" id="eh-hike-active-panel"><button type="button" className="eh-manage-mobile-back" onClick={()=>setSelectedId(null)}>← Back to your hikes</button><HikeDetails hike={selected} close={()=>setSelectedId(null)}/></div>}
      </div>}
    </section></div>;
}
