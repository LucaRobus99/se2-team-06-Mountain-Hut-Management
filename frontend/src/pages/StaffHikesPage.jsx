import { useEffect, useState } from 'react';
import { listStaffActiveHikes } from '../api/hikes.js';
import { HikeIcon, HikeError } from '../components/HikeUI.jsx';
import { SavedHikeSummary } from '../components/SavedHikeSummary.jsx';
import { MenuDrawer } from '../components/MenuDrawer.jsx';
import { readableHikeDate } from '../utils/hikeValidation.js';
import '../styles/staff-menus.css';
import '../styles/staff-hikes.css';

const filters = [ ['all', 'All hikes'], ['active', 'On schedule'], ['overdue', 'Overdue'] ];
const REFRESH_MS = 30_000;

function statusText(hike) { return hike.status === 'overdue' ? 'Overdue' : 'On schedule'; }
function returnOrder(a, b) { return `${a.returnDate}T${a.returnTime}`.localeCompare(`${b.returnDate}T${b.returnTime}`) || a.id - b.id; }

function HikeStatus({ hike }) {
  return <span className={`staff-hike-status${hike.status === 'overdue' ? ' is-overdue' : ''}`}><span aria-hidden="true" />{statusText(hike)}</span>;
}

function StaffHikeCard({ hike, onOpen }) {
  const initials = hike.hikerName.trim().split(/\s+/).slice(0, 2).map(word => word[0]).join('').toUpperCase();
  return <article className={`staff-hike-card${hike.status === 'overdue' ? ' is-overdue' : ''}`}>
    <button type="button" className="staff-hike-card-button" onClick={onOpen} aria-haspopup="dialog" aria-label={`View hike #${hike.id}: ${hike.destination}, ${hike.hikerName}`}>
      <span className="staff-hike-card-top"><span className="staff-hike-avatar" aria-hidden="true">{initials}</span><span className="staff-hike-person"><strong>{hike.hikerName}</strong><small>Hike #{hike.id}</small></span><HikeStatus hike={hike}/></span>
      <span className="staff-hike-destination"><HikeIcon name="mountain"/><strong>{hike.destination}</strong></span>
      <span className="staff-hike-card-times">
        <span><small>Departure</small><strong>{hike.departureTime}</strong><small>{readableHikeDate(hike.departureDate)}</small></span>
        <span className="staff-hike-return"><small>Expected return</small><strong>{hike.returnTime}</strong><small>{readableHikeDate(hike.returnDate)}</small></span>
        <HikeIcon name="arrow" className="staff-hike-arrow"/>
      </span>
    </button>
  </article>;
}

