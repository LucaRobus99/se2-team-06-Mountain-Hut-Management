import { useEffect, useState } from 'react';
import { hutNowKey } from './bookingList.js';

export function staffSlotStatus(slot, date, nowKey, remainingSeats) {
  const day = slot.date || date;
  const start = `${day}T${String(slot.startTime || '').slice(0, 5)}`;
  const end = `${day}T${String(slot.endTime || '').slice(0, 5)}`;
  const validTime = /^\d{4}-\d{2}-\d{2}T(?:[01]\d|2[0-3]):[0-5]\d$/;
  const validRange = validTime.test(start) && validTime.test(end) && start < end;
  if (validRange && end <= nowKey) return 'Past';
  if (slot.status !== 'available' || (Array.isArray(slot.tables) && slot.tables.length === 0)) return 'Not bookable';
  if (validRange && start <= nowKey) return 'In progress';
  // Manage slots receives the same free-seat counts in its table configuration.
  // Overview supplies its reconciled occupancy explicitly; never replace it.
  if (remainingSeats === undefined) {
    const known = Array.isArray(slot.tables) && slot.tables.every(table => Number.isInteger(table.freeSeats) && table.freeSeats >= 0 && table.freeSeats <= table.seats);
    remainingSeats = known ? slot.tables.reduce((sum, table) => sum + table.freeSeats, 0) : null;
  }
  if (remainingSeats === null) return 'Unknown';
  if (remainingSeats === 0) return 'Full';
  return 'Available';
}

export function staffSlotStatusClass(status) {
  if (status === 'Full') return 'staff-status staff-status--full';
  if (status === 'In progress') return 'staff-status staff-status--in-progress';
  return status === 'Available' ? 'staff-status' : 'staff-status staff-status--off';
}

// Re-evaluate the visual state without altering slot data or booking permissions.
export function useStaffSlotClock() {
  const [nowKey, setNowKey] = useState(hutNowKey);
  useEffect(() => {
    const update = () => setNowKey(hutNowKey());
    const timer = window.setInterval(update, 1000);
    window.addEventListener('focus', update);
    document.addEventListener('visibilitychange', update);
    return () => {
      window.clearInterval(timer);
      window.removeEventListener('focus', update);
      document.removeEventListener('visibilitychange', update);
    };
  }, []);
  return nowKey;
}
