import { useEffect, useRef, useState } from 'react';
import { AlpineDatePicker } from '../components/AlpineBookingFields.jsx';
import StaffTimePicker from '../components/StaffTimePicker.jsx';
import { Link, useNavigate } from 'react-router';
import { listHikes, registerHike } from '../api/hikes.js';
import { emptyHike, hikePayload, hutDateTime, readableHikeDate, validateHike, liveHikeErrors, overlappingHike } from '../utils/hikeValidation.js';
import { HikeBack, HikeError, HikeHero, HikeIcon, HikeSection } from '../components/HikeUI.jsx';

function Field({ name, label, value, change, error, type = 'text', min, disabled = false, multiline = false, placeholder }) {
  const props = { id: `hike-${name}`, name, value, onChange: e => change(name, e.target.value), required: true, 'aria-invalid': Boolean(error), 'aria-describedby': error ? `hike-${name}-error` : undefined, placeholder };
  return <div className="eh-hike-field"><label htmlFor={props.id}>{label} <span>*</span></label>{type === "date" ? <AlpineDatePicker id={props.id} value={value} onChange={v => change(name, v)} minDate={min} required disabled={disabled} label={name === "departureDate" ? "Departure date" : "Return date"} invalid={Boolean(error)} describedBy={props["aria-describedby"]} /> : type === "time" ? <StaffTimePicker id={props.id} value={value} onChange={v => change(name, v)} label={name === "departureTime" ? "Departure time" : "Return time"} required disabled={disabled} invalid={Boolean(error)} describedBy={props["aria-describedby"]} placeholder="Select time" /> : multiline ? <textarea {...props} rows={4} /> : <input {...props} type={type} />}{error && <p className="eh-hike-field-error" role="alert" id={`hike-${name}-error`}>{error}</p>}</div>;
}
function ScheduleFields({ draft, change, errors, busy }) {
  const today = hutDateTime().slice(0, 10);
  return <HikeSection title="Departure & return" subtitle="Choose when you plan to leave and when you expect to return." icon="clock">
    {['departure', 'return'].map(prefix => <div key={prefix} className={`eh-hike-schedule eh-hike-schedule--${prefix}`}><h3><HikeIcon name={prefix === 'departure' ? 'sunrise' : 'sunset'} />{prefix === 'departure' ? 'Planned departure' : 'Expected return'}</h3><div className="eh-hike-pair"><Field name={`${prefix}Date`} label="Date" type="date" disabled={busy} min={prefix === 'departure' ? today : draft.departureDate || today} value={draft[`${prefix}Date`]} change={change} error={errors[`${prefix}Date`]} /><Field name={`${prefix}Time`} label="Time" type="time" disabled={busy} value={draft[`${prefix}Time`]} change={change} error={errors[`${prefix}Time`]} /></div></div>)}
    <p className="eh-hike-help"><HikeIcon name="clock" /> All times refer to the hut’s local time (Europe/Rome).</p>
  </HikeSection>;
}
function DraftSummary({ draft }) {
  return <aside className="eh-hike-summary"><p className="eh-hike-eyebrow">YOUR ITINERARY RECAP</p><span className="eh-hike-icon-tile"><HikeIcon name="mountain" /></span><h2>{draft.destination.trim() || 'Your destination'}</h2><div className="eh-hike-summary-dates">{['departure', 'return'].map(prefix => <div key={prefix}><span>{prefix === 'departure' ? 'Departure' : 'Expected return'}</span><strong>{draft[`${prefix}Time`] || '—:—'}</strong><small>{readableHikeDate(draft[`${prefix}Date`])}</small></div>)}</div><div className="eh-hike-summary-route"><h3>Route description</h3><p>{draft.routeDescription.trim() || 'Your route description will appear here.'}</p></div><p className="eh-hike-summary-note"><HikeIcon name="info" /> Your itinerary helps the hut know where you intend to go and when you expect to return. Registration does not confirm trail conditions or safety.</p></aside>;
}
export default function RegisterHikePage() {
  const navigate = useNavigate();
  const [draft, setDraft] = useState(emptyHike);
  const [serverErrors, setServerErrors] = useState({});
  const [touched, setTouched] = useState({});
  const [attempted, setAttempted] = useState(false);
  const [now, setNow] = useState(() => new Date());
  const [hikes, setHikes] = useState([]);
  const [availability, setAvailability] = useState('loading');
  const [reload, setReload] = useState(0);
  useEffect(() => {
    const timer = setInterval(() => setNow(new Date()), 1000);
    return () => clearInterval(timer);
  }, []);
  useEffect(() => {
    const controller = new AbortController();
    setAvailability('loading');
    listHikes(controller.signal).then(data => {
      if (!controller.signal.aborted) { setHikes(data); setAvailability('ready'); }
    }).catch(() => {
      if (!controller.signal.aborted) setAvailability('error');
    });
    return () => controller.abort();
  }, [reload]);
  const errors = { ...serverErrors, ...liveHikeErrors(draft, touched, attempted, now) };
  const overlap = availability === 'ready' ? overlappingHike(draft, hikes) : null;
  const hasLiveErrors = Object.values(errors).some(Boolean) || Boolean(overlap);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const submitting = useRef(false);
  function change(name, value) {
    setDraft(old => ({ ...old, [name]: value }));
    setTouched(old => ({ ...old, [name]: true }));
    setServerErrors(old => Object.fromEntries(Object.entries(old).filter(([field]) => field !== name && !(/^(departure|return)/.test(name) && /^(departure|return)/.test(field)))));
    setNow(new Date());
    setError('');
  }
  async function submit(event) {
    event.preventDefault();
    if (submitting.current || availability !== 'ready') return;
    setAttempted(true);
    const validation = validateHike(draft);
    if (Object.keys(validation).length) { setError('Please correct the highlighted fields.'); return; }
    if (overlappingHike(draft, hikes)) return;
    submitting.current = true; setBusy(true); setError('');
    try {
      await registerHike(hikePayload(draft));
      navigate('/my-hikes', { replace: true, state: { registered: true } });
    } catch (err) {
      setError(err.message || 'Unable to register your hike.');
      if (err.status === 409) setReload(n => n + 1);
      setServerErrors(Object.fromEntries((err.details || []).map(detail => [detail.field, detail.message])));
    } finally { submitting.current = false; setBusy(false); }
  }
  return <div className="eh-hikes eh-hikes--register"><HikeHero title="Register a hike" eyebrow="PLAN YOUR ADVENTURE" subtitle="Share your intended route and expected return with Edelweiss Hut before you depart." /><main className="eh-wide-wrap eh-hike-body"><div className="eh-journey-toolbar eh-hike-registration-toolbar"><HikeBack /><span>Fields marked with * are required.</span></div><form noValidate onSubmit={submit} className="eh-hike-form-grid"><div className="eh-hike-form-main"><fieldset disabled={busy} className="eh-hike-fieldset"><HikeSection title="Your itinerary" subtitle="Tell us where you are heading and how you plan to get there." icon="mountain"><Field name="destination" label="Destination" value={draft.destination} change={change} error={errors.destination} placeholder="e.g. Viso Mozzo" /><Field name="routeDescription" label="Route description" value={draft.routeDescription} change={change} error={errors.routeDescription} multiline placeholder="Describe your intended route, including the return route." /></HikeSection><ScheduleFields draft={draft} change={change} errors={errors} busy={busy} /></fieldset>{overlap && <HikeError message={`These times overlap your registered hike ${overlap.destination} (${readableHikeDate(overlap.departureDate)}, ${overlap.departureTime} – ${readableHikeDate(overlap.returnDate)}, ${overlap.returnTime}). Choose different dates or times.`} />}{availability === 'loading' && <p role="status" className="eh-hike-help">Checking your existing hikes…</p>}{availability === 'error' && <div className="eh-hike-check-warning" role="status">Unable to check your existing hikes. Please try again before registering.<button type="button" className="eh-hike-retry" onClick={() => setReload(n => n + 1)}>Try again</button></div>}{error && <HikeError message={error} />}<div className="eh-hike-actions"><Link className="eh-hike-secondary" to="/my-hikes" aria-disabled={busy} onClick={e => { if (busy) e.preventDefault(); }}>Cancel</Link><button type="submit" className="eh-button eh-button--green" disabled={busy || hasLiveErrors || availability !== 'ready'}>{busy ? 'Registering…' : 'Register hike'} <HikeIcon name="arrow" /></button></div></div><DraftSummary draft={draft} /></form></main></div>;
}
