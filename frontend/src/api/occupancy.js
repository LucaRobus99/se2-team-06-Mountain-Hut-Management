import { listStaffOccupancy, listStaffSlots } from './slots.js';

const isSeatCount = value => Number.isInteger(value) && value >= 0;

function fromTables(slot) {
  if (!Array.isArray(slot?.tables) || slot.id == null || !slot.tables.every(table => isSeatCount(table?.seats))) {
    throw new Error('Invalid configured slot capacity.');
  }
  const tables = slot.tables;
  const configuredSeats = tables.reduce((sum, table) => sum + table.seats, 0);
  const known = tables.every(table => isSeatCount(table.freeSeats) && table.freeSeats <= table.seats);
  const remainingSeats = known ? tables.reduce((sum, table) => sum + table.freeSeats, 0) : null;
  return { ...slot, configuredSeats, remainingSeats,
    bookedSeats: remainingSeats === null ? null : configuredSeats - remainingSeats };
}

function withOccupancy(slots, payload) {
  if (!Array.isArray(payload?.slots) || payload.slots.length !== slots.length) {
    throw new Error('Occupancy data does not match the daily schedule.');
  }
  const byId = new Map(payload.slots.map(slot => [String(slot.id), slot]));
  if (byId.size !== slots.length) throw new Error('Duplicate occupancy records.');
  return slots.map(slot => {
    const item = byId.get(String(slot.id));
    if (!item || item.configuredSeats !== slot.configuredSeats ||
      !isSeatCount(item.bookedSeats) || !isSeatCount(item.remainingSeats) ||
      item.bookedSeats + item.remainingSeats !== item.configuredSeats) {
      throw new Error('Occupancy data does not match the daily schedule.');
    }
    return { ...slot, bookedSeats: item.bookedSeats, remainingSeats: item.remainingSeats };
  });
}

/** Keep the existing staff schedule/menu metadata; use the occupancy API when available. */
export async function listStaffOverview(date) {
  const result = await listStaffSlots(date);
  if (!Array.isArray(result?.slots)) throw new Error('Unable to load the daily schedule.');
  const slots = result.slots.map(fromTables);
  if (!slots.length) return { slots, warning: '' };
  try {
    return { slots: withOccupancy(slots, await listStaffOccupancy(date)), warning: '' };
  } catch (error) {
    // The existing staff-only slots API already supplies freeSeats from confirmed allocations.
    const known = slots.every(slot => slot.bookedSeats !== null);
    let warning = '';
    if (!known) warning = 'Occupancy data is unavailable for some slots. Unknown values are shown as dashes.';
    else if (error.status !== 404) warning = 'Occupancy service unavailable; showing the latest seat counts from the staff schedule.';
    return { slots, warning };
  }
}
