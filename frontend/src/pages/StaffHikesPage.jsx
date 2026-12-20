import { useEffect, useState } from 'react';
import { Offcanvas } from 'react-bootstrap';
import { listStaffActiveHikes } from '../api/hikes.js';
import { HikeIcon, HikeError } from '../components/HikeUI.jsx';
import { SavedHikeSummary } from '../components/SavedHikeSummary.jsx';
import { readableHikeDate } from '../utils/hikeValidation.js';
import { hikeDelayTone, useHikeClock } from '../utils/hikeStatus.js';
import '../styles/staff-hikes.css';

const filters = [ ['all', 'All hikes'], ['active', 'On schedule'], ['overdue', 'Overdue'] ];
const REFRESH_MS = 30_000;

function statusText(hike) { return hike.status === 'overdue' ? 'Overdue' : 'On schedule'; }
function returnOrder(a, b) { return `${a.returnDate}T${a.returnTime}`.localeCompare(`${b.returnDate}T${b.returnTime}`) || a.id - b.id; }

function HikeStatus({ hike }) {
  return <span className={`staff-hike-status${hike.status === 'overdue' ? ' is-overdue' : ''}`}><span aria-hidden="true" />{statusText(hike)}</span>;
}

function StaffHikeCard({ hike, tone, selected, onOpen }) {
  const initials = hike.hikerName.trim().split(/\s+/).slice(0, 2).map(word => word[0]).join('').toUpperCase();
  return <article className={`staff-hike-card${hike.status === 'overdue' ? ' is-overdue' : ''}${tone ? ` is-${tone}` : ''}${selected ? ' is-selected' : ''}`}>
    <button type="button" className="staff-hike-card-button" onClick={onOpen} aria-haspopup="dialog" aria-label={`View hike #${hike.id}: ${hike.destination}, ${hike.hikerName}`}>
      <span className="staff-hike-card-top"><span className="staff-hike-avatar" aria-hidden="true">{initials}</span><span className="staff-hike-person"><strong>{hike.hikerName}</strong><small>Hike #{hike.id}</small></span></span>
      <span className="staff-hike-destination"><span className="staff-hike-field-label">Destination</span><strong>{hike.destination}</strong></span>
      <span className="staff-hike-times">
        <span className="staff-hike-time"><span className="staff-hike-field-label">Departure</span><strong>{hike.departureTime}</strong><small>{readableHikeDate(hike.departureDate)}</small></span>
        <span className="staff-hike-time staff-hike-return"><span className="staff-hike-field-label">Expected return</span><strong>{hike.returnTime}</strong><small>{readableHikeDate(hike.returnDate)}</small></span>
      </span>
      <span className="staff-hike-actions">
        <HikeStatus hike={hike}/>
        <span className="staff-hike-chevron"><HikeIcon name="arrow" className="staff-hike-arrow"/></span>
      </span>
    </button>
  </article>;
}

function contactText(value) { return typeof value === 'string' ? value.trim() : ''; }

function HikeContacts({ hike }) {
  // The account stores emergencyContact as optional free text (name and phone).
  // Do not guess missing values or parse an emergency number from arbitrary text.
  const phone = contactText(hike.hikerPhone) || contactText(hike.phone);
  const emergencyContact = contactText(hike.emergencyContact);
  const dialable = /^\+?[0-9][0-9 ().-]*$/.test(phone) ? phone.replace(/[^+0-9]/g, '') : '';
  return <div className="staff-hike-contacts">
    <h3>Contact details</h3>
    <dl>
      <div><dt>Hiker phone</dt><dd>{phone ? (dialable ? <a href={`tel:${dialable}`}>{phone}</a> : phone) : 'Not available'}</dd></div>
      <div><dt>Emergency contact <span>(optional)</span></dt><dd>{emergencyContact || 'Not available'}</dd></div>
    </dl>
  </div>;
}

