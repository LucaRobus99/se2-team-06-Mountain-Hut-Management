import { describe, it, expect } from 'vitest';
import { validateHikeInput } from '../../../../src/services/hikeValidation.js';
import { ValidationError } from '../../../../src/errors/AppError.js';

describe('hikeValidation - Black-Box Tests', () => {
  it('accepts valid hike input, trims text fields, and normalizes optional fields', () => {
    const result = validateHikeInput({
      destination: '  Rifugio Gastaldi  ',
      routeDescription: '  Sentiero 215 ad anello  ',
      departureAt: '2027-07-10T08:00',
      expectedReturnAt: '2027-07-10T16:30',
    });

    expect(result).toEqual({
      destination: 'Rifugio Gastaldi',
      departureLocation: null,
      routeDescription: 'Sentiero 215 ad anello',
      departureAt: '2027-07-10T08:00',
      expectedReturnAt: '2027-07-10T16:30',
      passagePoints: [],
    });
  });

  it('preserves passage point order and duplicates while trimming each item', () => {
    const result = validateHikeInput({
      destination: 'Punta Lunella',
      departureLocation: '  Viù  ',
      routeDescription: 'Cresta sud',
      departureAt: '2027-08-01T07:00',
      expectedReturnAt: '2027-08-01T13:00',
      passagePoints: ['  Colle B  ', '  Colle A  ', 'Colle B'],
    });

    expect(result.departureLocation).toBe('Viù');
    expect(result.passagePoints).toEqual(['Colle B', 'Colle A', 'Colle B']);
  });

  it('rejects missing or whitespace-only required fields and non-positive durations', () => {
    expect(() => validateHikeInput({})).toThrow(ValidationError);
    expect(() =>
      validateHikeInput({
        destination: '   ',
        routeDescription: 'Trail',
        departureAt: '2027-07-10T08:00',
        expectedReturnAt: '2027-07-10T12:00',
      })
    ).toThrow(ValidationError);

    expect(() =>
      validateHikeInput({
        destination: 'Peak',
        routeDescription: 'Trail',
        departureAt: '2027-07-10T12:00',
        expectedReturnAt: '2027-07-10T12:00',
      })
    ).toThrow(ValidationError);

    expect(() =>
      validateHikeInput({
        destination: 'Peak',
        routeDescription: 'Trail',
        departureAt: '2027-07-10T14:00',
        expectedReturnAt: '2027-07-10T10:00',
      })
    ).toThrow(ValidationError);
  });

  it('rejects invalid timestamps, over-long fields, and invalid passagePoints items', () => {
    expect(() =>
      validateHikeInput({
        destination: 'Peak',
        routeDescription: 'Trail',
        departureAt: '2027/07/10 08:00',
        expectedReturnAt: '2027-07-10T12:00',
      })
    ).toThrow(ValidationError);

    expect(() =>
      validateHikeInput({
        destination: 'a'.repeat(101),
        routeDescription: 'Trail',
        departureAt: '2027-07-10T08:00',
        expectedReturnAt: '2027-07-10T12:00',
      })
    ).toThrow(ValidationError);

    expect(() =>
      validateHikeInput({
        destination: 'Peak',
        departureLocation: 'b'.repeat(101),
        routeDescription: 'Trail',
        departureAt: '2027-07-10T08:00',
        expectedReturnAt: '2027-07-10T12:00',
      })
    ).toThrow(ValidationError);

    expect(() =>
      validateHikeInput({
        destination: 'Peak',
        routeDescription: 'Trail',
        departureAt: '2027-07-10T08:00',
        expectedReturnAt: '2027-07-10T12:00',
        passagePoints: ['Valid', '   '],
      })
    ).toThrow(ValidationError);
  });
});