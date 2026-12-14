import { useEffect, useRef, useState } from 'react';
import { AlpineDatePicker } from '../components/AlpineBookingFields.jsx';
import PredefinedHikeSelector from '../components/PredefinedHikeSelector.jsx';
import { switchItinerary, itineraryChanged } from '../utils/itineraryDrafts.js';
import PassagePointEditor from '../components/PassagePointEditor.jsx';
import StaffTimePicker from '../components/StaffTimePicker.jsx';
import { Link, useNavigate } from 'react-router';
import { listHikes, registerHike } from '../api/hikes.js';
import { HUT_NAME, emptyHike, formatDuration, hikePayload, hutDateTime, readableHikeDate, validateHike, liveHikeErrors, overlappingHike, hikeFieldErrors } from '../utils/hikeValidation.js';
import { HikeBack, HikeError, HikeHero, HikeIcon, HikeSection } from '../components/HikeUI.jsx';

function Field({ name, label, value, change, error, type = 'text', min, disabled = false, multiline = false, placeholder, optional = false }) {
  const props = { id: `hike-${name}`, name, value, onChange: e => change(name, e.target.value), required: !optional, 'aria-invalid': Boolean(error), 'aria-describedby': error ? `hike-${name}-error` : undefined, placeholder, autoComplete: "off", maxLength: name === "destination" ? 100 : undefined };
  return <div className="eh-hike-field"><label htmlFor={props.id}>{label} {optional ? <small className="eh-hike-optional">(optional)</small> : <span>*</span>}</label>{type === "date" ? <AlpineDatePicker id={props.id} value={value} onChange={v => change(name, v)} minDate={min} required disabled={disabled} label={name === "departureDate" ? "Departure date" : "Return date"} invalid={Boolean(error)} describedBy={props["aria-describedby"]} /> : type === "time" ? <StaffTimePicker id={props.id} value={value} onChange={v => change(name, v)} label={name === "departureTime" ? "Departure time" : "Return time"} required disabled={disabled} invalid={Boolean(error)} describedBy={props["aria-describedby"]} placeholder="Select time" /> : multiline ? <textarea {...props} rows={4} /> : <input {...props} type={type} />}{error && <p className="eh-hike-field-error" role="alert" id={`hike-${name}-error`}>{error}</p>}</div>;
}
function ScheduleFields({ draft, change, errors, busy, selected }) {
  const today = hutDateTime().slice(0, 10);
  const duration = formatDuration(selected?.estimatedDurationMin);
  return <HikeSection title="Departure & return" subtitle="Choose when you plan to leave and when you expect to return to Edelweiss Hut.">
    {duration &&<div className="eh-hike-duration-hint"><HikeIcon name="clock" /><div><p>{itineraryChanged(draft, selected) ? 'The original itinerary has an estimated duration of ' : 'The estimated duration of your selected itinerary is '}<strong>{duration}</strong>, including the return journey.</p><p>{itineraryChanged(draft, selected) ? 'Since you have customized the route, your actual hiking time may differ.' : 'Keep this in mind when planning your departure and expected return times.'}</p></div></div>}
    {['departure', 'return'].map(prefix => <div key={prefix} className={`eh-hike-schedule eh-hike-schedule--${prefix}`}><h3>{prefix === 'departure' ? 'Planned departure' : 'Expected return'}</h3><div className="eh-hike-pair"><Field name={`${prefix}Date`} label="Date" type="date" disabled={busy} min={prefix === 'departure' ? today : draft.departureDate || today} value={draft[`${prefix}Date`]} change={change} error={errors[`${prefix}Date`]} /><Field name={`${prefix}Time`} label="Time" type="time" disabled={busy} value={draft[`${prefix}Time`]} change={change} error={errors[`${prefix}Time`]} /></div>{prefix === "return" && <p className="eh-hike-advice"><strong>Please note:</strong> “Expected return” means the time you expect to be back at Edelweiss Hut, <strong>not</strong> the time you reach your destination.</p>}</div>)}
    <p className="eh-hike-help">All times refer to the hut’s local time (Europe/Rome).</p>
  </HikeSection>;
}
function DraftSummary({ draft }) {
  return <aside className="eh-hike-summary"><p className="eh-hike-eyebrow">YOUR ITINERARY RECAP</p><h2>{draft.destination.trim() || 'Your destination'}</h2><div className="eh-hike-summary-dates">{['departure', 'return'].map(prefix => <div key={prefix}><span className="eh-hike-recap-date-label">{prefix === 'departure' ? 'Departure' : 'Expected return'}</span><strong>{draft[`${prefix}Time`] || '—:—'}</strong><small>{readableHikeDate(draft[`${prefix}Date`])}</small></div>)}</div><div className="eh-hike-summary-route"><h3>Route description</h3><p>{draft.routeDescription.trim() || 'Your route description will appear here.'}</p></div><div className="eh-hike-summary-route"><h3>Planned route</h3><div className="eh-hike-recap-trail"><div className="eh-hike-recap-stop"><span className="eh-hike-recap-marker eh-hike-recap-marker--endpoint">1</span><div><small>Departure location</small><p>{HUT_NAME}</p></div></div>{draft.passages.map((point, index) => <div className="eh-hike-recap-stop" key={point.key ?? index}><span className="eh-hike-recap-marker eh-hike-recap-marker--point">{index + 2}</span><div><small>Passage point {index + 1}</small><p>{point.name.trim() || "Not entered yet"}</p></div></div>)}<div className="eh-hike-recap-stop"><span className="eh-hike-recap-marker eh-hike-recap-marker--endpoint">{draft.passages.length + 2}</span><div><small>Destination</small><p>{draft.destination.trim() || "Not specified"}</p></div></div></div></div><p className="eh-hike-summary-note">Your itinerary helps the hut know where you intend to go and when you expect to return. Registration does not confirm trail conditions or safety.</p></aside>;
}
export default function RegisterHikePage() {
  const navigate = useNavigate();
  const [draft, setDraft] = useState(emptyHike);
  const [selected, setSelected] = useState(null);
  const routeDrafts = useRef(new Map());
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
  const validation = validateHike(draft, now);
  const missingLabels = { destination: 'destination', routeDescription: 'route description', departureDate: 'departure date', departureTime: 'departure time', returnDate: 'return date', returnTime: 'return time' };
  const missingFields = Object.keys(validation).filter(field => missingLabels[field] && !draft[field]?.trim()).map(field => missingLabels[field]);
  const hasLiveErrors = Object.keys(validation).length > 0 || Object.values(errors).some(Boolean) || Boolean(overlap);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const submitting = useRef(false);
  function selectItinerary(item) {
    const next = item?.id ?? null;
    if (next === (selected?.id ?? null) || busy) return;
    setDraft(switchItinerary(draft, selected?.id ?? null, item, routeDrafts.current));
    setSelected(item);
    setServerErrors(old => Object.fromEntries(Object.entries(old).filter(([field]) => !['destination', 'routeDescription'].includes(field) && !field.startsWith('passages'))));
    setError('');
  }
  function change(name, value) {
    setDraft(old => ({ ...old, [name]: value }));
    setTouched(old => ({ ...old, [name]: true }));
    setServerErrors(old => Object.fromEntries(Object.entries(old).filter(([field]) => field !== name && !(/^(departure|return)/.test(name) && /^(departure|return)/.test(field)))));
    setNow(new Date());
    setError('');
  }
  function changePassages(points) {
    setDraft(old => ({ ...old, passages: points }));
    setServerErrors(old => Object.fromEntries(Object.entries(old).filter(([field]) => !field.startsWith('passages'))));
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
      const saved = await registerHike(hikePayload(draft));
      if (!Number.isSafeInteger(Number(saved?.id)) || Number(saved.id) <= 0) {
        navigate('/my-hikes', { replace: true, state: { registered: true } });
        return;
      }
      navigate(`/my-hikes/confirmation/${saved.id}`, { replace: true, state: { registered: true } });
    } catch (err) {
      setError(err.message || 'Unable to register your hike.');
      if (err.status === 409) setReload(n => n + 1);
      setServerErrors(hikeFieldErrors(err.details || []));
    } finally { submitting.current = false; setBusy(false); }
  }
  return <div className="eh-hikes eh-hikes--register"><HikeHero title="Register a hike" eyebrow="PLAN YOUR ADVENTURE" subtitle="Share your hiking plans and expected return with us." /><main className="eh-wide-wrap eh-hike-body"><div className="eh-journey-toolbar eh-hike-registration-toolbar"><HikeBack /><span>Fields marked with * are required.</span></div><form noValidate onSubmit={submit} className="eh-hike-form-grid"><div className="eh-hike-form-main"><fieldset disabled={busy} className="eh-hike-fieldset"><HikeSection title="Your itinerary" subtitle="All hikes start and end at Edelweiss Hut. Tell us where you are heading and describe your route."><PredefinedHikeSelector selected={selected} onSelect={selectItinerary} disabled={busy} /><Field name="destination" label="Destination" value={draft.destination} change={change} error={errors.destination} placeholder="e.g. Viso Mozzo" /><Field name="routeDescription" label="Route description" value={draft.routeDescription} change={change} error={errors.routeDescription} multiline placeholder="Describe your intended route, including the return route." /></HikeSection><ScheduleFields draft={draft} change={change} errors={errors} busy={busy} selected={selected} /><PassagePointEditor destination={draft.destination} points={draft.passages} onChange={changePassages} errors={errors} disabled={busy} /></fieldset>{overlap && <HikeError message={`These times overlap your registered hike ${overlap.destination} (${readableHikeDate(overlap.departureDate)}, ${overlap.departureTime} – ${readableHikeDate(overlap.returnDate)}, ${overlap.returnTime}). Choose different dates or times.`} />}{availability === 'loading' && <p role="status" className="eh-hike-help">Checking your existing hikes…</p>}{availability === 'error' && <div className="eh-hike-check-warning" role="status">Unable to check your existing hikes. Please try again before registering.<button type="button" className="eh-hike-retry" onClick={() => setReload(n => n + 1)}>Try again</button></div>}{error && <HikeError message={error} />}</div><DraftSummary draft={draft} /><div className="eh-hike-actions">{!busy && hasLiveErrors && <p className="eh-hike-submit-guidance" role="status">{missingFields.length ? `Complete the required fields: ${missingFields.join(', ')}.` : overlap ? 'Choose dates and times that do not overlap an existing hike.' : 'Correct the highlighted itinerary or schedule details before registering.'}</p>}{!busy && availability !== 'ready' && !hasLiveErrors && <p className="eh-hike-submit-guidance" role="status">{availability === 'loading' ? 'Checking your existing hikes…' : 'Your existing hikes could not be checked. Retry above before registering.'}</p>}<Link className="eh-hike-secondary" to="/my-hikes" aria-disabled={busy} onClick={e => { if (busy) e.preventDefault(); }}>Cancel</Link><button type="submit" className="eh-button eh-button--green" disabled={busy || hasLiveErrors || availability !== 'ready'}>{busy ? 'Registering…' : 'Register hike'} <HikeIcon name="arrow" /></button></div></form></main></div>;
}
