// MH-01 / public MH-04: real REST calls. No client-side seat reservations.
// Vite proxies /api to Express on localhost:8080 in development.
// The system serves a single hut, so no hut id appears in the paths.
import { validatePartyRequirements, serializePartyRequirements } from '../utils/partyRequirements.js';

const VALID_MEALS = new Set(['breakfast', 'lunch', 'aperitivo', 'dinner']);

function positiveInteger(value) {
  return typeof value === 'number' && Number.isSafeInteger(value) && value > 0;
}

export function validateSearch({ date, meal, partySize }) {
  if (typeof date !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(date) ||
      Number.isNaN(new Date(`${date}T00:00:00Z`).getTime()) ||
      new Date(`${date}T00:00:00Z`).toISOString().slice(0, 10) !== date) {
    return 'Please select a valid date.';
  }
  if (date < new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/Rome', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date())) {
    return 'Please select today or a future date.';
  }
  if (!VALID_MEALS.has(meal)) return 'Please select a meal.';
  if (!positiveInteger(partySize)) return 'Please enter a positive whole number of guests.';
  return '';
}

async function apiRequest(path, options = {}) {
  let response;
  try {
    response = await fetch(path, { credentials: 'include', ...options });
  } catch {
    const error = new Error('Unable to reach the server. Please try again later.');
    error.code = 'NETWORK_ERROR';
    throw error;
  }
  const body = response.status === 204 ? null : await response.json().catch(() => null);
  if (!response.ok) {
    const error = new Error(body?.error?.message || 'The request could not be completed.');
    error.status = response.status;
    error.code = body?.error?.code || 'HTTP_ERROR';
    error.details = body?.error?.details || [];
    throw error;
  }
  return body;
}

export async function getAvailableSlots({ date, meal, partySize }) {
  const validationError = validateSearch({ date, meal, partySize });
  if (validationError) throw new Error(validationError);
  const params = new URLSearchParams({ date, meal, partySize: String(partySize) });
  return apiRequest(`/api/availability?${params}`);
}

export async function getSlotSeating({ slotId, partySize }) {
  if (!positiveInteger(slotId) || !positiveInteger(partySize)) {
    throw new Error('Please select an available time and a valid number of guests.');
  }
  return apiRequest(`/api/availability/${slotId}/seating?${new URLSearchParams({ partySize: String(partySize) })}`);
}

export async function searchStaffHikers(query) {
  return apiRequest(`/api/staff/hikers?${new URLSearchParams({ query: query.trim() })}`);
}

export async function getStaffAvailability({ date, meal, partySize, hikerId }) {
  const error = validateSearch({ date, meal, partySize });
  if (error) throw new Error(error);
  const params = new URLSearchParams({ date, meal, partySize: String(partySize) });
  if (hikerId != null) params.set('hikerId', String(hikerId));
  return apiRequest(`/api/staff/availability?${params}`);
}

export async function getStaffSeating({ slotId, partySize }) {
  return apiRequest(`/api/staff/availability/${slotId}/seating?${new URLSearchParams({ partySize: String(partySize) })}`);
}

export async function createStaffBooking({ requirements = [], ...booking }) {
  const error = validatePartyRequirements(requirements);
  if (error) throw new Error(error);
  return apiRequest('/api/staff/bookings', {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ ...booking, requirements: serializePartyRequirements(requirements) }),
  });
}

export async function createBooking({ slotId, partySize, requirements = [] }) {
  if (!positiveInteger(slotId) || !positiveInteger(partySize)) {
    throw new Error('Please select an available time and a valid number of guests.');
  }
  const requirementsError = validatePartyRequirements(requirements);
  if (requirementsError) throw new Error(requirementsError);
  // The server derives hikerId from the session cookie, and recomputes seats
  // transactionally. Do not send acceptSplit, table IDs, or client auth state.
  return apiRequest('/api/bookings', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    // Omit requirements when empty to retain compatibility with MH-01 bookings.
    // An MH-05 booking MUST include them: never silently drop allergy details.
    body: JSON.stringify({
      slotId, partySize,
      ...(requirements.length ? { requirements: serializePartyRequirements(requirements) } : {}),
    }),
  });
}

// An authenticated preflight check. Never replace the transactional booking guard.
export async function checkSlotBooking(slotId) {
  if (!positiveInteger(slotId)) throw new Error('Invalid time slot.');
  const result = await apiRequest(`/api/bookings/slot-status?slotId=${slotId}`);
  if (typeof result?.alreadyBooked !== 'boolean') {
    throw new Error('Unable to check your existing reservation. Please try again.');
  }
  return result.alreadyBooked;
}