function StaffHikeDetails({ hike, onClose, stale }) {
  return <MenuDrawer eyebrow="Hike details" title={hike.destination} subtitle={<span className="staff-hike-drawer-subtitle">{hike.hikerName} · Hike #{hike.id}</span>} onClose={onClose}>
    <section className={`staff-hike-details${hike.status === 'overdue' ? ' is-overdue' : ''}`} aria-label="Hike route and return details">
      <div className="staff-hike-detail-status"><HikeStatus hike={hike}/><p>{hike.status === 'overdue' ? 'The expected return time has passed.' : 'The hiker is within the planned return time.'}</p>{stale && <p role="status">Last available information. The latest status could not be verified.</p>}</div>
      <SavedHikeSummary hike={hike} includeReturn />
      <button type="button" className="staff-outline-button staff-hike-close" onClick={onClose}>Close details</button>
    </section>
  </MenuDrawer>;
}

export default function StaffHikesPage() {
  const [hikes, setHikes] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [lastUpdated, setLastUpdated] = useState(null);
  const [filter, setFilter] = useState('all');
  const [search, setSearch] = useState('');
  const [selectedId, setSelectedId] = useState(null);
  const [revision, setRevision] = useState(0);
  const [notice, setNotice] = useState('');

  useEffect(() => {
    let mounted = true;
    let controller;
    let pending = false;
    async function refresh() {
      if (pending) return;
      pending = true;
      controller = new AbortController();
      try {
        const result = await listStaffActiveHikes(controller.signal);
        if (!mounted) return;
        setHikes([...result].sort(returnOrder));
        setError('');
        setLastUpdated(new Date());
      } catch (err) {
        if (!mounted || controller.signal.aborted) return;
        if (err.status === 401 || err.status === 403) { setHikes([]); setLastUpdated(null); setSelectedId(null); }
        setError(err.status === 401 || err.status === 403 ? 'You no longer have access to hike monitoring. Please sign in again.' : err.status === 404 ? 'Hike monitoring is not available yet. Please try again later.' : 'We could not refresh active hikes. Please try again.');
      } finally {
        pending = false;
        if (mounted) setLoading(false);
      }
    }
    refresh();
    const timer = setInterval(refresh, REFRESH_MS);
    function onVisible() { if (document.visibilityState === 'visible') refresh(); }
    window.addEventListener('focus', refresh);
    window.addEventListener('online', refresh);
    document.addEventListener('visibilitychange', onVisible);
    return () => { mounted = false; controller?.abort(); clearInterval(timer); window.removeEventListener('focus', refresh); window.removeEventListener('online', refresh); document.removeEventListener('visibilitychange', onVisible); };
  }, [revision]);

  const selected = hikes.find(hike => hike.id === selectedId);
  useEffect(() => {
    if (selectedId !== null && !selected && !loading && !error) {
      setSelectedId(null);
      setNotice('This hike is no longer in the active list.');
    }
  }, [selectedId, selected, loading, error]);

  const counts = { all: hikes.length, active: hikes.filter(hike => hike.status === 'active').length, overdue: hikes.filter(hike => hike.status === 'overdue').length };
  const term = search.trim().toLocaleLowerCase();
  const visible = hikes.filter(hike => (filter === 'all' || hike.status === filter) && `${hike.hikerName} ${hike.destination}`.toLocaleLowerCase().includes(term));
  const hasData = lastUpdated !== null;
  return <div className="staff-page staff-hikes-page">
    <div className="staff-page-heading"><div><p className="staff-eyebrow">HIKER SERVICES</p><h1>Manage hikes</h1><p>Monitor hikers on the trail and their expected return times.</p></div></div>
    <div className="staff-stats staff-hike-stats" aria-label="Hike monitoring summary">
      {[[ 'all', 'Active hikes', 'mountain' ], ['active', 'On schedule', 'clock'], ['overdue', 'Overdue', 'info']].map(([key, label, icon]) => <div key={key} className={`staff-stat staff-hike-stat${key === 'overdue' && counts.overdue ? ' is-overdue' : ''}`}><HikeIcon name={icon}/><span>{label}</span><strong>{hasData ? counts[key] : '—'}</strong></div>)}
    </div>
    <section className="staff-panel staff-hike-list-panel" aria-labelledby="staff-active-hikes-heading">
      <div className="staff-panel-heading"><div><h2 id="staff-active-hikes-heading">Active hikes</h2><p>Ordered by expected return time, earliest first.</p></div>{lastUpdated && <small className="staff-hike-updated">Last updated {new Intl.DateTimeFormat('en-GB', { hour: '2-digit', minute: '2-digit', timeZone: 'Europe/Rome' }).format(lastUpdated)} · hut time</small>}</div>
      {error && <><HikeError message={error} retry={() => setRevision(n => n + 1)}/>{hasData && <p className="staff-hike-stale" role="status">Showing the last available list. Hike statuses may have changed.</p>}</>}
      {notice && <p className="staff-hike-notice" role="status">{notice}</p>}
      {loading ? <p className="staff-muted" role="status">Loading active hikes…</p> : hasData && <>
        <div className="staff-hike-controls"><div className="staff-hike-search"><label htmlFor="staff-hike-search">Find a hike</label><input id="staff-hike-search" type="search" value={search} onChange={e => setSearch(e.target.value)} placeholder="Search by hiker or destination"/></div><div className="staff-hike-filters" role="group" aria-label="Filter active hikes">{filters.map(([value, label]) => <button key={value} type="button" aria-pressed={filter === value} onClick={() => setFilter(value)}>{label}<span>{counts[value]}</span></button>)}</div></div>
        {visible.length ? <div className="staff-hike-grid">{visible.map(hike => <StaffHikeCard key={hike.id} hike={hike} onOpen={() => {setNotice(''); setSelectedId(hike.id);}}/>)}</div> : <div className="staff-empty staff-hike-empty"><HikeIcon name="mountain"/><h3>{hikes.length ? 'No matching hikes' : 'No active hikes'}</h3><p>{hikes.length ? 'Try another name, destination or status.' : 'Hikes will appear here when their planned departure time is reached.'}</p></div>}
      </>}
    </section>
    {selected && <StaffHikeDetails hike={selected} stale={Boolean(error)} onClose={() => setSelectedId(null)}/>}
  </div>;
}
