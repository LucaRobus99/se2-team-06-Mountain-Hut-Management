import { useEffect, useState } from 'react';
import { Link, useLocation } from 'react-router';
import { listHikes } from '../api/hikes.js';
import { readableHikeDate } from '../utils/hikeValidation.js';
import { HikeError, HikeHero, HikeIcon } from '../components/HikeUI.jsx';
export default function MyHikesPage() {
  const location = useLocation();
  const [hikes, setHikes] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [reload, setReload] = useState(0);
  useEffect(() => {
    const controller = new AbortController();
    setLoading(true); setError('');
    listHikes(controller.signal).then(data => { if (!controller.signal.aborted) setHikes(data); }).catch(err => { if (!controller.signal.aborted) setError(err.message); }).finally(() => { if (!controller.signal.aborted) setLoading(false); });
    return () => controller.abort();
  }, [reload]);
  return <div className="eh-hikes"><HikeHero title="My Hikes" subtitle="Keep your planned itineraries together and let us know where you are heading." /><section className="eh-wide-wrap eh-hike-body"><div className="eh-journey-toolbar"><div className="eh-journey-toolbar-copy"><span className="eh-hike-icon-tile"><HikeIcon name="route" /></span><div><h2>Plan your next adventure</h2><p>Register your route and expected return before you depart.</p></div></div><Link className="eh-button eh-button--green" to="/my-hikes/new"><HikeIcon name="plus" /> Register a hike</Link></div>{location.state?.registered && <p role="status" className="eh-hike-success-note">Your hike has been registered.</p>}{loading ? <div className="eh-bookings-state" role="status">Loading your hikes…</div> : error ? <HikeError message={error.startsWith("No route for") ? "Hike registrations are not available right now. Please try again later." : error} retry={() => setReload(n => n + 1)} /> : !hikes.length ? <div className="eh-bookings-state"><span className="eh-hike-icon-tile"><HikeIcon name="mountain" /></span><h3>No hikes registered yet</h3><p>Your planned itineraries will appear here.</p><Link className="eh-button eh-button--green" to="/my-hikes/new">Register your first hike</Link></div> : <div className="eh-hike-list">{hikes.map(hike => <article key={hike.id} className="eh-hike-card"><span className="eh-hike-icon-tile"><HikeIcon name="mountain" /></span><div><h3>{hike.destination}</h3><p>{readableHikeDate(hike.departureDate)} · {hike.departureTime}</p><small>Hike #{hike.id} · {hike.status}</small></div></article>)}</div>}</section></div>;
}
