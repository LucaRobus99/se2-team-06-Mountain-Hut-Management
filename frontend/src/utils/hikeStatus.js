import { useEffect, useState } from 'react';
import { hutDateTime } from './hikeValidation.js';

export const HIKE_STATUSES = ['planned', 'active', 'overdue', 'completed', 'cancelled'];

// Every lifecycle status is server-owned (backend services/hikeStatus.js, D6):
// the browser never derives it from its own clock. Pages refresh the hike to
// pick up changes over time. 'unknown' = the server sent no status (it could
// not read a stored time); no lifecycle action is offered for it.
export function hikeStatus(hike) {
  return HIKE_STATUSES.includes(hike?.status) ? hike.status : 'unknown';
}

// How often hike pages refetch so server-side status changes appear.
export const HIKE_REFRESH_MS = 60_000;

// Visual urgency only: both levels remain overdue for lifecycle and API purposes.
// Shown only when the server says 'overdue'; the clock just measures how late.
export function hikeDelayTone(hike, now) {
  if (hikeStatus(hike) !== 'overdue') return '';
  const end = `${hike.returnDate}T${hike.returnTime.slice(0, 5)}`;
  const minutes = (Date.parse(`${now}Z`) - Date.parse(`${end}Z`)) / 60000;
  return minutes <= 30 ? 'warning' : 'late';
}

export const statusLabels = { planned: 'Planned', active: 'On schedule', overdue: 'Overdue', completed: 'Completed', cancelled: 'Cancelled', unknown: 'Status unavailable' };
export const hikeCategories = { planned: 'Upcoming', active: 'Active', overdue: 'Active', completed: 'Past', cancelled: 'Cancelled', unknown: 'Upcoming' };

export function useHikeClock() {
  const [now, setNow] = useState(() => hutDateTime());
  useEffect(() => {
    const update = () => setNow(hutDateTime());
    const timer = setInterval(update, 30000);
    window.addEventListener('focus', update);
    document.addEventListener('visibilitychange', update);
    return () => { clearInterval(timer); window.removeEventListener('focus', update); document.removeEventListener('visibilitychange', update); };
  }, []);
  return now;
}

export function completionLabel(value) {
  if (typeof value !== 'string' || !value) return null;
  // The backend may use an ISO instant or a timezone-free hut-local timestamp.
  const local = /^(\d{4}-\d{2}-\d{2})T(\d{2}:\d{2})(?::\d{2}(?:\.\d+)?)?$/.exec(value);
  const date = new Date(local ? `${local[1]}T${local[2]}:00Z` : value);
  if (Number.isNaN(date.getTime())) return null;
  return new Intl.DateTimeFormat('en-GB', { dateStyle: 'long', timeStyle: 'short', timeZone: local ? 'UTC' : 'Europe/Rome' }).format(date);
}
