import {
  EXPECTED,
  invalid,
  invalidFields,
  isValidDate,
  isValidTime,
  isMissing,
  required,
} from '../utils/validation.js';

/**
 * MH-20: validation of a planned-hike registration body (contract A of the
 * MH-20 handoff). Every violation is collected and reported in a single
 * 400 with a `details` array, never in stages.
 *
 * Date and time travel as two separate TEXT fields (like slots), so the
 * "return strictly after departure" rule compares the full (date, time)
 * pair lexicographically and spans midnight correctly.
 */
export function validateHikeInput(body = {}) {
  const errors = [];

  const destination = validateNonEmptyText(body.destination, 'destination', errors);
  const routeDescription = validateNonEmptyText(body.routeDescription, 'routeDescription', errors);

  const departureDate = validateDate(body.departureDate, 'departureDate', errors);
  const departureTime = validateTime(body.departureTime, 'departureTime', errors);
  const returnDate = validateDate(body.returnDate, 'returnDate', errors);
  const returnTime = validateTime(body.returnTime, 'returnTime', errors);

  if (
    departureDate && departureTime && returnDate && returnTime &&
    !isStrictlyAfter(returnDate, returnTime, departureDate, departureTime)
  ) {
    errors.push({
      field: 'returnTime',
      rule: 'invalid',
      message: 'The planned return must be strictly after the planned departure.',
    });
  }

  const passages = validatePassages(body.passages, errors);

  if (errors.length > 0) {
    throw invalidFields(errors);
  }

  return {
    destination,
    routeDescription,
    departureDate,
    departureTime,
    returnDate,
    returnTime,
    passages,
  };
}

/** True when (returnDate, returnTime) is strictly after (departureDate, departureTime). */
export function isStrictlyAfter(returnDate, returnTime, departureDate, departureTime) {
  return (
    returnDate > departureDate ||
    (returnDate === departureDate && returnTime > departureTime)
  );
}

function validateNonEmptyText(value, field, errors) {
  if (isMissing(value)) {
    errors.push(required(field));
    return null;
  }
  if (typeof value !== 'string') {
    errors.push(invalid(field, EXPECTED.text));
    return null;
  }
  return value.trim();
}

function validateDate(value, field, errors) {
  if (isMissing(value)) {
    errors.push(required(field));
    return null;
  }
  if (!isValidDate(value)) {
    errors.push(invalid(field, EXPECTED.date));
    return null;
  }
  return value;
}

function validateTime(value, field, errors) {
  if (isMissing(value)) {
    errors.push(required(field));
    return null;
  }
  if (!isValidTime(value)) {
    errors.push(invalid(field, EXPECTED.time));
    return null;
  }
  return value;
}

/**
 * Ordered passage points: an array that may be empty (a route with no
 * intermediate stops). Each item needs a non-empty `name`; `description` is
 * optional. Order is the hiker's own, preserved as-is. A row is a
 * duplicate only when name AND description match (case-insensitive).
 */
function validatePassages(value, errors) {
  if (isMissing(value)) {
    return [];
  }
  if (!Array.isArray(value)) {
    errors.push(invalid('passages', EXPECTED.array));
    return [];
  }

  const seen = new Set();
  const normalized = [];

  for (const item of value) {
    if (typeof item !== 'object' || item === null || Array.isArray(item)) {
      errors.push({
        field: 'passages',
        rule: 'invalid',
        message: 'Each passage point must be an object with a non-empty name.',
      });
      continue;
    }

    let name = null;
    if (isMissing(item.name)) {
      errors.push(required('passages[].name'));
    } else if (typeof item.name !== 'string' || item.name.trim() === '') {
      errors.push(invalid('passages[].name', EXPECTED.text));
    } else {
      name = item.name.trim();
    }

    let description = null;
    if (!isMissing(item.description)) {
      if (typeof item.description !== 'string') {
        errors.push(invalid('passages[].description', EXPECTED.string));
      } else {
        description = item.description.trim() === '' ? null : item.description.trim();
      }
    }

    if (name !== null) {
      const key = `${name.toLowerCase()}\u0000${(description ?? '').toLowerCase()}`;
      if (seen.has(key)) {
        errors.push({
          field: 'passages',
          rule: 'duplicate',
          message: 'Duplicate passage points are not allowed.',
        });
      }
      seen.add(key);
    }

    normalized.push({ name, description });
  }

  return normalized;
}
