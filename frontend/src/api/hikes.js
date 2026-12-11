import { validDate } from '../utils/hikeValidation.js';

/** MH-20 uses the authenticated session cookie, never a client-supplied owner. */
async function request(path, options = {}) {
  let response;
  try {
    response = await fetch(path, { credentials: 'include', ...options });
  } catch (error) {
    if (error.name === 'AbortError') throw error;
    throw new Error('Cannot connect to the hut server. Please try again.');
  }
  const body = await response.json().catch(() => null);
  if (!response.ok) {
    const error = new Error(body?.error?.message || 'The hike request could not be completed.');
    error.status = response.status;
    error.code = body?.error?.code;
    error.details = Array.isArray(body?.error?.details) ? body.error.details : [];
    throw error;
  }
  if (body === null) throw new Error('The server returned an invalid response.');
  return body;
}
export function registerHike(input) {
  return request('/api/hikes', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(input) });
}
export async function listHikes(signal) {
  const body = await request('/api/hikes', { signal });
  if (!Array.isArray(body)) throw new Error('Invalid hike list received.');
  return body;
}

export function getHike(id, signal) {
  return request(`/api/hikes/${encodeURIComponent(id)}`, { signal });
}

/** MH-22: the server decides whether closure means cancellation or safe arrival. */
export async function completeHike(id, signal) {
  const result = await request(`/api/hikes/${encodeURIComponent(id)}/complete`, { method: 'PATCH', signal });
  if (String(result?.id) !== String(id) || !['completed', 'cancelled'].includes(result.status)) {
    throw new Error('The server did not confirm the hike status. Refresh your hikes before trying again.');
  }
  return result;
}

/** Read-only catalogue; an empty array is a valid response. */
export async function listHikeCatalogue(signal) {
  const body = await request('/api/hikes/catalogue', { signal });
  if (!Array.isArray(body) || body.some(item => !item || !Number.isSafeInteger(item.id) || typeof item.destination !== 'string' || typeof item.departureLocation !== 'string' || typeof item.routeDescription !== 'string' || (item.estimatedDurationMin !== null && !Number.isSafeInteger(item.estimatedDurationMin)) || !Array.isArray(item.passages) || item.passages.some(point => typeof point?.name !== 'string'))) {
    throw new Error('Invalid itinerary catalogue received.');
  }
  return body;
}

/** MH-21: staff-only read model. Status is projected by the server, not the browser.
 * Proposed contract: the MH-20 date/time and passages fields, plus hikerName,
 * with status 'active' or 'overdue'. Accept a bare list or { hikes: [...] }.
 */
export async function listStaffActiveHikes(signal) {
  const body = await request('/api/staff/hikes', { signal });
  const hikes = Array.isArray(body) ? body : body?.hikes;
  const date = value => typeof value === 'string' && validDate(value);
  const time = value => typeof value === 'string' && /^(?:[01]\d|2[0-3]):[0-5]\d(?::[0-5]\d)?$/.test(value);
  const nonempty = value => typeof value === 'string' && value.trim().length > 0;
  if (!Array.isArray(hikes) || hikes.some(hike => !hike || !Number.isSafeInteger(hike.id) || hike.id <= 0 || !nonempty(hike.hikerName) || !nonempty(hike.destination) || !nonempty(hike.routeDescription) || !date(hike.departureDate) || !date(hike.returnDate) || !time(hike.departureTime) || !time(hike.returnTime) || !['active', 'overdue'].includes(hike.status) || !Array.isArray(hike.passages) || hike.passages.some(point => !nonempty(point?.name)))) {
    throw new Error('The active hikes list could not be read. Please try again.');
  }
  return hikes.map(hike => ({ ...hike, departureTime: hike.departureTime.slice(0, 5), returnTime: hike.returnTime.slice(0, 5) }));
}
