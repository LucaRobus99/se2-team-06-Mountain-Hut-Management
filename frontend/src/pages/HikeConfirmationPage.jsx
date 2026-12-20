import { useEffect, useState } from 'react';
import { Link, useLocation, useParams } from 'react-router';
import { getHike } from '../api/hikes.js';
import { HikeError, HikeIcon } from '../components/HikeUI.jsx';
import HikeLifecycleDetails, { HikeStatusBadge } from '../components/HikeLifecycleDetails.jsx';
import { hikeStatus, hikeDelayTone, useHikeClock, HIKE_REFRESH_MS } from '../utils/hikeStatus.js';
import '../styles/edit-booking.css';
import confirmationBackground from '../assets/edelweiss-booking-background.jpg';

export default function HikeConfirmationPage() {
  const { hikeId } = useParams();
  const location = useLocation();
  const [result, setResult] = useState(null);
  const [reload, setReload] = useState(0);
  const [notice, setNotice] = useState('');
  const now = useHikeClock();
  useEffect(() => {
    const controller = new AbortController();
    setResult(null); setNotice('');
    getHike(hikeId, controller.signal).then(hike => {
      if (String(hike?.id) !== hikeId) throw new Error('Unexpected hike response.');
      if (!controller.signal.aborted) setResult({ id: hikeId, hike });
    }).catch(error => {
      if (!controller.signal.aborted) setResult({ id: hikeId, error: error.message, status: error.status });
    });
    return () => controller.abort();
  }, [hikeId, reload]);
  // Quiet refresh so server-side status changes (e.g. active → overdue) appear.
  useEffect(() => {
    let controller;
    const timer = setInterval(() => {
      controller?.abort();
      controller = new AbortController();
      const { signal } = controller;
      void getHike(hikeId, signal).then(hike => { if (!signal.aborted && String(hike?.id) === hikeId) setResult(old => (old?.hike ? { id: hikeId, hike } : old)); }).catch(() => { /* keep the last details */ });
    }, HIKE_REFRESH_MS);
    return () => { clearInterval(timer); controller?.abort(); };
  }, [hikeId]);
  const current = result?.id === hikeId ? result : null;
  const hike = current?.hike;
  const status = hike ? hikeStatus(hike) : null;
  const tone = hike ? hikeDelayTone(hike, now) : '';
  const registered = location.state?.registered && status === 'planned' && !notice;
  function onClosed(updated) {
    setResult({ id: hikeId, hike: updated });
    setNotice(updated.status === 'cancelled' ? 'Your hike has been cancelled.' : 'Safe arrival confirmed!');
  }
  return <main className="eh-booking-page eh-hike-confirmation">
    <section className="eh-login-scene eh-booking-scene" style={{ backgroundImage: `url(${confirmationBackground})` }}>
      <div className="eh-login-card eh-booking-card eh-booking-card--confirmed eh-hike-detail-page">
        {!current ? <p role="status">Loading your hike details…</p> : current.error ? <>
          <HikeError message={current.error} retry={current.status === 404 || current.status === 403 ? undefined : () => setReload(n => n + 1)} />
          <div className="eh-booking-actions"><Link className="eh-button eh-button--green" to="/my-hikes">← Back to My Hikes</Link></div>
        </> : <>
          <header className="eh-confirmation-heading">
            {registered && <div className="eh-booking-success-mark" role="status" aria-label="Hike registration saved"><HikeIcon name="check"/></div>}
            <p className="eh-confirmation-eyebrow">{registered ? 'Hike registration saved' : 'Your hiking journey'}</p>
            <h1>{registered ? 'Your hike is registered!' : 'Hike details'}</h1>
            <p className="eh-confirmation-subtitle">Edelweiss Hut · Hike #{hike.id}</p>
          </header>
          {notice && <p role="status" className="eh-hike-success-note">{notice}</p>}
          <section className="eh-confirmation-reservation eh-my-hike-details" aria-label="Saved hike details">
            <div className="eh-my-hike-detail-header eh-full-hike-title"><h2>{hike.destination}</h2><HikeStatusBadge status={status} tone={tone}/></div>
            <HikeLifecycleDetails key={hike.id} hike={hike} status={status} tone={tone} onClosed={onClosed}/>
          </section>
          {registered && <div className="eh-hike-confirmation-note">
            <p className="eh-hike-confirmation-saved"><strong>Registration saved.</strong> The hut has your planned route and expected return.</p>
            <p className="eh-hike-confirmation-safety">Registration does not confirm trail conditions or safety.</p>
          </div>}
          <div className="eh-booking-actions">
            <Link to="/my-hikes" className="eh-button eh-button--green">← Back to My Hikes</Link>
            <Link to="/my-hikes/new" className="eh-button eh-button--outline">Register another hike</Link>
            <Link to="/" className="eh-button eh-button--outline">Back to home</Link>
          </div>
        </>}
      </div>
    </section>
  </main>;
}
