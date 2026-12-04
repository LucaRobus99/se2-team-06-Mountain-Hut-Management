export const emptyHike = () => ({ destination: '', departureLocation: '', routeDescription: '', departureDate: '', departureTime: '', returnDate: '', returnTime: '', passages: [] });
export function hutDateTime(now = new Date()) {
  const parts = Object.fromEntries(new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Europe/Rome', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
  }).formatToParts(now).map(({ type, value }) => [type, value]));
  return `${parts.year}-${parts.month}-${parts.day}T${parts.hour}:${parts.minute}`;
}
export function validDate(value) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value) || value.startsWith('0000')) return false;
  const date = new Date(`${value}T00:00:00Z`);
  return !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === value;
}
const validTime = value => /^(?:[01]\d|2[0-3]):[0-5]\d$/.test(value);
export function validateHike(draft, now = new Date()) {
  const errors = {};
  for (const field of ['departureLocation', 'destination', 'routeDescription']) if (!draft[field].trim()) errors[field] = 'This field is required.';
  if (draft.destination.trim().length > 100) errors.destination = 'Use at most 100 characters.';
  if (draft.departureLocation.trim().length > 100) errors.departureLocation = 'Use at most 100 characters.';
  for (const field of ['departureDate', 'returnDate']) if (!validDate(draft[field])) errors[field] = 'Choose a valid date.';
  for (const field of ['departureTime', 'returnTime']) if (!validTime(draft[field])) errors[field] = 'Choose a valid time.';
  if (validDate(draft.departureDate) && draft.departureDate < hutDateTime(now).slice(0, 10)) errors.departureDate = 'The planned departure date cannot be in the past.';
  if (validDate(draft.departureDate) && validDate(draft.returnDate) && draft.returnDate < draft.departureDate) errors.returnDate = 'The return date cannot be before the departure date.';
  if (!errors.departureDate && !errors.departureTime && `${draft.departureDate}T${draft.departureTime}` <= hutDateTime(now)) errors.departureTime = 'The planned departure must be in the future.';
  if (!errors.departureDate && !errors.returnDate && !errors.returnTime && validTime(draft.departureTime) && `${draft.returnDate}T${draft.returnTime}` <= `${draft.departureDate}T${draft.departureTime}`) errors.returnTime = 'The expected return must be after the planned departure.';
  draft.passages.forEach((point, index) => {
    if (!point.name.trim()) errors[`passages.${index}.name`] = 'Enter a name for this passage point.';
  });
  return errors;
}
export function hikePayload(draft) {
  const { destination, departureLocation, routeDescription, departureDate, departureTime, returnDate, returnTime, passages } = draft;
  return {
    destination: destination.trim(),
    departureLocation: departureLocation.trim(),
    routeDescription: routeDescription.trim(),
    departureAt: `${departureDate}T${departureTime}`,
    expectedReturnAt: `${returnDate}T${returnTime}`,
    passagePoints: passages.map(point => point.name.trim()),
  };
}
/** Catalog durations come in whole minutes: 270 → "4 hours 30 minutes"; missing → null. */
export function formatDuration(minutes) {
  if (!Number.isSafeInteger(minutes) || minutes <= 0) return null;
  const unit = (n, word) => `${n} ${word}${n === 1 ? '' : 's'}`;
  const hours = Math.floor(minutes / 60);
  const rest = minutes % 60;
  return [hours && unit(hours, 'hour'), rest && unit(rest, 'minute')].filter(Boolean).join(' ');
}
export function readableHikeDate(date) {
  return validDate(date) ? new Intl.DateTimeFormat('en-GB', { dateStyle: 'long', timeZone: 'UTC' }).format(new Date(`${date}T00:00:00Z`)) : 'Not selected';
}

// Half-open intervals: adjacent hikes are allowed.
export function overlappingHike(draft, hikes) {
  if (!validDate(draft.departureDate) || !validDate(draft.returnDate) || !validTime(draft.departureTime) || !validTime(draft.returnTime)) return null;
  const start = `${draft.departureDate}T${draft.departureTime}`;
  const end = `${draft.returnDate}T${draft.returnTime}`;
  if (end <= start) return null;
  return hikes.find(hike => !['completed', 'cancelled'].includes(hike.status) && start < `${hike.returnDate}T${hike.returnTime}` && `${hike.departureDate}T${hike.departureTime}` < end) || null;
}
export function liveHikeErrors(draft, touched, attempted, now = new Date()) {
  const validation = validateHike(draft, now);
  return Object.fromEntries(Object.entries(validation).filter(([field]) => attempted || touched[field] || Boolean(draft[field]) || field.startsWith('passages.')));
}

// Translate the backend write-contract field names to the form controls.
export function hikeFieldErrors(details = []) {
  const errors = {};
  for (const { field, message } of details) {
    const point = /^passagePoints\[(\d+)\]$/.exec(field);
    const key = point ? `passages.${point[1]}.name` : ({ departureAt: 'departureTime', expectedReturnAt: 'returnTime', passagePoints: 'passages' })[field] || field;
    errors[key] = message;
  }
  return errors;
}
