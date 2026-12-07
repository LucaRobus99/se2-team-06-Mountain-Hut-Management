import { HUT_NAME, HUT_LOCATION } from '../utils/hikeValidation.js';
import { useId, useRef } from 'react';
import { Link } from 'react-router';
import { HikeIcon, HikeSection } from './HikeUI.jsx';

/** Controlled, ordered list. The local key is for React only, not the API. */
export default function PassagePointEditor({ points, destination, onChange, errors = {}, disabled = false }) {
  const prefix = useId();
  const sequence = useRef(0);
  function update(index, field, value) { onChange(points.map((point, i) => i === index ? { ...point, [field]: value } : point)); }
  function move(index, offset) {
    const other = index + offset;
    if (other < 0 || other >= points.length) return;
    const next = [...points];
    [next[index], next[other]] = [next[other], next[index]];
    onChange(next);
  }
  return <HikeSection title="Passage points" subtitle="Optional intermediate stops, in the order you plan to pass them. Add route details in the route description.">
    <div className="eh-hike-timeline">
      <div className="eh-hike-timeline-end"><span className="eh-hike-end-number">1</span><div className="eh-hike-point-destination"><small>DEPARTURE</small><strong>{HUT_NAME}</strong><p className="eh-hike-hut-address">{HUT_LOCATION}<br />For directions, visit <Link to="/find-us" target="_blank" rel="noopener noreferrer">Find us</Link>.</p></div></div>
      {points.map((point, index) => {
        const name = `${prefix}-${index}-name`;
        const error = errors[`passages.${index}.name`] || errors[`passages.${index}`];
        const repeated = point.name.trim() && points.slice(0, index).some(p => p.name.trim().toLowerCase() === point.name.trim().toLowerCase());
        return <div key={point.key ?? index} className="eh-hike-point"><span className="eh-hike-point-number">{index + 2}</span><div className="eh-hike-point-card"><div className="eh-hike-point-head"><strong>PASSAGE POINT {index + 1}</strong><div className="eh-hike-point-actions"><button type="button" title="Move up" aria-label={`Move passage point ${index + 1} up`} disabled={disabled || index === 0} onClick={() => move(index, -1)}><HikeIcon name="up" /></button><button type="button" title="Move down" aria-label={`Move passage point ${index + 1} down`} disabled={disabled || index === points.length - 1} onClick={() => move(index, 1)}><HikeIcon name="down" /></button><button type="button" title="Remove point" className="eh-hike-point-remove" aria-label={`Remove passage point ${index + 1}`} disabled={disabled} onClick={() => onChange(points.filter((_, i) => i !== index))}><HikeIcon name="trash" /></button></div></div><div className="eh-hike-field"><label htmlFor={name}>Point name <span>*</span></label><input id={name} value={point.name} required disabled={disabled} placeholder="e.g. Alpine lake" aria-invalid={Boolean(error)} aria-describedby={error ? `${name}-error` : undefined} onChange={event => update(index, 'name', event.target.value)} />{error && <p id={`${name}-error`} className="eh-hike-field-error" role="alert">{error}</p>}{repeated && !error && <p className="eh-hike-advice eh-hike-point-warning" role="status">This point appears earlier in your itinerary. Keep it if you plan to pass it again.</p>}</div></div></div>;
      })}
      <div className="eh-hike-timeline-end"><span className="eh-hike-end-number">{points.length + 2}</span><div className="eh-hike-point-destination"><small>DESTINATION</small><strong>{destination?.trim() || "Your destination"}</strong></div></div>
    </div>
    {Object.entries(errors).filter(([field]) => field === 'passages' || field.startsWith('passages[]')).map(([field, message]) => message && <p key={field} className="eh-hike-field-error" role="alert">{message}</p>)}
    <button type="button" className="eh-hike-add-point" disabled={disabled} onClick={() => onChange([...points, { key: `${prefix}-${sequence.current++}`, name: '' }])}><HikeIcon name="plus" /> Add passage point</button><p className="eh-hike-help">{points.length} intermediate {points.length === 1 ? 'point' : 'points'} · You can leave this section empty or revisit a point on your return.</p>
  </HikeSection>;
}
