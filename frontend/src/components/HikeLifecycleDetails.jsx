import { useEffect, useRef, useState } from 'react';
import { Modal } from 'react-bootstrap';
import { completeHike } from '../api/hikes.js';
import { HikeIcon, HikeError } from './HikeUI.jsx';
import { SavedHikeSummary } from './SavedHikeSummary.jsx';
import { completionLabel, hikeStatus, statusLabels } from '../utils/hikeStatus.js';
import { readableHikeDate } from '../utils/hikeValidation.js';
import '../styles/reservation-dialog.css';
import '../styles/hike-lifecycle.css';

export function HikeStatusBadge({ status, tone = '' }) {
  return <span className={`eh-hike-lifecycle-badge is-${status}${tone ? ` is-${tone}` : ''}`}>{statusLabels[status]}</span>;
}

function ArrivalAction({ status, open }) {
  return <div className="eh-hike-arrival">
    <div className="eh-hike-arrival-copy"><h4>Back safely?</h4><p>{status === 'overdue' ? 'Your expected return time has passed. Confirm your arrival if you have returned safely.' : 'Let the hut know you have safely returned.'}</p></div>
    <button type="button" className="eh-button eh-button--green eh-hike-arrival-button" onClick={open}>Confirm safe arrival</button>
  </div>;
}
function Closure({ hike, cancelled = false }) {
  const stamp = completionLabel(hike.completedAt);
  return <div className={`eh-hike-closure${cancelled ? ' is-cancelled' : ''}`}>
    <span className="eh-hike-lifecycle-icon"><HikeIcon name={cancelled ? 'info' : 'check'}/></span>
    <div><h4>{cancelled ? 'Hike cancelled' : 'Safe arrival recorded'}</h4>{cancelled && <p>This hike was cancelled before departure.</p>}{stamp && <p className="eh-hike-closure-time">{stamp}</p>}</div>
  </div>;
}

// Shared by the selected itinerary and its dedicated detail page.
export default function HikeLifecycleDetails({ hike, status, tone = '', onClosed, detailLink = null, allowCancellation = false }) {
  const [mode, setMode] = useState(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const request = useRef(null);
  const backButton = useRef(null);
  useEffect(() => () => request.current?.abort(), []);
  function open() {
    if (status === 'planned' && !allowCancellation) return;
    setError(''); setMode(status === 'planned' ? 'cancel' : 'complete');
  }
  function close() { if (!request.current) { setMode(null); setError(''); } }
  async function submit() {
    if (request.current) return;
    // Do not submit a confirmation whose kind no longer matches the latest
    // server status (e.g. a refresh moved the hike from planned to active).
    const current = hikeStatus(hike);
    if (current === 'completed' || current === 'cancelled' || (current === 'planned' && !allowCancellation)) { setMode(null); return; }
    const latestMode = current === 'planned' ? 'cancel' : 'complete';
    if (latestMode !== mode) {
      setMode(latestMode);
      setError('The hike status has changed. Please review this confirmation before continuing.');
      return;
    }
    const controller = new AbortController();
    request.current = controller;
    setBusy(true); setError('');
    try {
      const updated = await completeHike(hike.id, controller.signal);
      if (controller.signal.aborted) return;
      setMode(null);
      onClosed({ ...hike, ...updated, id: hike.id });
    } catch (err) {
      if (!controller.signal.aborted) setError(err.status === 404 ? 'Hike completion is not available or this hike could not be found. Refresh your hikes before trying again.' : err.message || 'Unable to confirm this hike. Please try again.');
    } finally {
      request.current = null;
      if (!controller.signal.aborted) setBusy(false);
    }
  }
  const cancel = mode === 'cancel';
  const canCancel = allowCancellation && status === 'planned';
  return <div className={`eh-hike-lifecycle is-${status}${tone ? ` is-${tone}` : ''}`}>
    {(status === 'active' || status === 'overdue') && <ArrivalAction status={status} open={open}/>}
    {(status === 'completed' || status === 'cancelled') && <Closure hike={hike} cancelled={status === 'cancelled'}/>}
    <SavedHikeSummary hike={hike} />
    {(detailLink || canCancel) && <div className="eh-edit-actions eh-hike-detail-actions">{detailLink}{canCancel && <button className="eh-cancel-booking-button" type="button" onClick={open}>Cancel hike</button>}</div>}
    <Modal show={mode !== null} onHide={close} onShow={() => backButton.current?.focus()} centered scrollable backdrop="static" keyboard={!busy} animation={false} dialogClassName="eh-dialog eh-hike-close-dialog" backdropClassName="eh-cancel-backdrop" aria-labelledby="hike-close-title" aria-describedby="hike-close-description">
      <Modal.Header closeButton={!busy}><div className="eh-hike-close-heading"><p className="eh-dialog-eyebrow">Hike #{hike.id} · Edelweiss Hut</p><Modal.Title as="h2" id="hike-close-title">{cancel ? 'Cancel your hike?' : 'Confirm safe arrival'}</Modal.Title></div></Modal.Header>
      <Modal.Body>
        <p id="hike-close-description" className="eh-hike-close-intro">{cancel ? 'Confirm that you are no longer planning to go on this hike.' : 'Are you sure you have safely completed your hike?'}</p>
        <div className="eh-hike-close-summary">
          <strong>{hike.destination}</strong>
          <dl>
            <div><dt>Departure</dt><dd><span>{readableHikeDate(hike.departureDate)}</span><b>{hike.departureTime.slice(0, 5)}</b></dd></div>
            <div><dt>Expected return</dt><dd><span>{readableHikeDate(hike.returnDate)}</span><b>{hike.returnTime.slice(0, 5)}</b></dd></div>
          </dl>
        </div>
        <p className="eh-hike-close-note">{cancel ? 'Your itinerary will remain available in your cancelled hikes.' : 'The hut will no longer monitor this hike as active.'}</p>
        {error && <HikeError message={error}/>}
      </Modal.Body>
      <Modal.Footer>
        <button type="button" ref={backButton} className="eh-button--outline" onClick={close} disabled={busy}>{cancel ? 'Keep my hike' : 'Go back'}</button>
        <button type="button" className={cancel ? 'eh-cancel-confirm' : 'eh-button--green'} disabled={busy} onClick={() => { void submit(); }}>{busy ? 'Saving…' : cancel ? 'Confirm cancellation' : 'Confirm arrival'}</button>
      </Modal.Footer>
    </Modal>
  </div>;
}
