import { useEffect, useState } from 'react';
import { hutDateTime } from './hikeValidation.js';

// Terminal states are server-owned. Open hikes change display state with hut time.
export function hikeStatus(hike, now = hutDateTime()) {
  if (hike.status === 'completed' || hike.status === 'cancelled') return hike.status;
  if (`${hike.departureDate}T${hike.departureTime.slice(0, 5)}` > now) return 'planned';
  return `${hike.returnDate}T${hike.returnTime.slice(0, 5)}` < now ? 'overdue' : 'active';
}

// Visual urgency only: both levels remain overdue for lifecycle and API purposes.
export function hikeDelayTone(hike, now) {
  if (hikeStatus(hike, now) !== 'overdue') return '';
  const end = `${hike.returnDate}T${hike.returnTime.slice(0, 5)}`;
  const minutes = (Date.parse(`${now}Z`) - Date.parse(`${end}Z`)) / 60000;
  return minutes <= 30 ? 'warning' : 'late';
}

export const statusLabels = { planned: 'Planned', active: 'On schedule', overdue: 'Overdue', completed: 'Completed', cancelled: 'Cancelled' };
export const hikeCategories = { planned: 'Upcoming', active: 'Active', overdue: 'Active', completed: 'Past', cancelled: 'Cancelled' };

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