function StaffHikeDetails({ hike, tone, onClose, stale }) {
  return <Offcanvas show placement="end" onHide={onClose} className="staff-hike-drawer" aria-labelledby="staff-hike-drawer-title">
    <Offcanvas.Header closeButton>
      <div className="staff-hike-drawer-heading">
        <p className="staff-hike-drawer-eyebrow">Hike details · #{hike.id}</p>
        <Offcanvas.Title as="h2" id="staff-hike-drawer-title">{hike.destination}</Offcanvas.Title>
        <p className="staff-hike-drawer-person">{hike.hikerName}</p>
      </div>
    </Offcanvas.Header>
    <Offcanvas.Body>
      <section className={`staff-hike-details${hike.status === 'overdue' ? ' is-overdue' : ''}${tone ? ` is-${tone}` : ''}`} aria-label={`Hike route and return details for ${hike.hikerName}`}>
        <div className="staff-hike-detail-status"><HikeStatus hike={hike}/>{hike.status === 'overdue' && <p className="staff-hike-overdue-message">The expected return time has passed.</p>}{stale && <p role="status">Last available information. The latest status could not be verified.</p>}</div>
        <HikeContacts hike={hike}/>
        <SavedHikeSummary hike={hike} />
      </section>
    </Offcanvas.Body>
  </Offcanvas>;
}

export default function StaffHikesPage() {
  const [hikes, setHikes] = useState([]);
  const now = useHikeClock();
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
    void refresh();
    const timer = setInterval(refresh, REFRESH_MS);
    function onVisible() { if (document.visibilityState === 'visible') void refresh(); }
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
  const overdueTone = hikes.some(hike => hikeDelayTone(hike, now) === 'late') ? 'late' : counts.overdue ? 'warning' : '';
  const term = search.trim().toLocaleLowerCase();
  const visible = hikes.filter(hike => (filter === 'all' || hike.status === filter) && `${hike.hikerName} ${hike.destination}`.toLocaleLowerCase().includes(term));
  const hasData = lastUpdated !== null;
  return <div className="staff-page staff-hikes-page">
    <div className="staff-page-heading"><div><h1>Manage hikes</h1><p>Monitor hikers on the trail and their expected return times.</p></div></div>
    <div className="staff-stats staff-hike-stats" aria-label="Hike monitoring summary">
      {[[ 'all', 'Active hikes', 'route' ], ['active', 'On schedule', 'clock'], ['overdue', 'Overdue', 'info']].map(([key, label, icon]) => <div key={key} className={`staff-stat staff-hike-stat${key === 'overdue' && overdueTone ? ` is-overdue is-${overdueTone}` : ''}`}><HikeIcon name={icon}/><span>{label}</span><strong>{hasData ? counts[key] : '—'}</strong></div>)}
    </div>
    <section className="staff-panel staff-hike-list-panel" aria-labelledby="staff-active-hikes-heading">
      <div className="staff-panel-heading"><div><h2 id="staff-active-hikes-heading">Active hikes</h2><p>Ordered by expected return time, earliest first.</p></div>{lastUpdated && <small className="staff-hike-updated">Last updated {new Intl.DateTimeFormat('en-GB', { hour: '2-digit', minute: '2-digit', timeZone: 'Europe/Rome' }).format(lastUpdated)}</small>}</div>
      {error && <><HikeError message={error} retry={() => setRevision(n => n + 1)}/>{hasData && <p className="staff-hike-stale" role="status">Showing the last available list. Hike statuses may have changed.</p>}</>}
      {notice && <p className="staff-hike-notice" role="status">{notice}</p>}
      {loading ? <p className="staff-muted" role="status">Loading active hikes…</p> : hasData && <>
        <div className="staff-hike-controls"><div className="staff-hike-search"><label htmlFor="staff-hike-search">Find a hike</label><input id="staff-hike-search" type="search" value={search} onChange={e => { setSearch(e.target.value); setSelectedId(null); }} placeholder="Search by hiker or destination"/></div><div className="staff-hike-filters" role="group" aria-label="Filter active hikes">{filters.map(([value, label]) => <button key={value} type="button" aria-pressed={filter === value} onClick={() => { setFilter(value); setSelectedId(null); }}>{label}<span>{counts[value]}</span></button>)}</div></div>
        {visible.length ? <div className="staff-hike-grid">{visible.map(hike => <StaffHikeCard key={hike.id} hike={hike} tone={hikeDelayTone(hike, now)} selected={selectedId === hike.id} onOpen={() => {setNotice(''); setSelectedId(hike.id);}}/>)}</div> : <div className="staff-empty staff-hike-empty"><HikeIcon name="route"/><h3>{hikes.length ? 'No matching hikes' : 'No active hikes'}</h3><p>{hikes.length ? 'Try another name, destination or status.' : 'Hikes will appear here when their planned departure time is reached.'}</p></div>}
      </>}
    </section>
    {selected && <StaffHikeDetails hike={selected} tone={hikeDelayTone(selected, now)} stale={Boolean(error)} onClose={() => setSelectedId(null)}/>}
  </div>;
}
