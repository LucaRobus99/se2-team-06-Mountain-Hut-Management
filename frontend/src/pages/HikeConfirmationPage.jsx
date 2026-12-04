import { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router';
import { getHike } from '../api/hikes.js';
import { HikeError } from '../components/HikeUI.jsx';
import { SavedHikeSummary } from '../components/SavedHikeSummary.jsx';
import confirmationBackground from '../assets/edelweiss-booking-background.jpg';

export default function HikeConfirmationPage() {
  const { hikeId } = useParams();
  const [result, setResult] = useState(null);
  const [reload, setReload] = useState(0);
  useEffect(() => {
    const controller = new AbortController();
    setResult(null);
    getHike(hikeId, controller.signal).then(hike => {
      if (String(hike?.id) !== hikeId) throw new Error('Unexpected hike response.');
      if (!controller.signal.aborted) setResult({ id: hikeId, hike });
    }).catch(error => {
      if (!controller.signal.aborted) setResult({ id: hikeId, error: error.message, status: error.status });
    });
    return () => controller.abort();
  }, [hikeId, reload]);
  const current = result?.id === hikeId ? result : null;
  const hike = current?.hike;
  return <main className="eh-booking-page eh-hike-confirmation">
    <section className="eh-login-scene eh-booking-scene" style={{ backgroundImage: `url(${confirmationBackground})` }}>
      <div className="eh-login-card eh-booking-card eh-booking-card--confirmed">
        {!current ? <p role="status">Loading your hike details…</p> : current.error ? <>
          <HikeError message={current.error} retry={current.status === 404 || current.status === 403 ? undefined : () => setReload(n => n + 1)} />
          <div className="eh-booking-actions"><Link className="eh-button eh-button--green" to="/my-hikes">← Back to My Hikes</Link></div>
        </> : <>
          <header className="eh-confirmation-heading">
            <div className="eh-booking-success-mark" role="status" aria-label="Hike registration saved"><svg viewBox="0 0 48 48" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="3.2" strokeLinecap="round" strokeLinejoin="round"><path d="m12 24 9 9 16-18" /></svg></div>
            <p className="eh-confirmation-eyebrow">Hike registration saved</p>
            <h1>Your hike is registered!</h1>
            <p className="eh-confirmation-subtitle">Edelweiss Hut · Hike #{hike.id}</p>
          </header>
          <section className="eh-confirmation-reservation" aria-label="Saved hike details">
            <h2>{hike.destination}</h2>
            <SavedHikeSummary hike={hike} />
          </section>
          <div className="eh-hike-advice eh-hike-confirmation-note"><strong>Registration saved.</strong> The hut has your planned route and expected return. <br></br>Registration does not confirm trail conditions or safety.</div>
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
