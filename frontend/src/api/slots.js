/** Staff-only slot operations. API still authorizes Employee/Warden on the server. */
async function request(path, options = {}) {
  let response;
  try {
    response = await fetch(path, { credentials: 'include', ...options });
  } catch {
    throw new Error('Cannot connect to the hut server. Please try again.');
  }
  const body = await response.json().catch(() => null);
  if (!response.ok) {
    const error = new Error(body?.error?.message || 'Unable to complete the request.');
    error.status = response.status;
    error.code = body?.error?.code;
    error.details = Array.isArray(body?.error?.details) ? body.error.details : [];
    throw error;
  }
  return body;
}

export function todayInHut(timeZone = 'Europe/Rome') {
  const parts = Object.fromEntries(new Intl.DateTimeFormat('en-GB', {
    timeZone, year: 'numeric', month: '2-digit', day: '2-digit',
  }).formatToParts(new Date()).map((part) => [part.type, part.value]));
  return `${parts.year}-${parts.month}-${parts.day}`;
}

export function mealLabel(meal) {
  return ({ breakfast: 'Breakfast', lunch: 'Lunch', aperitivo: 'Aperitif', dinner: 'Dinner' })[meal] || meal;
}

export async function listStaffSlots(date) {
  return request(`/api/slots?${new URLSearchParams({ date })}`);
}

export function listStaffOccupancy(date) {
  return request(`/api/staff/occupancy?${new URLSearchParams({ date })}`, { cache: 'no-store' });
}

export function listSlotCatalog() {
  return request('/api/slots/catalog');
}

export function createCatalogTable(tableIdentifier, seats) {
  return request('/api/slots/tables', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ tableIdentifier, seats }),
  });
}

export function deleteCatalogTable(tableId) {
  return request(`/api/slots/tables/${encodeURIComponent(tableId)}`, { method: 'DELETE' });
}

export async function createStaffSlot({ date, meal, startTime, endTime, tables, copyTablesFromSlotId }) {
  return request('/api/slots', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(copyTablesFromSlotId
      ? { date, meal, startTime, endTime, copyTablesFromSlotId }
      : { date, meal, startTime, endTime, tables }),
  });
}

export function previewWeeklyCopy(input) {
  return request('/api/staff/slots/copy-week/preview', {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(input),
  });
}

export function copyWeeklySchedule(input) {
  return request('/api/staff/slots/copy-week', {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(input),
  });
}
