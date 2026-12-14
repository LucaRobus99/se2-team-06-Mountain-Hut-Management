import {
  EXPECTED,
  invalid,
  invalidFields,
  isValidDate,
  isValidTime,
  isMissing,
  required,
  tooLong,
} from '../utils/validation.js';
import { isLocalDateTime } from '../utils/hutTime.js';

/** hikes.destination is VARCHAR(100) in 01-schema.sql. */
export const MAX_DESTINATION_LENGTH = 100;
/** hikes.departure_location is VARCHAR(100) too. */
export const MAX_DEPARTURE_LOCATION_LENGTH = 100;

/**
 * True when value matches YYYY-MM-DDTHH:MM with a valid calendar date/time pair.
 * The shape check is hutTime.isLocalDateTime (shared with the DAO and the
 * status projection); user input is stricter and also needs a real date and
 * time, so 2027-02-30T10:00 or 2027-07-01T24:00 are rejected here.
 */
export function isValidDeparture(value) {
  if (!isLocalDateTime(value)) return false;
  const [date, time] = value.split('T');
  return isValidDate(date) && isValidTime(time);
}

/** Returns true when half-open intervals [aStart, aEnd) and [bStart, bEnd) overlap. */
export function overlaps(aStart, aEnd, bStart, bEnd) {
  return aStart < bEnd && bStart < aEnd;
}

/**
 * MH-20: validates a planned-hike registration body. All violations are
 * collected and returned as a single 400 details array, never in stages.
 *
 * Schema fields (see 01-schema.sql): destination, route, passagePoints
 * TEXT[], departureAt TEXT 'YYYY-MM-DDTHH:MM', expectedReturnAt TEXT.
 */
export function validateHikeInput(body = {}) {
  const errors = [];

  const destination = validateNonEmptyText(body.destination, 'destination', errors, MAX_DESTINATION_LENGTH);
  const routeDescription = validateNonEmptyText(body.routeDescription, 'routeDescription', errors);
  const departureLocation = validateOptionalText(body.departureLocation, 'departureLocation', errors, MAX_DEPARTURE_LOCATION_LENGTH);

  const departureAt = validateTimestamp(body.departureAt, 'departureAt', errors);
  const expectedReturnAt = validateTimestamp(body.expectedReturnAt, 'expectedReturnAt', errors);

  if (departureAt && expectedReturnAt && expectedReturnAt <= departureAt) {
    errors.push({
      field: 'expectedReturnAt',
      rule: 'invalid',
      message: 'The expected return must be strictly after the planned departure.',
    });
  }

  const passagePoints = validatePassagePoints(body.passagePoints, errors);

  if (errors.length > 0) {
    throw invalidFields(errors);
  }

  return {
    destination,
    departureLocation,
    routeDescription,
    departureAt,
    expectedReturnAt,
    passagePoints,
  };
}

function validateNonEmptyText(value, field, errors, maxLength = Infinity) {
  if (isMissing(value)) {
    errors.push(required(field));
    return null;
  }
  if (typeof value !== 'string') {
    errors.push(invalid(field, EXPECTED.text));
    return null;
  }
  const text = value.trim();
  // Whitespace-only text is as good as missing.
  if (text === '') {
    errors.push(required(field));
    return null;
  }
  // Checked here so an over-long value is a 400, not a DB error (500).
  if (text.length > maxLength) {
    errors.push(tooLong(field, maxLength));
    return null;
  }
  return text;
}

/** Optional text: missing or blank → null, otherwise trimmed and at most `maxLength`. */
function validateOptionalText(value, field, errors, maxLength) {
  if (isMissing(value)) return null;
  if (typeof value !== 'string') {
    errors.push(invalid(field, EXPECTED.text));
    return null;
  }
  const text = value.trim();
  if (text === '') return null;
  if (text.length > maxLength) {
    errors.push(tooLong(field, maxLength));
    return null;
  }
  return text;
}

function validateTimestamp(value, field, errors) {
  if (isMissing(value)) {
    errors.push(required(field));
    return null;
  }
  if (!isValidDeparture(value)) {
    errors.push(invalid(field, "a valid timestamp in 'YYYY-MM-DDTHH:MM' format"));
    return null;
  }
  return value;
}

/**
 * Ordered passage points: an optional array of non-empty strings.
 * The order is the hiker's own and must be preserved; no unique enforcement.
 */
function validatePassagePoints(value, errors) {
  if (isMissing(value)) return [];
  if (!Array.isArray(value)) {
    errors.push(invalid('passagePoints', EXPECTED.array));
    return [];
  }
  const normalized = [];
  for (let i = 0; i < value.length; i++) {
    const item = value[i];
    if (typeof item !== 'string' || item.trim() === '') {
      errors.push({
        field: `passagePoints[${i}]`,
        rule: 'invalid',
        message: 'Each passage point must be a non-empty string.',
      });
    } else {
      normalized.push(item.trim());
    }
  }
  return normalized;
}
