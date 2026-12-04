import { describe, it, expect } from 'vitest';
import {
  emptyHike,
  hutDateTime,
  validDate,
  validateHike,
  hikePayload,
  formatDuration,
  readableHikeDate,
  overlappingHike,
  liveHikeErrors,
  hikeFieldErrors,
} from '../../../../src/utils/hikeValidation.js';

describe('hikeValidation - White-Box Tests', () => {
  const fixedNow = new Date('2026-12-04T10:00:00Z'); // 11:00 in Europe/Rome (CET, UTC+1)

  function makeDraft(overrides = {}) {
    return {
      ...emptyHike(),
      destination: 'Viso Mozzo',
      departureLocation: 'Edelweiss Hut',
      routeDescription: 'Ascent via north ridge',
      departureDate: '2026-12-10',
      departureTime: '08:00',
      returnDate: '2026-12-10',
      returnTime: '15:00',
      passages: [{ name: 'Colle' }],
      ...overrides,
    };
  }

  it('creates an empty draft and formats hutDateTime in Europe/Rome', () => {
    expect(emptyHike()).toEqual({
      destination: '',
      departureLocation: '',
      routeDescription: '',
      departureDate: '',
      departureTime: '',
      returnDate: '',
      returnTime: '',
      passages: [],
    });

    // 2026-12-04T10:00:00Z -> 11:00 in CET
    expect(hutDateTime(fixedNow)).toBe('2026-12-04T11:00');
  });

  it('validates dates across valid leap/non-leap dates, invalid formats, 0000 prefix, and impossible calendar dates', () => {
    expect(validDate('2026-12-04')).toBe(true);
    expect(validDate('2024-02-29')).toBe(true);

    expect(validDate('')).toBe(false);
    expect(validDate('2026/12/04')).toBe(false);
    expect(validDate('0000-01-01')).toBe(false);
    expect(validDate('2026-02-29')).toBe(false);
    expect(validDate('2026-13-01')).toBe(false);
  });

  it('validates required fields, max lengths, past/return dates, future departure, return ordering, and passage names', () => {
    // Missing and invalid fields
    const emptyErrors = validateHike(emptyHike(), fixedNow);
    expect(emptyErrors).toEqual({
      departureLocation: 'This field is required.',
      destination: 'This field is required.',
      routeDescription: 'This field is required.',
      departureDate: 'Choose a valid date.',
      returnDate: 'Choose a valid date.',
      departureTime: 'Choose a valid time.',
      returnTime: 'Choose a valid time.',
    });

    // Length > 100
    const longDraft = makeDraft({
      destination: 'A'.repeat(101),
      departureLocation: 'B'.repeat(101),
      passages: [{ name: '   ' }, { name: 'Valid Stop' }],
    });
    const longErrors = validateHike(longDraft, fixedNow);
    expect(longErrors.destination).toBe('Use at most 100 characters.');
    expect(longErrors.departureLocation).toBe('Use at most 100 characters.');
    expect(longErrors['passages.0.name']).toBe('Enter a name for this passage point.');
    expect(longErrors['passages.1.name']).toBeUndefined();

    // Past departure date
    const pastDep = validateHike(makeDraft({ departureDate: '2026-12-03', returnDate: '2026-12-03' }), fixedNow);
    expect(pastDep.departureDate).toBe('The planned departure date cannot be in the past.');

    // Return date before departure date
    const badReturnDate = validateHike(makeDraft({ departureDate: '2026-12-10', returnDate: '2026-12-09' }), fixedNow);
    expect(badReturnDate.returnDate).toBe('The return date cannot be before the departure date.');

    // Same day in Europe/Rome but departureTime <= hutDateTime (11:00)
    const notFutureDep = validateHike(
      makeDraft({ departureDate: '2026-12-04', departureTime: '11:00', returnDate: '2026-12-04', returnTime: '14:00' }),
      fixedNow
    );
    expect(notFutureDep.departureTime).toBe('The planned departure must be in the future.');

    // Return time <= departure time
    const invalidReturnOrder = validateHike(
      makeDraft({ departureDate: '2026-12-10', departureTime: '14:00', returnDate: '2026-12-10', returnTime: '14:00' }),
      fixedNow
    );
    expect(invalidReturnOrder.returnTime).toBe('The expected return must be after the planned departure.');

    // Valid draft returns no errors
    expect(validateHike(makeDraft(), fixedNow)).toEqual({});
  });

  it('builds trimmed hikePayload, formats durations, and formats readableHikeDate', () => {
    const payload = hikePayload(
      makeDraft({
        destination: '  Viso Mozzo  ',
        departureLocation: '  Edelweiss Hut  ',
        routeDescription: '  Trail 1  ',
        departureDate: '2026-12-10',
        departureTime: '08:00',
        returnDate: '2026-12-10',
        returnTime: '16:30',
        passages: [{ name: '  Passo  ' }, { name: '  Bivacco  ' }],
      })
    );
    expect(payload).toEqual({
      destination: 'Viso Mozzo',
      departureLocation: 'Edelweiss Hut',
      routeDescription: 'Trail 1',
      departureAt: '2026-12-10T08:00',
      expectedReturnAt: '2026-12-10T16:30',
      passagePoints: ['Passo', 'Bivacco'],
    });

    expect(formatDuration(0)).toBeNull();
    expect(formatDuration(-30)).toBeNull();
    expect(formatDuration(90.5)).toBeNull();
    expect(formatDuration(60)).toBe('1 hour');
    expect(formatDuration(45)).toBe('45 minutes');
    expect(formatDuration(270)).toBe('4 hours 30 minutes');

    expect(readableHikeDate('2026-12-10')).toBe('10 December 2026');
    expect(readableHikeDate('invalid')).toBe('Not selected');
  });

  it('checks half-open interval overlaps, filters completed/cancelled hikes, and handles invalid/non-positive ranges', () => {
    const existing = [
      {
        id: 1,
        destination: 'Active Hike',
        departureDate: '2026-12-10',
        departureTime: '10:00',
        returnDate: '2026-12-10',
        returnTime: '14:00',
        status: 'planned',
      },
      {
        id: 2,
        destination: 'Completed Hike',
        departureDate: '2026-12-10',
        departureTime: '10:00',
        returnDate: '2026-12-10',
        returnTime: '14:00',
        status: 'completed',
      },
      {
        id: 3,
        destination: 'Cancelled Hike',
        departureDate: '2026-12-10',
        departureTime: '10:00',
        returnDate: '2026-12-10',
        returnTime: '14:00',
        status: 'cancelled',
      },
    ];

    // Adjacent before [10:00, 14:00) -> [08:00, 10:00) does not overlap
    expect(overlappingHike(makeDraft({ departureTime: '08:00', returnTime: '10:00' }), existing)).toBeNull();

    // Adjacent after [10:00, 14:00) -> [14:00, 16:00) does not overlap
    expect(overlappingHike(makeDraft({ departureTime: '14:00', returnTime: '16:00' }), existing)).toBeNull();

    // Overlapping [12:00, 15:00) matches active hike only
    expect(overlappingHike(makeDraft({ departureTime: '12:00', returnTime: '15:00' }), existing)).toEqual(existing[0]);

    // Invalid time or end <= start returns null
    expect(overlappingHike(makeDraft({ departureTime: '15:00', returnTime: '12:00' }), existing)).toBeNull();
    expect(overlappingHike(makeDraft({ departureTime: 'bad' }), existing)).toBeNull();
  });

  it('filters liveHikeErrors by attempted, touched, non-empty value, or passage key, and maps hikeFieldErrors', () => {
    const partial = {
      ...emptyHike(),
      destination: '   ', // non-empty string -> included even if not touched/attempted
      passages: [{ name: '' }], // passage error -> always included
    };

    const liveUnattempted = liveHikeErrors(partial, {}, false, fixedNow);
    expect(liveUnattempted.destination).toBe('This field is required.');
    expect(liveUnattempted['passages.0.name']).toBe('Enter a name for this passage point.');
    expect(liveUnattempted.departureLocation).toBeUndefined();

    const liveTouched = liveHikeErrors(partial, { departureLocation: true }, false, fixedNow);
    expect(liveTouched.departureLocation).toBe('This field is required.');

    const liveAttempted = liveHikeErrors(partial, {}, true, fixedNow);
    expect(liveAttempted.departureDate).toBe('Choose a valid date.');

    expect(
      hikeFieldErrors([
        { field: 'passagePoints[1]', message: 'Invalid stop 1' },
        { field: 'departureAt', message: 'Bad departure' },
        { field: 'expectedReturnAt', message: 'Bad return' },
        { field: 'passagePoints', message: 'Bad passages' },
        { field: 'routeDescription', message: 'Too short' },
      ])
    ).toEqual({
      'passages.1.name': 'Invalid stop 1',
      departureTime: 'Bad departure',
      returnTime: 'Bad return',
      passages: 'Bad passages',
      routeDescription: 'Too short',
    });

    expect(hikeFieldErrors()).toEqual({});
  });
});