// MH-06 / MHM-115: only bookings owned by the authenticated hiker.
// The backend derives the user from the session cookie.
export async function getMyBookings() {
  const result = await apiRequest('/api/bookings');
  if (!result || !Array.isArray(result.bookings)) {
    throw new Error('Unexpected bookings response from the server.');
  }
  return result.bookings;
}

export async function getBooking(bookingId) {
  if (!positiveInteger(bookingId)) throw new Error('Invalid booking reference.');
  return apiRequest(`/api/bookings/${bookingId}`);
}

// MH-08: the authenticated hiker can cancel an owned booking at any time.
export async function cancelBooking(bookingId) {
  if (!positiveInteger(bookingId)) throw new Error('Invalid booking reference.');
  return apiRequest(`/api/bookings/${bookingId}`, { method: 'DELETE' });
}

// The owner-only preview excludes the current reservation's own seats.
export async function getModificationSlots(bookingId, { date, meal, partySize }) {
  if (!positiveInteger(bookingId)) throw new Error('Invalid booking reference.');
  const validationError = validateSearch({ date, meal, partySize });
  if (validationError) throw new Error(validationError);
  const params = new URLSearchParams({ date, meal, partySize: String(partySize) });
  return apiRequest(`/api/bookings/${bookingId}/availability?${params}`);
}

// MH-06 / MHM-116: update only changed fields; the server rechecks seat allocation
// and the 48-hour rule transactionally. Never send a client-controlled hiker ID.
export async function updateBooking(bookingId, changes) {
  if (!positiveInteger(bookingId)) throw new Error('Invalid booking reference.');
  if (!changes || typeof changes !== 'object' || Array.isArray(changes) ||
      !Object.keys(changes).length ||
      !Object.keys(changes).some(key => ['slotId', 'partySize', 'requirements'].includes(key)) ||
      Object.keys(changes).some(key => !['slotId', 'partySize', 'requirements', 'expectedSeating'].includes(key))) {
    throw new Error('Please make a change before saving.');
  }
  if ('slotId' in changes && !positiveInteger(changes.slotId)) throw new Error('Invalid time slot.');
  if ('partySize' in changes && !positiveInteger(changes.partySize)) throw new Error('Invalid guest count.');
  if ('expectedSeating' in changes && !['single_table', 'split'].includes(changes.expectedSeating)) throw new Error('Invalid seating preference.');
  if ('requirements' in changes) {
    const message = validatePartyRequirements(changes.requirements);
    if (message) throw new Error(message);
  }
  return apiRequest(`/api/bookings/${bookingId}`, {
    method: 'PATCH', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      ...changes,
      ...('requirements' in changes ? { requirements: serializePartyRequirements(changes.requirements) } : {}),
    }),
  });
}

export function bookingErrorMessage(error, { editing = false } = {}) {
  switch (error?.code) {
    case 'UNAUTHENTICATED': return 'Your session has expired. Please log in to continue.';
    case 'FORBIDDEN': return 'Only Hiker accounts can make online bookings.';
    case 'INVALID_CREDENTIALS': return 'Incorrect email or password.';
    case 'BOOKING_ALREADY_EXISTS': return 'You already have a booking for this time. You cannot book the same slot twice.';
    case 'INSUFFICIENT_CAPACITY': return editing
      ? 'The group no longer fits in this time slot. Your original booking has not changed. Please choose another available time.'
      : 'The remaining seats have just been booked. Please choose another available time.';
    case 'SLOT_NOT_AVAILABLE': return 'This time is no longer open for booking. Please choose another.';
    case 'SLOT_TOO_LATE': return 'Bookings close two hours before the selected time. Please choose another.';
    case 'SLOT_NOT_FOUND': return 'This time is no longer available. Please search again.';
    case 'TOO_LATE_TO_MODIFY': return 'Changes close 48 hours before the original or new booking time.';
    case 'BOOKING_NOT_CONFIRMED': return 'Only confirmed bookings can be changed.';
    case 'SEATING_CHANGED': return 'Seating has changed. Your original booking is unchanged. Review the new arrangement before saving.';
    case 'BOOKING_NOT_FOUND': return 'This reservation is no longer available for your account.';
    case 'VALIDATION_ERROR':
      if (error?.details?.some((detail) => String(detail.field || '').startsWith('requirements'))) {
        if (editing) return error.details.find(detail => String(detail.field || '').startsWith('requirements'))?.message ||
          'Please check the dietary requirements. Your original booking has not changed.';
        return 'The server did not accept the dietary requirements. No booking was created. Please contact the team to enable this feature.';
      }
      return error?.details?.[0]?.message || 'Please check the information entered.';
    case 'NETWORK_ERROR': return 'We cannot reach the server. Check your connection and try again.';
    default: return error?.message || 'Something went wrong. Please try again.';
  }
}
